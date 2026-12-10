/**
 * AI Gateway caching on the dynamic route (2026-11-03). Identical requests through dynamic/AI_GW_Demo on the binding
 * were missing the cache, so runRoute now sends an explicit cacheKey. These tests pin the key's contract: identical
 * requests share a key; anything that can change the answer changes the key; no prompt text ever appears in it.
 */
import { describe, expect, it } from 'vitest';
import { CACHE_TTL_S, GATEWAY_ID, PERSONAS, ROUTE_NAME, SHOPPER, buildInternalMessages, buildShopperMessages, portalIdentity, priorTurns, routeCacheKey, routeMetadata, runRoute } from '../src/store/assistant';
import { journeyPage } from '../src/journey/ui';
import { internalAiPage } from '../src/store/html';

const md = (user: 'alex' | 'bob' | 'sarah', app = 'Portal') => routeMetadata({ ...portalIdentity(PERSONAS[user]), app });
const ask = (q: string, history: Array<{ role: string; content: string }> = [], user: 'alex' | 'bob' | 'sarah' = 'alex') => buildInternalMessages(PERSONAS[user], q, history);
const product = (stock: number) => ({ id: 'p-mug', name: 'Zero Latency Mug', category: 'drinkware', price_cents: 1800, stock, description: 'A mug.' }) as never;

describe('AI Gateway cache key (dynamic route)', () => {
	it('is identical for byte-identical requests and carries no prompt text', async () => {
		const a = await routeCacheKey(md('alex'), ask('What is 1+1?'));
		const b = await routeCacheKey(md('alex'), ask('What is 1+1?'));
		expect(a).toBe(b);
		expect(a).toMatch(/^cfplat-ai_gw_demo-v1-[0-9a-f]{64}$/);
		expect(a.toLowerCase()).not.toContain('1+1');
	});
	it('changes with the question, the persona, the app, the history and the catalog stock', async () => {
		const base = await routeCacheKey(md('alex'), ask('What is 1+1?'));
		const variants = await Promise.all([
			routeCacheKey(md('alex'), ask('What is 2+2?')),
			routeCacheKey(md('bob'), ask('What is 1+1?')),
			routeCacheKey(md('sarah'), ask('What is 1+1?', [], 'sarah')),
			routeCacheKey(md('alex', 'Bank'), ask('What is 1+1?')),
			routeCacheKey(md('alex'), ask('What is 1+1?', [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }])),
		]);
		for (const v of variants) {
			expect(v).not.toBe(base);
		}
		const shop = (stock: number) => routeCacheKey(routeMetadata(SHOPPER), buildShopperMessages('A gift under $30', [product(stock)], []));
		expect(await shop(7)).toBe(await shop(7));
		expect(await shop(7)).not.toBe(await shop(6)); // a purchase changes the catalog text, so stale answers cannot be served
	});
	it('metadata key order does not matter', async () => {
		const m = md('alex');
		const reversed = Object.fromEntries(Object.entries(m).reverse());
		expect(await routeCacheKey(reversed, ask('x'))).toBe(await routeCacheKey(m, ask('x')));
	});
	it('counts earlier user turns', () => {
		expect(priorTurns(ask('q'))).toBe(0);
		expect(priorTurns(ask('q', [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }, { role: 'assistant', content: 'd' }]))).toBe(2);
	});
	it('runRoute (binding fallback) sends the full key and the 300 s TTL, and reports the short key', async () => {
		const calls: Array<{ model: string; opts: any }> = [];
		const ai = {
			run: async (model: string, _input: unknown, opts: unknown) => {
				calls.push({ model, opts });
				return { model: '@cf/meta/llama-4-scout-17b-16e-instruct', choices: [{ message: { content: '2' } }], usage: { prompt_tokens: 10, completion_tokens: 1 } };
			},
			gateway: () => ({ getLog: async () => ({}) as never }),
		};
		const msgs = ask('What is 1+1?');
		const res = await runRoute(ai as never, md('alex'), msgs);
		const full = await routeCacheKey(md('alex'), msgs);
		expect(calls[0].model).toBe(`dynamic/${ROUTE_NAME}`);
		expect(calls[0].opts.gateway).toEqual({ id: GATEWAY_ID, metadata: md('alex'), cacheKey: full, cacheTtl: CACHE_TTL_S });
		expect(CACHE_TTL_S).toBe(300);
		expect(res).toMatchObject({ ok: true, cacheKey: full.slice(-12), priorTurns: 0 });
		const failing = { ...ai, run: async () => { throw new Error('boom'); } };
		expect(await runRoute(failing as never, md('alex'), msgs)).toMatchObject({ ok: false, cacheKey: full.slice(-12) });
	});
	it('falls back to the binding when the gateway has no universal run (reported as path=binding)', async () => {
		const ai = { run: async () => ({ model: '@cf/meta/llama-4-scout-17b-16e-instruct', choices: [{ message: { content: 'ok' } }] }), gateway: () => ({ getLog: async () => ({}) as never }) };
		expect(await runRoute(ai as never, md('alex'), ask('x'))).toMatchObject({ ok: true, path: 'binding', cacheHeader: null });
	});
});

describe('AI Gateway universal path (binding → compat chat/completions)', () => {
	const okResp = (cache: string) =>
		new Response(JSON.stringify({ model: '@cf/meta/llama-4-scout-17b-16e-instruct', choices: [{ message: { content: '2' } }], usage: { prompt_tokens: 10, completion_tokens: 1 } }), {
			status: 200,
			headers: { 'cf-aig-cache-status': cache, 'cf-aig-log-id': 'log-u1', 'content-type': 'application/json' },
		});
	const mk = (respond: () => Promise<Response>) => {
		const uni: any[] = [];
		const bind: any[] = [];
		const ai = {
			run: async (...a: unknown[]) => {
				bind.push(a);
				return { model: 'fallback', choices: [{ message: { content: 'fb' } }] };
			},
			gateway: (id: string) => ({ getLog: async () => ({}) as never, run: async (data: unknown, opts: unknown) => (uni.push({ id, data, opts }), respond()) }),
		};
		return { ai, uni, bind };
	};

	it('sends the old demo shape (compat, dynamic route, metadata header, NO custom cache key) and reads the cache/log headers', async () => {
		const { ai, uni, bind } = mk(async () => okResp('HIT'));
		const msgs = ask('What is 1+1?');
		const res = await runRoute(ai as never, md('alex'), msgs);
		expect(bind).toHaveLength(0);
		expect(uni[0].id).toBe(GATEWAY_ID);
		expect(uni[0].data).toMatchObject({ provider: 'compat', endpoint: 'chat/completions', query: { model: `dynamic/${ROUTE_NAME}`, messages: msgs, max_tokens: 512 } });
		expect(JSON.parse(uni[0].data.headers['cf-aig-metadata'])).toEqual(md('alex'));
		expect(uni[0].data.headers['cf-aig-cache-key']).toBeUndefined();
		expect(res).toMatchObject({ ok: true, path: 'universal', cacheHeader: 'HIT', logId: 'log-u1', text: '2', provider: 'workers-ai', tokensIn: 10, tokensOut: 1 });
	});

	it('falls back ONLY on pre-inference rejections (401/403/404/405, or 400 with no log id)', async () => {
		for (const status of [401, 403, 404, 405, 400]) {
			const { ai, bind } = mk(async () => new Response('bad endpoint', { status }));
			expect(await runRoute(ai as never, md('alex'), ask('x'))).toMatchObject({ ok: true, path: 'binding' });
			expect(bind).toHaveLength(1);
		}
	});

	it('never falls back after the gateway may have run a model: throw, 5xx, 429, DLP/guardrail blocks', async () => {
		const cases: Array<[() => Promise<Response>, string]> = [
			[async () => { throw new Error('network'); }, 'error'],
			[async () => new Response('upstream failed', { status: 502, headers: { 'cf-aig-log-id': 'l' } }), 'error'],
			[async () => new Response('Too many requests', { status: 429 }), 'rate_limited'],
			[async () => new Response('Spend limit exceeded for this gateway', { status: 429, headers: { 'cf-aig-log-id': 'l' } }), 'budget'],
			[async () => { throw new Error('429: budget exceeded'); }, 'budget'],
			[async () => new Response('Blocked by DLP policy', { status: 400, headers: { 'cf-aig-log-id': 'l' } }), 'dlp'],
			[async () => new Response('guardrail: prompt blocked', { status: 403 }), 'guardrail'],
		];
		for (const [respond, kind] of cases) {
			const { ai, bind } = mk(respond);
			const res = await runRoute(ai as never, md('bob'), ask('x', [], 'bob'));
			expect(bind).toHaveLength(0);
			expect(res).toMatchObject({ ok: false, path: 'universal', error: { kind } });
		}
	});

	it('portal panel never claims "first time seen" and labels the call shape', () => {
		const page = internalAiPage({ persona: 'alex', history: [], spend: { alex: 0, bob: 0, sarah: 0 }, paid24h: 0, dailyCap: 1 });
		expect(page).not.toContain('first time this exact request');
		expect(page).toContain('function cacheText(m, cached, verified)');
		expect(page).toContain("['call shape'");
		expect(page).toContain('fallback call shape (env.AI.run)');
	});
});

describe('journey', () => {
	it('journey labels a follow-up MISS', () => {
		expect(journeyPage()).toContain("'MISS'+(d.turns>0?' · follow-up':'')");
	});
});
