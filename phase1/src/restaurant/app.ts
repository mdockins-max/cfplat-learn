/**
 * cfplat-restaurant — restaurant.md2labs.com (build-out 4). Synthetic mobile food ordering.
 *
 * Layers on every request:
 *   1. Cloudflare Access at the edge (deny by default); the Access JWT is verified again here (aud = restaurant app).
 *   2. Inner guest session: random token in an HttpOnly cookie, only its SHA-256 is stored in D1. Orders are always
 *      looked up by (order id AND guest id), so one guest can never read another guest's order.
 *   3. State-changing requests must be same-origin POSTs (Origin check) plus SameSite cookies.
 * Order path: D1 (order, one batch) → Queues (cfplat-restaurant-orders) → this Worker's consumer → Workflow
 * cfplat-restaurant-order (simulated payment → preparing → 1 min → ready for pickup → 1 min → delivered).
 * Build-out 7: every lifecycle change is produced to the K2 stream cfplat_restaurant_events; three subscriptions
 * (kitchen display, loyalty, analytics) read it independently (cron + employee pull). /concierge is an Agents SDK
 * agent (FoodConcierge, one Durable Object per guest) over a WebSocket at /agent/concierge.
 */
import { extractAccessJwt, verifyAccessJwt } from '../access';
import { cspDetail, fetchDest, isSubresource, makeEmitter, quietEmitter, type Emitter } from '../journey/emit';
import { layout, messagePage } from '../store/html';
import { aigLogResponse } from '../store/aigfooter';
import { validateSyntheticField } from '../store/pii';
import {
	HOST,
	ORDERS_PER_DAY_ALL,
	ORDERS_PER_GUEST_PER_HOUR,
	ORIGIN,
	SAFE_ITEM_ID,
	artKey,
	isPaymentMethod,
	isQuietPoll,
	menuSvg,
	parseQty,
	synthGuest,
	timeline,
	totals,
	type MenuItem,
} from './core';
import * as db from './db';
import { cartPage, conciergePage, kitchenPage, menuPage, ordersPage, restPage, streamPage, trackPage, type RestView } from './html';
import { bgRay, GUEST_HEADER, guestKey } from './concierge';
import { K2_STREAM, produce, pullAll, readerView, type K2Http } from './k2';
import type { FoodParams } from './flow';
import type { RestEnv } from './types';

export const MENU_KEY = 'rest:menu:v1';
export const MENU_TTL_S = 60;

export const REST_CSP = [
	"default-src 'self'",
	"script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
	"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
	'font-src https://fonts.gstatic.com',
	"img-src 'self' data:",
	"connect-src 'self'",
	'frame-src https://challenges.cloudflare.com',
	"frame-ancestors 'none'",
	"base-uri 'none'",
	"form-action 'self'",
].join('; ');

export function securityHeaders(h: Headers): Headers {
	if (!h.has('content-security-policy')) {
		h.set('content-security-policy', REST_CSP);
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

export const sameOrigin = (request: Request): boolean => request.headers.get('origin') === ORIGIN;
export const isEmployeeEmail = (email: string | undefined | null): boolean => /^[^@\s]+@cloudflare\.com$/i.test(String(email || ''));

function denied(reason: string, wantsJson: boolean, email?: string | null): Response {
	const body = wantsJson
		? JSON.stringify({ error: 'access_denied', reason })
		: layout(
				{ title: 'Access denied', section: 'Restaurant', identityEmail: email },
				messagePage(
					reason === 'employee_only' ? 'Employees only' : 'Access validation failed',
					reason === 'employee_only'
						? 'The kitchen board requires a Cloudflare employee identity. The Worker re-checks this server-side, even behind Access.'
						: 'The Cloudflare Access token on this request could not be verified, so the Worker refused it (deny by default).',
					{ tone: 'bad', cta: { href: '/', label: 'Back to the menu' } },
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
	const v = (await r.json()) as { success?: boolean; hostname?: string };
	// Siteverify also returns the hostname the widget ran on; the widget allows all of md2labs.com, so pin it here.
	return v.success === true && (!v.hostname || v.hostname === HOST);
}

/** KV read-through cache for the menu (60 s TTL; eventually consistent, up to ~60 s elsewhere). */
async function cachedMenu(env: RestEnv, emit: Emitter, ray?: string): Promise<MenuItem[]> {
	if (env.CACHE) {
		const t0 = Date.now();
		const hit = await env.CACHE.get<MenuItem[]>(MENU_KEY, 'json');
		emit({ hop: 'kv', name: hit ? 'kv.menu.hit' : 'kv.menu.miss', detail: { key: MENU_KEY }, ms: Date.now() - t0, ray });
		if (hit && Array.isArray(hit) && hit.length) {
			return hit;
		}
	}
	const t0 = Date.now();
	const items = await db.menu(env.DB);
	emit({ hop: 'd1', name: 'd1.menu.read', detail: { items: items.length }, ms: Date.now() - t0, ray });
	if (env.CACHE && items.length) {
		await env.CACHE.put(MENU_KEY, JSON.stringify(items), { expirationTtl: MENU_TTL_S });
		emit({ hop: 'kv', name: 'kv.menu.write', detail: { key: MENU_KEY, ttl_s: MENU_TTL_S }, ray });
	}
	return items;
}

/** Menu art from R2 (inside the page request, so the read shows on the board); missing objects fall back to code art. */
async function withArt<T extends { id?: string; item_id?: string; name: string; art?: string }>(env: RestEnv, list: T[], menuById: Map<string, MenuItem>, emit: Emitter, ray?: string): Promise<Array<T & { svg: string }>> {
	const t0 = Date.now();
	let fromR2 = 0;
	const out = await Promise.all(
		list.map(async (x) => {
			const id = String(x.id || x.item_id || '');
			const m = menuById.get(id);
			const fallback = menuSvg({ id, name: x.name, art: m?.art || x.art || 'bowl' });
			if (!env.MEDIA || !SAFE_ITEM_ID.test(id)) {
				return { ...x, svg: fallback };
			}
			try {
				const obj = await env.MEDIA.get(artKey(id));
				const txt = obj ? await obj.text() : '';
				if (txt.startsWith('<svg') && txt.length < 20_000 && !/<script|on[a-z]+=/i.test(txt)) {
					fromR2++;
					return { ...x, svg: txt };
				}
			} catch {
				/* fall back */
			}
			return { ...x, svg: fallback };
		}),
	);
	if (list.length) {
		emit({ hop: 'r2', name: 'r2.menu.art', detail: { objects: fromR2, fallback: list.length - fromR2 }, ms: Date.now() - t0, ray });
	}
	return out;
}

export default {
	async fetch(request: Request, env: RestEnv, ctx: ExecutionContext): Promise<Response> {
		const started = Date.now();
		const url = new URL(request.url);
		let res: Response;
		try {
			res = await handle(request, env, ctx);
		} catch (ex) {
			console.error('cfplat-restaurant unhandled exception', JSON.stringify({ path: url.pathname, error: String(ex).slice(0, 300) }));
			res = html(layout({ title: 'Temporary error', section: 'Restaurant' }, messagePage('Something went wrong', 'This request failed and was logged to Workers Logs. No sensitive detail is shown here.', { ray: request.headers.get('cf-ray'), tone: 'bad', cta: { href: '/', label: 'Back to the menu' } })), 500);
		}
		if (res.status === 101 || res.webSocket) {
			return res; // WebSocket upgrade from the concierge agent: must be returned unmodified
		}
		const out = new Response(res.body, res);
		securityHeaders(out.headers);
		const quiet = isSubresource(fetchDest(request)) || isQuietPoll(request.method, url.pathname);
		if (!(quiet && res.status < 400) && url.pathname !== '/favicon.ico') {
			makeEmitter(env, ctx)({ hop: 'response', name: 'response.sent', detail: { path: url.pathname, status: res.status, svc: 'cfplat-restaurant', ...cspDetail(out.headers) }, ms: Date.now() - started, ray: request.headers.get('cf-ray') || undefined });
		}
		return out;
	},
	async queue(batch: MessageBatch<unknown>, env: RestEnv): Promise<void> {
		await consume(batch, env);
	},
	/** Cron (every minute): each K2 subscription reads what it has not seen yet. Silent when there is nothing new. */
	async scheduled(_c: ScheduledController, env: RestEnv, ctx: ExecutionContext): Promise<void> {
		ctx.waitUntil(pullStream(env, makeEmitter(env, ctx), 'cron').then(() => undefined));
	},
} satisfies ExportedHandler<RestEnv>;

export function k2Http(env: RestEnv): K2Http | null {
	const ep = String(env.K2_ENDPOINT || '');
	if (!env.CFPLAT_K2_TOKEN || !/^https:[/][/][0-9a-f]{32}[.]k2[.]cloudflarestorage[.]com$/.test(ep)) {
		return null;
	}
	return { endpoint: ep, token: env.CFPLAT_K2_TOKEN, fetch: (u, i) => fetch(u, i) };
}

/** One pass over all subscriptions. Journey events only when a subscriber actually read records (no idle noise). */
export async function pullStream(env: RestEnv, emit: Emitter, by: 'cron' | 'employee', ray?: string) {
	const r = await pullAll({ h: k2Http(env), db: env.DB, kv: env.CACHE }, (sub, records, saved, ms) => {
		emit({ hop: 'k2', name: 'k2.consume', detail: { stream: K2_STREAM, subscription: sub, records, saved, by, svc: 'cfplat-restaurant' }, ms, ray: ray || bgRay('k2') });
	});
	for (const x of r.readers.filter((x) => x.error)) {
		console.warn('cfplat-restaurant k2 reader error', JSON.stringify({ subscriber: x.subscriber, error: x.error }));
	}
	return r;
}

/** Queue consumer: one Workflow per order. Workflow instance IDs are deterministic, so a redelivery cannot start a second one. */
export async function consume(batch: MessageBatch<unknown>, env: RestEnv): Promise<void> {
	const emit = makeEmitter(env, null);
	for (const msg of batch.messages) {
		const body = msg.body as { type?: string; order_id?: string };
		if (body?.type !== 'food.order.placed' || !/^r_[0-9a-f]{16}$/.test(String(body.order_id))) {
			msg.ack(); // malformed: drop, never retry forever
			continue;
		}
		const id = String(body.order_id);
		const ray = `wf-${id}`;
		try {
			emit({ hop: 'queue', name: 'queue.message.consumed', detail: { order_id: id, svc: 'cfplat-restaurant' }, ray });
			try {
				await env.FOOD_FLOW.create({ id: `food-${id}`, params: { order_id: id } satisfies FoodParams });
				emit({ hop: 'workflow', name: 'workflow.created', detail: { order_id: id, step: 'instance created', svc: 'cfplat-restaurant' }, ray });
			} catch (e) {
				if (!/already exists|duplicate/i.test(String(e))) {
					throw e;
				}
			}
			msg.ack();
		} catch {
			msg.retry();
		}
	}
}

async function handle(request: Request, env: RestEnv, ctx: ExecutionContext): Promise<Response> {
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
	const emit: Emitter = quiet ? quietEmitter(all, dest || 'poll') : (i) => all({ ...i, detail: { ...(i.detail || {}), svc: 'cfplat-restaurant' } });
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
	const isEmployee = isEmployeeEmail(email);
	emit({ hop: 'worker', name: 'request.received', detail: { method: m, path: p, host: url.hostname }, ray });

	if (m === 'POST' && !sameOrigin(request)) {
		emit({ hop: 'worker', name: 'app.csrf.blocked', detail: { reason: 'origin_mismatch', path: p }, blocked: true, ray });
		return wantsJson ? json({ error: 'bad_origin' }, 403) : html(layout({ title: 'Blocked', section: 'Restaurant', identityEmail: email }, messagePage('Request blocked', 'State-changing requests must come from restaurant.md2labs.com itself (Origin check).', { tone: 'bad', cta: { href: '/', label: 'Back to the menu' } })), 403);
	}

	let guest = await db.guestForToken(env.DB, db.readCookie(request));
	let setCookie: string | undefined;
	/** Guests are created lazily on the first state change, never on a plain page view. */
	const ensureGuest = async (): Promise<db.Guest> => {
		if (guest) {
			return guest;
		}
		const g = await db.createGuest(env.DB, synthGuest());
		emit({ hop: 'd1', name: 'd1.guest.create', detail: { session: 'hashed token' }, ray });
		guest = g.guest;
		setCookie = db.sessionCookie(g.token);
		return guest;
	};
	const cartCount = async () => (guest ? (await db.cartLines(env.DB, guest.id)).reduce((s, l) => s + l.qty, 0) : 0);
	const view = async (title: string, active?: string): Promise<RestView> => ({ title, identityEmail: email, guest, cartCount: await cartCount(), isEmployee, active });
	const page = async (title: string, active: string | undefined, body: string, status = 200) => html(restPage(await view(title, active), body), status);

	if (m === 'GET' && p === '/health') {
		return json({ service: env.SERVICE_NAME, experience: 'restaurant', access: 'verified', guest: guest ? 'active' : null, queue: !!env.FOOD_ORDERS, workflow: !!env.FOOD_FLOW, kv: !!env.CACHE, r2: !!env.MEDIA, k2: { produce: !!env.ORDER_EVENTS, consume: !!k2Http(env) }, agent: !!env.CONCIERGE });
	}

	/* ---------------- menu ---------------- */
	if (m === 'GET' && p === '/') {
		const items = await cachedMenu(env, emit, ray);
		const byId = new Map(items.map((i) => [i.id, i]));
		const art = await withArt(env, items, byId, emit, ray);
		const cat = ['mains', 'sides', 'sweets', 'drinks'].includes(url.searchParams.get('cat') || '') ? String(url.searchParams.get('cat')) : 'all';
		const added = url.searchParams.get('added');
		const notice = added && byId.has(added) ? `Added ${byId.get(added)!.name} to your cart.` : null;
		return page('Menu', '/', menuPage(art, cat, notice));
	}
	const mediaMatch = /^\/media\/menu\/(m-[a-z]{2,16})\.svg$/.exec(p);
	if (m === 'GET' && mediaMatch) {
		const id = mediaMatch[1];
		const obj = env.MEDIA ? await env.MEDIA.get(artKey(id)) : null;
		emit({ hop: 'r2', name: obj ? 'r2.menu.art' : 'r2.menu.art.missing', detail: { key: artKey(id), objects: obj ? 1 : 0 }, ray });
		if (!obj) {
			return new Response('not found', { status: 404 });
		}
		return new Response(obj.body, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=300', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } });
	}

	/* ---------------- cart ---------------- */
	if (m === 'POST' && p === '/cart/add') {
		const f = await request.formData();
		const itemId = String(f.get('item_id') || '');
		if (!SAFE_ITEM_ID.test(itemId)) {
			return redirect('/');
		}
		const g = await ensureGuest();
		const t1 = Date.now();
		const ok = await db.addItem(env.DB, g.id, itemId);
		emit({ hop: 'd1', name: ok ? 'd1.cart.write' : 'd1.cart.rejected', detail: { item: itemId }, ms: Date.now() - t1, ray });
		return redirect(ok ? `/?added=${encodeURIComponent(itemId)}` : '/cart', setCookie);
	}
	if (m === 'POST' && p === '/cart/update') {
		if (!guest) {
			return redirect('/cart');
		}
		const f = await request.formData();
		const itemId = String(f.get('item_id') || '');
		const qty = parseQty(f.get('qty'));
		if (!SAFE_ITEM_ID.test(itemId) || qty === null) {
			return redirect('/cart');
		}
		const t1 = Date.now();
		await db.setQty(env.DB, guest.id, itemId, qty);
		emit({ hop: 'd1', name: 'd1.cart.update', detail: { qty }, ms: Date.now() - t1, ray });
		return redirect('/cart');
	}
	const cartView = async (error?: string | null, pickupName?: string) => {
		const lines = guest ? await db.cartLines(env.DB, guest.id) : [];
		const items = lines.length ? await cachedMenu(env, emit, ray) : [];
		const art = await withArt(env, lines, new Map(items.map((i) => [i.id, i])), emit, ray);
		return cartPage({ lines: art, t: totals(lines), pickupName: pickupName ?? (guest?.display_name || ''), sitekey: env.TURNSTILE_SITEKEY || null, turnstileOn: Boolean(env.CFPLAT_TURNSTILE_SECRET), error });
	};
	if (m === 'GET' && p === '/cart') {
		return page('Cart', '/cart', await cartView());
	}

	/* ---------------- checkout ---------------- */
	if (m === 'POST' && p === '/checkout') {
		if (!guest) {
			return redirect('/cart');
		}
		const f = await request.formData();
		const pickupName = String(f.get('pickup_name') || '').trim().slice(0, 40);
		const method = String(f.get('payment') || '');
		const verdict = validateSyntheticField(pickupName);
		if (!verdict.ok) {
			// Never echo or log the value itself, only the category of the match. The field is cleared on re-render.
			emit({ hop: 'worker', name: 'app.dlp.blocked', detail: { field: 'pickup_name', reason: verdict.reason }, blocked: true, ray });
			return page('Cart', '/cart', await cartView(`The name looked like sensitive data (${verdict.reason}). This restaurant only accepts synthetic data.`, guest.display_name), 422);
		}
		if (pickupName.length < 2) {
			return page('Cart', '/cart', await cartView('Please enter a name for the order (2 to 40 characters).'), 400);
		}
		if (!isPaymentMethod(method)) {
			emit({ hop: 'worker', name: 'app.payment.rejected', detail: { reason: 'unknown_method' }, blocked: true, ray });
			return page('Cart', '/cart', await cartView('Pick one of the two test payment methods.'), 400);
		}
		if (env.CFPLAT_TURNSTILE_SECRET) {
			const ts = Date.now();
			const ok = await verifyTurnstile(env.CFPLAT_TURNSTILE_SECRET, String(f.get('cf-turnstile-response') || ''), request.headers.get('CF-Connecting-IP'));
			emit({ hop: 'turnstile', name: ok ? 'turnstile.verified' : 'turnstile.blocked', detail: { siteverify: ok ? 'success' : 'failed' }, ms: Date.now() - ts, blocked: !ok, ray });
			if (!ok) {
				return page('Cart', '/cart', await cartView('Turnstile could not verify this checkout as human. Please complete the check and try again.'), 403);
			}
		}
		const lines = await db.cartLines(env.DB, guest.id);
		if (!lines.length) {
			return redirect('/cart');
		}
		const caps = await db.recentOrderCounts(env.DB, guest.id);
		if (caps.guestHour >= ORDERS_PER_GUEST_PER_HOUR || caps.allDay >= ORDERS_PER_DAY_ALL) {
			emit({ hop: 'worker', name: 'app.order.limited', detail: { reason: caps.guestHour >= ORDERS_PER_GUEST_PER_HOUR ? 'guest_hourly_cap' : 'daily_cap' }, blocked: true, ray });
			return page('Cart', '/cart', await cartView('Demo order limit reached. Please try again later.'), 429);
		}
		const t = totals(lines); // server-side prices only
		const t1 = Date.now();
		const order = await db.placeOrder(env.DB, { guestId: guest.id, pickupName, method, lines, t });
		emit({ hop: 'd1', name: 'd1.order.write', detail: { order: order.orderNo, total: t.total }, ms: Date.now() - t1, ray });
		await env.FOOD_ORDERS.send({ type: 'food.order.placed', order_id: order.id, placed_at: new Date().toISOString() });
		emit({ hop: 'queue', name: 'queue.order.enqueued', detail: { order: order.orderNo, queue: 'cfplat-restaurant-orders' }, ray });
		if (env.ORDER_EVENTS) {
			const t2 = Date.now();
			const k = await produce(env.ORDER_EVENTS, { type: 'order.placed', order_no: order.orderNo, total_cents: t.total, at: new Date().toISOString() });
			emit({ hop: 'k2', name: k.ok ? 'k2.produce' : 'k2.produce.failed', detail: { stream: K2_STREAM, type: 'order.placed', ...(k.ok ? {} : { reason: k.reason }) }, ms: Date.now() - t2, ray });
		}
		return redirect(`/orders/${order.id}?placed=1`);
	}

	/* ---------------- orders + tracking ---------------- */
	if (m === 'GET' && p === '/orders') {
		const rows = guest ? await db.guestOrders(env.DB, guest.id) : [];
		emit({ hop: 'd1', name: 'd1.orders.read', detail: { rows: rows.length }, ray });
		return page('My orders', '/orders', ordersPage(rows));
	}
	const track = /^\/orders\/(r_[0-9a-f]{16})$/.exec(p);
	if (m === 'GET' && track) {
		const o = guest ? await db.getOrderForGuest(env.DB, track[1], guest.id) : null;
		if (!o) {
			return page('Not found', '/orders', messagePage('Order not found', 'That order does not belong to this browser session.', { cta: { href: '/orders', label: 'My orders' } }), 404);
		}
		const t1 = Date.now();
		const items = await db.orderItems(env.DB, o.id);
		emit({ hop: 'd1', name: 'd1.order.read', detail: { status: o.status }, ms: Date.now() - t1, ray });
		return page(`Order ${o.order_no}`, '/orders', trackPage(o, items, url.searchParams.get('placed') === '1'));
	}
	const api = /^\/api\/orders\/(r_[0-9a-f]{16})$/.exec(p);
	if (m === 'GET' && api) {
		const o = guest ? await db.getOrderForGuest(env.DB, api[1], guest.id) : null;
		if (!o) {
			return json({ error: 'not_found' }, 404);
		}
		const tl = timeline(o);
		return json({ id: o.id, order_no: o.order_no, status: o.status, etaMs: tl.etaMs, stages: tl.stages.map((s) => ({ key: s.key, state: s.state, at: s.at })) });
	}

	/* ---------------- concierge (Agents SDK) ---------------- */
	if (m === 'GET' && p === '/concierge') {
		return page('Concierge', '/concierge', conciergePage({ hasGuest: Boolean(guest), enabled: Boolean(env.CONCIERGE) }));
	}
	// Footer verify: summary of one gateway log for a Food Concierge reply (metadata.app must be Restaurant; no prompt text).
	if (m === 'GET' && p.startsWith('/api/aig/log/')) {
		return (await aigLogResponse(env.AI as never, p, ['Restaurant'])) as Response;
	}
	if (m === 'POST' && p === '/concierge/start') {
		await ensureGuest();
		return redirect('/concierge', setCookie);
	}
	if (p === '/agent/concierge') {
		if (m !== 'GET' || (request.headers.get('upgrade') || '').toLowerCase() !== 'websocket') {
			return json({ error: 'websocket_required' }, 426);
		}
		if (!sameOrigin(request)) {
			emit({ hop: 'worker', name: 'app.csrf.blocked', detail: { reason: 'ws_origin_mismatch', path: p }, blocked: true, ray });
			return json({ error: 'bad_origin' }, 403);
		}
		if (!guest || !env.CONCIERGE) {
			return json({ error: guest ? 'concierge_unavailable' : 'no_guest_session' }, guest ? 503 : 403);
		}
		// The instance is chosen HERE from the verified session; the browser never names it. Any client copy of the
		// guest header is replaced, so the agent can trust it (and re-checks it against its own name).
		const headers = new Headers(request.headers);
		headers.delete(GUEST_HEADER);
		headers.set(GUEST_HEADER, guest.id);
		emit({ hop: 'agents', name: 'agent.route', detail: { instance: 'sha256(guest)', transport: 'websocket' }, ray });
		const stub = (env.CONCIERGE as unknown as { getByName(n: string): DurableObjectStub }).getByName(await guestKey(guest.id));
		return stub.fetch(new Request(request.url, { method: 'GET', headers }));
	}

	/* ---------------- K2 stream readers (employees only) ---------------- */
	if (p === '/stream' || p === '/stream/pull') {
		if (!isEmployee) {
			emit({ hop: 'worker', name: 'app.admin.denied', detail: { reason: 'employee_only' }, blocked: true, ray });
			return denied('employee_only', false, email);
		}
		let pulled: Awaited<ReturnType<typeof pullStream>> | null = null;
		if (m === 'POST' && p === '/stream/pull') {
			pulled = await pullStream(env, emit, 'employee', ray);
		} else if (m !== 'GET' || p !== '/stream') {
			return redirect('/stream');
		}
		const t1 = Date.now();
		const v = await readerView(env.DB);
		emit({ hop: 'd1', name: 'd1.stream.read', detail: { kitchen: v.kitchen.length }, ms: Date.now() - t1, ray });
		return page('Order stream', '/stream', streamPage(v, { producing: Boolean(env.ORDER_EVENTS), consuming: Boolean(k2Http(env)), pulled }));
	}

	/* ---------------- kitchen (employees only) ---------------- */
	if (m === 'GET' && p === '/kitchen') {
		if (!isEmployee) {
			emit({ hop: 'worker', name: 'app.admin.denied', detail: { reason: 'employee_only' }, blocked: true, ray });
			return denied('employee_only', false, email);
		}
		const rows = await db.kitchenOrders(env.DB);
		emit({ hop: 'd1', name: 'd1.kitchen.read', detail: { rows: rows.length }, ray });
		return page('Kitchen', '/kitchen', kitchenPage(rows));
	}

	return wantsJson ? json({ error: 'not_found' }, 404) : page('Not found', undefined, messagePage('Not found', 'That page does not exist.', { cta: { href: '/', label: 'Back to the menu' } }), 404);
}
