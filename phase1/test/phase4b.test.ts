import { describe, expect, it } from 'vitest';
import { DEVICE_APP, DLP_PROFILE, GATEWAY_QUERY, GATEWAY_RULES, deviceClaims, deviceIdentityOk, devicePage, inspectUpload, isDevicePath, summarizeGateway } from '../src/zt/device';
import { ztLabPage, M2M_APP } from '../src/zt/lab';
import { BOX, REQ_PATH, RESP_PATH } from '../src/journey/model';
import { journeyPage } from '../src/journey/ui';
import zt from '../src/zt';

const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
const ztEnv = { TEAM_DOMAIN: 'your-team.cloudflareaccess.com', ACCESS_AUD: 'zt-aud', DEVICE_AUD: DEVICE_APP.aud, SERVICE_NAME: 'cfplat-zt', M2M_URL: 'https://api.md2labs.com/m2m/whoami' };
const scriptOf = (html: string) => html.slice(html.indexOf('<script>'), html.lastIndexOf('</script>'));

describe('Phase 4B device helpers', () => {
	it('scopes /device paths exactly', () => {
		expect(isDevicePath('/device')).toBe(true);
		expect(isDevicePath('/device/upload')).toBe(true);
		expect(isDevicePath('/devices')).toBe(false);
		expect(isDevicePath('/')).toBe(false);
	});
	it('allows only employees or the WARP test identity on /device', () => {
		expect(deviceIdentityOk('a@cloudflare.com')).toBe(true);
		expect(deviceIdentityOk('you@example.com')).toBe(true);
		expect(deviceIdentityOk('someone@gmail.com')).toBe(false);
		expect(deviceIdentityOk('a@cloudflare.com.evil.io')).toBe(false);
	});
	it('inspects uploads without returning the body', () => {
		const r = inspectUpload('notes CFPLT-DEMO-SECRET-AB12CD34 more');
		expect(r).toEqual({ bytes: 37, marker: true, tooLarge: false });
		expect(inspectUpload('CFPLT-DEMO-SECRET-ab12').marker).toBe(false);
		expect(inspectUpload('x'.repeat(16 * 1024 + 1)).tooLarge).toBe(true);
		expect(JSON.stringify(r)).not.toContain('CFPLT');
	});
	it('Gateway lane keeps only our rules, labels DELAYED, and carries no user or URL data', () => {
		const ev = summarizeGateway([
			{ count: 2, dimensions: { datetimeMinute: '2026-11-01T21:05:00Z', action: 'block', ruleId: GATEWAY_RULES[1].id, httpHost: 'www.reddit.com', categoryNames: ['Social Networks'] } },
			{ count: 9, dimensions: { datetimeMinute: '2026-11-01T21:06:00Z', action: 'isolate', ruleId: 'someone-elses-rule', httpHost: 'x.com' } },
		]);
		expect(ev).toEqual([{ ts: '2026-11-01T21:05:00Z', rule: 'cfplat-demo-block-social', action: 'block', host: 'www.reddit.com', category: 'Social Networks', count: 2, verity: 'DELAYED-ANALYTICS' }]);
		expect(summarizeGateway(null)).toEqual([]);
		expect(GATEWAY_QUERY).toContain('gatewayL7RequestsAdaptiveGroups');
		expect(GATEWAY_QUERY).toContain('ruleId_in');
		expect(GATEWAY_QUERY).not.toMatch(/\b(url|email|deviceId|userId|sourceInternalIp)\b/);
	});
	it('device claims never show a full device id', () => {
		const rows = Object.fromEntries(deviceClaims({ email: 'a@cloudflare.com', aud: [DEVICE_APP.aud], device_id: 'c1744f8b-faa1-48a4-9e5c-02ac921467fa' }));
		expect(rows.device_id).toBe('c1744f8b…');
		expect(JSON.stringify(rows)).not.toContain('02ac921467fa');
	});
	it('device page renders rules + DLP test and its client script obeys the template rules', () => {
		const html = devicePage({ email: 'a@cloudflare.com', claims: { aud: [DEVICE_APP.aud] }, audOk: true });
		for (const r of GATEWAY_RULES) {
			expect(html).toContain(r.name);
		}
		expect(html).toContain(DLP_PROFILE.name);
		expect(html).toContain('synthetic');
		expect(scriptOf(html)).not.toMatch(/`|\$\{|\\/);
		expect(scriptOf(html)).toContain("'cfplat-origin'");
	});
	it('lab home links to /device and carries the VM steps (bridged, manual cert)', () => {
		const html = ztLabPage({ email: 'a@cloudflare.com', view: null, appAud: 'zt-aud', m2mConfigured: true });
		expect(html).toContain('href="/device"');
		expect(html).toContain('Bridged');
		expect(html).toContain('Trusted Root Certification Authorities');
		expect(html).toContain(M2M_APP.name);
		expect(scriptOf(html)).not.toMatch(/`|\$\{|\\/);
	});
});

describe('Phase 4B deny by default', () => {
	it('/device and /device/upload refuse requests without a token', async () => {
		const page = await zt.fetch(new Request('https://zt.md2labs.com/device'), ztEnv, ctx);
		expect(page.status).toBe(403);
		const up = await zt.fetch(new Request('https://zt.md2labs.com/device/upload', { method: 'POST', body: 'x' }), ztEnv, ctx);
		expect(up.status).toBe(403);
		expect(up.headers.get('cfplat-origin')).toBeNull();
	});
});

describe('Phase 4B journey', () => {
	it('device-side boxes are live config, off the request/response paths (Gateway never OBSERVED here)', () => {
		for (const id of ['gateway4', 'dlp4', 'warp4']) {
			expect(BOX[id].st).toBe('on');
			expect(BOX[id].cfg).toBe(true);
			expect(BOX[id].ph4).toBeFalsy();
			expect(REQ_PATH).not.toContain(id);
			expect(RESP_PATH).not.toContain(id);
		}
		expect(BOX.gateway4.note).toMatch(/DELAYED/);
		expect(BOX.tunnel4.ph4).toBeFalsy();
	});
	it('delayed analytics panel shows the Gateway lane', () => {
		const html = journeyPage();
		expect(html).toContain('Gateway · device path (cfplat-demo-* rules, 24h)');
	});
});
