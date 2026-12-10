import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOXES, BOX, REQ_PATH, RESP_PATH, DC_USED, VENDORS, REF_MAP, REF_NOTE, CF_SCORE, sprawlScore, crossings, gaps, vendorKey, clientModel, pick } from '../src/journey/model';
import { journeyPage } from '../src/journey/ui';
import { fetchDest, isSubresource, quietEmitter, safeRay, type EmitInput } from '../src/journey/emit';

const ROOT = join(__dirname, '..', '..');

describe('reference enterprise profile (anonymized)', () => {
	it('maps every box that has a vendor, to a defined vendor', () => {
		for (const b of BOXES) {
			if (b.v) {
				expect(REF_MAP[b.id], b.id).toBeDefined();
			}
		}
		for (const [id, k] of Object.entries(REF_MAP)) {
			expect(BOX[id], id).toBeDefined();
			expect(VENDORS[k], `${id} → ${k}`).toBeDefined();
			expect(pick(VENDORS[k].name, 'aws')).not.toMatch(/cloudflare/i);
		}
	});
	it('only uses vendors from the supplied list (no generic competitors leak in)', () => {
		const allowed = new Set(['Lumen', 'Infoblox', 'AWS', 'GlobalSign', 'Fastly', 'SonicWall', 'Okta', 'Fortinet', 'Vercel', 'PlanetScale', 'Google', 'Splunk', 'Datadog', 'Databricks', 'Have I Been Pwned', 'OneTrust', 'Microsoft', 'Wiz', 'Twilio SendGrid', 'Mailgun']);
		for (const k of new Set(Object.values(REF_MAP))) {
			for (const o of pick(VENDORS[k].orgs, 'aws')) {
				expect(allowed.has(o), `${k}: ${o}`).toBe(true);
			}
		}
	});
	it('gaps are honest: no vendor, no console, no log, never an inline hop', () => {
		const g = gaps('ref');
		expect(g).toEqual(expect.arrayContaining(['apidet', 'aicrawl', 'precursor', 'sdd', 'csp', 'gateway', 'wafresp']));
		expect(g).not.toContain('wroom'); // Waiting Room is off on the zone, so it is not on the path and not counted
		for (const id of g) {
			const v = VENDORS[vendorKey(id, 'ref')!];
			expect(v.mode).toBe('gap');
			expect([v.orgs, v.consoles, v.logs].every((x) => (x as string[]).length === 0)).toBe(true);
			expect(crossings('ref').some((c) => c.endsWith('>' + id))).toBe(false);
		}
	});
	it('sprawl math is derived per profile and Cloudflare stays one of everything', () => {
		const ref = sprawlScore('ref');
		for (const k of Object.keys(CF_SCORE) as Array<keyof typeof CF_SCORE>) {
			expect(ref[k], k).toBeGreaterThan(CF_SCORE[k]);
		}
		expect(ref.crossings).toBe(crossings('ref').length + 1);
		expect(sprawlScore('ref')).not.toEqual(sprawlScore('aws')); // different vendors, same execution order
		expect(sprawlScore('aws')).toEqual(clientModel().score.aws);
		expect(clientModel().ref.cross).toEqual(crossings('ref'));
		expect(REF_NOTE).toMatch(/anonymized/);
	});
});

describe('Cloudflare services added from the customer-profile gap analysis', () => {
	const added = ['zaraz', 'spectrum', 'wan', 'leaked', 'emailsec', 'casb', 'lb', 'argo', 'emailsvc', 'logx', 'images', 'hyperdrive', 'aiother'];
	it('every added box exists, has a generic competitor (except the Other LLM provider box), and is labelled CONFIG or PLANNED', () => {
		for (const id of added) {
			const b = BOX[id];
			expect(b, id).toBeDefined();
			expect(!!(b.plan || b.cfg || b.st === 'on'), id).toBe(true);
			if (id !== 'aiother') {
				expect(VENDORS[b.v!], id).toBeDefined();
			}
		}
		for (const id of ['zaraz', 'leaked', 'logx']) {
			expect(BOX[id].st, id).toBe('on');
		}
		expect(BOX.argo.st).toBe('na');
	});
	it('planned services are never on the live path and never counted', () => {
		for (const b of BOXES.filter((x) => x.plan)) {
			expect(b.st, b.id).toBe('off');
			expect([...REQ_PATH, ...RESP_PATH, ...DC_USED]).not.toContain(b.id);
		}
		expect(REQ_PATH.indexOf('leaked')).toBe(REQ_PATH.indexOf('apidet') + 1);
	});
});

describe('journey noise control', () => {
	const req = (h: Record<string, string>) => new Request('https://store.md2labs.com/media/products/p-mug.svg', { headers: h });
	it('classifies subresources by Sec-Fetch-Dest', () => {
		expect(fetchDest(req({ 'sec-fetch-dest': 'image' }))).toBe('image');
		expect(isSubresource('image')).toBe(true);
		expect(isSubresource('document')).toBe(false);
		expect(isSubresource('empty')).toBe(false); // fetch() calls (assistant, CLI) still animate
		expect(fetchDest(req({ 'sec-fetch-dest': 'im age<x>' }))).toBe('');
		expect(fetchDest(req({}))).toBe('');
	});
	it('the quiet emitter drops routine events and keeps blocked ones, tagged', () => {
		const got: EmitInput[] = [];
		const q = quietEmitter((e) => got.push(e), 'image');
		q({ hop: 'tls', name: 'edge.tls.terminated', ray: 'r' });
		q({ hop: 'access', name: 'access.jwt.rejected', blocked: true, detail: { reason: 'x' }, ray: 'r' });
		expect(got).toHaveLength(1);
		expect(got[0].detail).toEqual({ reason: 'x', sub: 'image' });
	});
	it('ray ids are validated before they cross a Worker boundary', () => {
		expect(safeRay('a53dda592a07936f-SEA')).toBe('a53dda592a07936f-SEA');
		expect(safeRay('<script>')).toBeUndefined();
	});
	it('the player collapses subresources, annotates late events, and processes in place', () => {
		const html = journeyPage();
		expect(html).toContain('if ((d0.sub || d0.via) && !bad){ collapse(ev, to); return; }');
		expect(html).toContain('DONE[key]=Date.now()');
		expect(html).toContain('if (path.length===1 && hold)');
		const script = html.slice(html.lastIndexOf('<script>'), html.lastIndexOf('</script>'));
		expect(script).not.toMatch(/`|\$\{/);
		expect(script).not.toMatch(/\\/);
	});
});

describe('anonymization guard', () => {
	// SHA-256 prefixes of forbidden lower-case tokens (customer name variants, internal project/agent names, people,
	// partners, domains, ASN). Stored as hashes so the guard itself never contains the words.
	const BAD = new Set(['fce1e6449b2c4f2a', 'e7690f050af370f0', '5bd7bd207553bba4', '7d51e12188cd512b', '6ec7c6c21e915ab1', '811eb81b9d11d65a', '8fba538277c42adc', 'a97b73a0db48a29e', '0291f8cf000ac354', 'b9c4955ff1cf299b', 'fb7ed365477f457d', '6865a93dff490bf7', '84829fc015c6a8a7', '8b1624231fb6eff1', '6b9affeec3c3e9f3', 'a8e1bfd9a0348031']);
	const hits = (text: string): string[] => [...new Set(text.toLowerCase().match(/[a-z0-9]+/g) || [])].filter((t) => BAD.has(createHash('sha256').update(t).digest('hex').slice(0, 16)));
	const walk = (dir: string): string[] =>
		readdirSync(dir).flatMap((f) => {
			const p = join(dir, f);
			if (f === 'node_modules' || f.startsWith('.')) {
				return [];
			}
			return statSync(p).isDirectory() ? walk(p) : /\.(ts|md|jsonc)$/.test(f) ? [p] : [];
		});
	it('no customer-identifying token appears in code, docs, config or the rendered journey', () => {
		const files = [...walk(join(ROOT, 'phase1', 'src')), ...walk(join(ROOT, 'phase1', 'test')), ...walk(join(ROOT, 'phase4c', 'src')), ...readdirSync(ROOT).filter((f) => f.endsWith('.md')).map((f) => join(ROOT, f))];
		expect(files.length).toBeGreaterThan(20);
		for (const f of files) {
			expect(hits(readFileSync(f, 'utf8')), f).toEqual([]);
		}
		expect(hits(journeyPage())).toEqual([]);
		expect(hits(JSON.stringify(clientModel()))).toEqual([]);
	});
});

describe('Gateway inspected lane (ESPN-style traffic)', () => {
	it('labels who decided each row and never returns an email', async () => {
		const { summarizeInspected, INSPECT_QUERY } = await import('../src/zt/device');
		const rows = summarizeInspected([
			{ count: 20, dimensions: { datetimeMinute: '', action: 'allow', ruleId: '', httpHost: 'sports.example', categoryNames: ['Sports'] } },
			{ count: 31, dimensions: { datetimeMinute: '', action: 'block', ruleId: '', httpHost: 'dl.example' } },
			{ count: 2, dimensions: { datetimeMinute: '', action: 'block', ruleId: 'a3ac913a-dbab-4a3f-8d01-dce7914c7259', httpHost: 'social.example' } },
		]);
		expect(rows.map((r) => r.decidedBy)).toEqual(['no matching policy', 'account setting (no rule ID)', 'cfplat-demo-block-social']);
		expect(JSON.stringify(rows)).not.toMatch(/@/);
		expect(INSPECT_QUERY).not.toMatch(/\bemail\b(?! *:)/); // email only as a filter, never selected
		expect(INSPECT_QUERY).toContain('email:$e');
	});
});
