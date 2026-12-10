/**
 * JourneyRoom Durable Object — real-time journey event fan-out.
 * WebSocket hibernation: events stored in DO memory (ring buffer) + broadcast to all clients.
 * Events carry a verity label: OBSERVED | DELAYED-ANALYTICS | CONFIG | SIM.
 */
import { DurableObject } from 'cloudflare:workers';
import { LAKE_REFRESH_PER_DAY, lakeDay, lakeRecord, toLakeRow, type LakeStream } from './lake';

export interface JourneyEvent {
	id: string;
	ts: number; // epoch ms
	hop: string;
	name: string;
	detail?: Record<string, unknown>;
	ms?: number;
	ray?: string;
	verity: 'OBSERVED' | 'DELAYED-ANALYTICS' | 'CONFIG' | 'SIM';
	/** true when a security control denied the request — renders as the red block path */
	blocked?: boolean;
}

const RING_SIZE = 200;

/** Bindings of cfplat-journey (the DO always runs in the journey Worker, whichever app emitted the event). */
export interface JourneyRoomEnv {
	/** Wave 1: Basin Pipelines stream cfplat_journey_events (Worker binding only; HTTP ingest is off). */
	LAKE?: LakeStream;
}

export class JourneyRoom extends DurableObject<JourneyRoomEnv> {
	private events: JourneyEvent[] = [];
	/** stream delivery counters since this instance started (shown on /lake; never contains event content) */
	private lake = { sent: 0, failed: 0, skipped: 0, lastError: '' as string, since: Date.now() };

	async fetch(request: Request): Promise<Response> {
		const url = new URL(request.url);
		if (url.pathname === '/event' && request.method === 'POST') {
			const ev = (await request.json()) as JourneyEvent;
			this.push(ev);
			await this.toLake(ev);
			return new Response('ok');
		}
		if (url.pathname === '/lake/stats' && request.method === 'GET') {
			return Response.json({ ...this.lake, bound: !!this.env.LAKE });
		}
		if (url.pathname === '/lake/budget' && request.method === 'POST') {
			// one refresh = the fixed Basin SQL queries; counted per UTC day in DO storage (shared by every isolate)
			const key = `lake:budget:${lakeDay(Date.now())}`;
			const used = Number((await this.ctx.storage.get<number>(key)) || 0);
			if (used >= LAKE_REFRESH_PER_DAY) {
				return Response.json({ ok: false, used, cap: LAKE_REFRESH_PER_DAY });
			}
			await this.ctx.storage.put(key, used + 1);
			return Response.json({ ok: true, used: used + 1, cap: LAKE_REFRESH_PER_DAY });
		}
		if (url.pathname === '/lake/cache') {
			if (request.method === 'PUT') {
				await this.ctx.storage.put('lake:cache', await request.text());
				return new Response('ok');
			}
			return new Response((await this.ctx.storage.get<string>('lake:cache')) || 'null', { headers: { 'content-type': 'application/json' } });
		}
		if (url.pathname === '/events' && request.method === 'GET') {
			return new Response(JSON.stringify({ events: this.events }), { headers: { 'content-type': 'application/json' } });
		}
		if (url.pathname === '/clear' && request.method === 'POST') {
			this.events = [];
			return new Response('ok');
		}
		if (url.pathname === '/ws') {
			return this.handleSession(request);
		}
		return new Response('not found', { status: 404 });
	}

	private push(ev: JourneyEvent): void {
		this.events.push(ev);
		if (this.events.length > RING_SIZE) {
			this.events.splice(0, this.events.length - RING_SIZE);
		}
		this.broadcast({ type: 'journey-event', event: ev });
	}

	/** Tee to Basin: allow-listed columns only (see lake.ts). Never throws; never re-emits (no feedback loop). */
	private async toLake(ev: JourneyEvent): Promise<void> {
		if (!this.env.LAKE) {
			return;
		}
		const row = toLakeRow(ev);
		if (!row) {
			this.lake.skipped++;
			return;
		}
		try {
			await this.env.LAKE.send([lakeRecord(row)]);
			this.lake.sent++;
		} catch (e) {
			this.lake.failed++;
			this.lake.lastError = String((e as Error)?.message || e).replace(/[^a-zA-Z0-9 _.:-]/g, ' ').slice(0, 80);
		}
	}

	private broadcast(message: unknown): void {
		const sockets = this.ctx.getWebSockets();
		const payload = JSON.stringify(message);
		for (const ws of sockets) {
			try {
				ws.send(payload);
			} catch {
				// socket closing; hibernation API cleans up
			}
		}
	}

	/** WebSocket upgrade — clients connect to /ws on the journey host. */
	async handleSession(request: Request): Promise<Response> {
		const pair = new WebSocketPair();
		this.ctx.acceptWebSocket(pair[1]);
		// replay recent events so late joiners see context
		pair[1].send(JSON.stringify({ type: 'replay', events: this.events.slice(-50) }));
		return new Response(null, { status: 101, webSocket: pair[0] });
	}

	async webSocketMessage(_ws: WebSocket, message: string): Promise<void> {
		try {
			const parsed = JSON.parse(message) as { type?: string };
			if (parsed.type === 'clear') {
				this.events = [];
				this.broadcast({ type: 'cleared' });
			}
		} catch {
			// ignore malformed client messages
		}
	}

	async webSocketClose(): Promise<void> {
		// hibernation handles cleanup
	}
}
