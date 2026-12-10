/** Order fulfillment — Queue consumer + Workflow (durable multi-step). */
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import { emitNow } from './journey/emit';
import { invalidateCatalog, CATALOG_KEY } from './store/media';

export interface Env {
	DB: D1Database;
	ORDER_EVENTS: Queue<unknown>;
	FULFILLMENT: Workflow;
	AI: Ai;
	/** R2 bucket cfplat-assets — product art (optional so other cfplat Workers sharing this Env type still compile) */
	MEDIA?: R2Bucket;
	/** KV namespace cfplat-cache — catalog read-through cache */
	CACHE?: KVNamespace;
	/** Journey telemetry (Phase 3) — optional binding to cfplat-journey DO */
	JOURNEY?: DurableObjectNamespace;
	/** Optional: scoped API token for the DELAYED-ANALYTICS GraphQL lane */
	CF_API_TOKEN?: string;
	// …plus Phase 1 vars
	TEAM_DOMAIN: string;
	ACCESS_AUD: string;
	SERVICE_NAME: string;
	EXPERIENCE: string;
	TURNSTILE_SITEKEY?: string;
	CFPLAT_TURNSTILE_SECRET?: string;
	/** Safety net: max paid (Bob/Sarah) AI spend across ALL customers in 24 h, USD. Default 3. */
	AI_DAILY_PAID_CAP_USD?: string;
}

export interface OrderParams {
	order_id: string;
}

export class OrderFulfillment extends WorkflowEntrypoint<Env, OrderParams> {
	async run(event: WorkflowEvent<OrderParams>, step: WorkflowStep): Promise<void> {
		const orderId = event.payload.order_id;
		const db = this.env.DB;
		// Emitted inside step bodies so a replayed (cached) step does not re-emit.
		const ray = `wf-${orderId}`;
		const ev = (hop: string, name: string, detail: Record<string, unknown>, ms?: number) => emitNow(this.env, { hop, name, detail, ms, ray });

		const order = await step.do('load-order', async () => {
			const t0 = Date.now();
			const r = await db.prepare(`SELECT id, status, total_cents FROM orders WHERE id = ?`).bind(orderId).first<{ id: string; status: string; total_cents: number }>();
			await ev('d1', 'd1.order.loaded', { step: 'load-order' }, Date.now() - t0);
			return r;
		});
		if (!order || order.status !== 'placed') {
			return;
		}

		const reserved = await step.do(
			'reserve-inventory',
			{ retries: { limit: 3, delay: '2 seconds' } },
			async () => {
				const items = await db.prepare(`SELECT product_id, qty FROM order_items WHERE order_id = ?`).bind(orderId).all<{ product_id: string; qty: number }>();
				for (const it of items.results || []) {
					const upd = await db
						.prepare(`UPDATE inventory SET stock = stock - ?, reserved = reserved + ? WHERE product_id = ? AND stock >= ?`)
						.bind(it.qty, it.qty, it.product_id, it.qty)
						.run();
					if (!upd.meta.changes) {
						return { ok: false, product: it.product_id };
					}
				}
				await ev('workflow', 'workflow.step.reserve-inventory', { step: 'reserve-inventory', items: (items.results || []).length });
				// Stock changed → drop the KV catalog copy so shoppers see it (KV propagation: up to ~60 s elsewhere).
				if (this.env.CACHE) {
					await invalidateCatalog(this.env, null, 'workflow reserve-inventory');
					await ev('kv', 'kv.catalog.invalidated', { key: CATALOG_KEY, reason: 'workflow reserve-inventory' });
				}
				return { ok: true };
			},
		);

		if (!reserved.ok) {
			await step.do('mark-backordered', async () => {
				await db.prepare(`UPDATE orders SET status = 'backordered', updated_at = datetime('now') WHERE id = ?`).bind(orderId).run();
				await db.prepare(`INSERT INTO audit_log (ts, actor, action, detail) VALUES (datetime('now'), 'system', 'order.backordered', ?)`).bind(orderId).run();
				await ev('workflow', 'workflow.order.backordered', { step: 'mark-backordered' });
			});
			return;
		}

		await step.do('simulated-payment', async () => {
			// SYNTHETIC payment — no real rails, deterministic success.
			await ev('workflow', 'workflow.step.simulated-payment', { step: 'simulated-payment', processor: 'cfplat-sim' });
			return { processor: 'cfplat-sim', authorized: true, amount_cents: order.total_cents };
		});

		await step.do(
			'complete-order',
			async () => {
				const items = await db.prepare(`SELECT product_id, qty FROM order_items WHERE order_id = ?`).bind(orderId).all<{ product_id: string; qty: number }>();
				for (const it of items.results || []) {
					await db.prepare(`UPDATE inventory SET reserved = reserved - ? WHERE product_id = ?`).bind(it.qty, it.product_id).run();
				}
				await db.prepare(`UPDATE orders SET status = 'fulfilled', updated_at = datetime('now') WHERE id = ?`).bind(orderId).run();
				await db.prepare(`INSERT INTO audit_log (ts, actor, action, detail) VALUES (datetime('now'), 'system', 'order.fulfilled', ?)`).bind(orderId).run();
				await ev('d1', 'd1.order.fulfilled', { step: 'complete-order', status: 'fulfilled' });
			},
		);
	}
}
