/**
 * FoodConcierge — Agents SDK Agent, one Durable Object (SQLite) per restaurant guest (build-out 7).
 *  - WebSocket chat (hibernating): questions about the menu and the guest's own orders (logic in ./concierge).
 *  - Durable state: who the guest is, the rate-limit window, which order it is watching.
 *  - Scheduling: "watch my order" re-checks D1 every 15 s with this.schedule() and pushes each status change to the
 *    open tab, even after the agent hibernates between checks. Stops at delivered or after 24 checks.
 * Only reachable through cfplat-restaurant's /agent/concierge route, which verifies Access + the guest session and
 * picks the instance on the server. Protocol frames are off, so the instance name is never sent to the browser.
 * Imported only by src/restaurant-main.ts (the `agents` package needs the Workers runtime).
 */
import { Agent, type Connection, type ConnectionContext, type WSMessage } from 'agents';
import { emitNow, type EmitInput } from '../journey/emit';
import { STAGE_LABEL } from './core';
import { agentRay, allowAsk, bgRay, conciergeTurn, GUEST_HEADER, guestKey, parseClientMessage, WATCH_EVERY_S, WATCH_MAX_CHECKS } from './concierge';
import { getOrderForGuest, guestOrders, menu } from './db';
import type { RestEnv } from './types';

interface Watching {
	orderId: string;
	orderNo: string;
	status: string;
	checks: number;
}
export interface ConciergeState {
	guestId: string | null;
	asks: number[];
	watching: Watching | null;
}

const send = (c: Connection, m: Record<string, unknown>) => c.send(JSON.stringify(m));

export class FoodConcierge extends Agent<RestEnv, ConciergeState> {
	initialState: ConciergeState = { guestId: null, asks: [], watching: null };

	shouldSendProtocolMessages(): boolean {
		return false;
	}

	private ev(input: EmitInput): Promise<void> {
		return emitNow(this.env, { ...input, detail: { ...(input.detail || {}), svc: 'cfplat-restaurant' } });
	}

	async onConnect(connection: Connection, ctx: ConnectionContext): Promise<void> {
		// The Worker sets this header after verifying the session (and strips any client copy). Re-check that it
		// matches this instance, so a mis-route can never attach a guest to someone else's agent.
		const gid = ctx.request.headers.get(GUEST_HEADER) || '';
		if (!/^g_[0-9a-f]{8,32}$/.test(gid) || (await guestKey(gid)) !== this.name) {
			connection.close(1008, 'identity');
			return;
		}
		if (this.state.guestId !== gid) {
			this.setState({ ...this.state, guestId: gid });
		}
		const ray = ctx.request.headers.get('cf-ray') || undefined;
		await this.ev({ hop: 'agents', name: 'agent.connected', detail: { kind: 'connect', watching: this.state.watching ? this.state.watching.orderNo : 'none' }, ray });
		send(connection, { type: 'hello', watching: this.state.watching ? { order_no: this.state.watching.orderNo, status: this.state.watching.status } : null });
	}

	async onMessage(connection: Connection, message: WSMessage): Promise<void> {
		const m = parseClientMessage(typeof message === 'string' ? message : '');
		const gid = this.state.guestId;
		if (!m || !gid) {
			return;
		}
		if (m.type === 'ask') {
			const rl = allowAsk(this.state.asks);
			this.setState({ ...this.state, asks: rl.times });
			const ray = agentRay();
			if (!rl.ok) {
				await this.ev({ hop: 'agents', name: 'app.ratelimit.blocked', detail: { scope: 'concierge', limit: '8 per 10 min', kind: 'rate_limit' }, blocked: true, ray });
				send(connection, { type: 'error', text: 'Concierge limit reached (8 questions per 10 minutes). Try again shortly.' });
				return;
			}
			send(connection, { type: 'thinking' });
			const r = await conciergeTurn(
				{
					ai: this.env.AI,
					emit: (e) => this.ev(e),
					menu: () => menu(this.env.DB),
					orders: async () => (await guestOrders(this.env.DB, gid)).map((o) => ({ order_no: o.order_no, status: o.status, total_cents: o.total_cents, created_at: o.created_at })),
				},
				m.text,
				ray,
			);
			send(connection, r.reply ? { type: 'reply', text: r.reply, meta: r.meta } : { type: 'error', text: r.error || 'unavailable' });
			return;
		}
		// watch: the guest's newest order that is not delivered yet
		const latest = (await guestOrders(this.env.DB, gid)).find((o) => o.status !== 'delivered' && o.status !== 'cancelled');
		if (!latest) {
			send(connection, { type: 'error', text: 'No active order to watch. Place an order first.' });
			return;
		}
		this.setState({ ...this.state, watching: { orderId: latest.id, orderNo: latest.order_no, status: latest.status, checks: 0 } });
		await this.schedule(WATCH_EVERY_S, 'checkOrder', { orderId: latest.id });
		await this.ev({ hop: 'agents', name: 'agent.schedule.set', detail: { kind: 'schedule', every: `${WATCH_EVERY_S}s`, order: latest.order_no }, ray: agentRay() });
		send(connection, { type: 'status', order_no: latest.order_no, status: latest.status, label: STAGE_LABEL[latest.status]?.title || latest.status, watching: true });
	}

	/** Scheduled callback (Agents SDK scheduler, backed by the Durable Object alarm). */
	async checkOrder(payload: { orderId: string }): Promise<void> {
		const w = this.state.watching;
		const gid = this.state.guestId;
		if (!w || !gid || w.orderId !== payload?.orderId) {
			return;
		}
		const o = await getOrderForGuest(this.env.DB, w.orderId, gid);
		if (!o) {
			this.setState({ ...this.state, watching: null });
			return;
		}
		const changed = o.status !== w.status;
		const checks = w.checks + 1;
		const done = o.status === 'delivered' || o.status === 'cancelled' || checks >= WATCH_MAX_CHECKS;
		this.setState({ ...this.state, watching: done ? null : { ...w, status: o.status, checks } });
		if (changed) {
			const ray = bgRay('agent');
			await this.ev({ hop: 'agents', name: 'agent.schedule.fired', detail: { kind: 'alarm', order: o.order_no, status: o.status, check: checks }, ray });
			await this.ev({ hop: 'd1', name: 'd1.order.read', detail: { status: o.status, by: 'concierge agent' }, ray });
			this.broadcast(JSON.stringify({ type: 'status', order_no: o.order_no, status: o.status, label: STAGE_LABEL[o.status]?.title || o.status, watching: !done }));
		}
		if (!done) {
			await this.schedule(WATCH_EVERY_S, 'checkOrder', { orderId: w.orderId });
		}
	}
}
