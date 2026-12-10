/**
 * Demo Blog + Reference on portal.md2labs.com: content rules (escaping, safe links, docs URLs, no sensitive values)
 * and end-to-end requests through the real cfplat-app Worker with the REAL Access JWT verifier (local RSA key).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import app from '../src/index';
import { POSTS, postBySlug } from '../src/portal/blog';
import { BOARD_VIEWS, PREP, REFERENCE } from '../src/portal/reference';
import { PRESETS, presetHtml } from '../src/studio/presets';
import { journeyPage } from '../src/journey/ui';
import { blogIndexPage, blogPostPage, inline, referencePage } from '../src/portal/pages';
import { layout } from '../src/store/html';

const TEAM = 'your-team.cloudflareaccess.com';
const AUD = 'portal-aud-test';
const b64u = (b: ArrayBuffer | string) => Buffer.from(typeof b === 'string' ? b : new Uint8Array(b)).toString('base64url');
const realFetch = globalThis.fetch;
let keys: CryptoKeyPair;
async function jwtFor(email: string): Promise<string> {
	const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'test-kid', typ: 'JWT' }));
	const now = Math.floor(Date.now() / 1000);
	const p = b64u(JSON.stringify({ iss: `https://${TEAM}`, aud: [AUD], sub: email, email, iat: now, exp: now + 600 }));
	const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(`${h}.${p}`));
	return `${h}.${p}.${b64u(sig)}`;
}
beforeAll(async () => {
	keys = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
	const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'test-kid', alg: 'RS256' };
	vi.stubGlobal('fetch', async (u: RequestInfo | URL, init?: RequestInit) => (String(u) === `https://${TEAM}/cdn-cgi/access/certs` ? new Response(JSON.stringify({ keys: [jwk] })) : realFetch(u, init)));
});
afterAll(() => vi.unstubAllGlobals());

const env = { TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, SERVICE_NAME: 'cfplat-app' } as never;
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
async function get(path: string, email?: string): Promise<Response> {
	const headers: Record<string, string> = {};
	if (email) {
		headers['cf-access-jwt-assertion'] = await jwtFor(email);
	}
	return app.fetch(new Request(`https://portal.md2labs.com${path}`, { headers }) as never, env, ctx);
}

/** Start links may only point at our demo hosts, the App Launcher, Cloudflare OS or the dashboard deep-link form. */
const START = /^https:\/\/(([a-z]+\.md2labs\.com)|your-team\.cloudflareaccess\.com|demo-cloudflareos\.your-subdomain\.workers\.dev|dash\.cloudflare\.com\/\?to=\/:account\/)(\/|$|[a-z?])/;

describe('Demo Blog + Reference: content', () => {
	it('inline markup escapes HTML and only links https:// or site-relative targets', () => {
		expect(inline('<script>x</script> **b** `c`')).toBe('&lt;script&gt;x&lt;/script&gt; <b>b</b> <code>c</code>');
		expect(inline('[ok](https://developers.cloudflare.com/)')).toBe('<a href="https://developers.cloudflare.com/" target="_blank" rel="noopener">ok</a>');
		expect(inline('[ok](/reference)')).toBe('<a href="/reference">ok</a>');
		expect(inline('[bad](javascript:alert(1))')).not.toContain('<a');
		expect(inline('[bad](http://x.test)')).not.toContain('<a');
		expect(inline('[x](https://a.test/" onmouseover="y)')).not.toMatch(/<a [^>]*onmouseover/);
	});
	it('two posts, newest first, written by the agent and crediting Mike', () => {
		expect(POSTS.map((p) => p.date)).toEqual(['2026-11-02', '2026-11-01']);
		for (const p of POSTS) {
			const text = JSON.stringify(p);
			expect(text).toContain("I'm Mike's agent");
			expect(text).not.toMatch(/[a-z0-9._-]+@[a-z0-9-]+\.[a-z]|CFPLT-DEMO-SECRET|[0-9a-f]{32}/i); // no e-mail addresses, marker or IDs
			expect(postBySlug(p.slug)).toBe(p);
		}
	});
	it('every reference product links to Developer Docs and a demo hostname we own', () => {
		const names = REFERENCE.flatMap((g) => g.items.map((i) => i.name));
		expect(new Set(names).size).toBe(names.length);
		expect(names.length).toBeGreaterThanOrEqual(40);
		for (const g of REFERENCE) {
			for (const i of g.items) {
				expect(i.docs, i.name).toMatch(/^https:\/\/developers\.cloudflare\.com\/[a-z0-9/-]+\/$/);
				expect(i.start.href, i.name).toMatch(START);
				expect(i.steps.length, i.name).toBeGreaterThanOrEqual(1);
				expect(i.steps.length, i.name).toBeLessThanOrEqual(3);
				expect(i.why.length, i.name).toBeGreaterThan(10);
				if (i.watch) {
					expect(i.watch, i.name).toMatch(/^https:\/\/journey\.md2labs\.com/);
				}
				// links inside steps stay on our own hosts
				for (const m of i.steps.join(' ').matchAll(/\]\((https:\/\/[^)]+)\)/g)) {
					expect(m[1], i.name).toMatch(/^https:\/\/[a-z]+\.md2labs\.com(\/|$)/);
				}
			}
		}
		for (const must of ['Workers', 'Access', 'D1', 'Durable Objects', 'Workers AI', 'AI Gateway', 'Vectorize', 'AI Search', 'Sandboxes', 'Dynamic Workers', 'Browser Run', 'Artifacts', 'Basin', 'K2', 'Agents SDK', 'Hyperdrive', 'Containers', 'Gateway', 'DLP', 'Cloudflare Tunnel', 'MCP server portals']) {
			expect(names).toContain(must);
		}
	});
	it('pages render without script tags and the utility bar links both pages', () => {
		for (const html of [blogIndexPage(), referencePage(), ...POSTS.map(blogPostPage)]) {
			expect(html).not.toContain('<script');
		}
		const shell = layout({ title: 't', section: 'Studio' }, '');
		expect(shell).toContain('href="https://portal.md2labs.com/blog" class="demo">Demo Blog</a>');
		expect(shell).toContain('href="https://portal.md2labs.com/reference" class="demo">Reference</a>');
		expect(layout({ title: 't', section: 'Demo Blog' }, '')).toContain('class="demo on">Demo Blog');
	});
});

describe('Demo Blog + Reference: through the portal Worker', () => {
	it('employees get the blog, each post and the reference; unknown slugs 404', async () => {
		const idx = await get('/blog', 'se@cloudflare.com');
		expect(idx.status).toBe(200);
		const body = await idx.text();
		for (const p of POSTS) {
			expect(body).toContain(`/blog/${p.slug}`);
			const r = await get(`/blog/${p.slug}`, 'se@cloudflare.com');
			expect(r.status).toBe(200);
			expect(await r.text()).toContain('written by Mike');
		}
		const ref = await get('/reference', 'se@cloudflare.com');
		expect(ref.status).toBe(200);
		expect(await ref.text()).toContain('https://developers.cloudflare.com/ai-search/');
		expect((await get('/blog/nope', 'se@cloudflare.com')).status).toBe(404);
		const home = await (await get('/', 'se@cloudflare.com')).text();
		expect(home).not.toMatch(/PHASE [456]/);
		expect(home).toContain('href="/reference"');
	});
	it('no Access token → refused; non-employee → refused (portal stays employee-only)', async () => {
		expect((await get('/blog')).status).toBeGreaterThanOrEqual(400);
		const r = await get('/reference', 'someone@example.com');
		expect(r.status).toBe(403);
		expect(await r.text()).not.toContain('Developer Docs');
	});
});

describe('Reference cheat sheet: start links', () => {
	const all = REFERENCE.flatMap((g) => g.items);
	it('renders a Start demo button, steps and why for every card, plus prep and board views', () => {
		const html = referencePage();
		expect(html.match(/class="start"/g)?.length).toBe(all.length);
		expect(html).toContain('Before you start');
		for (const v of BOARD_VIEWS) {
			expect(html).toContain(`href="${v.href}"`);
		}
		expect(PREP.length).toBeGreaterThanOrEqual(3);
		expect(html).toContain('href="https://studio.md2labs.com/agent?demo=linux"');
		expect(html).toContain('href="https://zt.md2labs.com/#m2m"');
		expect(html).not.toMatch(/[0-9a-f]{32}/); // no account IDs on the page
	});
	it('every Studio ?demo= start link names a real preset for that page', () => {
		const links = [...referencePage().matchAll(/https:\/\/studio\.md2labs\.com(\/[a-z]+)\?demo=([a-z]+)/g)];
		expect(links.length).toBeGreaterThanOrEqual(8);
		for (const [, path, key] of links) {
			expect(PRESETS[path]?.[key], `${path}?demo=${key}`).toBeDefined();
		}
	});
	it('studio presets: unknown keys and wrong pages render nothing; values are escaped; nothing auto-runs', () => {
		expect(presetHtml('/playground', null)).toBe('');
		expect(presetHtml('/playground', 'nope')).toBe('');
		expect(presetHtml('/rag', 'stream')).toBe('');
		expect(presetHtml('/agent', '__proto__')).toBe('');
		const h = presetHtml('/agent', 'code');
		expect(h).toContain('data-radio="sbenv=isolate"');
		expect(h).toContain('&quot;Run the same code');
		const script = h.slice(h.indexOf('<script>'), h.lastIndexOf('</script>'));
		expect(script).not.toMatch(/`|\$\{|\\/);
		expect(script).not.toMatch(/\.click\(|\.submit\(|requestSubmit|fetch\(/);
		for (const [path, keys] of Object.entries(PRESETS)) {
			for (const key of Object.keys(keys)) {
				expect(presetHtml(path, key), `${path} ${key}`).toContain('id="st-demo"');
			}
		}
	});
	it('journey board reads ?view= and ?phases=1 from an allow-list only', () => {
		const html = journeyPage();
		expect(html).toContain("if (v==='aws'||v==='gcp'||v==='ref'){ setArch('vs'); setCloud(v); }");
		expect(html).toContain("if (q.get('phases')==='1') togglePhaseIds();");
	});
});
