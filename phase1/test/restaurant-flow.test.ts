/**
 * End-to-end restaurant flows: real SQLite (node:sqlite D1 shim) with restaurant-schema.sql, the REAL Access JWT
 * verifier (local RSA key served as the team JWKS), the real queue consumer and the real FoodOrderFlow Workflow
 * with a scripted step object. KV, R2, Queue and Workflow bindings are small in-memory fakes.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { SqliteD1 } from './helpers/d1-sqlite';
import restaurant, { consume, MENU_KEY } from '../src/restaurant/app';
import { FoodOrderFlow } from '../src/restaurant/flow';
import { canAdvance, isQuietPoll, menuSvg, parseQty, timeline, totals, STAGE_MS } from '../src/restaurant/core';
import { advance } from '../src/restaurant/db';
import { guestKey, GUEST_HEADER } from '../src/restaurant/concierge';
import { journeyPage } from '../src/journey/ui';

const TEAM = 'your-team.cloudflareaccess.com';
const AUD = 'rest-aud-test';
const ORIGIN = 'https://restaurant.md2labs.com';
const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
const b64u = (b: ArrayBuffer | string) => Buffer.from(typeof b === 'string' ? b : new Uint8Array(b)).toString('base64url');
let keys: CryptoKeyPair;
const realFetch = globalThis.fetch;
async function jwtFor(email: string, aud = AUD): Promise<string> {
	const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'test-kid', typ: 'JWT' }));
	const now = Math.floor(Date.now() / 1000);
	const p = b64u(JSON.stringify({ iss: `https://${TEAM}`, aud: [aud], email, sub: email, iat: now, exp: now + 600 }));
	const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(`${h}.${p}`));
	return `${h}.${p}.${b64u(sig)}`;
}

const db = new SqliteD1(fileURLToPath(new URL('../restaurant-schema.sql', import.meta.url)));
db.db.exec(readFileSync(fileURLToPath(new URL('../restaurant-k2-schema.sql', import.meta.url)), 'utf8'));
const k2: Array<Record<string, unknown>> = [];
const agentCalls: Array<{ name: string; guest: string | null; upgrade: string | null }> = [];
const kv = new Map<string, string>();
const r2 = new Map<string, string>();
const sent: Array<{ type: string; order_id: string }> = [];
const flows: Array<{ id: string; order_id: string }> = [];
const env = {
	DB: db as unknown as D1Database,
	TEAM_DOMAIN: TEAM,
	ACCESS_AUD: AUD,
	SERVICE_NAME: 'cfplat-restaurant',
	TURNSTILE_SITEKEY: '0x4AAAAAAA_PLACEHOLDER_SITEKEY',
	CACHE: {
		async get(k: string) {
			return kv.has(k) ? JSON.parse(kv.get(k)!) : null;
		},
		async put(k: string, v: string) {
			kv.set(k, v);
		},
	},
	MEDIA: {
		async get(k: string) {
			const v = r2.get(k);
			return v ? { text: async () => v, body: new Blob([v]).stream() } : null;
		},
	},
	FOOD_ORDERS: {
		async send(m: { type: string; order_id: string }) {
			sent.push(m);
		},
	},
	ORDER_EVENTS: {
		async send(records: Array<{ content: Uint8Array; headers?: Record<string, string> }>) {
			for (const r of records) {
				k2.push(JSON.parse(new TextDecoder().decode(r.content)));
			}
			return { success: true };
		},
	},
	CONCIERGE: {
		getByName(name: string) {
			return {
				async fetch(req: Request) {
					agentCalls.push({ name, guest: req.headers.get(GUEST_HEADER), upgrade: req.headers.get('upgrade') });
					return new Response('agent-ok');
				},
			};
		},
	},
	FOOD_FLOW: {
		async create(o: { id: string; params: { order_id: string } }) {
			if (flows.some((f) => f.id === o.id)) {
				throw new Error('instance already exists');
			}
			flows.push({ id: o.id, order_id: o.params.order_id });
			return { id: o.id };
		},
	},
} as never as import('../src/restaurant/types').RestEnv;

async function call(path: string, o: { email?: string; aud?: string; form?: Record<string, string>; cookie?: string; origin?: string | null; noJwt?: boolean } = {}) {
	const headers: Record<string, string> = { 'cf-ray': '0123456789abcdef-SEA' };
	if (!o.noJwt) {
		headers['Cf-Access-Jwt-Assertion'] = await jwtFor(o.email || 'se@cloudflare.com', o.aud);
	}
	if (o.cookie) {
		headers.cookie = o.cookie;
	}
	const method = o.form ? 'POST' : 'GET';
	if (method === 'POST' && o.origin !== null) {
		headers.origin = o.origin || ORIGIN;
	}
	const body = o.form ? new URLSearchParams(o.form) : undefined;
	if (body) {
		headers['content-type'] = 'application/x-www-form-urlencoded';
	}
	return restaurant.fetch(new Request(ORIGIN + path, { method, headers, body }), env, ctx);
}

async function runFlow(orderId: string) {
	const steps: string[] = [];
	const sleeps: string[] = [];
	const step = {
		do: async (name: string, a: unknown, b?: unknown) => {
			steps.push(name);
			const fn = (typeof a === 'function' ? a : b) as () => Promise<unknown>;
			return fn();
		},
		sleep: async (name: string, d: string) => {
			sleeps.push(`${name}:${d}`);
		},
	};
	await new FoodOrderFlow(ctx, env).run({ payload: { order_id: orderId }, timestamp: new Date(), instanceId: `food-${orderId}` } as never, step as never);
	return { steps, sleeps };
}
const order = (id: string) => db.q<Record<string, unknown>>('SELECT * FROM rest_orders WHERE id = ?', id)[0];

let cookie = '';
beforeAll(async () => {
	keys = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
	const jwk = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'test-kid', alg: 'RS256' };
	vi.stubGlobal('fetch', async (u: RequestInfo | URL, init?: RequestInit) =>
		String(u) === `https://${TEAM}/cdn-cgi/access/certs` ? new Response(JSON.stringify({ keys: [jwk] })) : realFetch(u, init),
	);
	r2.set('restaurant/menu/m-burger.svg', menuSvg({ id: 'm-burger', name: 'Edge Smash Burger', art: 'burger' }));
});
afterAll(() => vi.unstubAllGlobals());

describe('restaurant pure logic', () => {
	it('computes totals server-side and validates quantities', () => {
		expect(totals([{ qty: 2, price_cents: 1295 }, { qty: 1, price_cents: 545 }])).toEqual({ subtotal: 3135, tax: 274, fee: 199, total: 3608 });
		expect(totals([])).toEqual({ subtotal: 0, tax: 0, fee: 0, total: 0 });
		expect([parseQty('3'), parseQty('0'), parseQty('11'), parseQty('-1'), parseQty('2.5'), parseQty('x')]).toEqual([3, 0, null, null, null, null]);
	});
	it('only ever advances one step forward', () => {
		expect(canAdvance('placed', 'paid')).toBe(true);
		expect(canAdvance('paid', 'ready_for_pickup')).toBe(false);
		expect(canAdvance('delivered', 'preparing')).toBe(false);
	});
	it('tracking ETA follows the 1-minute Workflow sleeps', () => {
		const t0 = Date.parse('2026-11-01T20:00:00Z');
		const tl = timeline({ status: 'preparing', created_at: '2026-11-01 20:00:00', paid_at: '2026-11-01 20:00:00', preparing_at: '2026-11-01 20:00:00' }, t0 + 20_000);
		expect(tl.etaMs).toBe(STAGE_MS - 20_000);
		expect(tl.stages.map((s) => s.state)).toEqual(['done', 'done', 'now', 'todo', 'todo']);
		expect(timeline({ status: 'delivered', created_at: '2026-11-01 20:00:00' }).stages.every((s) => s.state === 'done')).toBe(true);
		expect(isQuietPoll('GET', '/api/orders/r_0123456789abcdef')).toBe(true);
		expect(isQuietPoll('GET', '/orders/r_0123456789abcdef')).toBe(false);
	});
});

describe('restaurant end-to-end (real SQLite + real JWT verification)', () => {
	it('refuses requests without a valid Access JWT for this app (deny by default)', async () => {
		expect((await call('/', { noJwt: true })).status).toBe(403);
		expect((await call('/', { aud: 'some-other-app' })).status).toBe(403);
	});
	it('menu: KV miss → D1 → KV write, then KV hit; art comes from R2 with a code fallback', async () => {
		const r1 = await call('/');
		expect(r1.status).toBe(200);
		const h = await r1.text();
		expect(h).toContain('Edge Smash Burger');
		expect(h).toContain('Order ahead. Track it live.');
		expect(r1.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
		expect(r1.headers.get('set-cookie')).toBeNull(); // no guest on a plain view
		expect(JSON.parse(kv.get(MENU_KEY)!)).toHaveLength(10);
		expect((await call('/')).status).toBe(200);
	});
	it('add to cart creates a guest with a hashed token; POSTs need a same-origin Origin', async () => {
		expect((await call('/cart/add', { form: { item_id: 'm-burger' }, origin: null })).status).toBe(403);
		expect((await call('/cart/add', { form: { item_id: 'm-burger' }, origin: 'https://evil.example' })).status).toBe(403);
		const r = await call('/cart/add', { form: { item_id: 'm-burger' } });
		expect(r.status).toBe(303);
		const set = r.headers.get('set-cookie')!;
		expect(set).toMatch(/^cfplat_rest=[0-9a-f]{64}; Path=\/; HttpOnly; Secure; SameSite=Lax/);
		cookie = set.split(';')[0];
		const g = db.q<{ token_hash: string }>('SELECT token_hash FROM rest_guests');
		expect(g.length).toBe(1);
		expect(cookie).not.toContain(g[0].token_hash);
		await call('/cart/add', { form: { item_id: 'm-burger' }, cookie });
		await call('/cart/add', { form: { item_id: 'm-fries' }, cookie });
		await call('/cart/add', { form: { item_id: 'm-nope' }, cookie });
		expect(db.q('SELECT item_id, qty FROM rest_cart_items ORDER BY item_id')).toEqual([{ item_id: 'm-burger', qty: 2 }, { item_id: 'm-fries', qty: 1 }]);
		const cart = await (await call('/cart', { cookie })).text();
		expect(cart).toContain('$36.08');
		expect(cart).toContain('Demo card •••• 4242 (test)');
		expect(cart).not.toMatch(/name="card|cvc|cvv/i);
	});
	it('checkout rejects sensitive names (and does not echo them) and unknown payment methods', async () => {
		const bad = await call('/checkout', { cookie, form: { pickup_name: '4242 4242 4242 4242', payment: 'demo-card' } });
		expect(bad.status).toBe(422);
		expect(await bad.text()).not.toContain('4242 4242 4242 4242');
		expect((await call('/checkout', { cookie, form: { pickup_name: 'Riley (guest)', payment: 'real-card' } })).status).toBe(400);
		expect(db.q('SELECT id FROM rest_orders').length).toBe(0);
	});
	let orderId = '';
	it('checkout writes the order with server prices, empties the cart and enqueues exactly one message', async () => {
		const r = await call('/checkout', { cookie, form: { pickup_name: 'Riley 42 (guest)', payment: 'demo-wallet', total: '1' } });
		expect(r.status).toBe(303);
		orderId = r.headers.get('location')!.match(/\/orders\/(r_[0-9a-f]{16})\?placed=1/)![1];
		expect(order(orderId)).toMatchObject({ status: 'placed', total_cents: 3608, payment_method: 'demo-wallet', pickup_name: 'Riley 42 (guest)' });
		expect(db.q('SELECT * FROM rest_cart_items').length).toBe(0);
		expect(sent).toEqual([{ type: 'food.order.placed', order_id: orderId, placed_at: expect.any(String) }]);
		const no = order(orderId).order_no;
		expect(k2).toEqual([{ type: 'order.placed', order_no: no, total_cents: 3608, at: expect.any(String) }]);
		expect(JSON.stringify(k2)).not.toContain('Riley');
	});
	it('queue consumer starts one Workflow per order, redelivery is harmless, malformed messages are dropped', async () => {
		const msgs: string[] = [];
		const mk = (body: unknown) => ({ body, ack: () => msgs.push('ack'), retry: () => msgs.push('retry') });
		await consume({ messages: [mk(sent[0]), mk(sent[0]), mk({ type: 'food.order.placed', order_id: "x'; DROP" })] } as never, env);
		expect(flows).toEqual([{ id: `food-${orderId}`, order_id: orderId }]);
		expect(msgs).toEqual(['ack', 'ack', 'ack']);
	});
	it('the Workflow walks paid → preparing → (1 min) → ready_for_pickup → (1 min) → delivered, and the tracker follows', async () => {
		const { steps, sleeps } = await runFlow(orderId);
		expect(steps).toEqual(['load-order', 'capture-payment', 'send-to-kitchen', 'ready-for-pickup', 'delivered']);
		expect(sleeps).toEqual(['kitchen-prep:1 minute', 'courier:1 minute']);
		const o = order(orderId);
		expect(o.status).toBe('delivered');
		for (const c of ['paid_at', 'preparing_at', 'ready_at', 'delivered_at']) {
			expect(o[c], c).toBeTruthy();
		}
		expect(db.q<{ status: string }>('SELECT status FROM rest_order_events WHERE order_id = ? ORDER BY id', orderId).map((x) => x.status)).toEqual(['placed', 'paid', 'preparing', 'ready_for_pickup', 'delivered']);
		// re-running (replay) changes nothing and logs nothing twice
		await runFlow(orderId);
		expect(db.q('SELECT id FROM rest_order_events WHERE order_id = ?', orderId).length).toBe(5);
		// K2: exactly one record per real status change, none re-produced by the replay
		expect(k2.map((x) => x.type)).toEqual(['order.placed', 'order.paid', 'order.preparing', 'order.ready', 'order.delivered']);
		expect(await advance(env.DB, orderId, 'preparing', 'ready_for_pickup', 'late retry')).toBe(false);
		const api = await (await call(`/api/orders/${orderId}`, { cookie })).json();
		expect(api).toMatchObject({ status: 'delivered', etaMs: null });
		const page = await (await call(`/orders/${orderId}`, { cookie })).text();
		expect(page).toContain('Delivered');
		const script = page.slice(page.lastIndexOf('<script>'));
		expect(script).not.toMatch(/[`\\]|\$\{/);
	});
	it('orders are private to the guest session; the kitchen is employee-only', async () => {
		expect((await call(`/orders/${orderId}`)).status).toBe(404);
		expect((await call(`/api/orders/${orderId}`)).status).toBe(404);
		expect((await call('/kitchen', { email: 'you@example.com' })).status).toBe(403);
		const k = await call('/kitchen');
		expect(k.status).toBe(200);
		expect(await k.text()).toContain('Riley 42 (guest)');
	});
	it('K2 stream view is employee-only and says when the consumer token is missing', async () => {
		expect((await call('/stream', { email: 'you@example.com' })).status).toBe(403);
		const s = await call('/stream');
		expect(s.status).toBe(200);
		expect(await s.text()).toContain('awaiting token');
		expect((await call('/stream/pull', { form: {}, origin: 'https://evil.example' })).status).toBe(403);
		const p = await call('/stream/pull', { form: {} });
		expect(p.status).toBe(200);
		const health = await (await call('/health')).json();
		expect(health).toMatchObject({ k2: { produce: true, consume: false }, agent: true });
	});
	it('concierge WebSocket: same-origin, guest session required, instance picked on the server, client guest header replaced', async () => {
		const ws = (o: { cookie?: string; origin?: string | null; guest?: string; upgrade?: boolean } = {}) =>
			(async () => {
				const headers: Record<string, string> = { 'cf-ray': '0123456789abcdef-SEA', 'Cf-Access-Jwt-Assertion': await jwtFor('se@cloudflare.com') };
				if (o.upgrade !== false) headers.upgrade = 'websocket';
				if (o.origin !== null) headers.origin = o.origin || ORIGIN;
				if (o.cookie) headers.cookie = o.cookie;
				if (o.guest) headers[GUEST_HEADER] = o.guest;
				return restaurant.fetch(new Request(ORIGIN + '/agent/concierge', { headers }), env, ctx);
			})();
		expect((await ws({ cookie, upgrade: false })).status).toBe(426);
		expect((await ws({ cookie, origin: 'https://evil.example' })).status).toBe(403);
		expect((await ws({ cookie, origin: null })).status).toBe(403);
		expect((await ws({ guest: 'g_ffffffffffffffff' })).status).toBe(403); // no session: header alone is useless
		expect(agentCalls).toEqual([]);
		const r = await ws({ cookie, guest: 'g_ffffffffffffffff' });
		expect(await r.text()).toBe('agent-ok');
		const gid = (db.q<{ id: string }>('SELECT id FROM rest_guests')[0]).id;
		expect(agentCalls).toEqual([{ name: await guestKey(gid), guest: gid, upgrade: 'websocket' }]);
		const page = await (await call('/concierge', { cookie })).text();
		expect(page).toContain('/agent/concierge');
	});
	it('per-guest hourly order cap', async () => {
		for (let i = 0; i < 8; i++) {
			await call('/cart/add', { form: { item_id: 'm-cookie' }, cookie });
			const r = await call('/checkout', { cookie, form: { pickup_name: 'Riley 42 (guest)', payment: 'demo-card' } });
			expect(r.status, `order ${i}`).toBe(i < 7 ? 303 : 429);
		}
	});
});

describe('journey board knows the restaurant', () => {
	it('Workers / Queues / Workflows boxes name the restaurant', () => {
		const h = journeyPage();
		expect(h).toContain('store · bank · food · AI');
		expect(h).toContain('store + food orders');
	});
});
