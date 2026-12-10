/**
 * cfplat-studio — studio.md2labs.com (Phase 5). AI Developer Studio on Workers AI.
 *
 * Layers on every request:
 *   1. Cloudflare Access at the edge (deny by default); the Access JWT is verified again here (aud = studio app).
 *      API calls also need an identity e-mail: service tokens (machine-to-machine) cannot run models here.
 *   2. State-changing requests must be same-origin JSON POSTs (Origin check + content-type), bodies ≤ 16 KB.
 *   3. App DLP on every prompt (validateSyntheticField), then Llama Guard 3 (fails closed, can be switched off).
 *   4. Budgets in D1: per-user calls per minute and a Studio-wide daily cap, checked BEFORE any model runs.
 * Every model call goes through AI Gateway demo-lab-gateway (metadata app=studio). No prompt text is stored by the
 * Studio; studio_runs keeps counts only, keyed by a pseudonymous hash of the Access e-mail.
 */
import { extractAccessJwt, verifyAccessJwt } from '../access';
import { cspDetail, fetchDest, isSubresource, makeEmitter, quietEmitter, type Emitter } from '../journey/emit';
import { fetchGatewayLog } from '../store/assistant';
import { aigLogResponse, directFooter, fingerprint, gatewayChecks } from '../store/aigfooter';
import { layout, messagePage } from '../store/html';
import { validateSyntheticField } from '../store/pii';
import { call, classify, embed, gatewayOpts, guard, runAgent, studioMetadata, type AiLike, type CallResult } from './ai';
import {
	AGENT_MODEL,
	EMBED_MODEL,
	GATEWAY_ID,
	GUARD_MODEL,
	LIMITS,
	MODEL_BY_ID,
	ORIGIN,
	RAG_MODEL,
	StreamParser,
	chunkDoc,
	citationsUsed,
	clampTemp,
	costUsd,
	embedText,
	isModel,
	maxTokensFor,
	parseResponse,
	ragMessages,
	type KbChunk,
	type Usage,
} from './core';
import * as db from './db';
import { agentPage, artifactVersionPage, artifactsPage, comparePage, homePage, playgroundPage, ragPage, studioPage, usagePage } from './html';
import { ART_PER_ACTOR_PER_DAY, ART_REPO, artCap, artCapCheck, commitOutput, isSha, outputMarkdown, outputPath, readVersion, safeArtError, slugify } from './artifacts';
import { RUNTIME_LABEL, SANDBOX, checkCode, isSandboxEnv, runIsolate, runLinux, sandboxCap, sandboxCapCheck, screenRun, type LinuxSandbox, type SandboxEnv, type SandboxRun } from './sandbox';
import { presetHtml } from './presets';
import { AISEARCH, aiSearchCap, aiSearchCapCheck, planSync, searchRequest, sha256Hex, toManagedChunks, type ManagedChunk } from './aisearch';

export interface StudioEnv {
	AI: Ai;
	DB: D1Database;
	/** R2 cfplat-assets: knowledge-base sources under studio/kb/*.md */
	MEDIA?: R2Bucket;
	/** Vectorize index cfplat-studio-kb (768 dims, cosine) */
	VECTORS?: Vectorize;
	JOURNEY?: DurableObjectNamespace;
	TEAM_DOMAIN: string;
	ACCESS_AUD: string;
	SERVICE_NAME: string;
	/** Wave 1: Artifacts namespace cfplat-studio (repo cfplat-studio-outputs) */
	ARTIFACTS?: Artifacts;
	/** Studio-wide rolling-24 h cap on Artifacts saves. Default 40. */
	ARTIFACTS_DAILY_CAP?: string;
	/** Wave 2: Worker Loader (Dynamic Workers) for the isolate sandbox */
	LOADER?: WorkerLoader;
	/** Wave 2: service binding to cfplat-sandbox, entrypoint SandboxService (Linux microVM sandbox) */
	SANDBOX?: LinuxSandbox;
	/** Studio-wide rolling-24 h cap per sandbox type. Default 20. */
	SANDBOX_DAILY_CAP?: string;
	/** Wave 2: AI Search instance binding (cfplat-studio-handbook only) */
	AI_SEARCH?: AiSearchInstance;
	/** Studio-wide rolling-24 h cap on AI Search queries. Default 20. */
	AISEARCH_DAILY_CAP?: string;
}

export const SVC = 'cfplat-studio';
export const MAX_BODY = 16_000;
export const KB_PREFIX = 'studio/kb/';
const KB_KEY = /^studio\/kb\/([a-z0-9-]{1,40})\.md$/;
const STREAM_HEADER = 'x-cfplat-stream';

export const STUDIO_CSP = [
	"default-src 'self'",
	"script-src 'self' 'unsafe-inline'",
	"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
	'font-src https://fonts.gstatic.com',
	"img-src 'self' data:",
	"connect-src 'self'",
	"frame-ancestors 'none'",
	"base-uri 'none'",
	"form-action 'self'",
].join('; ');

export function securityHeaders(h: Headers): Headers {
	if (!h.has('content-security-policy')) {
		h.set('content-security-policy', STUDIO_CSP);
	}
	h.set('x-frame-options', 'DENY');
	h.set('x-content-type-options', 'nosniff');
	h.set('referrer-policy', 'same-origin');
	h.set('cache-control', h.get('cache-control') || 'no-store');
	h.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
	return h;
}

const html = (body: string, status = 200): Response => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
const json = (data: unknown, status = 200): Response => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
export const sameOrigin = (request: Request): boolean => request.headers.get('origin') === ORIGIN;
const zero = (): Usage => ({ tokensIn: 0, tokensOut: 0, neurons: 0 });
const add = (a: Usage, b: Usage): Usage => ({ tokensIn: a.tokensIn + b.tokensIn, tokensOut: a.tokensOut + b.tokensOut, neurons: a.neurons + b.neurons });

function denied(reason: string, wantsJson: boolean): Response {
	const body = wantsJson
		? JSON.stringify({ error: 'access_denied', reason })
		: layout(
				{ title: 'Access denied', section: 'Studio' },
				messagePage('Access validation failed', 'The Cloudflare Access token on this request could not be verified, so the Worker refused it (deny by default).', { tone: 'bad', cta: { href: '/', label: 'Back to the Studio' } }),
			);
	return new Response(body, { status: 403, headers: { 'content-type': wantsJson ? 'application/json' : 'text/html; charset=utf-8', 'cf-plat-access-reason': reason } });
}

export default {
	async fetch(request: Request, env: StudioEnv, ctx: ExecutionContext): Promise<Response> {
		const started = Date.now();
		const url = new URL(request.url);
		let res: Response;
		try {
			res = await handle(request, env, ctx);
		} catch (ex) {
			console.error('cfplat-studio unhandled exception', JSON.stringify({ path: url.pathname, error: String(ex).slice(0, 300) }));
			const wantsJson = url.pathname.startsWith('/api/');
			res = wantsJson
				? json({ error: 'internal_error', message: 'This request failed and was logged to Workers Logs.' }, 500)
				: html(layout({ title: 'Temporary error', section: 'Studio' }, messagePage('Something went wrong', 'This request failed and was logged to Workers Logs. No sensitive detail is shown here.', { ray: request.headers.get('cf-ray'), tone: 'bad', cta: { href: '/', label: 'Back to the Studio' } })), 500);
		}
		const streaming = res.headers.has(STREAM_HEADER); // the stream handler emits its own response.sent when the stream ends
		const out = new Response(res.body, res);
		out.headers.delete(STREAM_HEADER);
		securityHeaders(out.headers);
		const quiet = isSubresource(fetchDest(request));
		if (!streaming && !(quiet && res.status < 400) && url.pathname !== '/favicon.ico') {
			makeEmitter(env, ctx)({ hop: 'response', name: 'response.sent', detail: { path: url.pathname, status: res.status, svc: SVC, ...cspDetail(out.headers) }, ms: Date.now() - started, ray: request.headers.get('cf-ray') || undefined });
		}
		return out;
	},
	/** Cron (every 15 min): builds the knowledge base when it is empty, so nobody has to click first. Otherwise a no-op.
	 *  Also keeps AI Search in step with R2: uploads only new or changed handbook documents (usually nothing). */
	async scheduled(_event: ScheduledController, env: StudioEnv, ctx: ExecutionContext): Promise<void> {
		await autoIndex(env, ctx);
		if (env.AI_SEARCH) {
			const r = await syncAiSearch(env, () => {}).catch((e) => ({ error: String(e).slice(0, 120) }));
			if ('error' in r || r.uploaded || r.removed || r.errors) {
				console.log('cfplat-studio aisearch sync', JSON.stringify(r));
			}
		}
	},
} satisfies ExportedHandler<StudioEnv>;

export const CRON_ACTOR = 'system-cron';
/** Index only when studio_chunks is empty. Quiet: no Journey events (there is no browser request to animate). */
export async function autoIndex(env: StudioEnv, ctx: ExecutionContext): Promise<'skipped' | 'indexed' | 'failed'> {
	const kb = await db.kbStatus(env.DB);
	if (kb.chunks > 0) {
		return 'skipped';
	}
	const res = await indexKb({ env, ctx, emit: () => {}, actor: CRON_ACTOR, started: Date.now() });
	const ok = res.status === 200;
	console.log('cfplat-studio auto-index', JSON.stringify({ status: res.status }));
	return ok ? 'indexed' : 'failed';
}

/** Per-request context shared by the API handlers. */
interface Ctx {
	env: StudioEnv;
	ctx: ExecutionContext;
	emit: Emitter;
	ray?: string;
	actor: string;
	started: number;
	/** set once the app DLP check passed on this request's user text (reported on ai.gateway.routing, never the text) */
	dlpPassed?: boolean;
}

async function readJson(request: Request): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; res: Response }> {
	if (!String(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
		return { ok: false, res: json({ error: 'unsupported_media_type', message: 'Send application/json.' }, 415) };
	}
	const text = await request.text();
	if (text.length > MAX_BODY) {
		return { ok: false, res: json({ error: 'too_large', message: `Request bodies are limited to ${MAX_BODY} bytes.` }, 413) };
	}
	try {
		const o = JSON.parse(text || '{}');
		return o && typeof o === 'object' && !Array.isArray(o) ? { ok: true, body: o } : { ok: false, res: json({ error: 'bad_request' }, 400) };
	} catch {
		return { ok: false, res: json({ error: 'bad_json' }, 400) };
	}
}

/** Prompt text: required, trimmed, length-capped. Returns an error message or the text. */
function textField(v: unknown, max: number, required: boolean, name: string): { ok: true; text: string } | { ok: false; message: string } {
	const s = typeof v === 'string' ? v.trim() : '';
	if (required && !s) {
		return { ok: false, message: `${name} is required.` };
	}
	if (s.length > max) {
		return { ok: false, message: `${name} is limited to ${max} characters.` };
	}
	return { ok: true, text: s };
}

/** App DLP on every user-supplied text. The value is never echoed or logged, only the category. */
async function screen(c: Ctx, mode: string, texts: string[]): Promise<Response | null> {
	for (const t of texts) {
		const v = validateSyntheticField(t);
		if (!v.ok) {
			c.emit({ hop: 'worker', name: 'app.dlp.blocked', detail: { reason: v.reason, mode }, blocked: true, ray: c.ray });
			await db.logRun(c.env.DB, { actor: c.actor, mode, model: 'app-dlp', status: 'blocked', reason: `dlp:${v.reason}`, ray: c.ray });
			return json({ error: 'dlp_blocked', reason: v.reason }, 422);
		}
	}
	c.dlpPassed = true;
	return null;
}

async function limit(c: Ctx, need: number, mode: string): Promise<Response | null> {
	const b = await db.budget(c.env.DB, c.actor, need);
	if (!b.ok) {
		c.emit({ hop: 'worker', name: 'app.ai.limited', detail: { reason: 'studio_budget', mode }, blocked: true, ray: c.ray });
		return json({ error: 'rate_limited', message: `Studio ${b.reason}. Try again shortly.` }, 429);
	}
	return null;
}

const toGateway = (c: Ctx, mode: string) =>
	c.emit({ hop: 'ai-gateway', name: 'ai.gateway.routing', detail: { gateway: GATEWAY_ID, user: 'studio', firstChoice: 'workers-ai', mode, ...(c.dlpPassed ? { appDlp: 'pass' } : {}) }, ray: c.ray });
const fromProvider = (c: Ctx, mode: string, model: string, u: Usage, ms: number) =>
	c.emit({ hop: 'ai-provider', name: 'ai.provider.response', detail: { provider: 'workers-ai', model, mode, tokens: `${u.tokensIn}/${u.tokensOut}`, neurons: Math.round(u.neurons * 100) / 100 }, ms, ray: c.ray });
const gatewayError = (c: Ctx, mode: string, reason: string) => c.emit({ hop: 'ai-gateway', name: 'ai.gateway.error', detail: { kind: 'error', reason: reason.slice(0, 40), mode }, blocked: true, ray: c.ray });

/** One logged, emitted, non-streaming model call. */
async function tracked(c: Ctx, ai: AiLike, mode: string, model: string, input: Record<string, unknown>): Promise<CallResult & { runId: number }> {
	toGateway(c, mode);
	const r = await call(ai, model, input, mode);
	const runId = await db.logRun(c.env.DB, { actor: c.actor, mode, model, status: r.ok ? 'ok' : 'error', reason: r.error, tokensIn: r.usage.tokensIn, tokensOut: r.usage.tokensOut, neurons: r.usage.neurons, latencyMs: r.latencyMs, logId: r.logId, ray: c.ray });
	if (r.ok) {
		fromProvider(c, mode, r.model || model, r.usage, r.latencyMs);
	} else {
		gatewayError(c, mode, r.error || 'error');
	}
	return { ...r, runId };
}

/** Calls whose gateway log ID cannot be trusted (parallel calls share env.AI) use this wrapper: no log ID. */
const noLogAi = (env: StudioEnv): AiLike => ({ run: (m, i, o) => env.AI.run(m as never, i as never, o as never) as Promise<unknown> });

interface GuardInfo {
	on: boolean;
	safe?: boolean;
	labels?: string[];
	categories?: string[];
	ms?: number;
}
/** Llama Guard step. Returns a 422 Response when the prompt is unsafe or the guard fails (fails closed). */
async function runGuard(c: Ctx, mode: string, text: string, on: boolean): Promise<{ info: GuardInfo; res?: Response; usage: Usage }> {
	if (!on) {
		c.emit({ hop: 'worker', name: 'ai.guard.skipped', detail: { mode, by: 'user toggle' }, ray: c.ray });
		return { info: { on: false }, usage: zero() };
	}
	toGateway(c, 'guard');
	const g = await guard(c.env.AI as unknown as AiLike, text);
	const safe = g.ok && g.verdict.safe;
	const reason = safe ? null : g.ok ? `unsafe ${g.verdict.categories.join(',') || '?'}` : 'guard unavailable (fails closed)';
	await db.logRun(c.env.DB, { actor: c.actor, mode: 'guard', model: GUARD_MODEL, status: safe ? 'ok' : 'blocked', reason, tokensIn: g.usage.tokensIn, tokensOut: g.usage.tokensOut, neurons: g.usage.neurons, latencyMs: g.latencyMs, ray: c.ray });
	c.emit({
		hop: 'ai-provider',
		name: safe ? 'ai.guard.safe' : 'ai.guard.unsafe',
		detail: { provider: 'workers-ai', model: GUARD_MODEL, mode, ...(safe ? {} : { reason: reason || 'unsafe', categories: g.verdict.labels.join(', ') }) },
		ms: g.latencyMs,
		blocked: !safe,
		ray: c.ray,
	});
	const info: GuardInfo = { on: true, safe, labels: g.verdict.labels, categories: g.verdict.categories, ms: g.latencyMs };
	if (!safe) {
		return { info, usage: g.usage, res: json({ error: 'guard_blocked', categories: g.verdict.categories, labels: g.verdict.labels, guard: info }, 422) };
	}
	return { info, usage: g.usage };
}

/** After a single call: read the AI Gateway log (cache hit, step, cost) and annotate the run + the board. */
function afterLog(c: Ctx, runId: number, logId: string | null): void {
	if (!logId || !runId) {
		return;
	}
	c.ctx.waitUntil(
		(async () => {
			const log = await fetchGatewayLog(c.env.AI as never, logId);
			if (!log) {
				c.emit({ hop: 'ai-gateway', name: 'ai.gateway.log.unavailable', detail: { logId }, ray: c.ray });
				return;
			}
			await db.markCached(c.env.DB, runId, log.cached);
			c.emit({ hop: 'ai-gateway', name: 'ai.gateway.log', detail: { logId, cached: log.cached, step: log.step, cost: log.cost, provider: log.provider, model: log.model, ...gatewayChecks(log) }, ray: c.ray });
		})().catch(() => {}),
	);
}

/** Knowledge-base retrieval: embed the query, search Vectorize, load chunk text from D1. */
async function retrieve(c: Ctx, mode: string, query: string, topK: number): Promise<{ chunks: Array<KbChunk & { score: number }>; usage: Usage }> {
	if (!c.env.VECTORS) {
		throw new Error('Vectorize binding missing');
	}
	toGateway(c, 'embed');
	const em = await embed(c.env.AI as unknown as AiLike, [query]);
	await db.logRun(c.env.DB, { actor: c.actor, mode: 'embed', model: EMBED_MODEL, status: 'ok', tokensIn: em.usage.tokensIn, neurons: em.usage.neurons, latencyMs: em.latencyMs, ray: c.ray });
	fromProvider(c, 'embed', EMBED_MODEL, em.usage, em.latencyMs);
	const t0 = Date.now();
	const res = await c.env.VECTORS.query(em.vectors[0], { topK, returnMetadata: 'none' });
	const matches = res.matches || [];
	c.emit({ hop: 'vectorize', name: 'vectorize.query', detail: { index: 'cfplat-studio-kb', topK, matches: matches.length, best: matches[0] ? Math.round(matches[0].score * 1000) / 1000 : null, mode }, ms: Date.now() - t0, ray: c.ray });
	const t1 = Date.now();
	const chunks = await db.chunksByIds(c.env.DB, matches.map((m) => m.id));
	c.emit({ hop: 'd1', name: 'd1.studio.chunks', detail: { rows: chunks.length }, ms: Date.now() - t1, ray: c.ray });
	const score = new Map(matches.map((m) => [m.id, m.score]));
	return { chunks: chunks.map((ch) => ({ ...ch, score: score.get(ch.id) ?? 0 })), usage: em.usage };
}

async function handle(request: Request, env: StudioEnv, ctx: ExecutionContext): Promise<Response> {
	const url = new URL(request.url);
	const p = url.pathname;
	const m = request.method;
	const wantsJson = p.startsWith('/api/') || p === '/health';
	if (p === '/favicon.ico') {
		return new Response(null, { status: 204 });
	}
	const ray = request.headers.get('cf-ray') || undefined;
	const all = makeEmitter(env, ctx);
	const dest = fetchDest(request);
	const emit: Emitter = isSubresource(dest) ? quietEmitter(all, dest) : (i) => all({ ...i, detail: { ...(i.detail || {}), svc: SVC } });
	const cf = (request.cf || {}) as { tlsVersion?: string; httpProtocol?: string; colo?: string; country?: string; botManagement?: { score?: number } };
	emit({ hop: 'tls', name: 'edge.tls.terminated', detail: { tls: cf.tlsVersion, http: cf.httpProtocol, colo: cf.colo, country: cf.country }, ray });
	emit({ hop: 'edge-security', name: 'edge.rules.passed', detail: { basis: 'request reached the Worker', ...(typeof cf.botManagement?.score === 'number' ? { botScore: cf.botManagement.score } : {}) }, ray });

	const t0 = Date.now();
	const access = await verifyAccessJwt(extractAccessJwt(request) || '', env.TEAM_DOMAIN, (env.ACCESS_AUD || '').split(',').map((a) => a.trim()).filter(Boolean));
	emit({ hop: 'access', name: access.ok ? 'access.jwt.verified' : 'access.jwt.rejected', detail: { result: access.ok ? 'ok' : access.reason }, ms: Date.now() - t0, ray, blocked: !access.ok });
	if (!access.ok || !access.claims) {
		return denied(access.reason || 'unknown', wantsJson);
	}
	const email = access.claims.email || '';
	emit({ hop: 'worker', name: 'request.received', detail: { method: m, path: p, host: url.hostname }, ray });

	if (m === 'POST' && !sameOrigin(request)) {
		emit({ hop: 'worker', name: 'app.csrf.blocked', detail: { reason: 'origin_mismatch', path: p }, blocked: true, ray });
		return json({ error: 'bad_origin', message: 'State-changing requests must come from studio.md2labs.com itself (Origin check).' }, 403);
	}

	// ?demo=<key> (Reference cheat sheet) prepares a form preset on GET pages; it never runs anything by itself
	const page = (title: string, active: string | undefined, body: string, status = 200) => html(studioPage({ title, identityEmail: email, active }, body + (m === 'GET' ? presetHtml(p, url.searchParams.get('demo')) : '')), status);

	if (m === 'GET' && p === '/health') {
		return json({ service: env.SERVICE_NAME, experience: 'studio', access: 'verified', ai: !!env.AI, vectorize: !!env.VECTORS, r2: !!env.MEDIA, d1: !!env.DB, artifacts: !!env.ARTIFACTS, loader: !!env.LOADER, sandbox: !!env.SANDBOX, aisearch: !!env.AI_SEARCH });
	}
	if (m === 'GET' && p === '/') {
		const t1 = Date.now();
		const [kb, u] = await Promise.all([db.kbStatus(env.DB), db.usage(env.DB)]);
		emit({ hop: 'd1', name: 'd1.studio.read', detail: { rows: u.totals.n }, ms: Date.now() - t1, ray });
		return page('AI Developer Studio', '/', homePage(kb, u.totals));
	}
	if (m === 'GET' && p === '/playground') {
		return page('Playground', '/playground', playgroundPage());
	}
	if (m === 'GET' && p === '/compare') {
		return page('Compare models', '/compare', comparePage());
	}
	if (m === 'GET' && p === '/rag') {
		const t1 = Date.now();
		const actor = await db.actorHash(email || 'service');
		const [kb, titles, docs, q] = await Promise.all([db.kbStatus(env.DB), db.kbTitles(env.DB), db.aiSearchDocs(env.DB), db.aiSearchCounts(env.DB, actor)]);
		emit({ hop: 'd1', name: 'd1.studio.read', detail: { rows: kb.chunks }, ms: Date.now() - t1, ray });
		const managed = { on: !!env.AI_SEARCH, instance: AISEARCH.instance, docs: await refreshItemStatus(env, docs), mine: q.mine, all: q.all, perPerson: AISEARCH.perPersonPerDay, cap: aiSearchCap(env.AISEARCH_DAILY_CAP) };
		return page('Knowledge base', '/rag', ragPage(kb, titles, managed));
	}
	if (m === 'GET' && p === '/agent') {
		const actor = await db.actorHash(email || 'service');
		const [kb, stats, mine] = await Promise.all([db.kbStatus(env.DB), db.sandboxStats(env.DB), db.sandboxCounts(env.DB, actor, 'isolate')]);
		return page('Agent', '/agent', agentPage(kb, { isolate: !!env.LOADER, linux: !!env.SANDBOX, stats, mine: mine.mine, perPerson: SANDBOX.perPersonPerDay, cap: sandboxCap(env.SANDBOX_DAILY_CAP) }));
	}
	if (m === 'GET' && p === '/artifacts') {
		const actor = await db.actorHash(email || 'service');
		const t1 = Date.now();
		const [commits, n] = await Promise.all([db.artifactCommits(env.DB), db.artifactAttempts(env.DB, actor)]);
		emit({ hop: 'd1', name: 'd1.studio.read', detail: { rows: commits.length, table: 'studio_artifact_commits' }, ms: Date.now() - t1, ray });
		return page('Artifacts', '/artifacts', artifactsPage({ on: !!env.ARTIFACTS, repo: ART_REPO, commits, mine: n.mine, all: n.all, perDay: ART_PER_ACTOR_PER_DAY, cap: artCap(env.ARTIFACTS_DAILY_CAP) }));
	}
	const av = p.match(/^\/artifacts\/v\/([0-9a-f]{40})$/);
	if (m === 'GET' && av && isSha(av[1])) {
		const c = await db.artifactCommit(env.DB, av[1]);
		if (!c) {
			return page('Not found', '/artifacts', messagePage('Version not found', 'That commit is not in the Studio outputs index.', { cta: { href: '/artifacts', label: 'Back to Artifacts' } }), 404);
		}
		let content: string | null = null;
		const t1 = Date.now();
		if (env.ARTIFACTS) {
			try {
				content = await readVersion(env.ARTIFACTS, c.sha, c.path);
				emit({ hop: 'artifacts', name: content === null ? 'artifacts.file.missing' : 'artifacts.file.read', detail: { repo: ART_REPO, op: 'readFile', path: c.path, version: c.version, sha: c.sha.slice(0, 7) }, ms: Date.now() - t1, ray });
			} catch (err) {
				emit({ hop: 'artifacts', name: 'artifacts.read.failed', detail: { repo: ART_REPO, error: safeArtError(err) }, ms: Date.now() - t1, ray });
			}
		}
		const siblings = (await db.artifactCommits(env.DB, 200)).filter((x) => x.path === c.path);
		return page(c.title, '/artifacts', artifactVersionPage(c, content, siblings));
	}
	if (m === 'GET' && p === '/usage') {
		const actor = await db.actorHash(email || 'service');
		const t1 = Date.now();
		const [u, b] = await Promise.all([db.usage(env.DB), db.budget(env.DB, actor, 0)]);
		emit({ hop: 'd1', name: 'd1.studio.read', detail: { rows: u.recent.length }, ms: Date.now() - t1, ray });
		return page('Usage', '/usage', usagePage(u, b));
	}

	// Footer verify: summary of one gateway log for a Studio answer (metadata.app must be Studio; no prompt text).
	if (m === 'GET' && p.startsWith('/api/aig/log/')) {
		return (await aigLogResponse(env.AI as never, p, ['Studio'])) as Response;
	}
	if (m === 'POST' && p.startsWith('/api/')) {
		if (!email) {
			// Service tokens are machine-to-machine only; model calls need a person behind them.
			emit({ hop: 'worker', name: 'app.identity.required', detail: { reason: 'no_email_claim' }, blocked: true, ray });
			return json({ error: 'identity_required', message: 'Model calls need a signed-in person (Access identity with e-mail).' }, 403);
		}
		const c: Ctx = { env, ctx, emit, ray, actor: await db.actorHash(email), started: Date.now() };
		const parsed = await readJson(request);
		if (!parsed.ok) {
			return parsed.res;
		}
		const body = parsed.body;
		if (p === '/api/playground') {
			return playground(c, body);
		}
		if (p === '/api/compare') {
			return compare(c, body);
		}
		if (p === '/api/rag') {
			return rag(c, body);
		}
		if (p === '/api/kb/index') {
			return indexKb(c);
		}
		if (p === '/api/agent') {
			return agent(c, body);
		}
		if (p === '/api/artifacts/save') {
			return saveArtifact(c, body);
		}
		if (p === '/api/sandbox/rerun') {
			return rerunSandbox(c, body);
		}
		if (p === '/api/aisearch/sync') {
			const r = await syncAiSearch(env, emit, ray);
			return 'error' in r ? json(r, r.error === 'not_configured' ? 503 : 502) : json(r);
		}
	}

	return wantsJson ? json({ error: 'not_found' }, 404) : page('Not found', undefined, messagePage('Not found', 'That page does not exist.', { cta: { href: '/', label: 'Back to the Studio' } }), 404);
}

/* ------------------------------------------------------------------ playground (streaming) */
async function playground(c: Ctx, body: Record<string, unknown>): Promise<Response> {
	const model = body.model;
	if (!isModel(model)) {
		return json({ error: 'bad_model', message: 'Pick one of the listed models.' }, 400);
	}
	const prompt = textField(body.prompt, LIMITS.promptChars, true, 'The prompt');
	const system = textField(body.system, LIMITS.systemChars, false, 'The system prompt');
	if (!prompt.ok || !system.ok) {
		return json({ error: 'bad_request', message: !prompt.ok ? prompt.message : (system as { message: string }).message }, 400);
	}
	const blocked = await screen(c, 'playground', [prompt.text, system.text]);
	if (blocked) {
		return blocked;
	}
	const guardOn = body.guard !== false;
	const limited = await limit(c, guardOn ? 2 : 1, 'playground');
	if (limited) {
		return limited;
	}
	const g = await runGuard(c, 'playground', [system.text, prompt.text].filter(Boolean).join('\n\n'), guardOn);
	if (g.res) {
		return g.res;
	}
	const messages = [...(system.text ? [{ role: 'system', content: system.text }] : []), { role: 'user', content: prompt.text }];
	const input = { messages, max_tokens: maxTokensFor(model, body.max_tokens), temperature: clampTemp(body.temperature), stream: true };
	const fp = await fingerprint({ model, input });
	toGateway(c, 'playground');
	const t0 = Date.now();
	let upstream: unknown;
	try {
		upstream = await c.env.AI.run(model as never, input as never, gatewayOpts('playground') as never);
	} catch (e) {
		const reason = classify(String((e as Error)?.message || e));
		await db.logRun(c.env.DB, { actor: c.actor, mode: 'playground', model, status: 'error', reason, latencyMs: Date.now() - t0, ray: c.ray });
		gatewayError(c, 'playground', reason);
		return json({ error: 'model_error', message: reason, guard: g.info }, reason.startsWith('rate_limited') ? 429 : 502);
	}
	const logId = c.env.AI.aiGatewayLogId || null;

	const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
	const writer = writable.getWriter();
	const enc = new TextEncoder();
	let open = true;
	const send = async (o: unknown) => {
		if (!open) {
			return;
		}
		try {
			await writer.write(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
		} catch {
			open = false; // the browser went away (Stop button or closed tab)
		}
	};
	c.ctx.waitUntil(
		(async () => {
			const parser = new StreamParser();
			let ttft: number | null = null;
			let error: string | undefined;
			let chars = 0;
			await send({ guard: g.info });
			if (upstream instanceof ReadableStream) {
				const reader = (upstream as ReadableStream<Uint8Array>).getReader();
				const dec = new TextDecoder();
				try {
					while (true) {
						const { done, value } = await reader.read();
						if (done) {
							break;
						}
						for (const ev of parser.feed(dec.decode(value, { stream: true }))) {
							if (ev.t && ttft === null) {
								ttft = Date.now() - t0;
							}
							chars += (ev.t || '').length;
							await send(ev);
						}
						if (!open) {
							await reader.cancel().catch(() => {});
							break;
						}
					}
					for (const ev of parser.feed('\n')) {
						await send(ev);
					}
				} catch (e) {
					error = classify(String((e as Error)?.message || e));
				}
			} else {
				// A non-stream body (for example an AI Gateway cache entry stored as JSON): forward it as one chunk.
				const r = parseResponse(upstream);
				ttft = Date.now() - t0;
				if (r.reasoning) {
					await send({ r: r.reasoning });
				}
				await send({ t: r.text });
				chars = r.text.length;
				parser.model = r.model;
				parser.setUsage(r.usage);
			}
			const usage = parser.usage();
			const latencyMs = Date.now() - t0;
			const runId = await db
				.logRun(c.env.DB, { actor: c.actor, mode: 'playground', model, status: error ? 'error' : 'ok', reason: error || (!open ? 'stopped by user' : null), tokensIn: usage.tokensIn, tokensOut: usage.tokensOut, neurons: usage.neurons, latencyMs, logId, ray: c.ray })
				.catch(() => 0);
			if (error) {
				gatewayError(c, 'playground', error);
				await send({ error });
			} else {
				fromProvider(c, 'playground', parser.model || model, usage, latencyMs);
			}
			const aig = directFooter({ identity: studioMetadata('playground'), model: parser.model || model, latencyMs, logId, neurons: usage.neurons, costUsd: costUsd(usage.neurons), fingerprint: fp, guard: g.info });
			await send({ done: true, model: parser.model || model, latencyMs, ttftMs: ttft, usage, costUsd: costUsd(usage.neurons), guard: g.info, chars, aig });
			if (open) {
				await writer.close().catch(() => {});
			}
			c.emit({ hop: 'response', name: 'response.sent', detail: { path: '/api/playground', status: 200, stream: true }, ms: Date.now() - c.started, ray: c.ray });
			afterLog(c, runId, logId);
		})(),
	);
	return new Response(readable, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', [STREAM_HEADER]: '1' } });
}

/* ------------------------------------------------------------------ compare (parallel) */
async function compare(c: Ctx, body: Record<string, unknown>): Promise<Response> {
	const models = [...new Set(Array.isArray(body.models) ? body.models : [])].filter(isModel);
	if (!models.length || models.length > LIMITS.compareMax) {
		return json({ error: 'bad_models', message: `Pick 1 to ${LIMITS.compareMax} of the listed models.` }, 400);
	}
	const prompt = textField(body.prompt, LIMITS.promptChars, true, 'The prompt');
	if (!prompt.ok) {
		return json({ error: 'bad_request', message: prompt.message }, 400);
	}
	const blocked = await screen(c, 'compare', [prompt.text]);
	if (blocked) {
		return blocked;
	}
	const guardOn = body.guard !== false;
	const limited = await limit(c, models.length + (guardOn ? 1 : 0), 'compare');
	if (limited) {
		return limited;
	}
	const g = await runGuard(c, 'compare', prompt.text, guardOn);
	if (g.res) {
		return g.res;
	}
	const t0 = Date.now();
	const ai = noLogAi(c.env);
	const results = await Promise.all(models.map((id) => tracked(c, ai, 'compare', id, { messages: [{ role: 'user', content: prompt.text }], max_tokens: maxTokensFor(id) })));
	return json({
		guard: g.info,
		wallMs: Date.now() - t0,
		results: results.map((r, i) => ({
			id: models[i],
			label: MODEL_BY_ID.get(models[i])?.label || models[i],
			ok: r.ok,
			error: r.error,
			text: r.text,
			reasoning: r.reasoning,
			model: r.model || models[i],
			latencyMs: r.latencyMs,
			usage: r.usage,
			costUsd: costUsd(r.usage.neurons),
			aig: directFooter({
				identity: studioMetadata('compare'), model: r.model || models[i], latencyMs: r.latencyMs, logId: null, neurons: r.usage.neurons, costUsd: costUsd(r.usage.neurons), guard: g.info,
				noLogReason: 'parallel calls share one log-id slot on the binding, so there is no per-model log id; cache status per call is in the gateway logs (filter app=Studio, mode=compare)',
			}),
		})),
	});
}

/* ------------------------------------------------------------------ RAG */
type Engine = 'vectorize' | 'aisearch' | 'both';
const isEngine = (v: unknown): v is Engine => v === 'vectorize' || v === 'aisearch' || v === 'both';

/** Managed retrieval (Wave 2): one AI Search hybrid query, capped and counted before it runs. */
async function retrieveManaged(c: Ctx, query: string): Promise<{ chunks: ManagedChunk[]; ms: number }> {
	const rid = await db.reserveAiSearchQuery(c.env.DB, c.actor);
	const t0 = Date.now();
	try {
		const r = await c.env.AI_SEARCH!.search(searchRequest(query));
		const chunks = toManagedChunks(r);
		const ms = Date.now() - t0;
		c.ctx.waitUntil(db.finishAiSearchQuery(c.env.DB, rid, 'ok').catch(() => {}));
		c.emit({ hop: 'aisearch', name: 'aisearch.search', detail: { instance: AISEARCH.instance, retrieval: 'hybrid', topK: AISEARCH.topK, results: chunks.length, best: chunks[0] ? Math.round(chunks[0].score * 1000) / 1000 : null }, ms, ray: c.ray });
		return { chunks, ms };
	} catch (e) {
		c.ctx.waitUntil(db.finishAiSearchQuery(c.env.DB, rid, 'error').catch(() => {}));
		c.emit({ hop: 'aisearch', name: 'aisearch.search.failed', detail: { instance: AISEARCH.instance, error: String((e as Error)?.message || e).slice(0, 60) }, ms: Date.now() - t0, ray: c.ray });
		throw e;
	}
}

async function rag(c: Ctx, body: Record<string, unknown>): Promise<Response> {
	const q = textField(body.question, 1000, true, 'The question');
	if (!q.ok) {
		return json({ error: 'bad_request', message: q.message }, 400);
	}
	const engine: Engine = isEngine(body.engine) ? body.engine : 'vectorize';
	const useDiy = engine !== 'aisearch';
	const useManaged = engine !== 'vectorize';
	if (useDiy && !c.env.VECTORS) {
		return json({ error: 'not_configured', message: 'The Vectorize binding is missing.' }, 503);
	}
	if (useManaged && !c.env.AI_SEARCH) {
		return json({ error: 'not_configured', message: 'The AI Search binding is not attached to this Worker.' }, 503);
	}
	const blocked = await screen(c, 'rag', [q.text]);
	if (blocked) {
		return blocked;
	}
	if (useDiy) {
		const kb = await db.kbStatus(c.env.DB);
		if (!kb.chunks) {
			return json({ error: 'not_indexed', message: 'The knowledge base is empty. Use "Re-index from R2" first.' }, 409);
		}
	}
	if (useManaged) {
		const n = await db.aiSearchCounts(c.env.DB, c.actor);
		const cap = aiSearchCapCheck(n, aiSearchCap(c.env.AISEARCH_DAILY_CAP));
		if (!cap.ok) {
			c.emit({ hop: 'aisearch', name: 'app.aisearch.capped', detail: { reason: `${cap.scope}_daily_cap` }, blocked: true, ray: c.ray });
			return json({ error: 'daily_cap', message: cap.scope === 'person' ? `AI Search is limited to ${AISEARCH.perPersonPerDay} questions per person per 24 h.` : 'The Studio reached its daily AI Search limit.' }, 429);
		}
	}
	const guardOn = body.guard !== false;
	const baseline = body.baseline === true;
	const limited = await limit(c, (useDiy ? 2 : 0) + (useManaged ? 1 : 0) + (guardOn ? 1 : 0) + (baseline ? 1 : 0), 'rag');
	if (limited) {
		return limited;
	}
	const g = await runGuard(c, 'rag', q.text, guardOn);
	if (g.res) {
		return g.res;
	}
	const ragFooter = (r: CallResult, logId: string | null, gi: GuardInfo) =>
		directFooter({ identity: studioMetadata('rag'), model: r.model || RAG_MODEL, latencyMs: r.latencyMs, logId, neurons: r.usage.neurons, costUsd: costUsd(r.usage.neurons), guard: gi, noLogReason: 'second call in this request; its log id is not captured (see the gateway logs, mode=rag)' });
	const view = (r: CallResult) => ({ ok: r.ok, error: r.error, text: r.text, model: r.model || RAG_MODEL, latencyMs: r.latencyMs, usage: r.usage, costUsd: costUsd(r.usage.neurons) });
	const gen = { max_tokens: 400, temperature: 0.2 };
	let diy: Record<string, unknown> | null = null;
	if (useDiy) {
		const t0 = Date.now();
		const found = await retrieve(c, 'rag', q.text, LIMITS.ragTopK);
		const retrievalMs = Date.now() - t0;
		const main = await tracked(c, c.env.AI as unknown as AiLike, 'rag', RAG_MODEL, { messages: ragMessages(q.text, found.chunks), ...gen });
		afterLog(c, main.runId, main.logId);
		diy = {
			engine: 'vectorize',
			answer: { ...view(main), guard: g.info, aig: ragFooter(main, main.logId, g.info) },
			cited: citationsUsed(main.text, found.chunks.length),
			sources: found.chunks.map((ch) => ({ title: ch.title, heading: ch.heading, text: ch.text, score: ch.score })),
			retrieval: { neurons: found.usage.neurons, ms: retrievalMs },
		};
	}
	let managed: Record<string, unknown> | null = null;
	if (useManaged) {
		let found: { chunks: ManagedChunk[]; ms: number };
		try {
			found = await retrieveManaged(c, q.text);
		} catch {
			return json({ error: 'aisearch_error', message: 'AI Search did not answer. The failure was logged; try again shortly.', ...(diy || {}) }, 502);
		}
		// parallel-safe wrapper when the DIY call above already used env.AI's log ID
		const main = await tracked(c, useDiy ? noLogAi(c.env) : (c.env.AI as unknown as AiLike), 'rag', RAG_MODEL, { messages: ragMessages(q.text, found.chunks), ...gen });
		if (!useDiy) {
			afterLog(c, main.runId, main.logId);
		}
		managed = {
			engine: 'aisearch',
			answer: { ...view(main), guard: g.info, aig: ragFooter(main, useDiy ? null : main.logId, g.info) },
			cited: citationsUsed(main.text, found.chunks.length),
			sources: found.chunks.map((ch) => ({ title: ch.title, heading: ch.heading, text: ch.text, score: ch.score, key: ch.key, ...(ch.vector != null ? { vector: ch.vector } : {}), ...(ch.keyword != null ? { keyword: ch.keyword } : {}) })),
			retrieval: { ms: found.ms, instance: AISEARCH.instance, mode: 'hybrid' },
		};
	}
	let base: (CallResult & { runId: number }) | null = null;
	if (baseline) {
		base = await tracked(c, noLogAi(c.env), 'rag', RAG_MODEL, {
			messages: [
				{ role: 'system', content: 'Answer briefly, in under 120 words.' },
				{ role: 'user', content: q.text },
			],
			max_tokens: 300,
			temperature: 0.2,
		});
	}
	const primary = (diy || managed)!;
	return json({ guard: g.info, ...primary, engine, managed: diy ? managed : null, baseline: base ? view(base) : null });
}

/* ------------------------------------------------------------------ knowledge-base indexing */
export async function indexKb(c: Ctx): Promise<Response> {
	if (!c.env.VECTORS || !c.env.MEDIA) {
		return json({ error: 'not_configured', message: 'The Vectorize or R2 binding is missing.' }, 503);
	}
	const limited = await limit(c, 1, 'index');
	if (limited) {
		return limited;
	}
	const runId = await db.claimIndex(c.env.DB);
	if (!runId) {
		c.emit({ hop: 'worker', name: 'app.index.limited', detail: { reason: `once per ${LIMITS.indexEveryMinutes} min` }, blocked: true, ray: c.ray });
		return json({ error: 'rate_limited', message: `Re-indexing is limited to once every ${LIMITS.indexEveryMinutes} minutes.` }, 429);
	}
	const t0 = Date.now();
	try {
		const list = await c.env.MEDIA.list({ prefix: KB_PREFIX, limit: 20 });
		const chunks: KbChunk[] = [];
		let docs = 0;
		for (const o of list.objects) {
			const mm = KB_KEY.exec(o.key);
			if (!mm || o.size > 50_000) {
				continue;
			}
			const obj = await c.env.MEDIA.get(o.key);
			if (!obj) {
				continue;
			}
			docs++;
			chunks.push(...chunkDoc(mm[1], await obj.text()));
		}
		c.emit({ hop: 'r2', name: 'r2.studio.kb', detail: { prefix: KB_PREFIX, objects: docs }, ms: Date.now() - t0, ray: c.ray });
		const capped = chunks.slice(0, 200);
		if (!capped.length) {
			await db.finishIndex(c.env.DB, runId, 'error');
			return json({ error: 'empty', message: 'No knowledge-base documents found in R2 under studio/kb/.' }, 409);
		}
		let usage = zero();
		const vectors: VectorizeVector[] = [];
		for (let i = 0; i < capped.length; i += 50) {
			const batch = capped.slice(i, i + 50);
			toGateway(c, 'embed');
			const em = await embed(c.env.AI as unknown as AiLike, batch.map(embedText));
			fromProvider(c, 'embed', EMBED_MODEL, em.usage, em.latencyMs);
			usage = add(usage, em.usage);
			if (em.vectors.length !== batch.length) {
				throw new Error('embedding count mismatch');
			}
			batch.forEach((ch, j) => vectors.push({ id: ch.id, values: em.vectors[j], metadata: { doc: ch.doc, ord: ch.ord } }));
		}
		const old = await db.chunkIds(c.env.DB);
		const t1 = Date.now();
		await c.env.VECTORS.upsert(vectors);
		const keep = new Set(vectors.map((v) => v.id));
		const stale = old.filter((id) => !keep.has(id));
		if (stale.length) {
			await c.env.VECTORS.deleteByIds(stale);
		}
		c.emit({ hop: 'vectorize', name: 'vectorize.upsert', detail: { index: 'cfplat-studio-kb', upserted: vectors.length, deleted: stale.length }, ms: Date.now() - t1, ray: c.ray });
		const t2 = Date.now();
		await db.replaceChunks(c.env.DB, capped, runId);
		c.emit({ hop: 'd1', name: 'd1.studio.index', detail: { rows: capped.length }, ms: Date.now() - t2, ray: c.ray });
		await db.logRun(c.env.DB, { actor: c.actor, mode: 'index', model: EMBED_MODEL, status: 'ok', tokensIn: usage.tokensIn, neurons: usage.neurons, latencyMs: Date.now() - t0, ray: c.ray });
		return json({ ok: true, docs, chunks: capped.length, neurons: usage.neurons, ms: Date.now() - t0 });
	} catch (e) {
		await db.finishIndex(c.env.DB, runId, 'error').catch(() => {});
		await db.logRun(c.env.DB, { actor: c.actor, mode: 'index', model: EMBED_MODEL, status: 'error', reason: String((e as Error)?.message || e).slice(0, 120), latencyMs: Date.now() - t0, ray: c.ray }).catch(() => 0);
		console.error('cfplat-studio index failed', JSON.stringify({ error: String(e).slice(0, 200) }));
		return json({ error: 'index_failed', message: 'Indexing failed and was logged. Try again in a few minutes.' }, 502);
	}
}

/* ------------------------------------------------------------------ agent */
export const AGENT_KB_SEARCHES = 3;

async function agent(c: Ctx, body: Record<string, unknown>): Promise<Response> {
	const task = textField(body.task, 1000, true, 'The task');
	if (!task.ok) {
		return json({ error: 'bad_request', message: task.message }, 400);
	}
	const blocked = await screen(c, 'agent', [task.text]);
	if (blocked) {
		return blocked;
	}
	const guardOn = body.guard !== false;
	const limited = await limit(c, LIMITS.agentSteps + AGENT_KB_SEARCHES + (guardOn ? 1 : 0), 'agent');
	if (limited) {
		return limited;
	}
	const g = await runGuard(c, 'agent', task.text, guardOn);
	if (g.res) {
		return g.res;
	}
	const t0 = Date.now();
	let usage = zero();
	let searches = 0;
	const which: SandboxEnv = isSandboxEnv(body.sandbox) ? body.sandbox : 'isolate';
	const runs: Array<Pick<SandboxRun, 'ok' | 'env' | 'ms' | 'cold' | 'runtime' | 'error' | 'withheld' | 'output'> & { id?: string }> = [];
	const ai = c.env.AI as unknown as AiLike;
	const result = await runAgent(
		{
			call: async (model, input) => {
				const r = await tracked(c, ai, 'agent', model, input);
				usage = add(usage, r.usage);
				return r;
			},
			tools: {
				search_knowledge_base: async (args) => {
					if (!c.env.VECTORS) {
						return { error: 'knowledge base not configured' };
					}
					if (++searches > AGENT_KB_SEARCHES) {
						return { error: `search limit reached (${AGENT_KB_SEARCHES} per task)` };
					}
					const query = String(args.query || '').trim();
					if (!query || !validateSyntheticField(query).ok) {
						return { error: 'empty or refused query' };
					}
					const found = await retrieve(c, 'agent', query, 3);
					usage = add(usage, found.usage);
					return { source: 'Vectorize cfplat-studio-kb + D1 studio_chunks', results: found.chunks.map((ch) => ({ doc: ch.title, section: ch.heading, text: ch.text })) };
				},
				get_menu: async (args) => {
					const t1 = Date.now();
					const r = await db.menuTool(c.env.DB, args.category);
					c.emit({ hop: 'd1', name: 'd1.menu.read', detail: { tool: 'get_menu' }, ms: Date.now() - t1, ray: c.ray });
					return r;
				},
				get_store_products: async (args) => {
					const t1 = Date.now();
					const r = await db.productsTool(c.env.DB, args.search);
					c.emit({ hop: 'd1', name: 'd1.catalog.read', detail: { tool: 'get_store_products' }, ms: Date.now() - t1, ray: c.ray });
					return r;
				},
				run_code: async (args) => {
					if (runs.length >= SANDBOX.perTask) {
						return { error: `run_code limit reached (${SANDBOX.perTask} per task)` };
					}
					const r = await sandboxRun(c, which, args.code, 'agent');
					runs.push({ id: r.id, ok: r.ok, env: r.env, ms: r.ms, cold: r.cold, runtime: r.runtime, output: r.output, ...(r.error ? { error: r.error } : {}), ...(r.withheld ? { withheld: true } : {}) });
					return { sandbox: r.runtime, ok: r.ok, result: r.output, logs: r.logs, ...(r.error ? { error: r.error } : {}) };
				},
			},
		},
		task.text,
	);
	const usageAll = add(usage, g.usage);
	// Keep the answer server-side so "Save to Artifacts" commits what the model produced (Wave 1).
	let outputId: string | null = null;
	if (result.answer && !result.error) {
		outputId = `ao_${crypto.randomUUID().replace(/-/g, '')}`;
		const tools = [...new Set(result.trace.map((t) => t.tool))].join(',');
		await db.saveAgentOutput(c.env.DB, { id: outputId, actor: c.actor, task: task.text, answer: String(result.answer).slice(0, 12_000), model: AGENT_MODEL, tools }).catch(() => {
			outputId = null;
		});
	}
	return json({
		outputId,
		answer: result.answer,
		error: result.error,
		trace: result.trace,
		calls: result.calls.length + Math.min(searches, AGENT_KB_SEARCHES) + (g.info.on ? 1 : 0),
		model: AGENT_MODEL,
		ms: Date.now() - t0,
		usage: usageAll,
		costUsd: costUsd(usageAll.neurons),
		guard: g.info,
		aig: directFooter({
			identity: studioMetadata('agent'), model: AGENT_MODEL, latencyMs: Date.now() - t0, logId: null, neurons: usageAll.neurons, costUsd: costUsd(usageAll.neurons), guard: g.info,
			calls: Math.max(1, result.calls.length + Math.min(searches, AGENT_KB_SEARCHES) + (g.info.on ? 1 : 0)),
			noLogReason: 'agent loop: every model call has its own gateway log (filter app=Studio, mode=agent)',
		}),
		sandbox: { env: which, runs },
	});
}

/* ------------------------------------------------------------------ Sandboxes (Wave 2) */
/** One sandbox run: code gate → caps (reserved first, failures count) → synthetic snapshot → run → screen → board. */
async function sandboxRun(c: Ctx, which: SandboxEnv, codeIn: unknown, origin: 'agent' | 'rerun'): Promise<SandboxRun & { id?: string }> {
	const refuse = (error: string, event: string): SandboxRun => {
		c.emit({ hop: 'sandbox', name: event, detail: { env: which, reason: error.slice(0, 60) }, blocked: true, ray: c.ray });
		return { ok: false, env: which, output: '', logs: [], error, ms: 0, runtime: RUNTIME_LABEL[which] };
	};
	const chk = checkCode(codeIn);
	if (!chk.ok) {
		return refuse(chk.reason, 'sandbox.refused');
	}
	if (which === 'isolate' ? !c.env.LOADER : !c.env.SANDBOX) {
		return refuse('this sandbox is not configured on the Worker', 'sandbox.unavailable');
	}
	const n = await db.sandboxCounts(c.env.DB, c.actor, which);
	const cap = sandboxCapCheck(n, sandboxCap(c.env.SANDBOX_DAILY_CAP));
	if (!cap.ok) {
		return refuse(cap.scope === 'person' ? `daily limit reached (${SANDBOX.perPersonPerDay} runs per person per 24 h)` : `the Studio reached its daily ${which} sandbox limit`, 'app.sandbox.capped');
	}
	const id = `sb_${crypto.randomUUID().replace(/-/g, '')}`;
	await db.reserveSandboxRun(c.env.DB, { id, actor: c.actor, env: which, code: chk.code, origin });
	const t1 = Date.now();
	const data = await db.sandboxSnapshot(c.env.DB);
	c.emit({ hop: 'd1', name: 'd1.sandbox.snapshot', detail: { menu: data.menu.length, products: data.products.length }, ms: Date.now() - t1, ray: c.ray });
	const t0 = Date.now();
	const raw = which === 'isolate' ? await runIsolate(c.env.LOADER!, chk.code, data) : await runLinux(c.env.SANDBOX!, c.actor, chk.code, data);
	const run = screenRun(which, raw, Date.now() - t0);
	c.ctx.waitUntil(db.finishSandboxRun(c.env.DB, id, { status: run.withheld ? 'withheld' : run.ok ? 'ok' : 'error', ms: run.ms, cold: run.cold, outChars: run.output.length }).catch(() => {}));
	c.emit({
		hop: 'sandbox',
		name: run.withheld ? 'sandbox.output.withheld' : run.ok ? 'sandbox.run.ok' : 'sandbox.run.failed',
		detail: { env: which, runtime: which === 'isolate' ? 'dynamic-worker' : 'container', ...(which === 'linux' ? { cold: !!run.cold } : {}), out: run.output.length, origin, ...(run.ok ? {} : { error: String(run.error || '').slice(0, 60) }) },
		ms: run.ms,
		blocked: !!run.withheld,
		ray: c.ray,
	});
	return { ...run, id };
}

/** Re-run code the model already wrote (looked up server-side by id, caller's own, < 1 h old) in either sandbox. */
async function rerunSandbox(c: Ctx, body: Record<string, unknown>): Promise<Response> {
	const id = String(body.run_id || '');
	if (!/^sb_[0-9a-f]{32}$/.test(id) || !isSandboxEnv(body.env)) {
		return json({ error: 'bad_request', message: 'Run the agent with run_code first, then pick a sandbox.' }, 400);
	}
	const row = await db.sandboxRunFor(c.env.DB, c.actor, id);
	if (!row) {
		return json({ error: 'not_found', message: 'That run is not yours or is more than an hour old. Run the task again.' }, 404);
	}
	const run = await sandboxRun(c, body.env, row.code, 'rerun');
	return json({ run, code: row.code, from: row.env }, run.ok || run.error ? 200 : 502);
}

/* ------------------------------------------------------------------ AI Search sync (Wave 2) */
type SyncResult = { ok: true; uploaded: number; unchanged: number; removed: number; errors: number; ms: number } | { error: string; message?: string };

/** Push new/changed handbook docs from R2 into the instance's built-in storage (never gives AI Search the bucket). */
export async function syncAiSearch(env: StudioEnv, emit: Emitter, ray?: string): Promise<SyncResult> {
	if (!env.AI_SEARCH || !env.MEDIA) {
		return { error: 'not_configured', message: 'The AI Search or R2 binding is missing.' };
	}
	const inst = env.AI_SEARCH;
	const t0 = Date.now();
	const list = await env.MEDIA.list({ prefix: KB_PREFIX, limit: AISEARCH.maxDocs });
	const docs: Array<{ key: string; sha: string; text: string }> = [];
	for (const o of list.objects) {
		const mm = KB_KEY.exec(o.key);
		if (!mm || o.size > AISEARCH.maxDocBytes) {
			continue;
		}
		const obj = await env.MEDIA.get(o.key);
		if (obj) {
			const text = await obj.text();
			docs.push({ key: `${mm[1]}.md`, sha: await sha256Hex(text), text });
		}
	}
	const plan = planSync(docs, await db.aiSearchDocs(env.DB));
	let errors = 0;
	for (const r of plan.remove) {
		if (r.item_id) {
			await inst.items.delete(r.item_id).catch(() => {});
		}
		await db.deleteAiSearchDoc(env.DB, r.key);
	}
	for (const u of plan.upload) {
		try {
			if (u.replaces) {
				await inst.items.delete(u.replaces).catch(() => {});
			}
			let info: AiSearchItemInfo;
			try {
				info = await inst.items.upload(u.key, u.text);
			} catch (first) {
				// lost sync state: an item with this key may already exist; remove it and try once more
				const ex = await inst.items.list({ key: u.key }).catch(() => null);
				if (!ex?.result?.length) {
					throw first;
				}
				for (const it of ex.result) {
					await inst.items.delete(it.id).catch(() => {});
				}
				info = await inst.items.upload(u.key, u.text);
			}
			await db.upsertAiSearchDoc(env.DB, { key: u.key, sha: u.sha, item_id: info.id, status: info.status });
		} catch (e) {
			errors++;
			console.warn('aisearch upload failed', JSON.stringify({ key: u.key, error: String((e as Error)?.message || e).slice(0, 160) }));
			await db.upsertAiSearchDoc(env.DB, { key: u.key, sha: u.sha, item_id: null, status: 'error' });
		}
	}
	const out = { ok: true as const, uploaded: plan.upload.length - errors, unchanged: plan.unchanged.length, removed: plan.remove.length, errors, ms: Date.now() - t0 };
	emit({ hop: 'aisearch', name: errors ? 'aisearch.items.sync_failed' : 'aisearch.items.synced', detail: { instance: AISEARCH.instance, uploaded: out.uploaded, unchanged: out.unchanged, removed: out.removed, errors }, ms: out.ms, blocked: false, ray });
	return out;
}

/** On page view: refresh queued/running item statuses from AI Search (one list call, 2 s budget, failures ignored). */
async function refreshItemStatus(env: StudioEnv, docs: db.AiSearchDoc[]): Promise<db.AiSearchDoc[]> {
	if (!env.AI_SEARCH || !docs.some((d) => d.status === 'queued' || d.status === 'running')) {
		return docs;
	}
	try {
		const r = await Promise.race([env.AI_SEARCH.items.list({ per_page: 50 }), new Promise<null>((res) => setTimeout(() => res(null), 2000))]);
		if (!r) {
			return docs;
		}
		const byId = new Map(r.result.map((i) => [i.id, i.status]));
		const out = docs.map((d) => (d.item_id && byId.has(d.item_id) ? { ...d, status: String(byId.get(d.item_id)) } : d));
		await Promise.all(out.filter((d, i) => d.status !== docs[i].status).map((d) => db.upsertAiSearchDoc(env.DB, d))).catch(() => {});
		return out;
	} catch {
		return docs;
	}
}

/* ------------------------------------------------------------------ Artifacts: save an agent output (Wave 1) */
async function saveArtifact(c: Ctx, body: Record<string, unknown>): Promise<Response> {
	if (!c.env.ARTIFACTS) {
		return json({ error: 'not_configured', message: 'The Artifacts binding is not attached to this Worker.' }, 503);
	}
	const id = String(body.output_id || '');
	if (!/^ao_[0-9a-f]{32}$/.test(id)) {
		return json({ error: 'bad_request', message: 'Run the agent first, then save its answer.' }, 400);
	}
	const out = await db.agentOutputFor(c.env.DB, c.actor, id);
	if (!out) {
		return json({ error: 'not_found', message: 'That answer is not yours or is more than an hour old. Run the task again.' }, 404);
	}
	const blocked = await screen(c, 'agent', [out.task, out.answer]);
	if (blocked) {
		return blocked;
	}
	const n = await db.artifactAttempts(c.env.DB, c.actor);
	const cap = artCapCheck(n.mine, n.all, artCap(c.env.ARTIFACTS_DAILY_CAP));
	if (!cap.ok) {
		c.emit({ hop: 'worker', name: 'app.artifacts.capped', detail: { reason: `${cap.scope}_daily_cap`, mine: n.mine, all: n.all }, blocked: true, ray: c.ray });
		return json({ error: 'daily_cap', message: cap.scope === 'person' ? `You can save ${ART_PER_ACTOR_PER_DAY} outputs per 24 hours.` : 'The Studio reached its daily Artifacts save limit.' }, 429);
	}
	const rid = await db.reserveArtifactAttempt(c.env.DB, c.actor);
	const path = outputPath(slugify(out.task));
	const version = await db.nextVersion(c.env.DB, path);
	const content = outputMarkdown({ task: out.task, answer: out.answer, model: out.model, tools: out.tools ? out.tools.split(',') : [], runId: out.id, version, at: new Date().toISOString() });
	const t0 = Date.now();
	try {
		const r = await commitOutput(c.env.ARTIFACTS, path, content, `${version === 1 ? 'Add' : 'Update'} ${path} (v${version})`);
		await db.recordCommit(c.env.DB, { sha: r.sha, path, title: out.task.slice(0, 120), version, actor: c.actor, output_id: out.id, bytes: r.bytes, ms: r.ms });
		c.ctx.waitUntil(db.finishArtifactAttempt(c.env.DB, rid, 'ok').catch(() => {}));
		c.emit({ hop: 'artifacts', name: 'artifacts.commit.pushed', detail: { repo: ART_REPO, op: r.firstCommit ? 'init + push' : 'clone + push', path, version, sha: r.sha.slice(0, 7), bytes: r.bytes, created: r.created }, ms: r.ms, ray: c.ray });
		return json({ sha: r.sha, path, version, bytes: r.bytes, ms: r.ms, repo: ART_REPO });
	} catch (err) {
		const why = safeArtError(err);
		const conflict = why.includes('artifacts_conflict');
		console.warn('artifacts save failed', JSON.stringify({ why, ms: Date.now() - t0, ray: c.ray }));
		c.ctx.waitUntil(db.finishArtifactAttempt(c.env.DB, rid, conflict ? 'conflict' : 'error').catch(() => {}));
		c.emit({ hop: 'artifacts', name: 'artifacts.commit.failed', detail: { repo: ART_REPO, error: why }, ms: Date.now() - t0, ray: c.ray });
		return json({ error: conflict ? 'conflict' : 'artifacts_error', message: conflict ? 'Someone saved at the same moment. Press Save again.' : `Artifacts did not accept the commit (${why}).` }, conflict ? 409 : 502);
	}
}
