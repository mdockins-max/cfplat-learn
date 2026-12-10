/** D1 data access — all queries customer-scoped or employee-gated at call sites. */
import type { CustomerRow } from './inner-auth';
import { newId, newToken } from './inner-auth';

export interface ProductRow {
	id: string;
	sku: string;
	name: string;
	description: string;
	category: string;
	price_cents: number;
	active: number;
	stock: number;
}

export async function listCatalog(db: D1Database): Promise<ProductRow[]> {
	const r = await db
		.prepare(
			`SELECT p.id, p.sku, p.name, p.description, p.category, p.price_cents, p.active, COALESCE(i.stock,0) AS stock
			 FROM products p LEFT JOIN inventory i ON i.product_id = p.id WHERE p.active = 1 ORDER BY p.price_cents ASC`,
		)
		.all<ProductRow>();
	return r.results || [];
}

export async function getProduct(db: D1Database, id: string): Promise<ProductRow | null> {
	const r = await db
		.prepare(
			`SELECT p.id, p.sku, p.name, p.description, p.category, p.price_cents, p.active, COALESCE(i.stock,0) AS stock
			 FROM products p LEFT JOIN inventory i ON i.product_id = p.id WHERE p.id = ? AND p.active = 1`,
		)
		.bind(id)
		.first<ProductRow>();
	return r || null;
}

export async function findCustomerByEmail(db: D1Database, email: string): Promise<(CustomerRow & { password_hash: string; salt: string }) | null> {
	const r = await db.prepare(`SELECT id, email, display_name, password_hash, salt FROM customers WHERE email = ?`).bind(email).first<
		CustomerRow & { password_hash: string; salt: string }
	>();
	return r || null;
}

export async function createCustomer(
	db: D1Database,
	email: string,
	passwordHash: string,
	salt: string,
	displayName: string,
): Promise<CustomerRow> {
	const id = newId('cust');
	await db
		.prepare(`INSERT INTO customers (id, email, password_hash, salt, display_name, created_at) VALUES (?,?,?,?,?,datetime('now'))`)
		.bind(id, email.toLowerCase(), passwordHash, salt, displayName)
		.run();
	return { id, email: email.toLowerCase(), display_name: displayName };
}

export async function createSession(db: D1Database, token: string, customerId: string): Promise<void> {
	await db
		.prepare(`INSERT INTO sessions (token, customer_id, expires_at) VALUES (?,?,datetime('now','+7 days'))`)
		.bind(token, customerId)
		.run();
}

export async function customerForSession(db: D1Database, token: string): Promise<CustomerRow | null> {
	if (!token) {
		return null;
	}
	const r = await db
		.prepare(
			`SELECT c.id, c.email, c.display_name FROM sessions s JOIN customers c ON c.id = s.customer_id
			 WHERE s.token = ? AND s.expires_at > datetime('now')`,
		)
		.bind(token)
		.first<CustomerRow>();
	return r || null;
}

export async function dropSession(db: D1Database, token: string): Promise<void> {
	await db.prepare(`DELETE FROM sessions WHERE token = ?`).bind(token).run();
}

/** One-time continuation codes: POST sets no cookie; a short-lived code carries the session through challenge-safe GET. */
export async function authCodeFor(db: D1Database, token: string): Promise<string> {
	const code = newToken().slice(0, 48);
	await db.prepare(`INSERT INTO auth_codes (code, token, expires_at) VALUES (?,?,datetime('now','+90 seconds'))`).bind(code, token).run();
	return `/auth/continue?code=${code}`;
}

export async function consumeAuthCode(db: D1Database, code: string): Promise<string | null> {
	await db.prepare(`DELETE FROM auth_codes WHERE expires_at < datetime('now')`).run();
	if (!code) {
		return null;
	}
	const row = await db.prepare(`SELECT token FROM auth_codes WHERE code = ? AND used = 0 AND expires_at > datetime('now')`).bind(code).first<{ token: string }>();
	if (!row) {
		return null;
	}
	await db.prepare(`UPDATE auth_codes SET used = 1 WHERE code = ?`).bind(code).run();
	return row.token;
}

export async function getOpenCart(db: D1Database, customerId: string): Promise<string> {
	const existing = await db.prepare(`SELECT id FROM carts WHERE customer_id = ? AND status = 'open'`).bind(customerId).first<{ id: string }>();
	if (existing) {
		return existing.id;
	}
	const id = newId('cart');
	await db.prepare(`INSERT INTO carts (id, customer_id, status) VALUES (?,?, 'open')`).bind(id, customerId).run();
	return id;
}

export async function cartItems(db: D1Database, cartId: string): Promise<Array<Record<string, unknown>>> {
	const r = await db
		.prepare(
			`SELECT ci.product_id, ci.qty, p.name, p.price_cents, p.active FROM cart_items ci
			 JOIN products p ON p.id = ci.product_id WHERE ci.cart_id = ? AND p.active = 1`,
		)
		.bind(cartId)
		.all();
	return (r.results || []) as Array<Record<string, unknown>>;
}

export function cartTotal(items: Array<{ qty: number; price_cents: number }>): number {
	return items.reduce((sum, i) => sum + Number(i.qty) * Number(i.price_cents), 0);
}

export async function addToCart(db: D1Database, cartId: string, productId: string, qty: number): Promise<void> {
	await db
		.prepare(
			`INSERT INTO cart_items (cart_id, product_id, qty) VALUES (?,?,?)
			 ON CONFLICT (cart_id, product_id) DO UPDATE SET qty = MIN(10, qty + excluded.qty)`,
		)
		.bind(cartId, productId, qty)
		.run();
}

export async function updateCartItem(db: D1Database, cartId: string, productId: string, qty: number): Promise<void> {
	if (qty <= 0) {
		await db.prepare(`DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?`).bind(cartId, productId).run();
	} else {
		await db.prepare(`INSERT INTO cart_items (cart_id, product_id, qty) VALUES (?,?,?)
			ON CONFLICT (cart_id, product_id) DO UPDATE SET qty = excluded.qty`).bind(cartId, productId, Math.min(10, qty)).run();
	}
}

export async function clearCart(db: D1Database, cartId: string): Promise<void> {
	await db.prepare(`DELETE FROM cart_items WHERE cart_id = ?`).bind(cartId).run();
}

export async function placeOrder(
	db: D1Database,
	customerId: string,
	items: Array<{ product_id: string; name: string; qty: number; price_cents: number }>,
	total: number,
): Promise<{ id: string; orderNumber: string }> {
	const id = newId('ord');
	const orderNumber = `EW-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 9000 + 1000)}`;
	await db.batch([
		db.prepare(`INSERT INTO orders (id, order_number, customer_id, status, total_cents, placed_at, updated_at)
			VALUES (?,?,?, 'placed', ?, datetime('now'), datetime('now'))`).bind(id, orderNumber, customerId, total),
		...items.map((i) =>
			db.prepare(`INSERT INTO order_items (order_id, product_id, name, qty, price_cents) VALUES (?,?,?,?,?)`).bind(id, i.product_id, i.name, i.qty, i.price_cents),
		),
	]);
	return { id, orderNumber };
}

export async function listCustomerOrders(db: D1Database, customerId: string): Promise<Array<Record<string, unknown>>> {
	const r = await db
		.prepare(`SELECT id, order_number, status, total_cents, placed_at FROM orders WHERE customer_id = ? ORDER BY placed_at DESC LIMIT 50`)
		.bind(customerId)
		.all();
	const orders = (r.results || []) as Array<Record<string, unknown>>;
	for (const o of orders) {
		const items = await db
			.prepare(`SELECT name, qty, price_cents FROM order_items WHERE order_id = ?`)
			.bind(String(o.id))
			.all();
		o.items = (items.results || []).map((i) => `${i.qty}× ${i.name}`).join(' · ');
	}
	return orders;
}

export async function audit(db: D1Database, actor: string, action: string, detail: string): Promise<void> {
	await db.prepare(`INSERT INTO audit_log (ts, actor, action, detail) VALUES (datetime('now'), ?, ?, ?)`).bind(actor, action, detail).run();
}

export async function recentAudit(db: D1Database, limit = 15): Promise<Array<Record<string, unknown>>> {
	const r = await db.prepare(`SELECT ts, actor, action, detail FROM audit_log ORDER BY id DESC LIMIT ?`).bind(limit).all();
	return (r.results || []) as Array<Record<string, unknown>>;
}

export async function adminSetStock(db: D1Database, productId: string, stock: number): Promise<void> {
	await db.prepare(`INSERT INTO inventory (product_id, stock, reserved) VALUES (?, ?, 0)
		ON CONFLICT (product_id) DO UPDATE SET stock = excluded.stock`).bind(productId, stock).run();
}

export interface AiCallRow {
	id: number;
	persona: string;
	requested_model: string;
	provider: string | null;
	model: string | null;
	step: number | null;
	cached: number;
	tokens_in: number;
	tokens_out: number;
	cost_usd: number;
	cost_source: string;
	log_id: string | null;
	latency_ms: number | null;
	status: string;
	ray: string | null;
}

/** Per-persona chat history, joined to the AI Gateway call that produced each assistant reply. */
export async function assistantHistory(db: D1Database, customerId: string, persona: string, limit = 20): Promise<Array<Record<string, unknown>>> {
	const r = await db
		.prepare(
			`SELECT m.role, m.content, m.call_id, c.requested_model, c.provider, c.model, c.step, c.cached, c.tokens_in, c.tokens_out,
			        c.cost_usd, c.cost_source, c.log_id, c.latency_ms, c.status, c.ray
			 FROM assistant_messages m LEFT JOIN ai_calls c ON c.id = m.call_id
			 WHERE m.customer_id = ? AND m.persona = ? ORDER BY m.id DESC LIMIT ?`,
		)
		.bind(customerId, persona, limit)
		.all();
	return ((r.results || []) as Array<Record<string, unknown>>).reverse();
}

export async function saveAssistantMessage(db: D1Database, customerId: string, persona: string, role: string, content: string, callId: number | null = null): Promise<void> {
	await db
		.prepare(`INSERT INTO assistant_messages (customer_id, persona, role, content, call_id, created_at) VALUES (?,?,?,?,?,datetime('now'))`)
		.bind(customerId, persona, role, content.slice(0, 4000), callId)
		.run();
}

export async function insertAiCall(db: D1Database, customerId: string, c: Omit<AiCallRow, 'id'>): Promise<number> {
	const r = await db
		.prepare(
			`INSERT INTO ai_calls (customer_id, persona, requested_model, provider, model, step, cached, tokens_in, tokens_out, cost_usd, cost_source, log_id, latency_ms, status, ray, created_at)
			 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now')) RETURNING id`,
		)
		.bind(customerId, c.persona, c.requested_model, c.provider, c.model, c.step, c.cached, c.tokens_in, c.tokens_out, c.cost_usd, c.cost_source, c.log_id, c.latency_ms, c.status, c.ray)
		.first<{ id: number }>();
	return Number(r?.id || 0);
}

/** Overwrite estimates with the authoritative AI Gateway log values. */
export async function applyGatewayLog(
	db: D1Database,
	id: number,
	l: { provider: string; model: string; step: number | null; cached: boolean; tokensIn: number; tokensOut: number; cost: number; costSource: string },
): Promise<void> {
	await db
		.prepare(`UPDATE ai_calls SET provider=?, model=?, step=?, cached=?, tokens_in=?, tokens_out=?, cost_usd=?, cost_source=? WHERE id=?`)
		.bind(l.provider, l.model, l.step, l.cached ? 1 : 0, l.tokensIn, l.tokensOut, l.cost, l.costSource, id)
		.run();
}

export async function getAiCall(db: D1Database, customerId: string, id: number): Promise<AiCallRow | null> {
	return (await db.prepare(`SELECT * FROM ai_calls WHERE id = ? AND customer_id = ?`).bind(id, customerId).first<AiCallRow>()) || null;
}

/** Session spend per persona (since the last reset) + paid spend across ALL customers in the last 24 h. */
export async function aiSpend(db: D1Database, customerId: string): Promise<{ persona: Record<string, number>; paid24h: number }> {
	const [per, day] = await db.batch([
		db.prepare(`SELECT persona, COALESCE(SUM(cost_usd),0) AS s FROM ai_calls WHERE customer_id = ? AND cleared = 0 GROUP BY persona`).bind(customerId),
		db.prepare(`SELECT COALESCE(SUM(cost_usd),0) AS s FROM ai_calls WHERE created_at > datetime('now','-1 day')`),
	]);
	const persona: Record<string, number> = { alex: 0, sarah: 0, bob: 0 };
	for (const row of (per.results || []) as Array<{ persona: string; s: number }>) {
		persona[row.persona] = Number(row.s);
	}
	return { persona, paid24h: Number(((day.results || [])[0] as { s?: number } | undefined)?.s || 0) };
}

/** Reset = clear the persona's chat + session spend. The 24 h safety cap is not resettable. */
export async function resetAssistant(db: D1Database, customerId: string, persona: string | null): Promise<void> {
	if (persona) {
		await db.batch([
			db.prepare(`DELETE FROM assistant_messages WHERE customer_id = ? AND persona = ?`).bind(customerId, persona),
			db.prepare(`UPDATE ai_calls SET cleared = 1 WHERE customer_id = ? AND persona = ?`).bind(customerId, persona),
		]);
		return;
	}
	await db.batch([
		db.prepare(`DELETE FROM assistant_messages WHERE customer_id = ?`).bind(customerId),
		db.prepare(`UPDATE ai_calls SET cleared = 1 WHERE customer_id = ?`).bind(customerId),
	]);
}

/** Calls by one identity in the last N seconds (storefront assistant throttle). */
export async function recentCallCount(db: D1Database, customerId: string, seconds: number): Promise<number> {
	const r = await db
		.prepare(`SELECT COUNT(*) AS n FROM ai_calls WHERE customer_id = ? AND created_at > datetime('now', ?)`)
		.bind(customerId, `-${Math.max(1, Math.floor(seconds))} seconds`)
		.first<{ n: number }>();
	return Number(r?.n || 0);
}
