/**
 * AI Gateway footer + dashboard identity (2026-11-03): every chatbot call carries a 5-key identity as custom metadata,
 * and every reply carries a footer with Routing, Caching, Cost, Identity and Security. The client script is run against a
 * tiny fake DOM so the HIT "N× faster" path and the verify step are exercised, not just string-matched.
 */
import { describe, expect, it } from 'vitest';
import { PERSONAS, ROUTE_CONFIG, SHOPPER, gatewayErrorStatus, gatewayErrorText, guardrailSummary, portalIdentity, routeMetadata, runRoute, type RouteResult } from '../src/store/assistant';
import { AIGF_ASSETS, aigLogResponse, directFooter, gatewayChecks, isLogId, routeFooter, routeRule, spendRow } from '../src/store/aigfooter';
import { BANK_AI } from '../src/bank/assistant';
import { CONCIERGE_AI } from '../src/restaurant/concierge';
import { studioMetadata } from '../src/studio/ai';
import { internalAiPage, shopAssistantWidget } from '../src/store/html';
import { assistantPage } from '../src/bank/html';
import { conciergePage } from '../src/restaurant/html';
import { playgroundPage } from '../src/studio/html';

const LOG = '01a1a362-23bb-718c-a73c-34d38effd018';
const res = (over: Partial<RouteResult> = {}): RouteResult => ({
	ok: true, text: 'hi', model: '@cf/meta/llama-4-scout-17b-16e-instruct', provider: 'workers-ai', providerBasis: 'response body',
	tokensIn: 100, tokensOut: 149, neurons: 13.97, costUsd: 0.00015367, costBasis: '13.97 neurons × $0.011/1k (Workers AI list price)', step: null,
	logId: LOG, latencyMs: 5265, metadata: routeMetadata(portalIdentity(PERSONAS.alex)), cacheKey: 'abc123def456', priorTurns: 0, path: 'universal', cacheHeader: 'MISS',
	...over,
});

describe('dashboard identity (AI Gateway custom metadata)', () => {
	const all = {
		alex: routeMetadata(portalIdentity(PERSONAS.alex)),
		sarah: routeMetadata(portalIdentity(PERSONAS.sarah)),
		bob: routeMetadata(portalIdentity(PERSONAS.bob)),
		store: routeMetadata(SHOPPER),
		bank: routeMetadata(BANK_AI),
		restaurant: routeMetadata(CONCIERGE_AI),
		studio: studioMetadata('playground'),
	};
	it('every chatbot sends at most 5 keys (the AI Gateway maximum) with app, assistant and persona', () => {
		for (const md of Object.values(all)) {
			expect(Object.keys(md).length).toBeLessThanOrEqual(5);
			expect(md.app && md.assistant && md.persona && md.user).toBeTruthy();
		}
	});
	it('Portal is one group (Portal · Internal AI Assistant) and names Alex, Sarah and Bob', () => {
		expect(all.alex).toEqual({ user: 'alex', app: 'Portal', assistant: 'Internal AI Assistant', persona: 'Alex', tier: 'economy' });
		expect(all.sarah).toMatchObject({ app: 'Portal', assistant: 'Internal AI Assistant', persona: 'Sarah', user: 'sarah' });
		expect(all.bob).toMatchObject({ app: 'Portal', assistant: 'Internal AI Assistant', persona: 'Bob', user: 'bob' });
	});
	it('Store, Bank, Restaurant and Studio name their assistant; route selector values are unchanged', () => {
		expect(all.store).toMatchObject({ app: 'Store', assistant: 'Shopping Assistant', user: 'shopper' });
		expect(all.bank).toMatchObject({ app: 'Bank', assistant: 'Banking Assistant', user: 'bank-customer' });
		expect(all.restaurant).toMatchObject({ app: 'Restaurant', assistant: 'Food Concierge', user: 'restaurant-guest' });
		expect(all.studio).toEqual({ user: 'studio', app: 'Studio', assistant: 'AI Studio', persona: 'Studio user', mode: 'playground' });
	});
});

describe('route footer (server)', () => {
	it('MISS: rule for the persona, reply-time cost, guardrails ran, identity = metadata sent', () => {
		const f = routeFooter(res());
		expect(f).toMatchObject({ kind: 'route', route: 'dynamic/AI_GW_Demo', cache: 'MISS', costUsd: 0.00015367, logId: LOG, verify: `/api/aig/log/${LOG}`, firstChoice: 'workers-ai' });
		expect(f.identity).toEqual(res().metadata);
		expect(f.security.map((s) => s[0])).toEqual(['Access', 'App DLP', 'Gateway auth', 'Guardrails', 'Gateway DLP', 'Rate limit', 'Spend limit']);
	});
	it('HIT: $0, guardrails not run, provider not called', () => {
		const f = routeFooter(res({ cacheHeader: 'HIT', latencyMs: 35, costUsd: 0 }));
		expect(f.cache).toBe('HIT');
		expect(f.costUsd).toBe(0);
		expect(f.security.find((s) => s[0] === 'Guardrails')![1]).toContain('not run');
		expect(f.cacheNote).toContain('no provider was called');
	});
	it('routing rule follows the CONFIG snapshot', () => {
		expect(routeRule('bob').rule).toContain('metadata.user == "bob" → Anthropic claude-sonnet-5 › OpenAI gpt-4o-mini › Workers AI');
		expect(routeRule('sarah').firstChoice).toBe('openai');
		expect(routeRule('shopper').rule).toMatch(/^else \(metadata.user = "shopper"\) → Workers AI/);
	});
	it('route version 0db7e34e: the app branch comes first for Store / Bank / Restaurant; Portal and Studio skip it', () => {
		expect(ROUTE_CONFIG.versionId).toBe('0db7e34e-1614-49cc-bbd3-98eb095ac3c0');
		expect(ROUTE_CONFIG.branches).toHaveLength(3);
		for (const id of [SHOPPER, BANK_AI, CONCIERGE_AI]) {
			const r = routeRule(id.user, id.app);
			expect(r.rule).toBe(`metadata.app == "${id.app}" → Workers AI llama-4-scout-17b-16e-instruct`);
			expect(r.firstChoice).toBe('workers-ai');
		}
		expect(routeFooter(res({ metadata: routeMetadata(SHOPPER) })).rule).toContain('metadata.app == "Store"');
		expect(routeRule('bob', 'Portal').firstChoice).toBe('anthropic');
		expect(routeRule('alex', 'Portal').rule).toMatch(/^else \(metadata.user = "alex"\)/);
	});
	it('spend-limit row lists only the gateway rules that match the identity', () => {
		const p = (id: string) => routeMetadata(portalIdentity(PERSONAS[id as 'bob']));
		const bob = spendRow(p('bob'))[1];
		expect(bob).toContain('portal-bob-daily $5/24 h');
		expect(bob).toContain('portal-daily-cap $3/24 h');
		expect(bob).toContain('portal-claude-fallback');
		const sarah = spendRow(p('sarah'))[1];
		expect(sarah).toContain('portal-sarah-daily $0.5/24 h');
		expect(sarah).toContain('portal-claude-fallback');
		expect(sarah).not.toContain('portal-bob-daily');
		const alex = spendRow(p('alex'))[1];
		expect(alex).toBe('portal-daily-cap $3/24 h: over budget → 429');
		expect(spendRow(routeMetadata(SHOPPER))[1]).toContain('no spend rule for app=Store');
		expect(spendRow(studioMetadata('compare'))[1]).toContain('no spend rule for app=Studio');
	});
	it('budget / DLP / guardrail errors get their own customer text; budget and rate limit are 429', () => {
		expect(gatewayErrorText('budget')).toContain('spend limit');
		expect(gatewayErrorText('dlp')).toContain('DLP blocked');
		expect(gatewayErrorText('guardrail')).toContain('Guardrails blocked');
		expect(gatewayErrorText('error')).toBe('The assistant is unavailable right now.');
		expect([gatewayErrorStatus('budget'), gatewayErrorStatus('rate_limited'), gatewayErrorStatus('dlp')]).toEqual([429, 429, 502]);
	});
	it('direct (Studio) footer: no route, no fake cache status', () => {
		const f = directFooter({ identity: studioMetadata('compare'), model: '@cf/x', latencyMs: 10, logId: null, neurons: 2, costUsd: 0.000022, noLogReason: 'parallel' });
		expect(f).toMatchObject({ kind: 'direct', route: null, cache: 'unknown', verify: null, cacheNote: 'parallel' });
	});
	it('only UUID-shaped log ids get a verify URL', () => {
		expect(isLogId(LOG)).toBe(true);
		expect(isLogId('../../x')).toBe(false);
		expect(routeFooter(res({ logId: 'nope' })).verify).toBeNull();
	});
});

describe('runRoute reply-time values (universal path)', () => {
	const uni = (headers: Record<string, string>, body: unknown) => ({
		run: async () => ({}),
		gateway: () => ({ getLog: async () => ({}) as never, run: async () => new Response(JSON.stringify(body), { status: 200, headers }) }),
	});
	const body = { model: '@cf/meta/llama-4-scout-17b-16e-instruct', choices: [{ message: { content: 'x' } }], usage: { prompt_tokens: 100, completion_tokens: 149, neurons: 13.968181610107422 } };
	it('MISS: Workers AI cost from usage.neurons (matches the gateway log)', async () => {
		const r = await runRoute(uni({ 'cf-aig-cache-status': 'MISS', 'cf-aig-log-id': LOG, 'cf-aig-step': '0' }, body) as never, routeMetadata(SHOPPER), []);
		expect(r).toMatchObject({ ok: true, cacheHeader: 'MISS', neurons: 13.968181610107422, step: 0 });
		expect(r.costUsd).toBeCloseTo(0.00015365, 8);
		expect(r.costBasis).toContain('neurons × $0.011/1k');
	});
	it('HIT: the replayed body still has usage, but the cost is $0', async () => {
		const r = await runRoute(uni({ 'cf-aig-cache-status': 'HIT', 'cf-aig-log-id': LOG }, body) as never, routeMetadata(SHOPPER), []);
		expect(r).toMatchObject({ cacheHeader: 'HIT', costUsd: 0, step: null });
		expect(r.costBasis).toContain('cache HIT');
	});
});

describe('GET /api/aig/log/:id', () => {
	const log = (over: Record<string, unknown> = {}) => ({
		id: LOG, provider: 'workers-ai', model: '@cf/meta/llama-4-scout-17b-16e-instruct', cached: false, step: 0, tokens_in: 100, tokens_out: 149, cost: 0.00015365,
		duration: 5265, status_code: 200, success: true, metadata: { user: 'alex', app: 'Portal', assistant: 'Internal AI Assistant', persona: 'Alex', tier: 'economy' },
		guardrails: { prompt: {}, response: {} }, dlp_action: null, usage_metadata: { neurons: 13.97 }, request_head: 'SECRET PROMPT', response_head: 'SECRET REPLY', ...over,
	});
	const ai = (l: unknown) => ({ run: async () => ({}), gateway: () => ({ getLog: async () => l }) });
	it('returns summary fields only for the Worker’s own app', async () => {
		const r = (await aigLogResponse(ai(log()) as never, `/api/aig/log/${LOG}`, ['Portal']))!;
		expect(r.status).toBe(200);
		const txt = await r.text();
		expect(txt).not.toContain('SECRET');
		expect(JSON.parse(txt)).toMatchObject({ ok: true, cached: false, guardrails: 'no flags', dlp: 'none', neurons: 13.97, identity: { app: 'Portal', persona: 'Alex' } });
		expect((await aigLogResponse(ai(log()) as never, `/api/aig/log/${LOG}`, ['Bank']))!.status).toBe(404);
	});
	it('rejects bad ids and ignores other paths', async () => {
		expect((await aigLogResponse(ai(log()) as never, '/api/aig/log/x', ['Portal']))!.status).toBe(400);
		expect(await aigLogResponse(ai(log()) as never, '/api/ai', ['Portal'])).toBeNull();
	});
	it('guardrail and DLP summaries (OBSERVED shapes) feed the Journey GUARD chip', () => {
		expect(guardrailSummary(null)).toBe('not run');
		expect(guardrailSummary({ prompt: {}, response: {} })).toBe('no flags');
		expect(guardrailSummary({ prompt: { S1: true }, response: {} })).toBe('flagged: prompt S1');
		expect(guardrailSummary(undefined)).toBeNull();
		const v = { guardrails: 'no flags', dlp: 'none' } as never;
		expect(gatewayChecks(v)).toEqual({ guard: 'evaluated', dlp: 'none' });
	});
});

/* ---------- client script against a minimal DOM ---------- */
type Node = { tag: string; className: string; textContent: string; children: Node[]; attrs: Record<string, string>; parent?: Node; appendChild(c: Node): Node; setAttribute(k: string, v: string): void; replaceWith(n: Node): void };
function fakeDom() {
	const mk = (tag: string): Node => {
		const n: Node = {
			tag, className: '', children: [], attrs: {}, textContent: '',
			appendChild(c) { c.parent = n; n.children.push(c); return c; },
			setAttribute(k, v) { n.attrs[k] = v; },
			replaceWith(x) { const p = n.parent!; p.children[p.children.indexOf(n)] = x; x.parent = p; },
		};
		return n;
	};
	const store: Record<string, string> = {};
	return {
		document: { createElement: mk },
		localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } },
		mk,
		store,
	};
}
const textOf = (n: Node): string => n.textContent + n.children.map(textOf).join(' ');
function loadAigf(fetchImpl: (u: string) => Promise<unknown>) {
	const dom = fakeDom();
	const js = AIGF_ASSETS.split('<script>')[1].split('</script>')[0];
	const win: Record<string, any> = {};
	new Function('window', 'document', 'localStorage', 'fetch', 'setTimeout', js)(win, dom.document, dom.localStorage, fetchImpl, (f: () => void) => f());
	return { AIGF: win.AIGF as { mount(p: Node, f: unknown): Node; render(f: unknown, v: unknown): Node }, dom };
}

describe('AIGF client (footer under every reply)', () => {
	it('has no backticks, ${ or backslashes (template rules)', () => {
		const js = AIGF_ASSETS.split('<script>')[1].split('</script>')[0];
		expect(js).not.toMatch(/`|\$\{|\\/);
	});
	it('MISS then HIT for the same request shows "N× faster than the first answer"', async () => {
		const { AIGF, dom } = loadAigf(async () => ({ ok: false, status: 404 }));
		const p1 = dom.mk('div');
		AIGF.mount(p1, { ...routeFooter(res()), verify: null });
		const miss = textOf(p1);
		expect(miss).toContain('cache MISS');
		expect(miss).toContain('Routing');
		expect(miss).toContain('Identity');
		expect(miss).toContain('app=Portal · assistant=Internal AI Assistant · persona=Alex');
		const p2 = dom.mk('div');
		AIGF.mount(p2, { ...routeFooter(res({ cacheHeader: 'HIT', latencyMs: 35, costUsd: 0 })), verify: null });
		const hit = textOf(p2);
		expect(hit).toContain('⚡ cache HIT · 35 ms · 150× faster');
		expect(hit).toContain('150× faster than the first answer (5.3 s)');
		expect(hit).toContain('$0');
		expect(hit).toContain('not run: cache HIT');
	});
	it('verify swaps in the gateway log values (cost, guardrails, DLP, identity recorded)', async () => {
		const v = { ok: true, cached: false, provider: 'workers-ai', model: '@cf/meta/llama-4-scout-17b-16e-instruct', step: 0, tokensIn: 100, tokensOut: 149, neurons: 13.97, cost: 0.00015365, durationMs: 5265, guardrails: 'no flags', dlp: 'none', identity: res().metadata };
		const { AIGF, dom } = loadAigf(async () => ({ ok: true, status: 200, json: async () => v }));
		const p = dom.mk('div');
		AIGF.mount(p, routeFooter(res()));
		await new Promise((r) => setTimeout(r, 10));
		const t = textOf(p);
		expect(t).toContain('✓ verified from gateway log');
		expect(t).toContain('$0.000154 · gateway log');
		expect(t).toContain('step 0 (first choice)');
		expect(t).toContain('Llama Guard on prompt + reply: no flags');
		expect(t).toContain('request + response scanned (flag + block policies): no match');
		expect(t).toContain('✓ recorded as custom metadata');
	});
});

describe('AIGF footer is collapsed by default (2026-11-04)', () => {
	it('renders a closed <details> whose summary is the chip line; rows are inside', () => {
		const { AIGF, dom } = loadAigf(async () => ({ ok: false, status: 404 }));
		const p = dom.mk('div');
		const box = AIGF.mount(p, { ...routeFooter(res()), verify: null }) as Node & { open?: boolean };
		expect(box.tag).toBe('details');
		expect(box.open).toBeFalsy();
		const summary = box.children[0];
		expect(summary.tag).toBe('summary');
		const st = textOf(summary);
		expect(st).toContain('cache MISS');
		expect(st).toContain('details');
		expect(st).not.toContain('Routing');
		expect(textOf(box)).toContain('Routing');
	});
	it('a footer the presenter opened stays open when the verified values swap in', async () => {
		const v = { ok: true, cached: false, provider: 'workers-ai', model: '@cf/meta/llama-4-scout-17b-16e-instruct', step: 0, tokensIn: 1, tokensOut: 1, cost: 0.0001, durationMs: 900, guardrails: 'flagged: prompt S1', dlp: 'none', identity: res().metadata };
		let release: () => void = () => undefined;
		const gate = new Promise<void>((r) => (release = r));
		const { AIGF, dom } = loadAigf(async () => (await gate, { ok: true, status: 200, json: async () => v }));
		const p = dom.mk('div');
		const box = AIGF.mount(p, routeFooter(res())) as Node & { open?: boolean };
		box.open = true;
		release();
		await new Promise((r) => setTimeout(r, 10));
		const nb = p.children[0] as Node & { open?: boolean };
		expect(nb).not.toBe(box);
		expect(nb.open).toBe(true);
		expect(textOf(nb.children[0])).toContain('Guardrails flagged');
	});
});

describe('every chat page loads the footer', () => {
	it('Portal, Store, Bank, Restaurant and Studio include AIGF and mount it on replies', () => {
		const portal = internalAiPage({ persona: 'alex', history: [], spend: { alex: 0, sarah: 0, bob: 0 }, paid24h: 0, dailyCap: 2 } as never);
		const pages = { portal, store: shopAssistantWidget(), bank: assistantPage(), restaurant: conciergePage({ hasGuest: true, enabled: true }), studio: playgroundPage() };
		for (const [name, h] of Object.entries(pages)) {
			expect(h, name).toContain('window.AIGF=');
			expect(h, name).toMatch(/AIGF\.mount\(|ST\.meta\(/);
		}
	});
});
