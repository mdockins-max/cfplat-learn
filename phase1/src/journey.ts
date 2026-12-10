/** cfplat-journey — live request journey (Phase 3). OBSERVED events only unless labeled otherwise. */
import { extractAccessJwt, verifyAccessJwt } from './access';
import { layout } from './store/html';
import { journeyPage } from './journey/ui';
import { JourneyRoom } from './journey/do';
import type { Env as AppEnv } from './workflows';
import { GATEWAY_QUERY, GATEWAY_RULES, INSPECT_QUERY, summarizeGateway, summarizeInspected, type GatewayRow } from './zt/device';
import { TEST_IDENTITY } from './zt/lab';
import { makeEmitter } from './journey/emit';
import { LAKE_MEMO_MS, LAKE_QUERIES, isNoTableYet, runSql, sinceIso, type LakeStream } from './journey/lake';
import { lakePage } from './journey/lake-page';
import { ACCESS_LOGS_PATH, GATEWAY_POLICY_QUERY, mapAccess, mapGateway, mergeEvents, sinceMinutes, type AccessLogRow, type GatewayPolicyRow, type PolicyEvent } from './journey/policy';

const ACCOUNT_TAG = '00000000000000000000000000000000';

export { JourneyRoom };

interface JourneyEnv extends AppEnv {
	JOURNEY: DurableObjectNamespace;
	/** Wave 1: Basin Pipelines stream (used by the JourneyRoom DO) */
	LAKE?: LakeStream;
	/** Wave 1: Basin SQL token (owner-created; bucket cfplat-lake: SQL Read + Catalog Read + Storage). Header use only. */
	CFPLAT_BASIN_SQL_TOKEN?: string;
}

const err = (msg: string, status = 400): Response => new Response(msg, { status, headers: { 'content-type': 'text/plain' } });

function unauthorized(reason: string): Response {
	return new Response(`<h1>403 — Access validation failed</h1><p>${reason}</p>`, {
		status: 403,
		headers: { 'content-type': 'text/html; charset=utf-8', 'cf-plat-access-reason': reason },
	});
}

function doStub(env: JourneyEnv): DurableObjectStub {
	return env.JOURNEY.get(env.JOURNEY.idFromName('global'));
}

export default {
	async fetch(request: Request, env: JourneyEnv, ctx: ExecutionContext): Promise<Response> {
		const url = new URL(request.url);
		const access = await verifyAccessJwt(
			extractAccessJwt(request) || '',
			env.TEAM_DOMAIN,
			(env.ACCESS_AUD || '').split(',').map((a) => a.trim()).filter(Boolean),
		);
		if (!access.ok) {
			return unauthorized(access.reason || 'unknown');
		}
		const p = url.pathname;

		if (p === '/ws') {
			// WebSocket upgrade — proxied into the DO
			return doStub(env).fetch('https://journey.do/ws', request);
		}
		if (p === '/events') {
			return doStub(env).fetch('https://journey.do/events');
		}
		if (p === '/clear' && request.method === 'POST') {
			return doStub(env).fetch('https://journey.do/clear', { method: 'POST' });
		}
		if (p === '/lake' && request.method === 'GET') {
			return new Response(layout({ title: 'Journey lake', section: 'Journey', identityEmail: access.claims?.email }, lakePage()), {
				headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
			});
		}
		if (p === '/api/lake' && request.method === 'GET') {
			return lakeApi(env, ctx, url.searchParams.get('refresh') === '1', request.headers.get('cf-ray') || undefined);
		}
		if (p === '/api/analytics') {
			return journeyAnalytics(env);
		}
		if (p === '/api/policy-feed' && request.method === 'GET') {
			return policyFeed(env, sinceMinutes(url.searchParams.get('since')));
		}
		if (p === '/health') {
			return new Response(JSON.stringify({ service: env.SERVICE_NAME, phase: '3-journey', access: 'verified' }), { headers: { 'content-type': 'application/json' } });
		}
		if (p === '/' && request.method === 'GET') {
			return new Response(
				layout({ title: 'Live request journey', section: 'Journey', wide: true, identityEmail: access.claims?.email }, journeyPage()),
				{ headers: { 'content-type': 'text/html; charset=utf-8' } },
			);
		}
		return err('not found', 404);
	},
} satisfies ExportedHandler<JourneyEnv>;

/**
 * DELAYED-ANALYTICS lane: zone HTTP analytics via GraphQL.
 * Never mixed with OBSERVED events — the UI labels it clearly.
 */
async function journeyAnalytics(env: JourneyEnv): Promise<Response> {
	const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 19);
	const query = `
	query {
		viewer {
			zones(filter: { zoneTag: "11111111111111111111111111111111" }) {
				httpRequests1hGroups(limit: 24, filter: { datetime_geq: "${since}" }, orderBy: [datetime_DESC]) {
					dimensions { datetime }
					sum { requests pageViews }
					uniq { uniques }
				}
				firewallAdaptiveGroups(limit: 10, filter: { datetime_geq: "${since}" }, orderBy: [count_DESC]) {
					count
					dimensions { action source }
				}
			}
		}
	}`;
	try {
		const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
			method: 'POST',
			headers: { 'content-type': 'application/json', authorization: `Bearer ${env.CF_API_TOKEN ?? ''}` },
			body: JSON.stringify({ query }),
		});
		const [body, gateway] = await Promise.all([r.json() as Promise<{ success?: boolean; errors?: unknown[]; data?: unknown }>, gatewayAnalytics(env)]);
		if (!r.ok || body.success === false || (body.errors && body.errors.length)) {
			return new Response(JSON.stringify({ available: false, reason: env.CF_API_TOKEN ? 'analytics_query_failed' : 'analytics_token_not_configured', gateway }), {
				status: 200,
				headers: { 'content-type': 'application/json' },
			});
		}
		return new Response(JSON.stringify({ available: true, verity: 'DELAYED-ANALYTICS', data: body.data, gateway }), { headers: { 'content-type': 'application/json' } });
	} catch (e) {
		return new Response(JSON.stringify({ available: false, reason: 'analytics_error', detail: String(e).slice(0, 120) }), {
			status: 200,
			headers: { 'content-type': 'application/json' },
		});
	}
}

/**
 * DELAYED lane for Phase 4B: Gateway HTTP (L7) analytics for OUR two demo rules only (ruleId filter).
 * Gateway decides on the device path, so these are never OBSERVED by any cfplat Worker. Needs Account Analytics read.
 * Only time, rule, action, host, category and count are returned: never URL, email or device identifiers.
 */
type GwOut = { available: boolean; reason?: string; verity: 'DELAYED-ANALYTICS'; events: ReturnType<typeof summarizeGateway>; inspected?: ReturnType<typeof summarizeInspected> };
async function gatewayAnalytics(env: JourneyEnv): Promise<GwOut> {
	if (!env.CF_API_TOKEN) {
		return { available: false, reason: 'analytics_token_not_configured', verity: 'DELAYED-ANALYTICS', events: [] };
	}
	try {
		const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
		const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
			method: 'POST',
			headers: { 'content-type': 'application/json', authorization: `Bearer ${env.CF_API_TOKEN}` },
			body: JSON.stringify({ query: GATEWAY_QUERY, variables: { a: ACCOUNT_TAG, s: since, r: GATEWAY_RULES.map((x) => x.id) } }),
		});
		const b = (await r.json()) as { errors?: unknown[] | null; data?: { viewer?: { accounts?: Array<{ gatewayL7RequestsAdaptiveGroups?: GatewayRow[] }> } } };
		if (!r.ok || (b.errors && b.errors.length)) {
			return { available: false, reason: 'gateway_query_failed (token needs Account Analytics read)', verity: 'DELAYED-ANALYTICS', events: [] };
		}
		// Second query: top hosts Gateway inspected for the WARP test identity (any action), last 24h.
		let inspected: ReturnType<typeof summarizeInspected> = [];
		try {
			const r2 = await fetch('https://api.cloudflare.com/client/v4/graphql', {
				method: 'POST',
				headers: { 'content-type': 'application/json', authorization: `Bearer ${env.CF_API_TOKEN}` },
				body: JSON.stringify({ query: INSPECT_QUERY, variables: { a: ACCOUNT_TAG, s: since, e: TEST_IDENTITY } }),
			});
			const b2 = (await r2.json()) as { errors?: unknown[] | null; data?: { viewer?: { accounts?: Array<{ gatewayL7RequestsAdaptiveGroups?: GatewayRow[] }> } } };
			if (r2.ok && !(b2.errors && b2.errors.length)) {
				inspected = summarizeInspected(b2.data?.viewer?.accounts?.[0]?.gatewayL7RequestsAdaptiveGroups);
			}
		} catch {
			inspected = [];
		}
		return { available: true, verity: 'DELAYED-ANALYTICS', events: summarizeGateway(b.data?.viewer?.accounts?.[0]?.gatewayL7RequestsAdaptiveGroups), inspected };
	} catch (e) {
		return { available: false, reason: 'gateway_error: ' + String(e).slice(0, 80), verity: 'DELAYED-ANALYTICS', events: [] };
	}
}

/* ---------- Policy feed: Access + Gateway decisions for the board (DELAYED-ANALYTICS) ---------- */
interface SourceState {
	available: boolean;
	reason?: string;
}
interface FeedBody {
	verity: 'DELAYED-ANALYTICS';
	since: number;
	access: SourceState;
	gateway: SourceState;
	events: PolicyEvent[];
}
/** Per-isolate memo so several open boards never multiply API calls (about one call per source every 20 s). */
let FEED_MEMO: { at: number; since: number; body: FeedBody } | null = null;

async function policyFeed(env: JourneyEnv, since: number): Promise<Response> {
	const json = (b: FeedBody) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
	if (FEED_MEMO && Date.now() - FEED_MEMO.at < 20_000 && FEED_MEMO.since >= since) {
		return json(FEED_MEMO.body);
	}
	const body: FeedBody = { verity: 'DELAYED-ANALYTICS', since, access: { available: false }, gateway: { available: false }, events: [] };
	if (!env.CF_API_TOKEN) {
		body.access.reason = body.gateway.reason = 'analytics_token_not_configured';
		return json(body);
	}
	const sinceIso = new Date(Date.now() - since * 60_000).toISOString();
	const auth = { authorization: `Bearer ${env.CF_API_TOKEN}` };
	const [acc, gw] = await Promise.all([
		(async (): Promise<PolicyEvent[]> => {
			try {
				const r = await fetch('https://api.cloudflare.com' + ACCESS_LOGS_PATH(ACCOUNT_TAG, sinceIso), { headers: auth });
				const b = (await r.json()) as { success?: boolean; result?: AccessLogRow[] };
				if (!r.ok || b.success === false) {
					body.access.reason = r.status === 403 || r.status === 401 ? 'token needs Access: Audit Logs Read' : `access_logs_${r.status}`;
					return [];
				}
				body.access.available = true;
				return mapAccess(b.result);
			} catch (e) {
				body.access.reason = 'access_logs_error: ' + String(e).slice(0, 60);
				return [];
			}
		})(),
		(async (): Promise<PolicyEvent[]> => {
			try {
				const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
					method: 'POST',
					headers: { 'content-type': 'application/json', ...auth },
					body: JSON.stringify({ query: GATEWAY_POLICY_QUERY, variables: { a: ACCOUNT_TAG, s: sinceIso, e: TEST_IDENTITY } }),
				});
				const b = (await r.json()) as { errors?: unknown[] | null; data?: { viewer?: { accounts?: Array<{ gatewayL7RequestsAdaptiveGroups?: GatewayPolicyRow[] }> } } };
				if (!r.ok || (b.errors && b.errors.length)) {
					body.gateway.reason = 'gateway_query_failed (token needs Account Analytics read)';
					return [];
				}
				body.gateway.available = true;
				return mapGateway(b.data?.viewer?.accounts?.[0]?.gatewayL7RequestsAdaptiveGroups);
			} catch (e) {
				body.gateway.reason = 'gateway_error: ' + String(e).slice(0, 60);
				return [];
			}
		})(),
	]);
	body.events = mergeEvents(acc, gw);
	FEED_MEMO = { at: Date.now(), since, body };
	return json(body);
}

/* ---------- Wave 1: Basin SQL over the Journey's own events (DELAYED-ANALYTICS) ---------- */
interface LakeBody {
	available: boolean;
	reason?: string;
	message?: string;
	verity: 'DELAYED-ANALYTICS';
	at?: number;
	cached?: boolean;
	waiting?: boolean;
	byHop?: Array<Record<string, unknown>>;
	blocked?: Array<Record<string, unknown>>;
	bytesScanned?: number | null;
	filesScanned?: number | null;
	errors?: string[];
	budget?: { used: number; cap: number };
	stream?: unknown;
}
export async function lakeApi(env: JourneyEnv, ctx: ExecutionContext, force: boolean, ray?: string, f: typeof fetch = fetch): Promise<Response> {
	const out = (b: LakeBody) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
	const stub = doStub(env);
	const stream = await stub.fetch('https://journey.do/lake/stats').then((r) => r.json()).catch(() => null);
	if (!env.CFPLAT_BASIN_SQL_TOKEN) {
		return out({ available: false, verity: 'DELAYED-ANALYTICS', reason: 'token_not_configured', message: 'The Basin SQL token is not set on cfplat-journey yet (owner step).', stream });
	}
	const cached = (await stub.fetch('https://journey.do/lake/cache').then((r) => r.json()).catch(() => null)) as LakeBody | null;
	if (cached && cached.at && (!force || Date.now() - cached.at < 60_000) && Date.now() - cached.at < LAKE_MEMO_MS) {
		return out({ ...cached, cached: true, stream });
	}
	const budget = (await stub.fetch('https://journey.do/lake/budget', { method: 'POST' }).then((r) => r.json())) as { ok: boolean; used: number; cap: number };
	if (!budget.ok) {
		return out(cached ? { ...cached, cached: true, stream, message: 'Daily refresh limit reached; showing the last result.' } : { available: false, verity: 'DELAYED-ANALYTICS', reason: 'daily_refresh_cap', message: `Basin SQL refresh limit (${budget.cap}/day) reached.`, stream });
	}
	const t0 = Date.now();
	const since = sinceIso(t0);
	const [a, b] = await Promise.all(LAKE_QUERIES.map((q) => runSql(env.CFPLAT_BASIN_SQL_TOKEN as string, ACCOUNT_TAG, q.sql(since), f).catch((e) => ({ ok: false, rows: [], bytesScanned: null, filesScanned: null, error: String(e).slice(0, 80) }))));
	const errors = [a, b].filter((r) => !r.ok).map((r) => String(r.error));
	const waiting = errors.length > 0 && errors.every((e) => isNoTableYet(e));
	const body: LakeBody = {
		available: true,
		verity: 'DELAYED-ANALYTICS',
		at: Date.now(),
		waiting,
		byHop: a.rows,
		blocked: b.rows,
		bytesScanned: (a.bytesScanned ?? 0) + (b.bytesScanned ?? 0),
		filesScanned: (a.filesScanned ?? 0) + (b.filesScanned ?? 0),
		errors: waiting ? [] : errors,
		budget: { used: budget.used, cap: budget.cap },
	};
	ctx.waitUntil(stub.fetch('https://journey.do/lake/cache', { method: 'PUT', body: JSON.stringify(body) }).then((r) => r.text()).catch(() => ''));
	// One board walk for this refresh: Worker → Basin SQL → back to the browser (the journey Worker emits nothing else).
	const emit = makeEmitter(env, ctx);
	const rays = ray && /^[0-9a-f]{16}/.test(ray) ? ray : undefined;
	emit({ hop: 'basin', name: errors.length && !waiting ? 'basin.sql.failed' : 'basin.sql.query', detail: { svc: 'cfplat-journey', queries: LAKE_QUERIES.length, rows: a.rows.length + b.rows.length, bytes: body.bytesScanned, files: body.filesScanned, waiting }, ms: Date.now() - t0, ray: rays, verity: 'DELAYED-ANALYTICS' });
	emit({ hop: 'response', name: 'response.sent', detail: { path: '/api/lake', status: 200, svc: 'cfplat-journey' }, ms: Date.now() - t0, ray: rays });
	return out({ ...body, cached: false, stream });
}
