/**
 * Policy feed (DELAYED-ANALYTICS): Access decisions and Gateway policy hits, replayed on the journey board.
 *
 *  - Access denials and logins happen at the edge before any Worker runs, and Gateway acts on the device before traffic
 *    reaches md2labs.com, so no Worker can OBSERVE them. They are read from logs a little later and always labelled
 *    DELAYED-ANALYTICS.
 *  - Access: REST Access audit log (/access/logs/access_requests), cfplat apps only. (GraphQL
 *    accessLoginRequestsAdaptiveGroups returned no rows for cfplat apps on this account, so it is not used.)
 *  - Gateway: GraphQL gatewayL7RequestsAdaptiveGroups for the WARP test identity, only rows decided by a policy.
 *  - Privacy: the mappers below never return e-mail, user ID, IP address, device ID or ray ID. Only app names, our own
 *    hostnames, the IdP type, rule names and destination hostnames of the synthetic test VM leave this module.
 */
import { GATEWAY_RULES } from '../zt/device';

export const ACCESS_LOGS_PATH = (account: string, sinceIso: string, limit = 50) =>
	`/client/v4/accounts/${account}/access/logs/access_requests?direction=desc&limit=${limit}&since=${encodeURIComponent(sinceIso)}`;

export const GATEWAY_POLICY_QUERY =
	'query($a:String!,$s:Time!,$e:String!){ viewer { accounts(filter:{accountTag:$a}) { gatewayL7RequestsAdaptiveGroups(limit:50, filter:{datetime_geq:$s, email:$e}, orderBy:[datetimeMinute_DESC]) { count dimensions { datetimeMinute action ruleId httpHost categoryNames } } } } }';

/** cfplat Access apps (UUID → short name). Anything else in the org's Access log is ignored. */
export const CFPLAT_APPS: Record<string, string> = {
	'8bd067ad-c614-4ed3-9c1f-083f453919c8': 'store',
	'fd18217d-f56c-4cee-ab2f-c5ca2c8717a3': 'bank',
	'efee63fe-6e57-410f-bbcf-17698eb11a43': 'portal',
	'97d554d4-1e56-4999-bbd5-d71f40f45f50': 'studio',
	'f1939511-e66c-45b9-b720-5a4e9af725ce': 'journey',
	'4f7975a6-05ef-4374-866b-b3e5a924ff06': 'zt lab',
	'454c9f05-24eb-405f-a68c-ac04885a8034': 'zt device (posture)',
	'35121ab6-6885-436f-9c7e-ef942701915b': 'api',
	'fcda2d34-7cf4-48f9-ac18-ef247c579805': 'api m2m',
	'e4509fe6-d016-4fd4-b788-93dc18cccf56': 'private wiki (WARP only)',
	'0b4f7581-42b8-48dd-b074-ecdac7092f72': 'restaurant',
};
/** Apps that are only reachable through WARP + Tunnel: their logins are drawn on the device lane. */
export const DEVICE_LANE_APPS = new Set(['e4509fe6-d016-4fd4-b788-93dc18cccf56']);

/** Register an app created after this file was written (e.g. the restaurant) without editing the map by hand. */
export function withApps(extra: Record<string, string> | undefined): Record<string, string> {
	return { ...CFPLAT_APPS, ...(extra || {}) };
}

export interface PolicyEvent {
	key: string;
	ts: string;
	hop: 'access' | 'tunnel' | 'gateway-policy' | 'dlp';
	name: string;
	blocked: boolean;
	detail: Record<string, string | number | boolean>;
	verity: 'DELAYED-ANALYTICS';
}

export interface AccessLogRow {
	app_uid?: string;
	app_domain?: string;
	action?: string;
	allowed?: boolean;
	connection?: string;
	created_at?: string;
	[k: string]: unknown;
}

const clip = (v: unknown, n: number) => String(v ?? '').slice(0, n);
const safeHost = (h: unknown) => clip(h, 80).replace(/[^a-z0-9.\-:/_]/gi, '');

/**
 * Access audit rows → board events. Service-token (non-identity) successes are skipped because the Worker already
 * OBSERVES those requests in real time; denials of any kind are kept.
 */
export function mapAccess(rows: AccessLogRow[] | null | undefined, apps: Record<string, string> = CFPLAT_APPS): PolicyEvent[] {
	const out: PolicyEvent[] = [];
	for (const r of rows || []) {
		const uid = String(r.app_uid || '');
		const app = apps[uid];
		if (!app || r.action !== 'login' || !r.created_at) {
			continue;
		}
		const conn = clip(r.connection, 40);
		const allowed = r.allowed === true;
		if (allowed && conn === 'nonidentity') {
			continue;
		}
		const viaWarp = /warp/i.test(conn);
		const device = DEVICE_LANE_APPS.has(uid);
		out.push({
			key: `a|${r.created_at}|${uid.slice(0, 8)}|${allowed ? 1 : 0}|${conn}`,
			ts: String(r.created_at),
			hop: device ? 'tunnel' : 'access',
			name: allowed ? 'access.login.allowed' : 'access.login.denied',
			blocked: !allowed,
			detail: {
				app,
				domain: safeHost(r.app_domain),
				idp: conn === 'nonidentity' ? 'service token' : conn || 'unknown',
				viaWarp,
				reason: allowed ? 'policy allow' : 'Access deny · ' + app,
				...(device ? { private: true } : {}),
			},
			verity: 'DELAYED-ANALYTICS',
		});
	}
	return out;
}

export interface GatewayPolicyRow {
	count: number;
	dimensions: { datetimeMinute: string; action: string; ruleId: string; httpHost?: string; categoryNames?: string[] };
}

/** Cloudflare-managed system rules use IDs in this range; they are not customer policies. */
const isSystemRule = (id: string) => /^0{6,7}1-/.test(id);
const DLP_RULE = GATEWAY_RULES.find((r) => r.name === 'cfplat-demo-dlp')!.id;

/**
 * Gateway rows → board events. Kept: any hit on a cfplat-demo-* rule, and block/isolate decisions by other
 * (org) rules. Dropped: allows with no policy, system rules, and blocks with no rule ID (account-level settings
 * that fire constantly on background OS traffic and would drown the board).
 */
export function mapGateway(rows: GatewayPolicyRow[] | null | undefined): PolicyEvent[] {
	const ours = new Map<string, string>(GATEWAY_RULES.map((r) => [r.id, r.name]));
	const out: PolicyEvent[] = [];
	for (const r of rows || []) {
		const d = r.dimensions || ({} as GatewayPolicyRow['dimensions']);
		const id = String(d.ruleId || '');
		const action = clip(d.action, 16).toLowerCase();
		const mine = ours.get(id);
		if (!mine && (!id || isSystemRule(id) || (action !== 'block' && action !== 'isolate'))) {
			continue;
		}
		const dlp = id === DLP_RULE;
		const blocked = action === 'block';
		out.push({
			key: `g|${d.datetimeMinute}|${id.slice(0, 8)}|${action}|${safeHost(d.httpHost)}`,
			ts: String(d.datetimeMinute),
			hop: dlp ? 'dlp' : 'gateway-policy',
			name: dlp ? `gateway.dlp.${action}` : `gateway.http.${action}`,
			blocked,
			detail: {
				rule: mine || `org rule ${id.slice(0, 8)}`,
				action,
				host: safeHost(d.httpHost) || '?',
				category: (d.categoryNames || []).slice(0, 2).join(', ').slice(0, 60),
				count: Number(r.count) || 1,
			},
			verity: 'DELAYED-ANALYTICS',
		});
	}
	return out;
}

/** `since` in minutes from the query string: default 15, clamped to 1–30. */
export function sinceMinutes(raw: string | null): number {
	const n = Math.floor(Number(raw));
	if (!Number.isFinite(n) || n <= 0) {
		return 15;
	}
	return Math.min(30, Math.max(1, n));
}

/** Newest first, capped. */
export function mergeEvents(a: PolicyEvent[], b: PolicyEvent[], cap = 40): PolicyEvent[] {
	return [...a, ...b].sort((x, y) => (x.ts < y.ts ? 1 : x.ts > y.ts ? -1 : 0)).slice(0, cap);
}
