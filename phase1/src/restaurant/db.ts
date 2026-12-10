/** cfplat-restaurant D1 access (rest_* tables in cfplat-core). Every order query is scoped to the guest that owns it. */
import { MAX_LINES, MAX_QTY, STATUS_COL, canAdvance, type Line, type MenuItem, type PaymentMethod } from './core';

export const COOKIE = 'cfplat_rest';
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const randHex = (bytes: number): string => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256Hex = async (s: string): Promise<string> => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export function readCookie(request: Request): string | null {
	const m = /(?:^|;\s*)cfplat_rest=([0-9a-f]{64})(?:;|$)/.exec(request.headers.get('cookie') || '');
	return m ? m[1] : null;
}
export const sessionCookie = (token: string): string => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=86400`;

export interface Guest {
	id: string;
	display_name: string;
}

export async function guestForToken(db: D1Database, token: string | null): Promise<Guest | null> {
	if (!token) {
		return null;
	}
	return db
		.prepare("SELECT id, display_name FROM rest_guests WHERE token_hash = ? AND expires_at > datetime('now')")
		.bind(await sha256Hex(token))
		.first<Guest>();
}

export async function createGuest(db: D1Database, displayName: string): Promise<{ token: string; guest: Guest }> {
	const token = randHex(32);
	const guest = { id: `g_${randHex(8)}`, display_name: displayName };
	await db
		.prepare("INSERT INTO rest_guests (id, token_hash, display_name, expires_at) VALUES (?, ?, ?, datetime('now', '+1 day'))")
		.bind(guest.id, await sha256Hex(token), guest.display_name)
		.run();
	return { token, guest };
}

export async function menu(db: D1Database): Promise<MenuItem[]> {
	const r = await db.prepare('SELECT id, name, description, cat, price_cents, art FROM rest_menu WHERE active = 1 ORDER BY sort').all<MenuItem>();
	return r.results || [];
}

export async function cartLines(db: D1Database, guestId: string): Promise<Line[]> {
	const r = await db
		.prepare('SELECT c.item_id, m.name, c.qty, m.price_cents FROM rest_cart_items c JOIN rest_menu m ON m.id = c.item_id AND m.active = 1 WHERE c.guest_id = ? ORDER BY m.sort')
		.bind(guestId)
		.all<Line>();
	return r.results || [];
}

/** Add one of an item (capped at MAX_QTY, at most MAX_LINES distinct lines). Returns false for unknown items or a full cart. */
export async function addItem(db: D1Database, guestId: string, itemId: string): Promise<boolean> {
	const item = await db.prepare('SELECT id FROM rest_menu WHERE id = ? AND active = 1').bind(itemId).first();
	if (!item) {
		return false;
	}
	const lines = await db.prepare('SELECT COUNT(*) AS n FROM rest_cart_items WHERE guest_id = ? AND item_id <> ?').bind(guestId, itemId).first<{ n: number }>();
	if ((lines?.n || 0) >= MAX_LINES) {
		return false;
	}
	await db
		.prepare(`INSERT INTO rest_cart_items (guest_id, item_id, qty) VALUES (?, ?, 1) ON CONFLICT (guest_id, item_id) DO UPDATE SET qty = MIN(qty + 1, ${MAX_QTY})`)
		.bind(guestId, itemId)
		.run();
	return true;
}

export async function setQty(db: D1Database, guestId: string, itemId: string, qty: number): Promise<void> {
	if (qty <= 0) {
		await db.prepare('DELETE FROM rest_cart_items WHERE guest_id = ? AND item_id = ?').bind(guestId, itemId).run();
		return;
	}
	await db.prepare('UPDATE rest_cart_items SET qty = ? WHERE guest_id = ? AND item_id = ?').bind(Math.min(qty, MAX_QTY), guestId, itemId).run();
}

export async function recentOrderCounts(db: D1Database, guestId: string): Promise<{ guestHour: number; allDay: number }> {
	const r = await db
		.prepare(
			"SELECT (SELECT COUNT(*) FROM rest_orders WHERE guest_id = ? AND created_at > datetime('now', '-1 hour')) AS g, (SELECT COUNT(*) FROM rest_orders WHERE created_at > datetime('now', '-1 day')) AS a",
		)
		.bind(guestId)
		.first<{ g: number; a: number }>();
	return { guestHour: r?.g || 0, allDay: r?.a || 0 };
}

export interface NewOrder {
	guestId: string;
	pickupName: string;
	method: PaymentMethod;
	lines: Line[];
	t: { subtotal: number; tax: number; fee: number; total: number };
}

/** One D1 batch (one transaction): order + items + first event + empty the cart. */
export async function placeOrder(db: D1Database, o: NewOrder): Promise<{ id: string; orderNo: string }> {
	const id = `r_${randHex(8)}`;
	const orderNo = `R-${randHex(3).toUpperCase()}`;
	const stmts = [
		db
			.prepare(
				"INSERT INTO rest_orders (id, order_no, guest_id, pickup_name, payment_method, subtotal_cents, tax_cents, fee_cents, total_cents, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'placed')",
			)
			.bind(id, orderNo, o.guestId, o.pickupName, o.method, o.t.subtotal, o.t.tax, o.t.fee, o.t.total),
		...o.lines.map((l) => db.prepare('INSERT INTO rest_order_items (order_id, item_id, name, qty, price_cents) VALUES (?, ?, ?, ?, ?)').bind(id, l.item_id, l.name, l.qty, l.price_cents)),
		db.prepare("INSERT INTO rest_order_events (order_id, status, note) VALUES (?, 'placed', 'order saved, handed to Queues')").bind(id),
		db.prepare('DELETE FROM rest_cart_items WHERE guest_id = ?').bind(o.guestId),
	];
	await db.batch(stmts);
	return { id, orderNo };
}

export interface OrderRow {
	id: string;
	order_no: string;
	guest_id: string;
	pickup_name: string;
	payment_method: string;
	subtotal_cents: number;
	tax_cents: number;
	fee_cents: number;
	total_cents: number;
	status: string;
	created_at: string;
	paid_at: string | null;
	preparing_at: string | null;
	ready_at: string | null;
	delivered_at: string | null;
}

export const getOrderForGuest = (db: D1Database, id: string, guestId: string) =>
	db.prepare('SELECT * FROM rest_orders WHERE id = ? AND guest_id = ?').bind(id, guestId).first<OrderRow>();
export const getOrder = (db: D1Database, id: string) => db.prepare('SELECT * FROM rest_orders WHERE id = ?').bind(id).first<OrderRow>();
export async function orderItems(db: D1Database, id: string): Promise<Line[]> {
	return (await db.prepare('SELECT item_id, name, qty, price_cents FROM rest_order_items WHERE order_id = ? ORDER BY name').bind(id).all<Line>()).results || [];
}
export async function guestOrders(db: D1Database, guestId: string): Promise<OrderRow[]> {
	return (await db.prepare('SELECT * FROM rest_orders WHERE guest_id = ? ORDER BY created_at DESC, id DESC LIMIT 20').bind(guestId).all<OrderRow>()).results || [];
}
/** Employee kitchen board: orders from the last 6 hours, no guest identifiers beyond the synthetic pickup name. */
export async function kitchenOrders(db: D1Database): Promise<OrderRow[]> {
	return (await db.prepare("SELECT * FROM rest_orders WHERE created_at > datetime('now', '-6 hours') ORDER BY created_at DESC LIMIT 40").all<OrderRow>()).results || [];
}

/**
 * Guarded, idempotent status change: only moves one step forward from the expected status. The event row is written
 * in the same batch, once per status (EXISTS / NOT EXISTS guard), so a retried Workflow step never double-logs.
 */
export async function advance(db: D1Database, id: string, from: string, to: string, note: string): Promise<boolean> {
	if (!canAdvance(from, to)) {
		return false;
	}
	const col = STATUS_COL[to];
	const res = await db.batch([
		db.prepare(`UPDATE rest_orders SET status = ?, ${col} = datetime('now'), updated_at = datetime('now') WHERE id = ? AND status = ?`).bind(to, id, from),
		db
			.prepare(
				'INSERT INTO rest_order_events (order_id, status, note) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM rest_orders WHERE id = ? AND status = ?) AND NOT EXISTS (SELECT 1 FROM rest_order_events WHERE order_id = ? AND status = ?)',
			)
			.bind(id, to, note, id, to, id, to),
	]);
	return (res[0]?.meta?.changes || 0) > 0;
}
