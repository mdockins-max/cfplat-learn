/** Wave 1 — Basin: allow-list projection, fixed SQL, the DO tee + budget, and the /api/lake cache/budget flow. */
import { describe, expect, it } from 'vitest';
import { JourneyRoom, type JourneyEvent } from '../src/journey/do';
import { LAKE_QUERIES, LAKE_REFRESH_PER_DAY, isNoTableYet, runSql, sinceIso, toLakeRow } from '../src/journey/lake';
import { lakePage } from '../src/journey/lake-page';
import { lakeApi } from '../src/journey';

const ev = (o: Partial<JourneyEvent> = {}): JourneyEvent => ({
	id: '5b0c3f2e-9b1a-4c4e-8f0a-1234567890ab', ts: 1793650000000, hop: 'worker', name: 'request.received', verity: 'OBSERVED', ray: 'a545b4ad6f5bc7cc-SEA', ms: 12, ...o,
});

describe('toLakeRow: allow-listed operational fields only', () => {
	it('keeps hop/name/svc/timing/status/colo/reason/path/ray and drops everything else', () => {
		const row = toLakeRow(
			ev({
				blocked: true,
				detail: { svc: 'cfplat-bank', status: 403, colo: 'SEA', reason: 'employee_only', path: '/admin/review?id=tr_1&token=abc', email: 'someone@cloudflare.com', prompt: 'my card is 4111…', identity: 'x', model: 'claude', text: 'free text' },
			}),
		)!;
		expect(row).toEqual({
			event_id: '5b0c3f2e-9b1a-4c4e-8f0a-1234567890ab', ts_ms: 1793650000000, hop: 'worker', name: 'request.received', svc: 'cfplat-bank', verity: 'OBSERVED', blocked: true,
			ms: 12, status: 403, colo: 'SEA', reason: 'employee_only', path: '/admin/review', ray: 'a545b4ad6f5bc7cc-SEA',
		});
		const flat = JSON.stringify(row);
		for (const leak of ['@', 'token', '4111', 'prompt', 'claude', 'free text']) {
			expect(flat).not.toContain(leak);
		}
	});
	it('nulls anything that does not match its shape', () => {
		const row = toLakeRow(ev({ ray: 'not-a-ray', ms: -5, detail: { svc: 'evil-app', status: 42, colo: 'Seattle', reason: 'has spaces and @', path: '/x/' + 'a'.repeat(80) } }))!;
		expect(row).toMatchObject({ svc: null, status: null, colo: null, reason: null, path: null, ray: null, ms: null });
		expect(toLakeRow(ev({ detail: { path: '/caf\u00e9<script>' } }))!.path).toBeNull();
	});
	it('refuses events whose hop or name are not short codes', () => {
		expect(toLakeRow(ev({ hop: 'drop table; --' }))).toBeNull();
		expect(toLakeRow(ev({ name: '' }))).toBeNull();
		expect(toLakeRow({} as JourneyEvent)).toBeNull();
	});
});

describe('fixed Basin SQL', () => {
	it('uses a Worker-generated RFC 3339 bound and the journey.events table only', () => {
		const s = sinceIso(Date.UTC(2026, 10, 2, 21, 0, 0, 123));
		expect(s).toBe('2026-11-01T21:00:00Z');
		for (const q of LAKE_QUERIES) {
			const sql = q.sql(s);
			expect(sql).toContain("__ingest_ts >= '2026-11-01T21:00:00Z'");
			expect(sql).toMatch(/FROM journey\.events /);
			expect(sql).toMatch(/LIMIT \d+$/);
			expect(sql).not.toMatch(/;|--/);
		}
	});
	it('runSql posts to the Basin SQL endpoint with the token only in the header; errors never echo the token', async () => {
		const seen: Array<{ url: string; init: RequestInit }> = [];
		const ok = (async (url: string, init: RequestInit) => {
			seen.push({ url, init });
			return Response.json({ success: true, result: { rows: [{ hop: 'worker', events: 3 }], metrics: { bytes_scanned: 2048, files_scanned: 2 } } });
		}) as unknown as typeof fetch;
		const r = await runSql('TOKEN123', 'acct', 'SELECT 1', ok);
		expect(r).toEqual({ ok: true, rows: [{ hop: 'worker', events: 3 }], bytesScanned: 2048, filesScanned: 2 });
		expect(seen[0].url).toBe('https://api.sql.cloudflarestorage.com/api/v1/accounts/acct/basin-sql/query/cfplat-lake');
		expect((seen[0].init.headers as Record<string, string>).authorization).toBe('Bearer TOKEN123');
		expect(String(seen[0].init.body)).not.toContain('TOKEN123');
		const bad = (async () => Response.json({ success: false, errors: [{ code: 40003, message: 'bad auth Bearer TOKEN123 <x>' }] }, { status: 401 })) as unknown as typeof fetch;
		const e = await runSql('TOKEN123', 'acct', 'SELECT 1', bad);
		expect(e.ok).toBe(false);
		expect(e.error).toContain('40003');
		expect(e.error).not.toContain('TOKEN123');
		expect(isNoTableYet('40004: table journey.events not found')).toBe(true);
		expect(isNoTableYet('40003: unauthorized')).toBe(false);
	});
	it('the /lake page script follows the client-script rules', () => {
		const page = lakePage();
		const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
		expect(scripts).toHaveLength(1);
		for (const s of scripts) {
			expect(s).not.toMatch(/[`\\]|\$\{/);
			expect(() => new Function(s)).not.toThrow();
		}
		expect(page).not.toMatch(/innerHTML/);
	});
});

/* ---------------- a real JourneyRoom with in-memory storage and a fake stream ---------------- */
function room(send?: (rows: unknown[]) => Promise<void>) {
	const store = new Map<string, unknown>();
	const sent: unknown[][] = [];
	const ctx = {
		storage: { get: async (k: string) => store.get(k), put: async (k: string, v: unknown) => void store.set(k, v) },
		getWebSockets: () => [],
		acceptWebSocket() {},
	};
	const env = { LAKE: { send: send || (async (rows: unknown[]) => void sent.push(rows)) } };
	const r = new JourneyRoom(ctx as never, env as never);
	(r as unknown as { ctx: unknown }).ctx = ctx;
	const ns = { idFromName: () => 'id', get: () => ({ fetch: (u: string, init?: RequestInit) => r.fetch(new Request(u, init)) }) };
	return { r, sent, ns };
}

describe('JourneyRoom → Basin stream', () => {
	it('tees each event as one allow-listed row; a stream failure never breaks the board', async () => {
		const { r, sent } = room();
		const res = await r.fetch(new Request('https://journey.do/event', { method: 'POST', body: JSON.stringify(ev({ detail: { email: 'a@b.c', svc: 'cfplat-app' } })) }));
		expect(await res.text()).toBe('ok');
		expect(sent).toHaveLength(1);
		expect(JSON.stringify(sent[0])).not.toContain('a@b.c');
		// optional schema fields are omitted, never null (a non-matching row would be dropped by the stream)
		const rec = (sent[0] as Array<Record<string, unknown>>)[0];
		expect(Object.values(rec)).not.toContain(null);
		expect(rec).toMatchObject({ hop: 'worker', name: 'request.received', svc: 'cfplat-app', verity: 'OBSERVED', blocked: false, ms: 12 });
		expect(typeof rec.ts_ms).toBe('number');
		expect('status' in rec).toBe(false);
		const failing = room(async () => {
			throw new Error('stream down https://x');
		});
		expect(await (await failing.r.fetch(new Request('https://journey.do/event', { method: 'POST', body: JSON.stringify(ev()) }))).text()).toBe('ok');
		const st = (await (await failing.r.fetch(new Request('https://journey.do/lake/stats'))).json()) as { failed: number; sent: number; lastError: string; bound: boolean };
		expect(st).toMatchObject({ failed: 1, sent: 0, bound: true });
		expect(st.lastError).not.toContain('https://');
	});
	it('the daily refresh budget is enforced in DO storage', async () => {
		const { r } = room();
		const take = async () => (await (await r.fetch(new Request('https://journey.do/lake/budget', { method: 'POST' }))).json()) as { ok: boolean; used: number };
		for (let i = 1; i <= LAKE_REFRESH_PER_DAY; i++) {
			expect(await take()).toMatchObject({ ok: true, used: i });
		}
		expect(await take()).toMatchObject({ ok: false, used: LAKE_REFRESH_PER_DAY });
	});
});

describe('/api/lake', () => {
	const ctx = { waitUntil: (p: Promise<unknown>) => void p.catch(() => {}), passThroughOnException() {}, props: {} } as unknown as ExecutionContext;
	it('reports the missing token without querying', async () => {
		const { ns } = room();
		let calls = 0;
		const f = (async () => (calls++, Response.json({}))) as unknown as typeof fetch;
		const d = (await (await lakeApi({ JOURNEY: ns } as never, ctx, false, undefined, f)).json()) as { available: boolean; reason: string };
		expect(d).toMatchObject({ available: false, reason: 'token_not_configured' });
		expect(calls).toBe(0);
	});
	it('queries once, then serves the cache; "waiting" until the sink creates the table', async () => {
		const { ns } = room();
		let calls = 0;
		const f = (async () => (calls++, Response.json({ success: false, errors: [{ code: 40004, message: 'table journey.events not found' }] }, { status: 400 }))) as unknown as typeof fetch;
		const env = { JOURNEY: ns, CFPLAT_BASIN_SQL_TOKEN: 'T' } as never;
		const d1 = (await (await lakeApi(env, ctx, false, 'a545b4ad6f5bc7cc', f)).json()) as { available: boolean; waiting: boolean; cached: boolean; errors: string[]; budget: { used: number } };
		expect(d1).toMatchObject({ available: true, waiting: true, cached: false, errors: [], budget: { used: 1 } });
		expect(calls).toBe(LAKE_QUERIES.length);
		await new Promise((r) => setTimeout(r, 5));
		const d2 = (await (await lakeApi(env, ctx, false, undefined, f)).json()) as { cached: boolean };
		expect(d2.cached).toBe(true);
		expect(calls).toBe(LAKE_QUERIES.length);
	});
});
