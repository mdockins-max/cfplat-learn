/**
 * Workflow cfplat-restaurant-order: placed → paid (simulated) → preparing → [1 min] → ready_for_pickup → [1 min] → delivered.
 * Started by the queue consumer (Queues → Workflows), one instance per order, instance id `food-<order id>`.
 * Journey events are emitted INSIDE step bodies, so a replay after a sleep never re-emits finished steps.
 * Build-out 7: each real status change is also produced to the K2 stream cfplat_restaurant_events (inside the step).
 */
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import { emitNow } from '../journey/emit';
import { PAYMENT_METHODS, STAGE_SLEEP, isPaymentMethod } from './core';
import { advance, getOrder } from './db';
import { K2_STREAM, STATUS_EVENT, produce } from './k2';
import type { RestEnv } from './types';

export interface FoodParams {
	order_id: string;
}

export class FoodOrderFlow extends WorkflowEntrypoint<RestEnv, FoodParams> {
	async run(event: WorkflowEvent<FoodParams>, step: WorkflowStep): Promise<void> {
		const id = event.payload.order_id;
		const db = this.env.DB;
		const ray = `wf-${id}`;
		const ev = (hop: string, name: string, detail: Record<string, unknown>, ms?: number) => emitNow(this.env, { hop, name, detail: { ...detail, svc: 'cfplat-restaurant' }, ms, ray });
		/** K2: one lifecycle record per real status change (inside the step, so a replay never re-produces it). */
		const stream = async (status: string, changed: unknown, orderNo: string, total: number) => {
			const type = STATUS_EVENT[status];
			if (!changed || !type || !this.env.ORDER_EVENTS) {
				return;
			}
			const t0 = Date.now();
			const r = await produce(this.env.ORDER_EVENTS, { type, order_no: orderNo, total_cents: total, at: new Date().toISOString() });
			await ev('k2', r.ok ? 'k2.produce' : 'k2.produce.failed', { stream: K2_STREAM, type, ...(r.ok ? {} : { reason: r.reason }) }, Date.now() - t0);
		};

		const order = await step.do('load-order', async () => {
			const t0 = Date.now();
			const o = await getOrder(db, id);
			await ev('d1', 'd1.order.loaded', { step: 'load-order', status: o?.status || 'missing' }, Date.now() - t0);
			return o ? { status: o.status, method: o.payment_method, total: o.total_cents, orderNo: o.order_no } : null;
		});
		if (!order || order.status === 'cancelled' || order.status === 'delivered') {
			return;
		}

		await step.do('capture-payment', async () => {
			// SIMULATED capture: no processor, no card data (the order only stores which TEST method was picked).
			const label = isPaymentMethod(order.method) ? PAYMENT_METHODS[order.method] : 'unknown test method';
			const changed = await advance(db, id, 'placed', 'paid', `simulated capture · ${label}`);
			await ev('workflow', 'workflow.step.capture-payment', { step: 'capture payment (simulated)', method: order.method, amount_cents: order.total, changed });
			await stream('paid', changed, order.orderNo, order.total);
			return { simulated: true };
		});

		await step.do('send-to-kitchen', async () => {
			const t0 = Date.now();
			const changed = await advance(db, id, 'paid', 'preparing', 'ticket sent to the kitchen');
			await ev('d1', 'd1.order.preparing', { step: 'being prepared', status: 'preparing', changed }, Date.now() - t0);
			await stream('preparing', changed, order.orderNo, order.total);
			await ev('workflow', 'workflow.step.sleep', { step: `kitchen · sleep ${STAGE_SLEEP}` });
		});

		await step.sleep('kitchen-prep', STAGE_SLEEP);

		await step.do('ready-for-pickup', async () => {
			const t0 = Date.now();
			const changed = await advance(db, id, 'preparing', 'ready_for_pickup', 'packed, waiting for the courier');
			await ev('d1', 'd1.order.ready', { step: 'ready for pickup', status: 'ready_for_pickup', changed }, Date.now() - t0);
			await stream('ready_for_pickup', changed, order.orderNo, order.total);
			await ev('workflow', 'workflow.step.sleep', { step: `courier · sleep ${STAGE_SLEEP}` });
		});

		await step.sleep('courier', STAGE_SLEEP);

		await step.do('delivered', async () => {
			const t0 = Date.now();
			const changed = await advance(db, id, 'ready_for_pickup', 'delivered', 'delivered by the courier');
			await ev('d1', 'd1.order.delivered', { step: 'delivered', status: 'delivered', changed }, Date.now() - t0);
			await stream('delivered', changed, order.orderNo, order.total);
		});
	}
}
