import { describe, expect, it } from 'vitest';
import { BOXES, BOX, COLS, VIEW, REQ_PATH, RESP_PATH, REQ_PHASES, RESP_PHASES, SKIPPED, onPath, DC_USED, ORDER, VENDORS, pick, checkRows, phaseCheck, crossings, sprawlScore, vendorKey, CF_SCORE, DISCLAIMER, clientModel } from '../src/journey/model';
import { ROUTE_CONFIG, SHOPPER, routeMetadata, extractProducts, buildShopperMessages, buildInternalMessages, PERSONAS } from '../src/store/assistant';
import { journeyPage } from '../src/journey/ui';

const pids = (ids: string[]) =>
	ids.flatMap((id) => (BOX[id].rows ? BOX[id].rows!.map((r) => r.pid) : [BOX[id].pid]));

describe('journey v5 — phase order and boxes', () => {
	it('request phase boxes follow the official Ruleset Engine phases list', () => {
		const order = pids(REQ_PHASES.slice(1, -1));
		const expected = [
			'http_request_dynamic_redirect', 'http_request_sanitize', 'http_request_transform', 'internal phase', 'internal detection †',
			'http_config_settings', 'http_request_origin', 'ddos_l7 *', 'http_request_firewall_custom', 'http_ratelimit', 'internal mitigation ‡',
			'http_request_firewall_managed', 'http_request_sbfm', 'internal · app check', 'http_request_redirect', 'internal phase',
			'http_request_late_transform', 'http_request_cache_settings', 'http_request_snippets', 'http_request_cloud_connector',
		];
		const phasesOnly = order.filter((p) => !['resolve · proxied zone', 'ddos_l4', 'edge TLS termination', 'AI bots · block', 'client-side signals', 'internal detection · credentials'].includes(p));
		expect(phasesOnly).toEqual(expected);
	});
	it('request lifecycle (2026-11-03 review): L3/4 DDoS before DNS, Precursor off-path, Access right after the bot phase', () => {
		expect(REQ_PATH.slice(0, 4)).toEqual(['browser', 'ddos4', 'dns', 'tls']);
		// stacked top → bottom in the same order, so the packet only ever moves down the NETWORK column
		expect(BOX.ddos4.top).toBeLessThan(BOX.dns.top);
		expect(BOX.dns.top).toBeLessThan(BOX.tls.top);
		expect(REQ_PATH).not.toContain('precursor');
		expect(clientModel().signals).toEqual({ bots: 'precursor' });
		expect(REQ_PHASES.slice(REQ_PHASES.indexOf('bots'), REQ_PHASES.indexOf('rpost') + 1)).toEqual(['bots', 'aicrawl', 'access', 'rpost']);
		expect(ORDER.precursor).toBeUndefined();
		expect(ORDER.ddos4).toBe(1);
		expect(ORDER.dns).toBe(2);
		const page = journeyPage();
		expect(page).toContain("PTS['browser>ddos4']");
		expect(page).toContain("SPLIT['ddos4>dns']");
		expect(page).not.toContain("PTS['browser>dns']");
		expect(page).toContain('function signal(id, key)');
		expect(page).not.toContain('are not configured');
	});
	it('response phase boxes run right → left to the Browser and end with Logpush custom fields', () => {
		expect(RESP_PHASES[0]).toBe('worker');
		expect(RESP_PHASES.at(-1)).toBe('browser');
		expect(RESP_PHASES.at(-2)).toBe('logcf');
		expect(pids(RESP_PHASES.slice(1, -1))).toEqual([
			'http_custom_errors', 'internal phase', 'http_response_headers_transform', 'http_ratelimit', 'http_response_compression',
			'http_response_firewall_custom §', 'http_response_firewall_managed', 'CSP report-only · not a phase', 'http_log_custom_fields',
		]);
		const xs = RESP_PHASES.slice(1, -1).map((id) => BOX[id].x);
		expect([...xs].sort((a, b) => b - a)).toEqual(xs);
	});
	it('includes the new boxes: API Shield detect/mitigate, Client-side security, AI Crawl Control, Precursor (on)', () => {
		for (const id of ['apidet', 'apimit', 'csp', 'aicrawl', 'precursor']) {
			expect(BOX[id]).toBeDefined();
		}
		expect(BOX.precursor.st).toBe('on');
		expect(BOX.csp.label).toContain('Client-side');
		expect(Object.keys(ORDER)).toHaveLength(REQ_PHASES.length - 2 + RESP_PHASES.length - 2);
	});
	it('the packet only travels boxes that legitimately act on cfplat requests (2026-11-03: no Snippets / Cloud Connector)', () => {
		expect(REQ_PATH).toEqual(['browser', 'ddos4', 'dns', 'tls', 'rpre', 'apidet', 'leaked', 'ddos7', 'wafc', 'wafm', 'bots', 'aicrawl', 'access', 'worker']);
		expect(RESP_PATH).toEqual(['worker', 'compress', 'wafresp', 'sdd', 'csp', 'browser']);
		for (const id of [...REQ_PATH, ...RESP_PATH].filter((x) => x !== 'browser' && x !== 'worker')) {
			expect(['on', 'always', 'def'], id).toContain(BOX[id].st);
		}
		for (const id of ['snippets', 'cconn', 'cache', 'rpost', 'rcfg', 'wroom', 'apimit', 'errors', 'mtresp', 'rhtr', 'rlresp', 'logcf']) {
			expect(SKIPPED, id).toContain(id);
			expect([...REQ_PATH, ...RESP_PATH], id).not.toContain(id);
			expect(ORDER[id], id).toBeGreaterThan(0); // still on the board with its official order badge
		}
		expect(onPath('apimit')).toBe(false); // 'def' but pass-through: no mitigation configured
		expect(clientModel().skipped).toEqual(SKIPPED);
		// a feature switched on rejoins the path in official order
		const was = BOX.snippets.st;
		BOX.snippets.st = 'on';
		expect(onPath('snippets')).toBe(true);
		BOX.snippets.st = was;
	});
	it('edges route around unused boxes and blocks drop to the first applicable response phase', () => {
		const page = journeyPage();
		expect(page).toContain('function boxBetween(a,c)');
		expect(page).toContain("BUSEDGE[REQ[REQ.length-2]+'>worker']=1");
		expect(page).toContain("k='worker>'+r1.id");
		expect(page).toContain("cursor[key]={at:RESP[1]}");
		expect(page).not.toContain("PTS['worker>errors']");
		expect(page).not.toContain("'cconn>worker'");
		expect(page).not.toContain("pass('errors'");
	});
	it('boxes stay inside the canvas and never overlap within a column', () => {
		for (const b of BOXES) {
			expect(b.x).toBeGreaterThanOrEqual(0);
			expect(b.x + b.w).toBeLessThanOrEqual(VIEW.w);
			expect(b.top + b.h).toBeLessThanOrEqual(VIEW.h);
		}
		const byCol: Record<string, typeof BOXES> = {};
		BOXES.forEach((b) => (byCol[b.col] = [...(byCol[b.col] || []), b]));
		for (const list of Object.values(byCol)) {
			for (let i = 0; i < list.length; i++) {
				for (let j = i + 1; j < list.length; j++) {
					const a = list[i];
					const c = list[j];
					const overlap = a.x < c.x + c.w && c.x < a.x + a.w && a.top < c.top + c.h && c.top < a.top + a.h;
					expect(overlap, `${a.id} overlaps ${c.id}`).toBe(false);
				}
			}
		}
		expect(COLS.map((c) => c.id)).toEqual(['client', 'network', 'pre', 'appsec', 'zt', 'cdn', 'compute', 'storage', 'ai', 'ext']);
	});
});

describe('every check is logged honestly', () => {
	it('request phases pass (basis: request reached the Worker); response phases are only "evaluated"', () => {
		expect(phaseCheck('on', 'req').result).toBe('passed');
		expect(phaseCheck('on', 'req').basis).toBe('request reached the Worker');
		expect(phaseCheck('on', 'resp').result).toContain('evaluated');
		expect(phaseCheck('off', 'req').result).toContain('skipped');
		expect(phaseCheck('na', 'resp').result).toContain('not in scope');
	});
	it('grouped boxes log one row per phase', () => {
		expect(checkRows('rpre', 'req')).toHaveLength(3);
		expect(checkRows('wafc', 'req').map((r) => r.pid)).toEqual(['http_request_firewall_custom', 'http_ratelimit']);
		expect(checkRows('sdd', 'resp')[0].result).toContain('evaluated');
		expect(checkRows('nope', 'req')).toEqual([]);
	});
});

describe('multi-vendor mapping (names only, illustrative)', () => {
	const mapped = [...new Set([...REQ_PATH, ...RESP_PATH, ...DC_USED, 'turnstile', 'gateway4', 'dlp4', 'warp4', 'tunnel4', 'containers', 'vectorize'])];
	it('every Cloudflare box on the board has a real competitor mapped; Browser and AI providers are unchanged', () => {
		for (const id of mapped) {
			if (id === 'browser') {
				expect(BOX[id].v).toBeNull();
				continue;
			}
			const v = BOX[id].v;
			expect(v, id).toBeTruthy();
			expect(VENDORS[v!], id).toBeDefined();
			for (const c of ['aws', 'gcp'] as const) {
				expect(pick(VENDORS[v!].name, c)).not.toMatch(/cloudflare/i);
				expect(pick(VENDORS[v!].log, c).length).toBeGreaterThan(10);
			}
		}
		expect(BOX.anthropic.v).toBeNull();
		expect(BOX.openai.v).toBeNull();
	});
	it('key mappings match the agreed vendor map', () => {
		const name = (id: string) => pick(VENDORS[BOX[id].v!].name, 'aws');
		expect(name('dns')).toBe('Infoblox NIOS');
		expect(name('cache')).toBe('Akamai Ion');
		expect(name('bots')).toBe('HUMAN Bot Defender');
		expect(name('wafm')).toBe('Akamai App & API Protector');
		expect(name('dlp4')).toBe('Zscaler DLP');
		expect(name('aicrawl')).toBe('TollBit');
		expect(name('csp')).toBe('Jscrambler');
		expect(name('access')).toBe('Zscaler ZPA + Okta');
		expect(name('worker')).toBe('AWS Lambda');
		expect(pick(VENDORS[BOX.worker.v!].name, 'gcp')).toBe('Cloud Run functions');
	});
	it('one provider per function in every profile: no second WAF, DDoS, CDN/edge or SSE vendor in the flow', () => {
		const groups: Record<string, string[]> = {
			waf: ['wafc', 'wafm', 'wafresp', 'rlresp', 'ddos7'],
			ddos: ['ddos4', 'ddos7'],
			edge: ['tls', 'rpre', 'rcfg', 'rpost', 'cache', 'snippets', 'argo', 'errors', 'mtresp', 'rhtr', 'compress'],
			sse: ['gateway4', 'dlp4', 'warp4'],
			bots: ['bots', 'precursor'],
		};
		for (const p of ['aws', 'gcp', 'ref'] as const) {
			for (const [g, ids] of Object.entries(groups)) {
				const primary = new Set(
					ids
						.map((id) => VENDORS[vendorKey(id, p)!])
						.filter((v) => v && v.mode !== 'gap')
						.map((v) => pick(v.orgs, p === 'ref' ? 'aws' : p)[0]),
				);
				expect(primary.size, `${p} ${g}: ${[...primary].join(', ')}`).toBeLessThanOrEqual(1);
			}
		}
	});
	it('SIM log templates only use synthetic or private IP literals', () => {
		const ipRe = /\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g;
		for (const v of Object.values(VENDORS)) {
			for (const c of ['aws', 'gcp'] as const) {
				for (const m of pick(v.log, c).matchAll(ipRe)) {
					const ok = m[1] === '10' || (m[1] === '203' && m[2] === '0' && m[3] === '113') || (m[1] === '198' && m[2] === '51' && m[3] === '100');
					expect(ok, `${m[0]} in ${pick(v.name, c)}`).toBe(true);
				}
			}
		}
	});
	it('sprawl math is derived from the mapping, and Cloudflare is one of everything', () => {
		expect(CF_SCORE).toEqual({ vendors: 1, consoles: 1, logPipelines: 1, tlsTerminations: 1, crossings: 0 });
		const aws = sprawlScore('aws');
		const gcp = sprawlScore('gcp');
		expect(crossings()).toEqual(['aicrawl>access', 'access>worker', 'worker>compress']);
		expect(crossings()).not.toContain('wafc>apimit'); // Salt is out-of-band: no inline hop
		expect(aws.crossings).toBe(crossings().length + 1);
		expect(aws.tlsTerminations).toBe(2); // edge (Akamai), ZTNA (Zscaler); the cloud load balancer mapped to Cloud Connector is off the path
		expect(aws.vendors).toBeGreaterThan(gcp.vendors - 1);
		for (const k of Object.keys(CF_SCORE) as Array<keyof typeof CF_SCORE>) {
			expect(aws[k]).toBeGreaterThan(CF_SCORE[k]);
		}
		expect(DISCLAIMER).toMatch(/no affiliation/i);
		expect(DISCLAIMER).toMatch(/not a measurement/i);
	});
	it('responses always run the response row (regression: Browser is REQ[0]) and edge blocks leave via the response phases', () => {
		const html = journeyPage();
		expect(html).toContain("if (ri>0 && to!=='worker')");
		expect(html).toContain('await blockViaResponse(key, to)');
		expect(html).not.toContain('blockBackToBrowser');
		expect(RESP_PATH.indexOf('wafresp')).toBe(RESP_PATH.indexOf('sdd') - 1);
		expect(BOX.wafresp.pid).toBe('http_response_firewall_custom §');
		expect(BOX.wafresp.note).toMatch(/inferred/);
	});
	it('the page embeds the model safely and keeps the legal disclaimer', () => {
		const html = journeyPage();
		expect(html.match(/<\/script>/g)).toHaveLength(2);
		expect(html).toContain('Multi-vendor');
		expect(html).toContain('Cloudflare platform');
		expect(JSON.stringify(clientModel())).toContain('no affiliation');
	});
});

describe('assistants after the Phase 3.6 split', () => {
	it('the storefront shopper takes the free else branch of AI_GW_Demo', () => {
		const md = routeMetadata(SHOPPER);
		expect(md).toEqual({ user: 'shopper', app: 'Store', assistant: 'Shopping Assistant', persona: 'Shopper', tier: 'storefront' });
		const matched = ROUTE_CONFIG.branches.find((b) => b.when === `metadata.user == "${md.user}"`);
		expect(matched).toBeUndefined();
		expect(ROUTE_CONFIG.branches.at(-1)!.steps.map((s) => s.provider)).toEqual(['workers-ai']);
	});
	it('product references become cards only for ids that exist', () => {
		const cat = [{ id: 'p-mug', name: 'Basin SQL Mug' }, { id: 'p-tee', name: 'Bot Management Tee' }];
		expect(extractProducts('Try the mug (p-mug)!\nPRODUCTS: p-mug, p-fake', cat)).toEqual({ text: 'Try the mug!', ids: ['p-mug'] });
		expect(extractProducts('The Bot Management Tee is great.', cat).ids).toEqual(['p-tee']);
		expect(extractProducts('No idea.', cat).ids).toEqual([]);
	});
	it('shopper prompt is grounded on catalog ids; internal prompt has no catalog', () => {
		const prod = [{ id: 'p-mug', sku: 'X', name: 'Basin SQL Mug', category: 'kitchen', price_cents: 1800, stock: 4, description: 'mug' }] as never;
		const hist = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `t${i}` }));
		const sm = buildShopperMessages('gift?', prod, hist);
		expect(sm[0].content).toContain('p-mug | Basin SQL Mug');
		expect(sm).toHaveLength(1 + 6 + 1);
		const im = buildInternalMessages(PERSONAS.sarah, 'hi', []);
		expect(im[0].content).not.toMatch(/catalog/i);
		expect(im[0].content).toContain('security engineer');
	});
});
