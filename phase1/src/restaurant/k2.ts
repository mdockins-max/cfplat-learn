/**
 * K2 order event stream (build-out 7). One durable, ordered log of order lifecycle events, read independently by three
 * subscribers: the kitchen display, loyalty and analytics. Queues hands each message to ONE consumer; K2 lets every
 * subscription read every record, at its own pace, and replay within retention (24 h here).
 *
 *  - Produce: Workers binding ORDER_EVENTS (no token). Records carry an allow-listed shape only: event type, order
 *    number, total and timestamp. Never the pickup name, guest id or payment method.
 *  - Consume: HTTP only (K2 has no consumer binding). Needs an API token with K2 Consume, set by the owner as the
 *    secret CFPLAT_K2_TOKEN. Without it the stream still records and the readers say "awaiting token".
 *  - Delivery is at least once, so every read model is idempotent: PRIMARY KEY (subscriber, order_no, event_type).
 */

export const K2_STREAM = 'cfplat_restaurant_events';
export const K2_SUBSCRIBERS = ['kitchen-display', 'loyalty', 'analytics'] as const;
export type Subscriber = (typeof K2_SUBSCRIBERS)[number];
export const ORDER_EVENT_TYPES = ['order.placed', 'order.paid', 'order.preparing', 'order.ready', 'order.delivered'] as const;
export type OrderEventType = (typeof ORDER_EVENT_TYPES)[number];
export const K2_MAX_RECORDS = 100;
export const K2_KEEP_MS = 24 * 3600 * 1000;
/** Workflow status → stream event type. */
export const STATUS_EVENT: Record<string, OrderEventType> = { paid: 'order.paid', preparing: 'order.preparing', ready_for_pickup: 'order.ready', delivered: 'order.delivered' };

export interface OrderEvent {
	type: OrderEventType;
	order_no: string;
	total_cents: number;
	at: string;
}

const ORDER_NO = /^R-[0-9A-Z]{4,12}$/;
const isType = (t: unknown): t is OrderEventType => typeof t === 'string' && (ORDER_EVENT_TYPES as readonly string[]).includes(t);
export const isSubscriber = (s: unknown): s is Subscriber => typeof s === 'string' && (K2_SUBSCRIBERS as readonly string[]).includes(s);

/** Builds one record from an allow-list. Anything else on the input is dropped, so no PII can leak into the log. */
export function orderRecord(ev: OrderEvent): { content: Uint8Array; headers: Record<string, string> } {
	const body = { type: ev.type, order_no: ev.order_no, total_cents: Math.max(0, Math.round(Number(ev.total_cents) || 0)), at: ev.at };
	return { content: new TextEncoder().encode(JSON.stringify(body)), headers: { 'event-type': ev.type, source: 'cfplat-restaurant' } };
}

/** Strict decode of a consumed record (base64 JSON). Returns null for anything that is not our exact shape. */
export function decodeRecord(r: { content?: unknown; timestamp_ms?: unknown }): (OrderEvent & { produced_ms: number }) | null {
	try {
		if (typeof r?.content !== 'string' || r.content.length > 4000) {
			return null;
		}
		const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(r.content), (c) => c.charCodeAt(0)))) as Record<string, unknown>;
		if (!isType(o.type) || typeof o.order_no !== 'string' || !ORDER_NO.test(o.order_no)) {
			return null;
		}
		const total = Number(o.total_cents);
		return {
			type: o.type,
			order_no: o.order_no,
			total_cents: Number.isFinite(total) && total >= 0 ? Math.round(total) : 0,
			at: typeof o.at === 'string' ? o.at.slice(0, 32) : '',
			produced_ms: Number(r.timestamp_ms) || 0,
		};
	} catch {
		return null;
	}
}

export interface K2Binding {
	send(records: Array<{ content: Uint8Array; headers?: Record<string, string> }>): Promise<{ success: boolean; error?: { message?: string; retryable?: boolean } }>;
}

/** Produce one event. Never throws: the order flow must not fail because telemetry or the stream did. */
export async function produce(binding: K2Binding | undefined, ev: OrderEvent): Promise<{ ok: boolean; reason?: string }> {
	if (!binding) {
		return { ok: false, reason: 'no_binding' };
	}
	try {
		const r = await binding.send([orderRecord(ev)]);
		return r?.success ? { ok: true } : { ok: false, reason: r?.error?.retryable ? 'retryable' : 'rejected' };
	} catch {
		return { ok: false, reason: 'send_failed' };
	}
}

/* ---------------- HTTP consumer (subscriptions) ---------------- */
export interface K2Http {
	endpoint: string;
	token: string;
	fetch: (input: string, init?: RequestInit) => Promise<Response>;
}
type K2Resp<T> = { success?: boolean; result?: T; errors?: Array<{ code?: number; message?: string }> };

async function call<T>(h: K2Http, path: string, body: unknown): Promise<T> {
	const r = await h.fetch(`${h.endpoint}${path}`, { method: 'POST', headers: { authorization: `Bearer ${h.token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
	const j = (await r.json().catch(() => ({}))) as K2Resp<T>;
	if (!r.ok || j.success === false) {
		// status + K2 error code only: never the token, never record content
		throw new Error(`k2_http_${r.status}${j.errors?.[0]?.code ? `_${j.errors[0].code}` : ''}`);
	}
	return j.result as T;
}

/** Idempotent: K2 returns the existing id for the same name and settings. Starts at the earliest retained record. */
export async function ensureSubscription(h: K2Http, name: Subscriber): Promise<string> {
	const r = await call<{ id: string }>(h, '/subscriptions', { name, start_at: { type: 'earliest' } });
	if (!/^[0-9a-f]{32}$/.test(String(r?.id))) {
		throw new Error('k2_bad_subscription_id');
	}
	return r.id;
}

export interface Batch {
	batchId: string | null;
	records: Array<{ content?: unknown; timestamp_ms?: unknown }>;
}
export async function consumeBatch(h: K2Http, subId: string, workerId: string, max = K2_MAX_RECORDS): Promise<Batch> {
	const r = await call<{ batch_id: string | null; records: Batch['records'] }>(h, `/subscriptions/${subId}/consume`, { worker_id: workerId, max_records: max });
	return { batchId: r?.batch_id || null, records: Array.isArray(r?.records) ? r.records : [] };
}
export async function ackBatch(h: K2Http, subId: string, batchId: string, workerId: string): Promise<void> {
	await call(h, `/subscriptions/${subId}/batches/${batchId}/ack`, { worker_id: workerId });
}

/* ---------------- read models (D1) ---------------- */
export async function saveReads(db: D1Database, sub: Subscriber, events: Array<OrderEvent & { produced_ms: number }>, now = Date.now()): Promise<number> {
	if (!events.length) {
		return 0;
	}
	const stmt = db.prepare('INSERT OR IGNORE INTO rest_stream_reads (subscriber, event_type, order_no, total_cents, produced_ms, consumed_ms) VALUES (?, ?, ?, ?, ?, ?)');
	const res = await db.batch(events.map((e) => stmt.bind(sub, e.type, e.order_no, e.total_cents, e.produced_ms || now, now)));
	return res.reduce((n, r) => n + Number(r.meta?.changes || 0), 0);
}
export async function pruneReads(db: D1Database, now = Date.now()): Promise<void> {
	await db.prepare('DELETE FROM rest_stream_reads WHERE consumed_ms < ?').bind(now - K2_KEEP_MS).run();
}

export interface ReaderView {
	kitchen: Array<{ order_no: string; event_type: string; consumed_ms: number }>;
	loyalty: { orders: number; points: number };
	analytics: Array<{ event_type: string; n: number }>;
	last: Record<Subscriber, number | null>;
}

/** What each subscriber has built from the SAME stream: open tickets, points issued, counts per event type. */
export async function readerView(db: D1Database): Promise<ReaderView> {
	const [kitchen, loyalty, analytics, last] = await Promise.all([
		db
			.prepare(
				`SELECT order_no, event_type, consumed_ms FROM rest_stream_reads r WHERE subscriber = 'kitchen-display'
				 AND produced_ms = (SELECT MAX(produced_ms) FROM rest_stream_reads x WHERE x.subscriber = 'kitchen-display' AND x.order_no = r.order_no)
				 AND event_type <> 'order.delivered' ORDER BY produced_ms DESC LIMIT 12`,
			)
			.all<{ order_no: string; event_type: string; consumed_ms: number }>(),
		db.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(total_cents / 100), 0) AS points FROM rest_stream_reads WHERE subscriber = 'loyalty' AND event_type = 'order.delivered'`).first<{ orders: number; points: number }>(),
		db.prepare(`SELECT event_type, COUNT(*) AS n FROM rest_stream_reads WHERE subscriber = 'analytics' GROUP BY event_type`).all<{ event_type: string; n: number }>(),
		db.prepare('SELECT subscriber, MAX(consumed_ms) AS t FROM rest_stream_reads GROUP BY subscriber').all<{ subscriber: string; t: number }>(),
	]);
	const lastBy = Object.fromEntries(K2_SUBSCRIBERS.map((s) => [s, null])) as Record<Subscriber, number | null>;
	for (const r of last.results || []) {
		if (isSubscriber(r.subscriber)) {
			lastBy[r.subscriber] = Number(r.t) || null;
		}
	}
	const order = new Map<string, number>(ORDER_EVENT_TYPES.map((t, i) => [t, i]));
	return {
		kitchen: kitchen.results || [],
		loyalty: { orders: Number(loyalty?.orders || 0), points: Number(loyalty?.points || 0) },
		analytics: (analytics.results || []).sort((a, b) => (order.get(a.event_type) ?? 9) - (order.get(b.event_type) ?? 9)),
		last: lastBy,
	};
}

export interface PullResult {
	configured: boolean;
	readers: Array<{ subscriber: Subscriber; records: number; saved: number; error?: string }>;
}

/**
 * One pass over every subscription: lease a batch, update that subscriber's read model, acknowledge. Each subscriber
 * is independent, so one failing never blocks the others. Subscription ids are cached in KV (they never change).
 */
export async function pullAll(
	opts: { h: K2Http | null; db: D1Database; kv?: { get(k: string): Promise<string | null>; put(k: string, v: string): Promise<void> } },
	onRead?: (sub: Subscriber, records: number, saved: number, ms: number) => void,
): Promise<PullResult> {
	if (!opts.h) {
		return { configured: false, readers: [] };
	}
	const h = opts.h;
	const readers: PullResult['readers'] = [];
	for (const sub of K2_SUBSCRIBERS) {
		const t0 = Date.now();
		try {
			const key = `rest:k2:sub:${sub}`;
			let id = opts.kv ? await opts.kv.get(key) : null;
			if (!id || !/^[0-9a-f]{32}$/.test(id)) {
				id = await ensureSubscription(h, sub);
				await opts.kv?.put(key, id);
			}
			const workerId = `cfplat-restaurant-${sub}`;
			const b = await consumeBatch(h, id, workerId);
			const events = b.records.map(decodeRecord).filter((x): x is OrderEvent & { produced_ms: number } => x !== null);
			const saved = await saveReads(opts.db, sub, events);
			if (b.batchId) {
				await ackBatch(h, id, b.batchId, workerId);
			}
			readers.push({ subscriber: sub, records: b.records.length, saved });
			if (b.records.length) {
				onRead?.(sub, b.records.length, saved, Date.now() - t0);
			}
		} catch (e) {
			readers.push({ subscriber: sub, records: 0, saved: 0, error: String((e as Error)?.message || e).replace(/[^a-z0-9_]/gi, '').slice(0, 40) });
		}
	}
	await pruneReads(opts.db).catch(() => {});
	return { configured: true, readers };
}
