import { describe, expect, it } from 'vitest';
import { clientHint, isServiceTokenPrincipal, classifyM2m, jwtView, ztLabPage, M2M_CASES, M2M_APP } from '../src/zt/lab';
import api from '../src/api';
import zt from '../src/zt';

const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
const b64u = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const fakeJwt = (claims: Record<string, unknown>) => `${b64u({ alg: 'RS256', kid: 'kid-123', typ: 'JWT' })}.${b64u(claims)}.c2lnbmF0dXJl`;

describe('Phase 4A helpers', () => {
	it('never shows a full service-token Client ID', () => {
		expect(clientHint('a1b2c3d4e5f6.access')).toBe('a1b2c3….access');
		expect(clientHint('')).toBe('—');
		expect(clientHint('a1b2c3d4e5f6.access')).not.toContain('d4e5f6');
	});
	it('accepts only service-token principals for the m2m audience', () => {
		expect(isServiceTokenPrincipal({ common_name: 'x.access', aud: [M2M_APP.aud] }, M2M_APP.aud)).toBe(true);
		expect(isServiceTokenPrincipal({ common_name: 'x.access', email: 'a@cloudflare.com', aud: [M2M_APP.aud] }, M2M_APP.aud)).toBe(false);
		expect(isServiceTokenPrincipal({ common_name: 'x.access', aud: ['other-app'] }, M2M_APP.aud)).toBe(false);
		expect(isServiceTokenPrincipal({ email: 'a@cloudflare.com', aud: M2M_APP.aud }, M2M_APP.aud)).toBe(false);
		expect(isServiceTokenPrincipal(undefined, M2M_APP.aud)).toBe(false);
	});
	it('classifies edge vs Worker decisions', () => {
		expect(classifyM2m(200, false)).toEqual({ outcome: 'allowed' });
		expect(classifyM2m(401, false)).toEqual({ outcome: 'denied', deniedBy: 'access-edge' });
		expect(classifyM2m(302, false)).toEqual({ outcome: 'denied', deniedBy: 'access-edge' });
		expect(classifyM2m(401, true)).toEqual({ outcome: 'denied', deniedBy: 'worker-jwt-check' });
		expect(classifyM2m(500, false)).toEqual({ outcome: 'error' });
		expect(M2M_CASES.map((c) => c.expected)).toEqual(['denied', 'allowed', 'denied']);
	});
	it('JWT view keeps a safe subset and never the signature', () => {
		const v = jwtView(fakeJwt({ email: 'a@cloudflare.com', aud: ['x'], identity_nonce: 'secret-nonce', custom: { a: 1 }, iat: 1, exp: 2 }))!;
		expect(v.header).toEqual({ alg: 'RS256', kid: 'kid-123', typ: 'JWT' });
		expect(v.claims.email).toBe('a@cloudflare.com');
		expect(JSON.stringify(v)).not.toContain('secret-nonce');
		expect(JSON.stringify(v)).not.toContain('c2lnbmF0dXJl');
		expect(jwtView('nope')).toBeNull();
	});
	it('lab page renders, shows only a short kid, and its client script obeys the template rules', () => {
		const html = ztLabPage({ email: 'a@cloudflare.com', view: jwtView(fakeJwt({ email: 'a@cloudflare.com', aud: ['aud-zt'], iss: 'https://your-team.cloudflareaccess.com' })), appAud: 'aud-zt', m2mConfigured: false });
		expect(html).toContain('You, as Access sees you.');
		expect(html).toContain('token not configured yet');
		expect(html).toContain('✓ matched');
		const script = html.slice(html.indexOf('<script>'), html.lastIndexOf('</script>'));
		expect(script).not.toMatch(/`|\$\{|\\/);
	});
});

describe('deny by default (no Access token)', () => {
	it('cfplat-api /m2m refuses with 401 and says the Worker decided', async () => {
		const env = { TEAM_DOMAIN: 'your-team.cloudflareaccess.com', ACCESS_AUD: 'host-aud', M2M_AUD: M2M_APP.aud, SERVICE_NAME: 'cfplat-api', EXPERIENCE: 'api', DB: {} as D1Database };
		const r = await api.fetch(new Request('https://api.md2labs.com/m2m/whoami'), env, ctx);
		expect(r.status).toBe(401);
		expect(r.headers.get('cfplat-denied-by')).toBe('worker');
		expect(await r.json()).toEqual({ error: 'unauthorized', reason: 'missing_token' });
	});
	it('cfplat-api never treats a forged header as proof', async () => {
		const env = { TEAM_DOMAIN: 'your-team.cloudflareaccess.com', ACCESS_AUD: 'host-aud', M2M_AUD: M2M_APP.aud, SERVICE_NAME: 'cfplat-api', EXPERIENCE: 'api', DB: {} as D1Database };
		const forged = fakeJwt({ common_name: 'x.access', aud: [M2M_APP.aud], iss: 'https://evil.example', exp: 9999999999 });
		const r = await api.fetch(new Request('https://api.md2labs.com/m2m/whoami', { headers: { 'Cf-Access-Jwt-Assertion': forged } }), env, ctx);
		expect(r.status).toBe(401);
		expect(((await r.json()) as { reason: string }).reason).toBe('issuer_mismatch');
	});
	it('cfplat-zt refuses pages and APIs without a token', async () => {
		const env = { TEAM_DOMAIN: 'your-team.cloudflareaccess.com', ACCESS_AUD: 'zt-aud', SERVICE_NAME: 'cfplat-zt', M2M_URL: 'https://api.md2labs.com/m2m/whoami' };
		const page = await zt.fetch(new Request('https://zt.md2labs.com/'), env, ctx);
		expect(page.status).toBe(403);
		const apiCall = await zt.fetch(new Request('https://zt.md2labs.com/api/m2m/run', { method: 'POST' }), env, ctx);
		expect(apiCall.status).toBe(403);
		expect(await apiCall.json()).toEqual({ error: 'forbidden', reason: 'missing_token' });
	});
});
