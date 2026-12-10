import { describe, expect, it } from 'vitest';
import { brokerCall, BROKER_PATHS } from '../src/zt/broker';
import { cliPage, cmdShapeOk, PRIVATE_HOST } from '../src/zt/cli';
import { BOX, REQ_PATH } from '../src/journey/model';
import zt from '../src/zt';

const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
const env = { M2M_URL: 'https://api.md2labs.com/m2m/whoami', CFPLAT_M2M_CLIENT_ID: 'id123.access', CFPLAT_M2M_CLIENT_SECRET: 's3cret-value' };

describe('Phase 4C credential broker', () => {
	it('only brokers the two read-only paths, to the m2m app, with the token attached by the broker', async () => {
		const seen: Array<{ url: string; h: Headers; method?: string }> = [];
		const fake = (async (url: string, init: RequestInit) => {
			seen.push({ url, h: new Headers(init.headers), method: init.method });
			return new Response('{"ok":true}', { status: 200 });
		}) as unknown as typeof fetch;
		expect(BROKER_PATHS).toEqual(['/whoami', '/inventory']);
		const r = await brokerCall(env, '/whoami', fake);
		expect(r).toEqual({ status: 200, body: '{"ok":true}' });
		expect(seen[0].url).toBe('https://api.md2labs.com/m2m/whoami');
		expect(seen[0].method).toBe('GET');
		expect(seen[0].h.get('CF-Access-Client-Id')).toBe('id123.access');
		for (const bad of ['/admin', '/whoami?x=1', '../', '/inventory/../admin', '']) {
			expect((await brokerCall(env, bad, fake)).status).toBe(404);
		}
		expect(seen.length).toBe(1);
	});
	it('never returns the secret and fails closed when unconfigured', async () => {
		const echo = (async (_u: string, init: RequestInit) => new Response(JSON.stringify(Object.fromEntries(new Headers(init.headers))))) as unknown as typeof fetch;
		const r = await brokerCall({ M2M_URL: env.M2M_URL }, '/whoami', echo);
		expect(r).toEqual({ status: 503, body: '{"error":"token_not_configured"}' });
	});
});

describe('Phase 4C /cli', () => {
	it('command shape check rejects anything but short lowercase names', () => {
		expect(cmdShapeOk('whoami')).toBe(true);
		for (const bad of ['whoami;id', 'A', '', 'x'.repeat(21), 1, null, { cmd: 'x' }]) {
			expect(cmdShapeOk(bad)).toBe(false);
		}
	});
	it('page has buttons only (no free-text input) and its client script obeys the template rules', () => {
		const html = cliPage([{ name: 'whoami', desc: 'd', shows: 's' }]);
		expect(html).toContain('data-cmd="whoami"');
		expect(html).not.toMatch(/<input|<textarea/);
		expect(html).toContain(PRIVATE_HOST);
		const script = html.slice(html.indexOf('<script>'), html.lastIndexOf('</script>'));
		expect(script).not.toMatch(/`|\$\{|\\/);
		expect(cliPage(null)).toContain('not reachable');
	});
	it('zt refuses /cli and the CLI/tunnel APIs without an Access token', async () => {
		const zenv = { TEAM_DOMAIN: 'your-team.cloudflareaccess.com', ACCESS_AUD: 'zt-aud', SERVICE_NAME: 'cfplat-zt', M2M_URL: env.M2M_URL };
		for (const [m, u] of [['GET', '/cli'], ['POST', '/api/cli/run'], ['POST', '/api/tunnel/start'], ['GET', '/api/tunnel/status']]) {
			const r = await zt.fetch(new Request('https://zt.md2labs.com' + u, { method: m }), zenv, ctx);
			expect(r.status).toBe(403);
		}
	});
	it('journey: Containers + Tunnel are live, tunnel stays off the request path', () => {
		expect(BOX.containers.st).toBe('on');
		expect(BOX.containers.ph4).toBeFalsy();
		expect(BOX.tunnel4.st).toBe('on');
		expect(REQ_PATH).not.toContain('tunnel4');
		expect(BOX.tunnel4.note).toMatch(/not OBSERVED/);
	});
});
