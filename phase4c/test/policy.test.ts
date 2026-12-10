import { describe, expect, it } from 'vitest';
import { CLI_COMMANDS, CLOUDFLARED_IMAGE, M2M_VHOST, PRIVATE_HOST, findCommand, readyFrom, routeVhost, safeRay, sanitizeOutput } from '../src/policy';
import { privateWikiPage } from '../src/wiki';

describe('CLI allow-list', () => {
	it('only exact allow-listed names resolve; no user text reaches argv', () => {
		expect(findCommand('whoami')?.name).toBe('whoami');
		for (const bad of ['whoami; rm -rf /', 'WHOAMI', '', ' whoami', 'cat /etc/passwd', '../x', 42, null, 'constructor', '__proto__']) {
			expect(findCommand(bad)).toBeNull();
		}
		for (const c of CLI_COMMANDS) {
			expect(c.argv[0]).toMatch(/^(node|uname)$/);
			expect(c.argv.join(' ')).not.toMatch(/sh -c|bash/);
		}
	});
	it('scripts only ever talk to the Worker-handled vhost (or prove egress is blocked)', () => {
		const net = CLI_COMMANDS.filter((c) => c.argv.join(' ').includes('fetch('));
		for (const c of net) {
			const urls = c.argv.join(' ').match(/https?:\/\/[a-z0-9.-]+/g) || [];
			expect(urls.every((u) => u === 'http://' + M2M_VHOST || (c.name === 'egress-test' && u === 'https://example.com'))).toBe(true);
		}
	});
	it('the container never sees a credential: none of the argv carries one', () => {
		expect(JSON.stringify(CLI_COMMANDS)).not.toMatch(/CF-Access-Client|client_secret|Bearer /i);
	});
});

describe('outbound vhost routing', () => {
	it('forwards only GET to allow-listed paths on the vhost', () => {
		expect(routeVhost('GET', 'http://m2m.cfplat/whoami')).toEqual({ ok: true, path: '/whoami' });
		expect(routeVhost('GET', 'http://m2m.cfplat/inventory')).toEqual({ ok: true, path: '/inventory' });
		expect(routeVhost('POST', 'http://m2m.cfplat/whoami')).toMatchObject({ ok: false, status: 405 });
		expect(routeVhost('GET', 'http://m2m.cfplat/whoami?x=1')).toMatchObject({ ok: false, status: 404 });
		expect(routeVhost('GET', 'http://m2m.cfplat/../m2m/admin')).toMatchObject({ ok: false });
		expect(routeVhost('GET', 'http://evil.example/whoami')).toMatchObject({ ok: false, status: 403 });
		expect(routeVhost('GET', 'not a url')).toMatchObject({ ok: false, status: 400 });
	});
});

describe('output hygiene', () => {
	it('redacts credential-looking strings and caps size', () => {
		const s = sanitizeOutput('CF-Access-Client-Secret: abc123\ntoken eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlX19fX18\n' + 'x'.repeat(9000));
		expect(s).toContain('CF-Access-Client-Secret: [redacted]');
		expect(s).toContain('[jwt redacted]');
		expect(s).not.toContain('abc123');
		expect(s.length).toBeLessThanOrEqual(4096);
	});
});

describe('tunnel', () => {
	it('ready only with HTTP 200 and at least one edge connection', () => {
		expect(readyFrom(200, '{"status":200,"readyConnections":4,"connectorId":"x"}')).toEqual({ ready: true, connections: 4 });
		expect(readyFrom(503, '{"status":503,"readyConnections":0}')).toEqual({ ready: false, connections: 0 });
		expect(readyFrom(200, 'garbage')).toEqual({ ready: false, connections: 0 });
	});
	it('pins the cloudflared image and keeps the private host off-public', () => {
		expect(CLOUDFLARED_IMAGE).toMatch(/^docker\.io\/cloudflare\/cloudflared:\d{4}\.\d+\.\d+$/);
		expect(PRIVATE_HOST).toBe('wiki.private.md2labs.com');
		const html = privateWikiPage('<x>', 'now');
		expect(html).toContain('&lt;x&gt;');
		expect(html).not.toContain('<script');
	});
});

describe('journey ray correlation', () => {
	it('only well-formed Ray IDs are passed to the broker', () => {
		expect(safeRay('a53dda592a07936f-SEA')).toBe('a53dda592a07936f-SEA');
		expect(safeRay('a53dda592a07936f')).toBe('a53dda592a07936f');
		for (const bad of ['', 'x', 'a53dda592a07936f-SEA; rm', 'A53DDA592A07936F', 42, null, undefined, 'a53dda592a07936f-seattle']) {
			expect(safeRay(bad)).toBeUndefined();
		}
	});
});
