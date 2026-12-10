/**
 * cfplat-restaurant pure logic (unit-tested): pricing, payment allow-list, order status machine, tracking timeline,
 * menu art. No bindings here, so plain-Node tests import it directly.
 *
 * Synthetic only: there is no card field anywhere. The customer picks one of two labelled TEST methods and the
 * Workflow "captures" it in a simulated step. Nothing is charged.
 */

export const ORIGIN = 'https://restaurant.md2labs.com';
export const HOST = 'restaurant.md2labs.com';

/** Demo tax and service fee, computed server-side only (the browser never sends prices). */
export const TAX_BPS = 875; // 8.75 %
export const SERVICE_FEE_CENTS = 199;
export const MAX_QTY = 10;
export const MAX_LINES = 12;
/** Abuse bounds: each order starts one Workflow instance that lives about 2 minutes. */
export const ORDERS_PER_GUEST_PER_HOUR = 8;
export const ORDERS_PER_DAY_ALL = 300;
/** Wait between kitchen stages (the user-visible "1 minute" steps). Workflow sleep string + ms for the UI. */
export const STAGE_SLEEP = '1 minute';
export const STAGE_MS = 60_000;

export const PAYMENT_METHODS = {
	'demo-card': 'Demo card •••• 4242 (test)',
	'demo-wallet': 'Demo wallet (test)',
} as const;
export type PaymentMethod = keyof typeof PAYMENT_METHODS;
export const isPaymentMethod = (v: unknown): v is PaymentMethod => typeof v === 'string' && Object.prototype.hasOwnProperty.call(PAYMENT_METHODS, v);

export interface MenuItem {
	id: string;
	name: string;
	description: string;
	cat: string;
	price_cents: number;
	art: string;
}
export interface Line {
	item_id: string;
	name: string;
	qty: number;
	price_cents: number;
}

export const usd = (c: number): string => `$${(c / 100).toFixed(2)}`;

export function totals(lines: Array<Pick<Line, 'qty' | 'price_cents'>>): { subtotal: number; tax: number; fee: number; total: number } {
	const subtotal = lines.reduce((s, l) => s + l.qty * l.price_cents, 0);
	if (subtotal <= 0) {
		return { subtotal: 0, tax: 0, fee: 0, total: 0 };
	}
	const tax = Math.round((subtotal * TAX_BPS) / 10_000);
	return { subtotal, tax, fee: SERVICE_FEE_CENTS, total: subtotal + tax + SERVICE_FEE_CENTS };
}

/** Parse a quantity from a form: integer 0..MAX_QTY (0 removes the line). Anything else is null. */
export function parseQty(raw: unknown): number | null {
	const s = String(raw ?? '').trim();
	if (!/^\d{1,2}$/.test(s)) {
		return null;
	}
	const n = Number(s);
	return n >= 0 && n <= MAX_QTY ? n : null;
}

export const SAFE_ITEM_ID = /^m-[a-z]{2,16}$/;

/* ---------------- order status machine ---------------- */
export const STATUSES = ['placed', 'paid', 'preparing', 'ready_for_pickup', 'delivered'] as const;
export type Status = (typeof STATUSES)[number] | 'cancelled';
const NEXT: Record<string, Status | undefined> = { placed: 'paid', paid: 'preparing', preparing: 'ready_for_pickup', ready_for_pickup: 'delivered' };
/** Only forward, one step at a time. The Workflow uses this as a guard so a retried step can never skip or rewind. */
export const canAdvance = (from: string, to: string): boolean => NEXT[from] === to;
export const STATUS_COL: Record<string, string> = { paid: 'paid_at', preparing: 'preparing_at', ready_for_pickup: 'ready_at', delivered: 'delivered_at' };

export const STAGE_LABEL: Record<string, { title: string; sub: string }> = {
	placed: { title: 'Order placed', sub: 'Saved in D1 and handed to Queues' },
	paid: { title: 'Payment confirmed', sub: 'Simulated capture in the Workflow (test method, nothing charged)' },
	preparing: { title: 'Being prepared', sub: 'The kitchen is cooking your order' },
	ready_for_pickup: { title: 'Ready for pickup', sub: 'Packed and waiting for the courier' },
	delivered: { title: 'Delivered', sub: 'Enjoy your meal' },
	cancelled: { title: 'Cancelled', sub: 'This order was cancelled' },
};

export interface OrderTimes {
	status: string;
	created_at: string;
	paid_at?: string | null;
	preparing_at?: string | null;
	ready_at?: string | null;
	delivered_at?: string | null;
}
const parseD1 = (s: string | null | undefined): number | null => (s ? Date.parse(s.includes('T') ? s : s.replace(' ', 'T') + 'Z') : null);

/** Tracking view model: each stage done / now / todo, with an honest ETA for the next stage (from the Workflow sleeps). */
export function timeline(o: OrderTimes, now = Date.now()): { stages: Array<{ key: string; title: string; sub: string; state: 'done' | 'now' | 'todo'; at: number | null }>; etaMs: number | null; next: string | null } {
	const at: Record<string, number | null> = {
		placed: parseD1(o.created_at),
		paid: parseD1(o.paid_at),
		preparing: parseD1(o.preparing_at),
		ready_for_pickup: parseD1(o.ready_at),
		delivered: parseD1(o.delivered_at),
	};
	const idx = STATUSES.indexOf(o.status as (typeof STATUSES)[number]);
	const stages = STATUSES.map((k, i) => ({ key: k, ...STAGE_LABEL[k], state: (i < idx || (i === idx && k === 'delivered') ? 'done' : i === idx ? 'now' : 'todo') as 'done' | 'now' | 'todo', at: at[k] }));
	// "placed" and "paid" are instant hand-offs; the preparing and ready stages each wait STAGE_MS.
	let etaMs: number | null = null;
	const next = NEXT[o.status] || null;
	if (o.status === 'preparing' && at.preparing) {
		etaMs = Math.max(0, at.preparing + STAGE_MS - now);
	} else if (o.status === 'ready_for_pickup' && at.ready_for_pickup) {
		etaMs = Math.max(0, at.ready_for_pickup + STAGE_MS - now);
	}
	return { stages, etaMs, next };
}

/* ---------------- menu art (SVG, stored in R2 under restaurant/menu/<id>.svg) ---------------- */
export const artKey = (id: string): string => `restaurant/menu/${id}.svg`;

const SHAPES: Record<string, string> = {
	burger:
		'<path d="M12 30C12 18 52 18 52 30Z" fill="#f2a541"/><rect x="10" y="32" width="44" height="5" rx="2" fill="#6ab04c"/><rect x="11" y="37" width="42" height="7" rx="3" fill="#7a3b1d"/><rect x="10" y="44" width="44" height="4" rx="2" fill="#f6d743"/><path d="M12 48H52Q52 56 44 56H20Q12 56 12 48Z" fill="#e89a3c"/><circle cx="24" cy="24" r="1.2" fill="#fff6"/><circle cx="32" cy="22" r="1.2" fill="#fff6"/><circle cx="40" cy="25" r="1.2" fill="#fff6"/>',
	pizza:
		'<path d="M32 8L56 52Q32 62 8 52Z" fill="#f6c453"/><path d="M8 52Q32 62 56 52L53 47Q32 56 11 47Z" fill="#d98b2b"/><circle cx="30" cy="30" r="4" fill="#c0392b"/><circle cx="38" cy="42" r="4" fill="#c0392b"/><circle cx="24" cy="44" r="4" fill="#c0392b"/><path d="M33 22l3 2M27 38l3-1" stroke="#27ae60" stroke-width="2.5" stroke-linecap="round"/>',
	taco:
		'<path d="M8 46A24 24 0 0 1 56 46Z" fill="#f4c26b"/><path d="M14 40Q20 28 26 36Q32 26 38 36Q44 28 50 40" fill="none" stroke="#6ab04c" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="40" r="2.5" fill="#c0392b"/><circle cx="36" cy="38" r="2.5" fill="#c0392b"/><path d="M8 46H56" stroke="#d9a441" stroke-width="2"/>',
	bowl:
		'<path d="M8 32H56Q54 54 32 54Q10 54 8 32Z" fill="#3d7ea6"/><ellipse cx="32" cy="32" rx="24" ry="6" fill="#f3e9d2"/><circle cx="24" cy="30" r="4" fill="#f6d743"/><circle cx="24" cy="30" r="2" fill="#f39c12"/><path d="M34 29h10M36 32h8" stroke="#27ae60" stroke-width="3" stroke-linecap="round"/><circle cx="42" cy="34" r="2" fill="#c0392b"/>',
	sushi:
		'<ellipse cx="22" cy="40" rx="12" ry="8" fill="#1f2d2b"/><ellipse cx="22" cy="37" rx="9" ry="5" fill="#f7f1e3"/><circle cx="22" cy="37" r="3" fill="#ff7f50"/><ellipse cx="44" cy="34" rx="12" ry="8" fill="#1f2d2b"/><ellipse cx="44" cy="31" rx="9" ry="5" fill="#f7f1e3"/><circle cx="44" cy="31" r="3" fill="#6ab04c"/><path d="M14 52L52 48" stroke="#a0522d" stroke-width="2.5" stroke-linecap="round"/>',
	salad:
		'<path d="M8 34H56Q54 54 32 54Q10 54 8 34Z" fill="#e9e4d8"/><circle cx="20" cy="30" r="7" fill="#6ab04c"/><circle cx="32" cy="27" r="8" fill="#7bc96f"/><circle cx="44" cy="30" r="7" fill="#6ab04c"/><rect x="26" y="30" width="5" height="5" rx="1" fill="#f6d743"/><rect x="36" y="31" width="5" height="5" rx="1" fill="#f6d743"/>',
	fries:
		'<path d="M18 26L22 56H42L46 26Z" fill="#c0392b"/><path d="M22 26V10M27 26V7M32 26V9M37 26V6M42 26V11" stroke="#f6c453" stroke-width="4.5" stroke-linecap="round"/><path d="M18 26H46" stroke="#a93226" stroke-width="2"/><circle cx="32" cy="40" r="5" fill="#fff" opacity=".85"/>',
	cookie:
		'<circle cx="32" cy="32" r="22" fill="#d4a056"/><circle cx="24" cy="24" r="3" fill="#5b3a29"/><circle cx="38" cy="22" r="2.5" fill="#5b3a29"/><circle cx="40" cy="38" r="3" fill="#5b3a29"/><circle cx="26" cy="40" r="2.5" fill="#5b3a29"/><circle cx="32" cy="31" r="2" fill="#5b3a29"/>',
	drink:
		'<path d="M18 16H46L42 56H22Z" fill="#f9e79f"/><path d="M19 24H45" stroke="#f4d03f" stroke-width="3"/><path d="M36 16L42 4" stroke="#e74c3c" stroke-width="3" stroke-linecap="round"/><circle cx="28" cy="36" r="5" fill="#f1c40f"/><path d="M26 30l4 2M33 44l4-2" stroke="#27ae60" stroke-width="2.5" stroke-linecap="round"/>',
	coffee:
		'<path d="M18 18H46L43 56H21Z" fill="#6f4e37"/><rect x="16" y="14" width="32" height="6" rx="2" fill="#3e2723"/><rect x="21" y="30" width="22" height="10" rx="2" fill="#d7ccc8"/><path d="M38 14L40 4" stroke="#90a4ae" stroke-width="3" stroke-linecap="round"/>',
};

/** Self-contained SVG for one menu item: food illustration on a warm tile with the item initial. */
export function menuSvg(item: Pick<MenuItem, 'id' | 'name' | 'art'>): string {
	const shape = SHAPES[item.art] || SHAPES.bowl;
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${item.name.replace(/[<>&"']/g, '')}"><rect width="64" height="64" rx="10" fill="var(--art,#fff7f0)"/><circle cx="32" cy="34" r="27" fill="var(--acc-soft,#fff1ea)"/>${shape}</svg>`;
}

/** Synthetic guest names for the pickup field (the field is validated as synthetic either way). */
export function synthGuest(rand = Math.random): string {
	const first = ['Riley', 'Alex', 'Jordan', 'Sam', 'Morgan', 'Casey', 'Avery', 'Quinn', 'Jamie', 'Rowan'];
	return `${first[Math.floor(rand() * first.length)]} ${String(Math.floor(rand() * 90) + 10)} (guest)`;
}

/** Polls that must not animate a full request walk on the Journey board. */
export const isQuietPoll = (method: string, path: string): boolean => method === 'GET' && /^\/api\/orders\/r_[0-9a-f]{16}$/.test(path);
