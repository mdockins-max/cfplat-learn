import { describe, expect, it } from 'vitest';
import { CFPLAT_APPS, mapAccess, mapGateway, mergeEvents, sinceMinutes, withApps } from '../src/journey/policy';
import { BOXES } from '../src/journey/model';
import { journeyPage } from '../src/journey/ui';

const STORE = '8bd067ad-c614-4ed3-9c1f-083f453919c8';
const WIKI = 'e4509fe6-d016-4fd4-b788-93dc18cccf56';
const M2M = 'fcda2d34-7cf4-48f9-ac18-ef247c579805';
const SECRETS = ['user_email', 'person@example.com', '198.51.100.7', 'ray-abc', 'user-uuid-1'];

const row = (o: Record<string, unknown>) => ({
	app_name: 'x',
	user_email: 'person@example.com',
	user_id: 'user-uuid-1',
	ip_address: '198.51.100.7',
	ray_id: 'ray-abc',
	action: 'login',
	created_at: '2026-11-01T22:28:18Z',
	...o,
});

describe('policy feed · Access audit log mapper', () => {
	it('maps a denied login on a cfplat app to a red Access event and never leaks identity fields', () => {
		const ev = mapAccess([row({ app_uid: STORE, app_domain: 'store.md2labs.com', allowed: false, connection: 'onetimepin' })]);
		expect(ev).toHaveLength(1);
		expect(ev[0]).toMatchObject({ hop: 'access', name: 'access.login.denied', blocked: true, verity: 'DELAYED-ANALYTICS' });
		expect(ev[0].detail.app).toBe('store');
		const s = JSON.stringify(ev);
		for (const x of SECRETS) {
			expect(s).not.toContain(x);
		}
	});
	it('ignores apps outside cfplat and non-login actions', () => {
		expect(mapAccess([row({ app_uid: 'ac28f891-b15f-4caf-9f4a-912064ac4430', allowed: true })])).toHaveLength(0);
		expect(mapAccess([row({ app_uid: STORE, action: 'warp_enrollment', allowed: true })])).toHaveLength(0);
	});
	it('skips service-token successes (already OBSERVED by the Worker) but keeps service-token denials', () => {
		expect(mapAccess([row({ app_uid: M2M, allowed: true, connection: 'nonidentity' })])).toHaveLength(0);
		const d = mapAccess([row({ app_uid: M2M, allowed: false, connection: 'nonidentity' })]);
		expect(d[0].detail.idp).toBe('service token');
	});
	it('draws WARP-only private app logins on the device lane (Tunnel)', () => {
		const ev = mapAccess([row({ app_uid: WIKI, app_domain: 'wiki.private.md2labs.com', allowed: true, connection: 'onetimepin - warp' })]);
		expect(ev[0]).toMatchObject({ hop: 'tunnel', name: 'access.login.allowed', blocked: false });
		expect(ev[0].detail).toMatchObject({ viaWarp: true, private: true });
	});
	it('accepts extra apps registered later', () => {
		const apps = withApps({ 'new-app': 'restaurant' });
		expect(mapAccess([row({ app_uid: 'new-app', allowed: true, connection: 'cloudflare' })], apps)[0].detail.app).toBe('restaurant');
		expect(Object.keys(CFPLAT_APPS)).toHaveLength(11);
		expect(CFPLAT_APPS['0b4f7581-42b8-48dd-b074-ecdac7092f72']).toBe('restaurant');
	});
});

describe('policy feed · Gateway mapper', () => {
	const g = (ruleId: string, action: string, host = 'social.example') => ({ count: 2, dimensions: { datetimeMinute: '2026-11-01T22:50:00Z', action, ruleId, httpHost: host, categoryNames: ['Social Networks'] } });
	it('names our rules and sends the DLP rule to the DLP box', () => {
		const ev = mapGateway([g('a3ac913a-dbab-4a3f-8d01-dce7914c7259', 'block'), g('1f350956-727e-4000-82ae-a9264afc8f39', 'block', 'upload.example')]);
		expect(ev.map((e) => [e.hop, e.detail.rule, e.blocked])).toEqual([
			['gateway-policy', 'cfplat-demo-block-social', true],
			['dlp', 'cfplat-demo-dlp', true],
		]);
	});
	it('keeps org-rule blocks/isolates, drops allows, system rules and rule-less blocks', () => {
		const ev = mapGateway([
			g('', 'block', 'os-update.example'),
			g('', 'allow'),
			g('00000001-8e9a-4429-b3c2-d267d0ce6114', 'allow'),
			g('12345678-aaaa-bbbb-cccc-1234567890ab', 'allow'),
			g('12345678-aaaa-bbbb-cccc-1234567890ab', 'isolate'),
		]);
		expect(ev).toHaveLength(1);
		expect(ev[0].detail.rule).toBe('org rule 12345678');
		expect(ev[0].blocked).toBe(false);
	});
	it('clamps the window and merges newest first', () => {
		expect([sinceMinutes(null), sinceMinutes('0'), sinceMinutes('99'), sinceMinutes('5')]).toEqual([15, 15, 30, 5]);
		const a = mapGateway([g('a3ac913a-dbab-4a3f-8d01-dce7914c7259', 'block')]);
		const b = mapAccess([row({ app_uid: STORE, allowed: false, created_at: '2026-11-01T22:55:00Z' })]);
		expect(mergeEvents(a, b).map((e) => e.hop)).toEqual(['access', 'gateway-policy']);
	});
});

describe('journey board · AI and device lane', () => {
	const ids = BOXES.map((b) => b.id);
	it('has no Vertex box, an Other LLM box, and the ZT column in device-lane order', () => {
		expect(ids).not.toContain('vertex');
		expect(BOXES.find((b) => b.id === 'aiother')).toMatchObject({ label: 'Other LLM', st: 'on', col: 'ext' });
		const zt = BOXES.filter((b) => b.col === 'zt').map((b) => b.id);
		expect(zt).toEqual(['access', 'warp4', 'gateway4', 'dlp4', 'tunnel4', 'emailsec', 'casb']);
	});
	it('client script maps every provider to an LLM box and keeps template-literal rules', () => {
		const html = journeyPage();
		expect(html).toContain("PTS['gateway>aiother']");
		expect(html).toContain("PTS['browser>warp4']");
		// "Vertex AI" remains only as a competitor name in the multi-vendor view, never as a Cloudflare box or edge
		expect(html).not.toContain('"id":"vertex"');
		expect(html).not.toContain('NB.vertex');
		expect(html).not.toContain('>vertex');
		const script = html.slice(html.indexOf('<script>'));
		expect(script).not.toContain('`');
	});
});
