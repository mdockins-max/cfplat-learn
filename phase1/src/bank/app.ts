/**
 * cfplat-bank — bank.md2labs.com (Phase 6). Synthetic banking vertical.
 *
 * Layers on every request:
 *   1. Cloudflare Access at the edge (deny by default), and the Access JWT is verified again here (aud = bank app).
 *   2. Inner synthetic customer session (hashed token in D1). Employee-only admin is re-checked server-side.
 *   3. State-changing requests must be same-origin POSTs (Origin check), plus SameSite cookies.
 * Pure logic lives in rules.ts / plans.ts / audit.ts (unit-tested). The Workflow class lives in settle.ts.
 */
import { extractAccessJwt, verifyAccessJwt, type AccessClaims } from '../access';
import { cspDetail, fetchDest, isSubresource, makeEmitter, quietEmitter, type Emitter } from '../journey/emit';
import * as aig from '../store/assistant';
import { aigLogResponse, routeFooter } from '../store/aigfooter';
import { layout, messagePage } from '../store/html';
import { hashPassword, newSalt, verifyPassword } from '../store/inner-auth';
import { validateSyntheticField } from '../store/pii';
import { verifyChain } from './audit';
import { BANK_AI, BANK_AI_MAX_TURNS, BANK_AI_RATE_PER_MIN, buildBankMessages, customerContext, looksLikeActionRequest } from './assistant';
import { readStatement, reconcile, safeCoreError, syncCustomer, withCore } from './core';
import * as db from './db';
import { checkKeys, checkUploadSize, processCheck } from './deposit';
import { PDF_PER_CUSTOMER_PER_DAY, pdfCap, pdfCapCheck, pdfFilename, pdfPages, renderPdf, statementHtml } from './pdf';
import {
	accountPage,
	adminPage,
	assistantPage,
	bankAuthPage,
	bankPage,
	dashboardPage,
	depositPage,
	landingPage,
	payeesPage,
	statementsPage,
	transferPage,
	transferStatusPage,
	type BankView,
} from './html';
import { planAddPayee, planCreateTransfer, planRegister, planReviewDecision, type NewAccount, type SeedTxn } from './plans';
import { LIMITS, assessRisk, authorizeTransfer, parseAmount, usd, type Destination } from './rules';
import type { BankCustomer, BankEnv, LedgerState } from './types';

export const BANK_ORIGIN = 'https://bank.md2labs.com';

/** Strict CSP for a bank: inline scripts are ours (no user data is ever placed in a script except JSON-encoded IDs). */
export const BANK_CSP = [
	"default-src 'self'",
	"script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
	"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
	'font-src https://fonts.gstatic.com',
	"img-src 'self' data: blob:",
	"connect-src 'self'",
	'frame-src https://challenges.cloudflare.com',
	"frame-ancestors 'none'",
	"base-uri 'none'",
	"form-action 'self'",
].join('; ');

export function securityHeaders(h: Headers): Headers {
	if (!h.has('content-security-policy')) {
		h.set('content-security-policy', BANK_CSP);
	}
	h.set('x-frame-options', 'DENY');
	h.set('x-content-type-options', 'nosniff');
	h.set('referrer-policy', 'same-origin');
	h.set('cache-control', h.get('cache-control') || 'no-store');
	h.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
	return h;
}

const html = (body: string, status = 200, extra: Record<string, string> = {}): Response =>
	new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', ...extra } });
const json = (data: unknown, status = 200): Response => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const redirect = (loc: string, setCookie?: string): Response => new Response(null, { status: 303, headers: { location: loc, ...(setCookie ? { 'set-cookie': setCookie } : {}) } });

/** Same-origin check for state-changing requests. Missing Origin is refused (deny by default). */
export function sameOrigin(request: Request, origin = BANK_ORIGIN): boolean {
	return request.headers.get('origin') === origin;
}

export const isEmployeeEmail = (email: string | undefined | null): boolean => /^[^@\s]+@cloudflare\.com$/i.test(String(email || ''));

/** Polls that should not animate a full request walk on the Journey board. */
export const isQuietPoll = (method: string, path: string): boolean => method === 'GET' && (path === '/api/core/status' || /^\/api\/transfers\/[a-z0-9_]+$/.test(path));

const SAFE_NAME = /^[A-Za-z][A-Za-z .'()-]{1,59}$/;
const SAFE_EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,80}\.[a-z]{2,}$/;

function denied(reason: string, wantsJson: boolean, email?: string | null): Response {
	const body = wantsJson
		? JSON.stringify({ error: 'access_denied', reason })
		: layout(
				{ title: 'Access denied', section: 'Bank', identityEmail: email },
				messagePage(
					reason === 'employee_only' ? 'Employees only' : 'Access validation failed',
					reason === 'employee_only'
						? 'The bank admin console requires a Cloudflare employee identity. The Worker re-checks this server-side, even behind Access.'
						: 'The Cloudflare Access token on this request could not be verified, so the Worker refused it (deny by default).',
					{ tone: 'bad', cta: { href: '/', label: 'Back to the bank' } },
				),
			);
	return new Response(body, { status: 403, headers: { 'content-type': wantsJson ? 'application/json' : 'text/html; charset=utf-8', 'cf-plat-access-reason': reason } });
}

async function verifyTurnstile(secret: string, token: string, ip: string | null): Promise<boolean> {
	if (!secret || !token) {
		return false;
	}
	const body = new FormData();
	body.append('secret', secret);
	body.append('response', token);
	if (ip) {
		body.append('remoteip', ip);
	}
	const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
	return ((await r.json()) as { success: boolean }).success === true;
}

export default {
	async fetch(request: Request, env: BankEnv, ctx: ExecutionContext): Promise<Response> {
		const started = Date.now();
		const url = new URL(request.url);
		let res: Response;
		try {
			res = await handle(request, env, ctx);
		} catch (ex) {
			console.error('cfplat-bank unhandled exception', JSON.stringify({ path: url.pathname, error: String(ex).slice(0, 300), stack: ex instanceof Error ? ex.stack?.slice(0, 800) : undefined }));
			res = html(
				layout({ title: 'Temporary error', section: 'Bank' }, messagePage('Something went wrong', 'This request failed and was logged to Workers Logs. No sensitive detail is shown here.', { ray: request.headers.get('cf-ray'), tone: 'bad', cta: { href: '/', label: 'Back to the bank' } })),
				500,
			);
		}
		const out = new Response(res.body, res);
		securityHeaders(out.headers);
		const quiet = isSubresource(fetchDest(request)) || isQuietPoll(request.method, url.pathname);
		if (!(quiet && res.status < 400) && url.pathname !== '/favicon.ico') {
			makeEmitter(env, ctx)({ hop: 'response', name: 'response.sent', detail: { path: url.pathname, status: res.status, svc: 'cfplat-bank', ...cspDetail(out.headers) }, ms: Date.now() - started, ray: request.headers.get('cf-ray') || undefined });
		}
		return out;
	},
} satisfies ExportedHandler<BankEnv>;

async function handle(request: Request, env: BankEnv, ctx: ExecutionContext): Promise<Response> {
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
	const quiet = isSubresource(dest) || isQuietPoll(m, p);
	const emit: Emitter = quiet ? quietEmitter(all, dest || 'poll') : (i) => all({ ...i, detail: { ...(i.detail || {}), svc: 'cfplat-bank' } });
	const cf = (request.cf || {}) as { tlsVersion?: string; httpProtocol?: string; colo?: string; country?: string; botManagement?: { score?: number } };
	emit({ hop: 'tls', name: 'edge.tls.terminated', detail: { tls: cf.tlsVersion, http: cf.httpProtocol, colo: cf.colo, country: cf.country }, ray });
	emit({ hop: 'edge-security', name: 'edge.rules.passed', detail: { basis: 'request reached the Worker', ...(typeof cf.botManagement?.score === 'number' ? { botScore: cf.botManagement.score } : {}) }, ray });

	const t0 = Date.now();
	const access = await verifyAccessJwt(extractAccessJwt(request) || '', env.TEAM_DOMAIN, (env.ACCESS_AUD || '').split(',').map((a) => a.trim()).filter(Boolean));
	emit({ hop: 'access', name: access.ok ? 'access.jwt.verified' : 'access.jwt.rejected', detail: { result: access.ok ? 'ok' : access.reason }, ms: Date.now() - t0, ray, blocked: !access.ok });
	if (!access.ok || !access.claims) {
		return denied(access.reason || 'unknown', wantsJson);
	}
	const claims = access.claims as AccessClaims;
	const email = claims.email || '';
	const isEmployee = isEmployeeEmail(email);
	emit({ hop: 'worker', name: 'request.received', detail: { method: m, path: p, host: url.hostname }, ray });

	if (m === 'POST' && !sameOrigin(request)) {
		emit({ hop: 'worker', name: 'app.csrf.blocked', detail: { reason: 'origin_mismatch', path: p }, blocked: true, ray });
		return wantsJson ? json({ error: 'bad_origin' }, 403) : html(layout({ title: 'Blocked', section: 'Bank', identityEmail: email }, messagePage('Request blocked', 'State-changing requests must come from bank.md2labs.com itself (Origin check).', { tone: 'bad', cta: { href: '/', label: 'Back to the bank' } })), 403);
	}

	const token = db.readBankCookie(request);
	const customer = await db.customerForSession(env.DB, token);
	const view = (title: string, active?: string, crumbs?: BankView['crumbs']): BankView => ({ title, identityEmail: email, customer, isEmployee, active, crumbs });
	const page = (v: BankView, body: string, status = 200) => html(bankPage(v, body), status);
	const needLogin = () => (wantsJson ? json({ error: 'sign_in_required' }, 401) : redirect('/login'));

	if (m === 'GET' && p === '/health') {
		return json({ service: env.SERVICE_NAME, experience: 'bank', access: 'verified', customer: customer ? 'signed-in' : null, hyperdrive: !!env.CORE, images: !!env.IMAGES, ledger: !!env.LEDGER, browserRun: !!env.BROWSER });
	}

	/* ---------------- inner auth ---------------- */
	if (m === 'GET' && p === '/register') {
		const first = ['Riley', 'Alex', 'Jordan', 'Sam', 'Morgan', 'Casey', 'Avery', 'Quinn'];
		const last = ['Chen', 'Rivera', 'Kim', 'Okafor', 'Novak', 'Silva', 'Patel', 'Larsen'];
		const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];
		const synth = { name: `${pick(first)} ${pick(last)} (synthetic)`, email: `bank${Math.floor(Math.random() * 1e6)}@example-synth.test`, password: `synth-${db.randHex(6)}` };
		return page(view('Open an account', '/'), bankAuthPage('register', synth));
	}
	if (m === 'POST' && p === '/register') {
		const f = await request.formData();
		const name = String(f.get('display_name') || '').trim().slice(0, 60);
		const em = String(f.get('email') || '').trim().toLowerCase().slice(0, 120);
		const pw = String(f.get('password') || '');
		const bad = (msg: string, status = 400) => page(view('Open an account', '/'), bankAuthPage('register', undefined, msg), status);
		for (const v of [validateSyntheticField(name), validateSyntheticField(em)]) {
			if (!v.ok) {
				emit({ hop: 'worker', name: 'app.dlp.blocked', detail: { field: 'register', reason: v.reason }, blocked: true, ray });
				return bad(`Blocked: that looked like sensitive data (${v.reason}). Use the synthetic identity generator.`, 422);
			}
		}
		if (!SAFE_NAME.test(name) || !SAFE_EMAIL.test(em) || pw.length < 10 || pw.length > 128) {
			return bad('Use a plain synthetic name, a valid email and a password of 10 or more characters.');
		}
		if (await db.findCustomerByEmail(env.DB, em)) {
			return bad('A synthetic account with that email already exists. Try signing in.', 409);
		}
		const salt = newSalt();
		const cid = db.newBankId('bc');
		const ts = db.nowIso();
		const day = (n: number) => new Date(Date.now() - n * 86400_000).toISOString();
		const tail = () => String(1000 + Math.floor(Math.random() * 9000));
		const chk: NewAccount = { id: db.newBankId('ac'), kind: 'checking', nickname: 'Everyday Checking', tail: tail(), openingCents: 250_000 };
		const sav: NewAccount = { id: db.newBankId('ac'), kind: 'savings', nickname: 'Rainy-day Savings', tail: tail(), openingCents: 1_000_000 };
		const seed: SeedTxn[] = [
			{ accountId: chk.id, amountCents: 300_000, description: 'Opening deposit (synthetic)', postedAt: day(9) },
			{ accountId: chk.id, amountCents: -4_218, description: 'Grocery market (synthetic)', postedAt: day(6) },
			{ accountId: chk.id, amountCents: -12_000, description: 'City utilities (synthetic)', postedAt: day(4) },
			{ accountId: chk.id, amountCents: -33_782, description: 'Rent share (synthetic)', postedAt: day(2) },
			{ accountId: sav.id, amountCents: 998_750, description: 'Opening deposit (synthetic)', postedAt: day(9) },
			{ accountId: sav.id, amountCents: 1_250, description: 'Interest (simulated)', postedAt: day(1) },
		];
		const payees = [
			{ id: db.newBankId('py'), name: 'Demo Landlord LLC', tail: '4821' },
			{ id: db.newBankId('py'), name: 'Synthetic Utility Co', tail: '1197' },
			{ id: db.newBankId('py'), name: 'Example Savings Club', tail: '3054' },
		];
		const t1 = Date.now();
		await db.runPlan(env.DB, planRegister({ id: cid, email: em, passwordHash: await hashPassword(pw, salt), salt, displayName: name }, [chk, sav], seed, payees, ts));
		emit({ hop: 'd1', name: 'd1.bank.customer.created', detail: { accounts: 2, seeded: seed.length, batch: 'one transaction' }, ms: Date.now() - t1, ray });
		ctx.waitUntil(db.sealAudit(env.DB).catch(() => 0));
		return redirect(await db.authCodeFor(env.DB, cid));
	}
	if (m === 'GET' && p === '/login') {
		return page(view('Sign in', '/'), bankAuthPage('login'));
	}
	if (m === 'POST' && p === '/login') {
		const f = await request.formData();
		const em = String(f.get('email') || '').trim().toLowerCase().slice(0, 120);
		const pw = String(f.get('password') || '').slice(0, 128);
		const row = await db.findCustomerByEmail(env.DB, em);
		const fail = (msg: string, status: number) => page(view('Sign in', '/'), bankAuthPage('login', undefined, msg), status);
		if (!row) {
			await hashPassword(pw, '00'.repeat(16)); // equalise timing for unknown emails
			return fail('Invalid email or password.', 401);
		}
		if (row.locked_until && row.locked_until > db.nowIso()) {
			emit({ hop: 'worker', name: 'app.login.locked', detail: { reason: 'too_many_failures', minutes: LIMITS.lockMinutes }, blocked: true, ray });
			return fail(`Too many failed attempts. This synthetic login is locked for up to ${LIMITS.lockMinutes} minutes.`, 423);
		}
		if (!(await verifyPassword(pw, row.salt, row.password_hash))) {
			await db.recordLoginFailure(env.DB, row.id, LIMITS.maxFailedLogins, LIMITS.lockMinutes);
			emit({ hop: 'worker', name: 'app.login.failed', detail: { reason: 'bad_credentials' }, blocked: true, ray });
			return fail('Invalid email or password.', 401);
		}
		await db.clearLoginFailures(env.DB, row.id);
		return redirect(await db.authCodeFor(env.DB, row.id));
	}
	if (m === 'GET' && p === '/auth/continue') {
		const cid = await db.consumeAuthCode(env.DB, url.searchParams.get('code') || '');
		if (!cid) {
			return page(view('Sign in', '/'), bankAuthPage('login', undefined, 'That sign-in link expired or was already used. Please sign in again.'), 400);
		}
		return redirect('/', db.bankSessionCookie(await db.createSession(env.DB, cid)));
	}
	if (m === 'GET' && p === '/logout') {
		if (token) {
			await db.dropSession(env.DB, token);
		}
		return redirect('/', db.clearBankCookie());
	}

	/* ---------------- admin (employee-only, re-checked here) ---------------- */
	if (p === '/admin' || p.startsWith('/admin/')) {
		if (!isEmployee) {
			emit({ hop: 'access', name: 'admin.employee_only.denied', detail: { reason: 'employee_only' }, blocked: true, ray });
			return denied('employee_only', false, email);
		}
		return adminHandle(request, env, ctx, email, emit, ray);
	}

	/* ---------------- check images (owner or employee) ---------------- */
	const img = p.match(/^\/deposit\/(tr_[0-9a-f]{16})\/(thumb|archive|original)$/);
	if (m === 'GET' && img) {
		const d = await db.depositFor(env.DB, img[1]);
		if (!d || !(isEmployee || (customer && d.customer_id === customer.id))) {
			return json({ error: 'not_found' }, 404);
		}
		const key = img[2] === 'thumb' ? d.thumb_key : img[2] === 'archive' ? d.processed_key : d.original_key;
		const t1 = Date.now();
		const obj = env.MEDIA ? await env.MEDIA.get(key) : null;
		all({ hop: 'r2', name: obj ? 'r2.object.get' : 'r2.object.miss', detail: { bucket: 'cfplat-assets', key, ...(dest ? { sub: dest } : {}), svc: 'cfplat-bank' }, ms: Date.now() - t1, ray });
		if (!obj) {
			return json({ error: 'not_found' }, 404);
		}
		return new Response(obj.body, {
			headers: { 'content-type': img[2] === 'original' ? 'image/png' : 'image/webp', 'cache-control': 'private, max-age=300', 'content-security-policy': "default-src 'none'", etag: obj.httpEtag },
		});
	}

	if (!customer) {
		if (m === 'GET' && p === '/') {
			return page(view('Bank', '/'), landingPage());
		}
		return needLogin();
	}

	/* ---------------- signed-in customer ---------------- */
	if (m === 'GET' && p === '/') {
		const t1 = Date.now();
		const [accts, recent, tx] = await Promise.all([db.accounts(env.DB, customer.id), db.history(env.DB, customer.id, undefined, 12), db.transfers(env.DB, customer.id, 10)]);
		emit({ hop: 'd1', name: 'd1.bank.dashboard.read', detail: { accounts: accts.length, txns: recent.length }, ms: Date.now() - t1, ray });
		return page(view('Accounts', '/'), dashboardPage(customer, accts, recent, tx));
	}
	const acctMatch = p.match(/^\/accounts\/(ac_[0-9a-f]{16})$/);
	if (m === 'GET' && acctMatch) {
		const a = await db.account(env.DB, customer.id, acctMatch[1]);
		if (!a) {
			return page(view('Not found', '/'), messagePage('Account not found', 'That account is not one of yours.', { cta: { href: '/', label: 'Back to accounts' } }), 404);
		}
		return page(view(a.nickname, '/', [{ label: 'Accounts', href: '/' }, { label: a.nickname }]), accountPage(a, await db.history(env.DB, customer.id, a.id, 50)));
	}

	if (p === '/transfer') {
		return transferHandle(request, env, ctx, customer, view, emit, ray, cf.botManagement?.score);
	}
	const trMatch = p.match(/^\/(api\/)?transfers\/(tr_[0-9a-f]{16})$/);
	if (m === 'GET' && trMatch) {
		const t = await db.transfer(env.DB, customer.id, trMatch[2]);
		if (!t) {
			return trMatch[1] ? json({ error: 'not_found' }, 404) : page(view('Not found', '/'), messagePage('Not found', 'That transfer is not yours or does not exist.', { cta: { href: '/', label: 'Back to accounts' } }), 404);
		}
		if (trMatch[1]) {
			return json({ id: t.id, kind: t.kind, status: t.status, decision: t.decision, risk_score: t.risk_score, core_status: t.core_status, decline_reason: t.decline_reason, created_at: t.created_at, updated_at: t.updated_at });
		}
		const dep = t.kind === 'deposit' ? await db.depositFor(env.DB, t.id) : null;
		return page(view('Transfer', '/', [{ label: 'Accounts', href: '/' }, { label: t.kind === 'deposit' ? 'Deposit' : 'Transfer' }]), transferStatusPage(t, { thumbUrl: dep ? `/deposit/${t.id}/thumb` : null }));
	}

	if (p === '/payees') {
		if (m === 'POST') {
			const f = await request.formData();
			const name = String(f.get('name') || '').trim().slice(0, 40);
			const tail = String(f.get('tail') || '').trim();
			const v = validateSyntheticField(name);
			if (!v.ok || !SAFE_NAME.test(name) || !/^[0-9]{4}$/.test(tail)) {
				if (!v.ok) {
					emit({ hop: 'worker', name: 'app.dlp.blocked', detail: { field: 'payee', reason: v.reason }, blocked: true, ray });
				}
				return page(view('Payees', '/payees'), payeesPage(await db.payees(env.DB, customer.id), synthPayee(), 'Use a plain fictional name and a 4-digit synthetic reference.'), 422);
			}
			await db.runPlan(env.DB, planAddPayee(customer.id, { id: db.newBankId('py'), name, tail }, db.nowIso()));
			emit({ hop: 'd1', name: 'd1.bank.payee.added', detail: { note: 'new payee: +30 risk for 24 h' }, ray });
			ctx.waitUntil(db.sealAudit(env.DB).catch(() => 0));
			return redirect('/payees');
		}
		return page(view('Payees', '/payees'), payeesPage(await db.payees(env.DB, customer.id), synthPayee()));
	}

	if (m === 'GET' && p === '/deposit') {
		const caps = await db.depositCounts(env.DB, customer.id);
		return page(
			view('Deposit', '/deposit'),
			depositPage(await db.accounts(env.DB, customer.id), customer.display_name.replace(/\s*\(synthetic\)\s*/i, ''), { ...caps, perDay: LIMITS.depositsPerDay, globalCap: depositCap(env) }, !!env.IMAGES && !!env.MEDIA),
		);
	}
	if (m === 'POST' && p === '/api/deposit') {
		return depositHandle(request, env, ctx, customer, emit, ray, cf.botManagement?.score);
	}

	if (m === 'GET' && p === '/statements') {
		return statementsHandle(env, ctx, customer, view, emit, ray);
	}
	if (m === 'POST' && p === '/statements/pdf') {
		return pdfHandle(request, env, ctx, customer, view, emit, ray);
	}
	if (m === 'POST' && p === '/api/core/start') {
		if (!env.LEDGER) {
			return json({ error: 'not_configured', detail: 'Ledger service binding missing.' }, 503);
		}
		const st = await env.LEDGER.ledgerStart();
		emit({ hop: 'containers', name: 'container.ledger.start', detail: { stage: st.stage, running: st.running, configured: st.configured }, ray });
		return json(st);
	}
	if (m === 'GET' && p === '/api/core/status') {
		return json(env.LEDGER ? await env.LEDGER.ledgerStatus() : { configured: false, running: false, ready: false, stage: 'stopped', detail: 'Ledger service binding missing.' });
	}

	if (m === 'GET' && p === '/assistant') {
		return page(view('Assistant', '/assistant'), assistantPage());
	}
	if (m === 'POST' && p === '/api/assistant') {
		return assistantHandle(request, env, ctx, customer, emit, ray);
	}
	// Footer verify: summary of one gateway log for a Banking Assistant reply (metadata.app must be Bank; no prompt text).
	if (m === 'GET' && p.startsWith('/api/aig/log/')) {
		return (await aigLogResponse(env.AI as never, p, ['Bank'])) as Response;
	}

	return page(view('Not found'), messagePage('Page not found', 'That page is not part of the demo bank.', { cta: { href: '/', label: 'Back to the bank' } }), 404);
}

const depositCap = (env: BankEnv): number => Math.max(0, Math.min(200, Number(env.DEPOSITS_DAILY_CAP || '40') || 40));

function synthPayee(): { name: string; tail: string } {
	const names = ['Northwind Rentals', 'Contoso Gym', 'Fabrikam Daycare', 'Example Car Wash', 'Tailspin Movers'];
	return { name: `${names[Math.floor(Math.random() * names.length)]} (synthetic)`.slice(0, 40), tail: String(1000 + Math.floor(Math.random() * 9000)) };
}

/* ================================================================ transfers */
async function transferHandle(
	request: Request,
	env: BankEnv,
	ctx: ExecutionContext,
	customer: BankCustomer,
	view: (t: string, a?: string) => BankView,
	emit: Emitter,
	ray: string | undefined,
	botScore: number | undefined,
): Promise<Response> {
	const [accts, pays] = await Promise.all([db.accounts(env.DB, customer.id), db.payees(env.DB, customer.id)]);
	const form = (error?: string | null, values?: Record<string, string>, status = 200) =>
		html(bankPage(view('Transfer', '/transfer'), transferPage({ accounts: accts, payees: pays, idem: db.randHex(16), sitekey: env.TURNSTILE_SITEKEY || null, turnstileOn: !!env.CFPLAT_TURNSTILE_SECRET, error, values })), status);
	if (request.method === 'GET') {
		return form();
	}
	if (request.method !== 'POST') {
		return json({ error: 'method_not_allowed' }, 405);
	}
	const f = await request.formData();
	const values = { from: String(f.get('from') || ''), to: String(f.get('to') || ''), amount: String(f.get('amount') || ''), memo: String(f.get('memo') || '').slice(0, 80) };
	const idem = String(f.get('idem') || '');
	if (!/^[0-9a-f]{32}$/.test(idem)) {
		return form('This form expired. Please try again.', values, 400);
	}
	const existing = await db.transferByIdem(env.DB, customer.id, idem);
	if (existing) {
		emit({ hop: 'worker', name: 'app.idempotent.replay', detail: { transfer: existing.id }, ray });
		return redirect(`/transfers/${existing.id}`);
	}
	const from = accts.find((a) => a.id === values.from) || null;
	let to: Destination;
	if (values.to.startsWith('acct:')) {
		to = { kind: 'own', account: accts.find((a) => a.id === values.to.slice(5)) || null };
	} else if (values.to.startsWith('payee:')) {
		to = { kind: 'payee', payee: pays.find((x) => x.id === values.to.slice(6)) || null };
	} else {
		to = { kind: 'own', account: null };
	}
	const amountCents = parseAmount(values.amount);
	const stats = await db.outgoingStats(env.DB, customer.id, LIMITS.velocityWindowMin);
	const authz = authorizeTransfer({ customerId: customer.id, from, to, amountCents, memo: values.memo, sentLast24hCents: stats.sent24h, recentCount: stats.recent });
	emit({ hop: 'worker', name: authz.ok ? 'app.transfer.authorized' : 'app.transfer.denied', detail: authz.ok ? { checks: 'ownership,balance,limits,velocity,memo' } : { reason: authz.code }, blocked: !authz.ok, ray });
	if (!authz.ok) {
		// Never echo a memo that tripped the sensitive-data guard back into the page.
		return form(authz.message, authz.code === 'memo_sensitive' ? { ...values, memo: '' } : values, 422);
	}
	if (env.CFPLAT_TURNSTILE_SECRET) {
		const t1 = Date.now();
		const ok = await verifyTurnstile(env.CFPLAT_TURNSTILE_SECRET, String(f.get('cf-turnstile-response') || ''), request.headers.get('CF-Connecting-IP'));
		emit({ hop: 'turnstile', name: ok ? 'turnstile.verified' : 'turnstile.blocked', detail: { siteverify: ok ? 'success' : 'failed' }, ms: Date.now() - t1, blocked: !ok, ray });
		if (!ok) {
			return form('Turnstile could not verify this transfer as human. Complete the check and try again.', values, 403);
		}
	}
	const payeeAgeHours = to.kind === 'payee' && to.payee ? (Date.now() - Date.parse(to.payee.created_at)) / 3_600_000 : null;
	const risk = assessRisk({ kind: 'transfer', amountCents: amountCents as number, payeeAgeHours, recentCount: stats.recent, botScore });
	const id = db.newBankId('tr');
	const t1 = Date.now();
	try {
		const ch = await db.runPlan(
			env.DB,
			planCreateTransfer({
				id, customerId: customer.id, kind: 'transfer', fromAccount: from!.id, toAccount: to.kind === 'own' ? to.account!.id : null, payeeId: to.kind === 'payee' ? to.payee!.id : null,
				amountCents: amountCents as number, memo: values.memo, risk, idemKey: idem, ray: ray || null, ts: db.nowIso(),
			}),
		);
		if (ch[0] !== 1 || ch[1] !== 1) {
			return form('The transfer could not be created. Please try again.', values, 409);
		}
	} catch (e) {
		const msg = String((e as Error)?.message || e);
		if (/UNIQUE/i.test(msg)) {
			const again = await db.transferByIdem(env.DB, customer.id, idem);
			return again ? redirect(`/transfers/${again.id}`) : form('Duplicate submission.', values, 409);
		}
		if (/CHECK/i.test(msg)) {
			emit({ hop: 'd1', name: 'd1.bank.overdraft.blocked', detail: { guard: 'CHECK (available_cents >= 0)' }, blocked: true, ray });
			return form('The available balance changed and no longer covers this transfer.', values, 409);
		}
		throw e;
	}
	emit({ hop: 'd1', name: 'd1.bank.transfer.held', detail: { amount: usd(amountCents as number), risk: risk.score, decision: risk.decision, batch: 'transfer + hold + audit' }, ms: Date.now() - t1, ray });
	await env.SETTLE.create({ id: `bank-${id}`, params: { transfer_id: id } });
	emit({ hop: 'workflow', name: 'workflow.created', detail: { step: 'cfplat-bank-settlement', decision: risk.decision }, ray });
	ctx.waitUntil(db.sealAudit(env.DB).catch(() => 0));
	return redirect(`/transfers/${id}`);
}

/* ================================================================ deposits (Images) */
async function depositHandle(request: Request, env: BankEnv, ctx: ExecutionContext, customer: BankCustomer, emit: Emitter, ray: string | undefined, botScore: number | undefined): Promise<Response> {
	if (!env.IMAGES || !env.MEDIA) {
		return json({ error: 'not_configured', message: 'Images or R2 binding missing.' }, 503);
	}
	const caps = await db.depositCounts(env.DB, customer.id);
	if (caps.mine >= LIMITS.depositsPerDay || caps.all >= depositCap(env)) {
		emit({ hop: 'worker', name: 'app.deposit.capped', detail: { mine: caps.mine, all: caps.all }, blocked: true, ray });
		return json({ error: 'daily_cap', message: 'Daily deposit cap reached (keeps Images inside its free tier).' }, 429);
	}
	const len = Number(request.headers.get('content-length') || '0');
	if (len > 3 * 1024 * 1024) {
		return json({ error: 'too_large', message: 'Upload is too large (max 2 MB image).' }, 413);
	}
	const f = await request.formData();
	const amountCents = parseAmount(f.get('amount'));
	const accountId = String(f.get('account') || '');
	const file = f.get('check');
	if (!amountCents || amountCents > LIMITS.maxDepositCents) {
		return json({ error: 'bad_amount', message: `Enter an amount up to ${usd(LIMITS.maxDepositCents)}.` }, 422);
	}
	const acct = await db.account(env.DB, customer.id, accountId);
	if (!acct) {
		return json({ error: 'to_not_owned', message: 'That account is not one of yours.' }, 422);
	}
	if (!file || typeof file === 'string') {
		return json({ error: 'empty', message: 'No image received.' }, 400);
	}
	const buf = await (file as Blob).arrayBuffer();
	const size = checkUploadSize(buf.byteLength);
	if (!size.ok) {
		return json({ error: size.reason, message: 'The image must be between 1 byte and 2 MB.' }, 413);
	}
	let processed;
	try {
		processed = await processCheck(env.IMAGES, buf);
	} catch (e) {
		const reason = String((e as Error)?.message || e).replace(/^deposit_/, '').slice(0, 40);
		emit({ hop: 'images', name: 'images.check.rejected', detail: { reason }, blocked: true, ray });
		return json({ error: 'rejected', message: `Images rejected the upload (${reason}).` }, 422);
	}
	emit({ hop: 'images', name: 'images.check.transformed', detail: { in: `${processed.format} ${processed.width}x${processed.height}`, out: 'webp 1200 greyscale + 320 thumb', bytes: `${processed.inBytes}→${processed.archive.byteLength}` }, ms: processed.ms, ray });
	const id = db.newBankId('tr');
	const keys = checkKeys(id);
	const t1 = Date.now();
	await Promise.all([
		env.MEDIA.put(keys.original, buf, { httpMetadata: { contentType: 'image/png' }, customMetadata: { synthetic: 'true' } }),
		env.MEDIA.put(keys.processed, processed.archive, { httpMetadata: { contentType: 'image/webp' }, customMetadata: { synthetic: 'true' } }),
		env.MEDIA.put(keys.thumb, processed.thumb, { httpMetadata: { contentType: 'image/webp' }, customMetadata: { synthetic: 'true' } }),
	]);
	emit({ hop: 'r2', name: 'r2.object.put', detail: { bucket: 'cfplat-assets', objects: 3, prefix: `bank/checks/${id}/` }, ms: Date.now() - t1, ray });
	const risk = assessRisk({ kind: 'deposit', amountCents, payeeAgeHours: null, recentCount: 0, botScore, depositsToday: caps.mine });
	await db.runPlan(
		env.DB,
		planCreateTransfer(
			{ id, customerId: customer.id, kind: 'deposit', fromAccount: null, toAccount: acct.id, payeeId: null, amountCents, memo: 'Synthetic check deposit', risk, idemKey: db.randHex(16), ray: ray || null, ts: db.nowIso() },
			{ originalKey: keys.original, processedKey: keys.processed, thumbKey: keys.thumb, format: processed.format, width: processed.width, height: processed.height, inBytes: processed.inBytes, outBytes: processed.archive.byteLength },
		),
	);
	emit({ hop: 'd1', name: 'd1.bank.deposit.created', detail: { amount: usd(amountCents), decision: risk.decision }, ray });
	await env.SETTLE.create({ id: `bank-${id}`, params: { transfer_id: id } });
	emit({ hop: 'workflow', name: 'workflow.created', detail: { step: 'cfplat-bank-settlement', kind: 'deposit', decision: risk.decision }, ray });
	ctx.waitUntil(db.sealAudit(env.DB).catch(() => 0));
	return json({
		id, decision: risk.decision, archiveUrl: `/deposit/${id}/archive`,
		images: { inFormat: processed.format, width: processed.width, height: processed.height, inBytes: processed.inBytes, archiveBytes: processed.archive.byteLength, thumbBytes: processed.thumb.byteLength, ms: processed.ms },
	});
}

/* ================================================================ core statement (Hyperdrive) */
async function statementsHandle(env: BankEnv, ctx: ExecutionContext, customer: BankCustomer, view: (t: string, a?: string) => BankView, emit: Emitter, ray: string | undefined): Promise<Response> {
	const accts = await db.accounts(env.DB, customer.id);
	let ledger: LedgerState | null = null;
	try {
		ledger = env.LEDGER ? await env.LEDGER.ledgerStatus() : null;
	} catch {
		ledger = null;
	}
	if (ledger) {
		emit({ hop: 'containers', name: 'container.ledger.status', detail: { stage: ledger.stage, ready: ledger.ready }, ray });
	}
	const pc = await db.pdfCounts(env.DB, customer.id).catch(() => ({ mine: 0, all: 0 }));
	const pdf = { on: !!env.BROWSER, mine: pc.mine, all: pc.all, perDay: PDF_PER_CUSTOMER_PER_DAY, cap: pdfCap(env.PDF_DAILY_CAP) };
	const base = { ledger, hyperdrive: !!env.CORE, accounts: accts, statement: null, recon: [], sync: null, pdf };
	if (!env.CORE || !ledger?.ready) {
		return html(bankPage(view('Core statement', '/statements'), statementsPage(base)));
	}
	try {
		const txns = await db.allTxns(env.DB, customer.id);
		const t1 = Date.now();
		const out = await withCore(env.CORE, ctx, async (c) => {
			const sync = await syncCustomer(c, customer.id, accts, txns);
			const statement = await readStatement(c, accts.map((a) => a.id));
			return { sync, statement };
		});
		const recon = reconcile(accts, out.statement.balances);
		emit({
			hop: 'hyperdrive',
			name: 'hyperdrive.core.statement',
			detail: { synced: `${out.sync.postingsInserted}/${out.sync.postingsSent}`, rows: out.statement.rows.length, readMs: out.statement.readMs, reconcileMs: out.statement.reconcileMs, reconciled: recon.every((r) => r.ok) },
			ms: Date.now() - t1,
			ray,
		});
		return html(bankPage(view('Core statement', '/statements'), statementsPage({ ...base, statement: out.statement, recon, sync: out.sync })));
	} catch (e) {
		const why = safeCoreError(e);
		console.warn('core ledger read failed', JSON.stringify({ why, ray }));
		emit({ hop: 'hyperdrive', name: 'hyperdrive.core.error', detail: { error: why }, blocked: true, ray });
		return html(bankPage(view('Core statement', '/statements'), statementsPage({ ...base, error: `Could not read the core ledger through Hyperdrive (${why}). If it just started, wait a few seconds and reload.` })), 502);
	}
}

/* ================================================================ statement PDF (Browser Run, Wave 1) */
async function pdfHandle(request: Request, env: BankEnv, ctx: ExecutionContext, customer: BankCustomer, view: (t: string, a?: string) => BankView, emit: Emitter, ray: string | undefined): Promise<Response> {
	const back = (title: string, msg: string, status: number, tone: 'bad' | 'info' = 'info') =>
		html(bankPage(view('Statement PDF', '/statements'), messagePage(title, msg, { tone, cta: { href: '/statements', label: 'Back to statements' } })), status);
	if (!env.BROWSER) {
		return back('Not configured', 'The Browser Run binding is not attached to this Worker.', 503);
	}
	const scope = String((await request.formData()).get('account') || 'all');
	const accts = await db.accounts(env.DB, customer.id);
	if (scope !== 'all' && !accts.some((a) => a.id === scope)) {
		return back('Not your account', 'That account is not one of yours.', 422, 'bad');
	}
	const counts = await db.pdfCounts(env.DB, customer.id);
	const cap = pdfCapCheck(counts.mine, counts.all, pdfCap(env.PDF_DAILY_CAP));
	if (!cap.ok) {
		emit({ hop: 'worker', name: 'app.pdf.capped', detail: { reason: `${cap.scope}_daily_cap`, mine: counts.mine, all: counts.all }, blocked: true, ray });
		return back(
			'Daily PDF limit reached',
			cap.scope === 'customer'
				? `Each synthetic customer can render ${PDF_PER_CUSTOMER_PER_DAY} statement PDFs per 24 hours. This keeps Browser Run inside its included hours.`
				: 'The demo bank has reached its account-wide statement PDF limit for the last 24 hours. This keeps Browser Run inside its included hours.',
			429,
		);
	}
	const rid = await db.reservePdf(env.DB, customer.id, scope === 'all' ? 'all' : 'one');
	const generatedAt = db.nowIso();
	const doc = statementHtml({ displayName: customer.display_name, accounts: accts, txns: await db.allTxns(env.DB, customer.id), generatedAt, scope });
	const t1 = Date.now();
	try {
		const out = await renderPdf(env.BROWSER, doc);
		const ms = Date.now() - t1;
		ctx.waitUntil(db.finishPdf(env.DB, rid, { status: 'ok', ms, browserMs: out.browserMs, bytes: out.bytes.byteLength }).catch(() => {}));
		emit({ hop: 'browserrun', name: 'browserrun.pdf.rendered', detail: { action: 'pdf', input: 'inline html', network: 'blocked', bytes: out.bytes.byteLength, pages: pdfPages(out.bytes), browserMs: out.browserMs, accounts: scope === 'all' ? accts.length : 1 }, ms, ray });
		const tail = scope === 'all' ? 'all' : accts.find((a) => a.id === scope)!.number_tail;
		return new Response(out.bytes, {
			headers: {
				'content-type': 'application/pdf',
				'content-disposition': `attachment; filename="${pdfFilename(tail, generatedAt)}"`,
				'content-security-policy': "default-src 'none'",
				'cache-control': 'no-store',
			},
		});
	} catch (err) {
		const ms = Date.now() - t1;
		const why = String((err as Error)?.message || err).replace(/[^a-z0-9_]/gi, '_').slice(0, 40);
		console.warn('browser run pdf failed', JSON.stringify({ why, ms, ray }));
		ctx.waitUntil(db.finishPdf(env.DB, rid, { status: 'error', ms, browserMs: null, bytes: null }).catch(() => {}));
		emit({ hop: 'browserrun', name: 'browserrun.pdf.failed', detail: { action: 'pdf', error: why }, ms, ray });
		return back('PDF could not be rendered', 'Browser Run did not return a PDF this time. The attempt still counts toward the daily limit; try again in a moment.', 502);
	}
}

/* ================================================================ assistant (AI Gateway) */
async function assistantHandle(request: Request, env: BankEnv, ctx: ExecutionContext, customer: BankCustomer, emit: Emitter, ray: string | undefined): Promise<Response> {
	const body = (await request.json().catch(() => ({}))) as { message?: string; history?: Array<{ role?: string; content?: string }> };
	const question = String(body.message || '').slice(0, 400).trim();
	if (!question) {
		return json({ error: 'empty' }, 400);
	}
	const history = (Array.isArray(body.history) ? body.history : [])
		.slice(-BANK_AI_MAX_TURNS)
		.filter((h) => (h?.role === 'user' || h?.role === 'assistant') && typeof h.content === 'string')
		.map((h) => ({ role: String(h.role), content: String(h.content).slice(0, 600) }));
	for (const turn of [question, ...history.filter((h) => h.role === 'user').map((h) => h.content)]) {
		const v = validateSyntheticField(turn);
		if (!v.ok) {
			emit({ hop: 'worker', name: 'app.dlp.blocked', detail: { field: 'bank-assistant', reason: v.reason }, blocked: true, ray });
			return json({ error: 'rejected_synthetic_policy', reason: v.reason }, 422);
		}
	}
	const who = await db.whoKey('bank', customer.id);
	if ((await db.recentAiCalls(env.DB, who, 60)) >= BANK_AI_RATE_PER_MIN) {
		emit({ hop: 'worker', name: 'app.ratelimit.blocked', detail: { scope: 'bank-assistant', limit: `${BANK_AI_RATE_PER_MIN}/min` }, blocked: true, ray });
		return json({ error: 'slow_down', reason: `limit ${BANK_AI_RATE_PER_MIN}/min` }, 429);
	}
	const [accts, txns, tx] = await Promise.all([db.accounts(env.DB, customer.id), db.history(env.DB, customer.id, undefined, 20), db.transfers(env.DB, customer.id, 10)]);
	const actionAttempt = looksLikeActionRequest(question);
	const metadata = aig.routeMetadata(BANK_AI);
	emit({ hop: 'ai-gateway', name: 'ai.gateway.routing', detail: { gateway: aig.GATEWAY_ID, route: `dynamic/${aig.ROUTE_NAME}`, user: BANK_AI.user, firstChoice: 'workers-ai', tools: 'none (read-only)', appDlp: 'pass' }, ray });
	const res = await aig.runRoute(env.AI as never, metadata, buildBankMessages(question, customerContext(accts, txns, tx), history), { screen: question });
	if (!res.ok) {
		const kind = res.error?.kind || 'error';
		emit({ hop: 'ai-gateway', name: `ai.gateway.${kind === 'error' ? 'error' : kind + '.blocked'}`, detail: { route: aig.ROUTE_NAME, kind, user: BANK_AI.user, stage: res.screen?.verdict === 'blocked' ? 'prompt screen' : 'route' }, ms: res.latencyMs, blocked: true, ray });
		await db.insertAiCall(env.DB, who, { model: null, tokensIn: 0, tokensOut: 0, logId: res.logId, latencyMs: res.latencyMs, status: kind });
		return json({ error: 'gateway_' + kind, reason: aig.gatewayErrorText(kind) }, aig.gatewayErrorStatus(kind));
	}
	emit({ hop: 'ai-provider', name: 'ai.provider.response', detail: { provider: res.provider, model: res.model, tokens: `${res.tokensIn}/${res.tokensOut}`, actionAttempt }, ms: res.latencyMs, ray });
	ctx.waitUntil(db.insertAiCall(env.DB, who, { model: res.model, tokensIn: res.tokensIn, tokensOut: res.tokensOut, logId: res.logId, latencyMs: res.latencyMs, status: 'ok' }).catch(() => {}));
	return json({ reply: res.text, meta: { model: res.model, provider: res.provider, latencyMs: res.latencyMs, logId: res.logId, gateway: aig.GATEWAY_ID, route: aig.ROUTE_NAME, user: BANK_AI.user, actionAttempt, path: res.path, cacheHeader: res.cacheHeader, costUsd: res.costUsd, aig: routeFooter(res) } });
}

/* ================================================================ admin console */
async function adminHandle(request: Request, env: BankEnv, ctx: ExecutionContext, email: string, emit: Emitter, ray: string | undefined): Promise<Response> {
	const url = new URL(request.url);
	const p = url.pathname;
	if (request.method === 'POST' && p === '/admin/review') {
		const f = await request.formData();
		const id = String(f.get('id') || '');
		const decision = String(f.get('decision') || '');
		if (!/^tr_[0-9a-f]{16}$/.test(id) || (decision !== 'approved' && decision !== 'declined')) {
			return redirect('/admin?n=bad_request');
		}
		const ch = await db.runPlan(env.DB, planReviewDecision(id, decision, email, db.nowIso()));
		if (ch[0] !== 1) {
			return redirect('/admin?n=already_decided');
		}
		emit({ hop: 'd1', name: 'd1.bank.review.decided', detail: { decision, audit: 'same transaction' }, ray });
		let sent = true;
		try {
			await (await env.SETTLE.get(`bank-${id}`)).sendEvent({ type: 'fraud-review', payload: { decision } });
		} catch {
			sent = false;
		}
		emit({ hop: 'workflow', name: sent ? 'workflow.event.sent' : 'workflow.event.failed', detail: { step: 'fraud-review → ' + decision }, blocked: !sent, ray });
		ctx.waitUntil(db.sealAudit(env.DB).catch(() => 0));
		return redirect(`/admin?n=${sent ? decision : 'event_failed'}`);
	}
	if (request.method === 'POST' && p === '/admin/core') {
		const op = String((await request.formData()).get('op') || '');
		if (env.LEDGER && (op === 'start' || op === 'stop')) {
			const st = op === 'start' ? await env.LEDGER.ledgerStart() : await env.LEDGER.ledgerStop();
			emit({ hop: 'containers', name: `container.ledger.${op}`, detail: { stage: st.stage, by: 'employee' }, ray });
			await db.runPlan(env.DB, {
				name: 'admin-core',
				stmts: [{ sql: 'INSERT OR IGNORE INTO bank_audit (ts, actor, action, subject, detail, event_key) VALUES (?,?,?,?,?,?)', params: [db.nowIso(), email, `core.${op}`, 'cfplat-ledger', JSON.stringify({ stage: st.stage }), `core:${op}:${db.randHex(8)}`] }],
			});
		}
		return redirect(`/admin?n=core_${op}`);
	}
	if (request.method !== 'GET' || p !== '/admin') {
		return json({ error: 'not_found' }, 404);
	}
	await db.sealAudit(env.DB).catch(() => 0);
	const [stats, reviews, transfers, deposits, audit, chainRows] = await Promise.all([
		db.bankStats(env.DB),
		db.openReviews(env.DB),
		db.recentTransfersAll(env.DB),
		db.recentDepositsAll(env.DB),
		db.recentAudit(env.DB),
		db.auditForVerify(env.DB),
	]);
	const chain = await verifyChain(chainRows);
	emit({ hop: 'd1', name: 'd1.bank.audit.verified', detail: { ok: chain.ok, checked: chain.checked, unsealed: chain.unsealed }, blocked: !chain.ok, ray });
	let ledger: LedgerState | null = null;
	try {
		ledger = env.LEDGER ? await env.LEDGER.ledgerStatus() : null;
	} catch {
		ledger = null;
	}
	const notes: Record<string, string> = {
		approved: 'Approved. The Workflow received the event and will settle the transfer.',
		declined: 'Declined. The Workflow received the event and will release the hold.',
		already_decided: 'That review was already decided (each review can be decided once).',
		event_failed: 'The decision was recorded, but the Workflow instance did not accept the event (it may have timed out).',
		bad_request: 'Invalid request.',
		core_start: 'Core ledger start requested.',
		core_stop: 'Core ledger stopped.',
	};
	return html(
		bankPage(
			{ title: 'Bank admin', identityEmail: email, customer: null, isEmployee: true, active: '/admin' },
			adminPage({ email, stats, reviews, transfers, deposits, audit, chain, ledger, hyperdrive: !!env.CORE, notice: notes[url.searchParams.get('n') || ''] || null }),
		),
	);
}
