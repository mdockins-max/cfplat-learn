/**
 * cfplat-api — api.md2labs.com. Phase 4A adds the machine-to-machine surface /m2m/*:
 *  - Edge: Access app cfplat-api-m2m (path api.md2labs.com/m2m, Service Auth only, deny everyone else, 401 not redirect).
 *  - Worker: re-verifies the Access JWT against the m2m AUD ONLY and accepts only service-token principals
 *    (common_name set, no email). A user's browser token is refused even if an Access policy were misconfigured.
 *  Every denial from this Worker carries `cfplat-denied-by: worker` so callers can tell edge vs Worker decisions apart.
 * All other paths keep the Phase 1 Access-validated placeholder.
 */
import stub from './internal-stub';
import { extractAccessJwt, verifyAccessJwt } from './access';
import { makeEmitter } from './journey/emit';
import { clientHint, isServiceTokenPrincipal } from './zt/lab';

interface ApiEnv {
	TEAM_DOMAIN: string;
	ACCESS_AUD: string;
	M2M_AUD: string;
	SERVICE_NAME: string;
	EXPERIENCE: string;
	DB: D1Database;
	JOURNEY?: DurableObjectNamespace;
}

const json = (d: unknown, status = 200, extra: Record<string, string> = {}): Response =>
	new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extra } });

export default {
	async fetch(request: Request, env: ApiEnv, ctx: ExecutionContext): Promise<Response> {
		const url = new URL(request.url);
		const p = url.pathname;
		if (p !== '/m2m' && !p.startsWith('/m2m/')) {
			return stub.fetch(request, { TEAM_DOMAIN: env.TEAM_DOMAIN, ACCESS_AUD: env.ACCESS_AUD, SERVICE_NAME: env.SERVICE_NAME, EXPERIENCE: env.EXPERIENCE });
		}
		// Calls brokered for the CLI container carry a fixed marker so the journey annotates them instead of replaying a walk.
		const base = makeEmitter(env, ctx);
		const viaBroker = request.headers.get('cfplat-journey-via') === 'cfplat-zt-broker';
		const emit: typeof base = viaBroker ? (e) => base({ ...e, detail: { ...(e.detail || {}), via: 'cfplat-zt-broker' } }) : base;
		const ray = request.headers.get('cf-ray') || undefined;
		const v = await verifyAccessJwt(extractAccessJwt(request) || '', env.TEAM_DOMAIN, [env.M2M_AUD]);
		if (!v.ok || !isServiceTokenPrincipal(v.claims, env.M2M_AUD)) {
			const reason = !v.ok ? v.reason || 'unknown' : 'not_a_service_token';
			emit({ hop: 'access', name: 'access.m2m.worker_denied', detail: { app: 'cfplat-api-m2m', reason }, blocked: true, ray });
			return json({ error: 'unauthorized', reason }, 401, { 'cfplat-denied-by': 'worker' });
		}
		const claims = v.claims!;
		const client = clientHint(claims.common_name);
		emit({ hop: 'access', name: 'access.service_token.verified', detail: { app: 'cfplat-api-m2m', principal: 'service-token', client }, ray });
		emit({ hop: 'worker', name: 'request.received', detail: { method: request.method, path: p, host: url.hostname }, ray });

		let res: Response;
		if (request.method === 'GET' && p === '/m2m/whoami') {
			res = json({ ok: true, principal: 'service-token', client, audOk: true, iat: claims.iat, exp: claims.exp, verifiedBy: 'cfplat-api (RS256 + iss + aud + principal type)', ray: ray || null });
		} else if (request.method === 'GET' && p === '/m2m/inventory') {
			const t0 = Date.now();
			const row = await env.DB.prepare(
				`SELECT COUNT(*) AS products, COALESCE(SUM(i.stock),0) AS units, SUM(CASE WHEN COALESCE(i.stock,0) <= 5 THEN 1 ELSE 0 END) AS low
				 FROM products p LEFT JOIN inventory i ON i.product_id = p.id`,
			).first<{ products: number; units: number; low: number }>();
			emit({ hop: 'd1', name: 'd1.inventory.summary', detail: { rows: row?.products ?? 0 }, ms: Date.now() - t0, ray });
			res = json({ ok: true, synthetic: true, ...row });
		} else {
			res = json({ error: 'not_found' }, 404);
		}
		emit({ hop: 'response', name: 'response.sent', detail: { path: p, status: res.status }, ray });
		return res;
	},
} satisfies ExportedHandler<ApiEnv>;
