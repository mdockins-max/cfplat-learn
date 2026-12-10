/**
 * cfplat-zt — Zero Trust lab (zt.md2labs.com), Phase 4A.
 * Outer boundary: Access app cfplat-zt (allow @cloudflare.com, deny all); this Worker re-verifies the JWT and the
 * employee domain on every request. The m2m demo calls api.md2labs.com/m2m/whoami with the cfplat-m2m service token,
 * whose Client ID / Secret exist only as Worker secrets (set by the owner with `wrangler secret put`).
 */
import { extractAccessJwt, verifyAccessJwt } from './access';
import { layout, messagePage } from './store/html';
import { makeEmitter, quietEmitter } from './journey/emit';
import { M2M_CASES, classifyM2m, jwtView, ztLabPage, type M2mResult } from './zt/lab';
import { DEVICE_APP, UPLOAD_LIMIT, deviceIdentityOk, devicePage, inspectUpload, isDevicePath } from './zt/device';
import { cliPage, cmdShapeOk, type ZtcApi } from './zt/cli';

interface ZtEnv {
	TEAM_DOMAIN: string;
	ACCESS_AUD: string;
	DEVICE_AUD?: string;
	SERVICE_NAME: string;
	M2M_URL: string;
	JOURNEY?: DurableObjectNamespace;
	CFPLAT_M2M_CLIENT_ID?: string;
	CFPLAT_M2M_CLIENT_SECRET?: string;
	ZTC?: ZtcApi;
}

const json = (d: unknown, status = 200): Response => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const auds = (env: ZtEnv): string[] => (env.ACCESS_AUD || '').split(',').map((a) => a.trim()).filter(Boolean);

function denied(reason: string, wantsJson: boolean, email?: string): Response {
	if (wantsJson) {
		return json({ error: 'forbidden', reason }, 403);
	}
	return new Response(
		layout({ title: 'Access denied', section: 'Zero Trust', identityEmail: email }, messagePage('Access validation failed', `This lab verifies your Access token itself. Reason: ${reason}.`, { cta: { href: 'https://portal.md2labs.com', label: 'Back to the portal' } })),
		{ status: 403, headers: { 'content-type': 'text/html; charset=utf-8', 'cf-plat-access-reason': reason } },
	);
}

async function runM2m(env: ZtEnv, emit: ReturnType<typeof makeEmitter>): Promise<{ results: M2mResult[]; summary: string }> {
	const configured = !!(env.CFPLAT_M2M_CLIENT_ID && env.CFPLAT_M2M_CLIENT_SECRET);
	const results: M2mResult[] = [];
	for (const c of M2M_CASES) {
		const headers: Record<string, string> = { accept: 'application/json', 'user-agent': 'cfplat-zt-m2m-lab' };
		if (c.case === 'valid' || c.case === 'wrong') {
			if (!configured) {
				results.push({ ...c, status: 0, outcome: 'skipped', pass: false, ms: 0, ray: null, note: 'Token secrets not set on cfplat-zt yet.', principal: null });
				continue;
			}
			headers['CF-Access-Client-Id'] = env.CFPLAT_M2M_CLIENT_ID as string;
			headers['CF-Access-Client-Secret'] = c.case === 'valid' ? (env.CFPLAT_M2M_CLIENT_SECRET as string) : `wrong-${crypto.randomUUID()}`;
		}
		const t0 = Date.now();
		try {
			const r = await fetch(env.M2M_URL, { method: 'GET', headers, redirect: 'manual' });
			const ms = Date.now() - t0;
			const ray = r.headers.get('cf-ray');
			const byWorker = r.headers.get('cfplat-denied-by') === 'worker';
			const cls = classifyM2m(r.status, byWorker);
			let principal: M2mResult['principal'] = null;
			if (r.status === 200) {
				const b = (await r.json().catch(() => ({}))) as { principal?: string; client?: string; audOk?: boolean; iat?: number; exp?: number };
				principal = { type: String(b.principal || '?'), client: String(b.client || '?'), audOk: !!b.audOk, iat: b.iat, exp: b.exp };
			} else {
				await r.body?.cancel();
			}
			const pass = cls.outcome === c.expected;
			const note =
				cls.outcome === 'allowed'
					? 'Access accepted the token; cfplat-api re-verified the JWT.'
					: cls.deniedBy === 'worker-jwt-check'
						? 'Reached the Worker without a valid service-token JWT; the Worker refused it.'
						: r.status >= 300 && r.status < 400
							? 'Access redirected to login: no service credentials presented.'
							: 'Access refused it at the edge; the Worker never ran.';
			results.push({ ...c, status: r.status, outcome: cls.outcome, deniedBy: cls.deniedBy, pass, ms, ray, note, principal });
			if (cls.outcome !== 'allowed') {
				// Edge denials never reach cfplat-api, so the caller reports them (with the subrequest's real Ray ID).
				emit({ hop: 'access', name: 'access.service_token.denied', detail: { app: 'cfplat-api-m2m', check: c.case, status: r.status, decidedBy: cls.deniedBy || 'unknown' }, blocked: true, ms, ray: ray || undefined });
			}
		} catch {
			results.push({ ...c, status: 0, outcome: 'error', pass: false, ms: Date.now() - t0, ray: null, note: 'Subrequest failed.', principal: null });
		}
	}
	const passed = results.filter((r) => r.pass).length;
	const ran = results.filter((r) => r.outcome !== 'skipped').length;
	return { results, summary: `${passed}/${ran} checks behaved as expected${configured ? '' : ' (valid/wrong-secret checks skipped until the token is configured)'}.` };
}

/** Phase 4C: /cli page + CLI/tunnel APIs (employee-only: reached only after the zt JWT + domain checks). */
async function ztcRoutes(request: Request, env: ZtEnv, emit: ReturnType<typeof makeEmitter>, email: string, ray: string | undefined): Promise<Response | null> {
	const p = new URL(request.url).pathname;
	const ztc = env.ZTC;
	if (request.method === 'GET' && p === '/cli') {
		const cmds = ztc ? await ztc.commands().catch(() => null) : null;
		emit({ hop: 'response', name: 'response.sent', detail: { path: p, status: 200 }, ray });
		return new Response(layout({ title: 'CLI + Tunnel', section: 'Zero Trust', identityEmail: email }, cliPage(cmds)), {
			headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
		});
	}
	const api = p === '/api/cli/run' || p.startsWith('/api/tunnel/');
	if (!api) {
		return null;
	}
	if (!ztc) {
		return json({ error: 'ztc_not_bound' }, 503);
	}
	try {
		if (request.method === 'POST' && p === '/api/cli/run') {
			const body = (await request.json().catch(() => ({}))) as { cmd?: unknown };
			if (!cmdShapeOk(body.cmd)) {
				return json({ error: 'command_not_allowed' }, 400);
			}
			// Light the Containers box when the exec starts; the broker's token injection and the result follow on the same Ray ID.
			emit({ hop: 'containers', name: 'container.cli.start', detail: { cmd: body.cmd }, ray });
			const out = await ztc.runCli(body.cmd, ray);
			emit({
				hop: 'containers',
				name: 'container.cli.exec',
				detail: { cmd: out.cmd, exitCode: out.exitCode ?? null, cold: !!out.coldStart, error: out.error || undefined },
				blocked: !!out.error,
				ms: out.ms,
				ray,
			});
			emit({ hop: 'response', name: 'response.sent', detail: { path: p, status: 200 }, ray });
			return json(out, out.error === 'command_not_allowed' ? 400 : 200);
		}
		const action = p.slice('/api/tunnel/'.length);
		if ((request.method === 'POST' && (action === 'start' || action === 'stop')) || (request.method === 'GET' && action === 'status')) {
			const st = action === 'start' ? await ztc.tunnelStart() : action === 'stop' ? await ztc.tunnelStop() : await ztc.tunnelStatus();
			if (action !== 'status') {
				emit({ hop: 'containers', name: 'container.tunnel.' + action, detail: { tunnel: 'cfplat-private', running: st.running, ready: st.ready }, ray });
			}
			return json(st);
		}
		return json({ error: 'not_found' }, 404);
	} catch (err) {
		console.error('cfplat-zt ztc call failed', JSON.stringify({ path: p, error: String(err).slice(0, 200) }));
		return json({ error: 'ztc_call_failed' }, 502);
	}
}

async function deviceRoutes(
	request: Request,
	env: ZtEnv,
	emit: ReturnType<typeof makeEmitter>,
	email: string,
	claims: Record<string, unknown>,
	ray: string | undefined,
	wantsJson: boolean,
): Promise<Response> {
	const p = new URL(request.url).pathname;
	if (!deviceIdentityOk(email)) {
		emit({ hop: 'access', name: 'zt.device.identity_denied', detail: { reason: 'identity_not_allowed' }, blocked: true, ray });
		return denied('identity_not_allowed', wantsJson || request.method !== 'GET', email);
	}
	const aud = Array.isArray(claims.aud) ? (claims.aud as string[]) : [String(claims.aud || '')];
	emit({ hop: 'access', name: 'access.posture.verified', detail: { app: DEVICE_APP.name, posture: 'Gateway', result: 'ok' }, ray });
	if (request.method === 'GET' && p === '/device') {
		emit({ hop: 'response', name: 'response.sent', detail: { path: p, status: 200 }, ray });
		return new Response(layout({ title: 'Device posture', section: 'Zero Trust', identityEmail: email }, devicePage({ email, claims, audOk: aud.includes(env.DEVICE_AUD || DEVICE_APP.aud) })), {
			headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
		});
	}
	if (request.method === 'POST' && p === '/device/upload') {
		const len = Number(request.headers.get('content-length') || '0');
		if (len > UPLOAD_LIMIT) {
			await request.body?.cancel();
			return json({ error: 'too_large', limit: UPLOAD_LIMIT }, 413);
		}
		// Inspect, then drop: only byte count and marker presence leave this block. The body is never logged or stored.
		const r = inspectUpload(await request.text());
		if (r.tooLarge) {
			return json({ error: 'too_large', limit: UPLOAD_LIMIT }, 413);
		}
		emit({
			hop: 'worker',
			name: r.marker ? 'dlp.upload.marker_reached_worker' : 'dlp.upload.received',
			detail: { bytes: r.bytes, marker: r.marker, note: r.marker ? 'Gateway DLP did not stop this upload' : 'clean upload' },
			ray,
		});
		emit({ hop: 'response', name: 'response.sent', detail: { path: p, status: 200 }, ray });
		return new Response(JSON.stringify({ ok: true, bytes: r.bytes, marker: r.marker }), {
			headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'cfplat-origin': 'zt-worker' },
		});
	}
	return json({ error: 'not_found' }, 404);
}

export default {
	async fetch(request: Request, env: ZtEnv, ctx: ExecutionContext): Promise<Response> {
		const url = new URL(request.url);
		const p = url.pathname;
		const wantsJson = p.startsWith('/api/') || p === '/health';
		const jwt = extractAccessJwt(request) || '';
		// /device* is its own posture-gated Access app: accept ONLY that app's AUD there, and never it elsewhere.
		const onDevice = isDevicePath(p);
		const access = await verifyAccessJwt(jwt, env.TEAM_DOMAIN, onDevice ? [env.DEVICE_AUD || DEVICE_APP.aud] : auds(env));
		if (p === '/health') {
			return json({ service: env.SERVICE_NAME, access: access.ok ? 'verified' : 'rejected' });
		}
		// The /cli page polls tunnel status every 4-15 s: keep those polls off the board unless something is denied.
		const poll = request.method === 'GET' && p === '/api/tunnel/status';
		const emit = poll ? quietEmitter(makeEmitter(env, ctx), 'poll') : makeEmitter(env, ctx);
		const ray = request.headers.get('cf-ray') || undefined;
		if (!access.ok) {
			emit({ hop: 'access', name: 'access.jwt.rejected', detail: { reason: access.reason, host: url.hostname }, blocked: true, ray });
			return denied(access.reason || 'unknown', wantsJson);
		}
		const email = access.claims?.email || '';
		if (onDevice) {
			return deviceRoutes(request, env, emit, email, access.claims as unknown as Record<string, unknown>, ray, wantsJson);
		}
		if (!email.endsWith('@cloudflare.com')) {
			emit({ hop: 'access', name: 'zt.employee_only.denied', detail: { reason: 'employee_only' }, blocked: true, ray });
			return denied('employee_only', wantsJson, email);
		}
		emit({ hop: 'access', name: 'access.jwt.verified', detail: { app: 'cfplat-zt', result: 'ok' }, ray });
		emit({ hop: 'worker', name: 'request.received', detail: { method: request.method, path: p, host: url.hostname }, ray });

		if (request.method === 'GET' && p === '/') {
			const body = ztLabPage({ email, view: jwtView(jwt), appAud: auds(env)[0] || '', m2mConfigured: !!(env.CFPLAT_M2M_CLIENT_ID && env.CFPLAT_M2M_CLIENT_SECRET) });
			emit({ hop: 'response', name: 'response.sent', detail: { path: p, status: 200 }, ray });
			return new Response(layout({ title: 'Zero Trust lab', section: 'Zero Trust', identityEmail: email }, body), {
				headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
			});
		}
		if (request.method === 'POST' && p === '/api/m2m/run') {
			const out = await runM2m(env, emit);
			emit({ hop: 'response', name: 'response.sent', detail: { path: p, status: 200 }, ray });
			return json(out);
		}
		const ztcOut = await ztcRoutes(request, env, emit, email, ray);
		if (ztcOut) {
			return ztcOut;
		}
		return new Response(layout({ title: 'Not found', section: 'Zero Trust', identityEmail: email }, messagePage('Page not found', 'That page is not part of the Zero Trust lab.', { cta: { href: '/', label: 'Back to the lab' } })), {
			status: 404,
			headers: { 'content-type': 'text/html; charset=utf-8' },
		});
	},
} satisfies ExportedHandler<ZtEnv>;
