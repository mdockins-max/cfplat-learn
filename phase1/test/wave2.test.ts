/**
 * Wave 2 (Sandboxes + AI Search): pure logic, the real Linux runner program executed with local Node, the isolate
 * module wrapper executed as real ES modules, and the cfplat-sandbox Durable Object against a fake ctx.container.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LIMITS, safeArgs, AGENT_TOOLS } from '../src/studio/core';
import {
	LINUX_RUNNER,
	SANDBOX,
	checkCode,
	sandboxDlp,
	isolateModules,
	isolateName,
	linuxArgv,
	parseLinuxStdout,
	runIsolate,
	runLinux,
	sandboxCap,
	sandboxCapCheck,
	screenRun,
	type SnapshotData,
} from '../src/studio/sandbox';
import { AISEARCH, INSTANCE_CONFIG, aiSearchCap, aiSearchCapCheck, labelChunk, planSync, searchRequest, slugOfKey, toManagedChunks } from '../src/studio/aisearch';
import { KB_DOCS } from '../src/studio/kb-docs';
import { validateSyntheticField } from '../src/store/pii';
import { CodeSandbox, SANDBOX_IDLE_MS, SandboxService, validActor, validInput } from '../src/sandbox-main';

const DATA: SnapshotData = {
	menu: [
		{ name: 'Tunnel Tacos', category: 'mains', price_cents: 1400, description: 'gluten-free' },
		{ name: 'KV Lemonade', category: 'drinks', price_cents: 500, description: 'vegan' },
		{ name: 'Queue Roll', category: 'mains', price_cents: 1600, description: '' },
	],
	products: [
		{ name: 'Edge Socks', category: 'apparel', price_cents: 1200, stock: 10 },
		{ name: 'Worker Mug', category: 'home', price_cents: 1800, stock: 0 },
	],
};
const AVG = 'const by = {}; for (const m of menu) { (by[m.category] ||= []).push(m.price_cents); } console.log("cats", Object.keys(by).length); return Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]));';

describe('sandbox: code gate, output screen, caps', () => {
	it('accepts normal code, refuses empty, over-long and DLP-looking code', () => {
		expect(checkCode(AVG)).toEqual({ ok: true, code: AVG });
		expect(checkCode('  ')).toMatchObject({ ok: false });
		expect(checkCode('x'.repeat(SANDBOX.codeChars + 1))).toMatchObject({ ok: false, reason: expect.stringContaining('longer') });
		expect(checkCode('return "4111 1111 1111 1111";')).toMatchObject({ ok: false, reason: expect.stringContaining('card_number') });
		expect(SANDBOX.codeChars).toBe(LIMITS.codeChars);
	});
	it('screens output: truncates, withholds anything DLP-looking, labels the runtime', () => {
		const ok = screenRun('isolate', { ok: true, json: '"x".repeat', logs: ['a'.repeat(500)] }, 5);
		expect(ok).toMatchObject({ ok: true, env: 'isolate', output: '"x".repeat', runtime: 'V8 isolate · Dynamic Worker' });
		expect(ok.logs[0]).toHaveLength(300);
		const big = screenRun('isolate', { ok: true, json: 'y'.repeat(5000) }, 1);
		expect(big.output).toHaveLength(SANDBOX.outChars);
		const leak = screenRun('linux', { ok: true, json: '"4111 1111 1111 1111"', meta: { kernel: 'Linux 6.1', node: 'v24.20.0', user: 'node' } }, 9);
		expect(leak).toMatchObject({ ok: false, withheld: true, output: '' });
		expect(JSON.stringify(leak)).not.toContain('4111');
		expect(screenRun('linux', { ok: false, error: 'boom', meta: { kernel: 'Linux 6.1', node: 'v24', user: 'node' } }, 3)).toMatchObject({ ok: false, error: 'boom', runtime: expect.stringContaining('user node') });
	});
	it('sandbox DLP checks each digit run, so results full of unrelated numbers are not withheld', () => {
		// 16 digits in total that happen to pass Luhn when concatenated: the whole-text check would flag this
		const prices = '{"mains":1450,"sides":650,"sweets":725,"drinks":1007}';
		expect(validateSyntheticField(prices)).toEqual({ ok: false, reason: 'card_number' }); // whole-text Luhn: false positive
		expect(sandboxDlp(prices)).toEqual({ ok: true });
		expect(sandboxDlp('card 4111-1111-1111-1111 here')).toEqual({ ok: false, reason: 'card_number' });
		expect(sandboxDlp('"4111111111111111"')).toEqual({ ok: false, reason: 'card_number' });
		expect(sandboxDlp('ssn 123-45-6789')).toEqual({ ok: false, reason: 'ssn' });
		expect(sandboxDlp('a CONFIDENTIAL note')).toEqual({ ok: false, reason: 'confidential_marker' });
	});
	it('caps: per person across both types, then Studio-wide per type; env override is bounded', () => {
		expect(sandboxCapCheck({ mine: 0, env: 0 }, 20)).toEqual({ ok: true });
		expect(sandboxCapCheck({ mine: SANDBOX.perPersonPerDay, env: 0 }, 20)).toEqual({ ok: false, scope: 'person' });
		expect(sandboxCapCheck({ mine: 1, env: 20 }, 20)).toEqual({ ok: false, scope: 'studio' });
		expect([sandboxCap(undefined), sandboxCap('5'), sandboxCap('9999'), sandboxCap('x')]).toEqual([20, 5, 20, 20]);
	});
	it('agent tool: run_code is declared and its code argument may be longer than other arguments', () => {
		expect(AGENT_TOOLS.map((t) => t.function.name)).toContain('run_code');
		const long = 'return 1;'.padEnd(1500, ' ');
		expect(safeArgs(JSON.stringify({ code: long, category: 'x'.repeat(200) }))).toEqual({ code: long, category: 'x'.repeat(80) });
		// over-long code survives one char past the limit so checkCode refuses it instead of running a truncated snippet
		expect(checkCode(safeArgs(JSON.stringify({ code: 'x'.repeat(5000) })).code)).toMatchObject({ ok: false });
	});
});

describe('sandbox: isolate (Dynamic Worker) modules', () => {
	it('the wrapper runs the model code as a real ES module and returns JSON + logs', async () => {
		const load = async (code: string) => {
			const dir = mkdtempSync(join(tmpdir(), 'cfplat-sb-'));
			const mods = isolateModules(code);
			writeFileSync(join(dir, 'stub.mjs'), 'export class WorkerEntrypoint {}');
			writeFileSync(join(dir, 'main.mjs'), mods['main.js'].replace("'cloudflare:workers'", "'./stub.mjs'").replace("'./user.js'", "'./user.mjs'"));
			writeFileSync(join(dir, 'user.mjs'), mods['user.js']);
			const m = await import(/* @vite-ignore */ pathToFileURL(join(dir, 'main.mjs')).href);
			return new m.Code().run(DATA);
		};
		expect(await load(AVG)).toEqual({ ok: true, json: JSON.stringify({ mains: 1500, drinks: 500 }), logs: ['cats 2'] });
		expect(await load('throw new Error("nope")')).toEqual({ ok: false, error: 'nope', logs: [] });
		expect(await load('return undefined;')).toEqual({ ok: true, json: 'null', logs: [] });
	});
	it('runIsolate: stable name per code, no network, CPU limit, timeout, errors contained', async () => {
		const seen: any[] = [];
		const loader = {
			get(name: string, getCode: () => any) {
				seen.push({ name, code: getCode() });
				return { getEntrypoint: () => ({ run: async () => ({ ok: true, json: '42', logs: [] }) }) };
			},
		} as unknown as WorkerLoader;
		expect(await runIsolate(loader, 'return 42;', DATA)).toMatchObject({ ok: true, json: '42', cold: false });
		expect(seen[0].name).toBe(await isolateName('return 42;'));
		expect(seen[0].name).toMatch(/^cfplat-sb-[0-9a-f]{24}$/);
		expect(await isolateName('return 43;')).not.toBe(seen[0].name);
		expect(seen[0].code).toMatchObject({ globalOutbound: null, limits: { cpuMs: SANDBOX.isolateCpuMs }, mainModule: 'main.js' });
		const broken = { get: () => ({ getEntrypoint: () => ({ run: async () => { throw new Error('SyntaxError: Unexpected token'); } }) }) } as unknown as WorkerLoader;
		expect(await runIsolate(broken, 'return (', DATA)).toMatchObject({ ok: false, error: expect.stringContaining('SyntaxError') });
	});
});

describe('sandbox: Linux microVM runner (real node)', () => {
	const run = (code: string) => {
		const argv = linuxArgv(code, DATA);
		expect(argv.slice(0, 6)).toEqual(['timeout', '-s', 'KILL', '10', 'node', '-e']);
		let out = '';
		let code0 = 0;
		try {
			out = execFileSync(process.execPath, argv.slice(5), { encoding: 'utf8', timeout: 10_000 });
		} catch (e: any) {
			out = String(e.stdout || '');
			code0 = e.status ?? 1;
		}
		return parseLinuxStdout(out, code0);
	};
	it('runs the model code with menu/products and reports the VM runtime', () => {
		const r = run(AVG);
		expect(r).toMatchObject({ ok: true, json: JSON.stringify({ mains: 1500, drinks: 500 }), logs: ['cats 2'] });
		expect(r.meta?.node).toMatch(/^v\d+/);
		expect(r.meta?.kernel).toBeTruthy();
	});
	it('errors, undefined results and non-JSON values are reported, never thrown', () => {
		expect(run('throw new Error("bad input")')).toMatchObject({ ok: false, error: 'bad input' });
		expect(run('const x = 1;')).toMatchObject({ ok: true, json: 'null' });
		expect(run('return () => 1;')).toMatchObject({ ok: true, json: 'null' });
		expect(run('return products.filter((p) => p.stock > 0).map((p) => p.name);')).toMatchObject({ ok: true, json: '["Edge Socks"]' });
	});
	it('parseLinuxStdout: garbage and kills become errors', () => {
		expect(parseLinuxStdout('not json', 1, 'line1\nReferenceError: x')).toEqual({ ok: false, error: 'exit 1: ReferenceError: x' });
		expect(parseLinuxStdout('', 137)).toEqual({ ok: false, error: 'killed after 10 s (timeout)' });
	});
	it('runLinux: times out and contains RPC failures', async () => {
		expect(await runLinux({ run: async () => { throw new Error('Durable Object reset'); } }, 'a'.repeat(16), 'return 1', DATA)).toMatchObject({ ok: false, error: expect.stringContaining('Durable Object reset') });
		expect(await runLinux({ run: async () => ({ ok: true, json: '1', cold: true }) }, 'a'.repeat(16), 'return 1', DATA)).toMatchObject({ ok: true, cold: true });
	});
});

describe('cfplat-sandbox Worker', () => {
	function fakeContainer() {
		const log: any = { starts: [], execs: [], timeouts: [] };
		const c = {
			running: false,
			start(o: any) {
				log.starts.push(o);
				c.running = true;
			},
			async setInactivityTimeout(ms: number) {
				log.timeouts.push(ms);
			},
			async exec(argv: string[], o: any) {
				log.execs.push({ argv, o });
				return { output: async () => ({ exitCode: 0, stdout: new TextEncoder().encode(JSON.stringify({ ok: true, json: '7', logs: [], meta: { kernel: 'Linux 6.12', node: 'v24.20.0', user: 'node' } })), stderr: new Uint8Array() }) };
			},
		};
		return { c, log };
	}
	it('starts the managed image with internet off on the smallest instance, then reuses the warm VM', async () => {
		const { c, log } = fakeContainer();
		const sb = new CodeSandbox({ container: c, blockConcurrencyWhile: async (f: any) => f() } as never, {} as never);
		(sb as any).ctx = { container: c };
		const r1 = await sb.run('return 7;', DATA);
		const r2 = await sb.run('return 7;', DATA);
		expect(r1).toMatchObject({ ok: true, json: '7', cold: true, meta: { user: 'node' } });
		expect(r2.cold).toBe(false);
		expect(log.starts).toEqual([{ image: 'cloudflare/debian-trixie', entrypoint: ['sleep', 'infinity'], enableInternet: false, instance: 'lite' }]);
		expect(log.timeouts).toEqual([SANDBOX_IDLE_MS, SANDBOX_IDLE_MS]);
		expect(log.execs[0].o).toMatchObject({ user: 'node', cwd: '/tmp' });
		expect(log.execs[0].argv.slice(0, 7)).toEqual(['timeout', '-s', 'KILL', '10', 'node', '-e', LINUX_RUNNER]);
		expect(await sb.run('', DATA)).toEqual({ ok: false, error: 'invalid input' });
	});
	it('the RPC entrypoint validates the actor and input, and keys one sandbox per person', async () => {
		const names: string[] = [];
		const svc = new SandboxService({} as never, { CODE_SANDBOX: { getByName: (n: string) => (names.push(n), { run: async () => ({ ok: true, json: '1' }) }) } } as never);
		(svc as any).env = { CODE_SANDBOX: { getByName: (n: string) => (names.push(n), { run: async () => ({ ok: true, json: '1' }) }) } };
		expect(await svc.run('not-a-hash', 'return 1', DATA)).toEqual({ ok: false, error: 'invalid input' });
		expect(await svc.run('0123456789abcdef', 'return 1', { menu: 'x' } as never)).toEqual({ ok: false, error: 'invalid input' });
		expect(await svc.run('0123456789abcdef', 'return 1', DATA)).toEqual({ ok: true, json: '1' });
		expect(names).toEqual(['sb-0123456789abcdef']);
		expect(validActor('ABC')).toBe(false);
		expect(validInput('x'.repeat(SANDBOX.codeChars + 1), DATA)).toBe(false);
	});
});

describe('AI Search: sync plan, chunk labels, request shape', () => {
	it('uploads only new or changed docs, retries errors, removes deleted docs', () => {
		const docs = [
			{ key: 'a.md', sha: '1', text: 'A' },
			{ key: 'b.md', sha: '2', text: 'B' },
			{ key: 'c.md', sha: '3', text: 'C' },
		];
		const plan = planSync(docs, [
			{ key: 'a.md', sha: '1', item_id: 'i-a', status: 'completed' },
			{ key: 'b.md', sha: 'old', item_id: 'i-b', status: 'completed' },
			{ key: 'c.md', sha: '3', item_id: null, status: 'error' },
			{ key: 'gone.md', sha: '9', item_id: 'i-g', status: 'completed' },
		]);
		expect(plan.unchanged).toEqual(['a.md']);
		expect(plan.upload.map((u) => [u.key, u.replaces])).toEqual([
			['b.md', 'i-b'],
			['c.md', null],
		]);
		expect(plan.remove).toEqual([{ key: 'gone.md', item_id: 'i-g' }]);
	});
	it('labels a chunk with the handbook title and the nearest heading', () => {
		const md = KB_DOCS['bank-fees'];
		const h = [...md.matchAll(/^##\s+(.+)$/gm)][1];
		const body = md.slice(h.index! + h[0].length + 1, h.index! + h[0].length + 120);
		const l = labelChunk('bank-fees.md', body);
		expect(l.heading).toBe(h[1].trim());
		expect(l.title).not.toMatch(/synthetic/i);
		expect(labelChunk('other/thing.pdf', 'x')).toEqual({ title: 'other/thing.pdf', heading: 'excerpt' });
		expect(slugOfKey('studio/kb/bank-fees.md')).toBe('bank-fees');
	});
	it('maps search results, keeps scoring details, caps results', () => {
		const resp = { search_query: 'q', chunks: Array.from({ length: 6 }, (_, i) => ({ id: String(i), type: 'text', score: 0.9 - i / 10, text: 't' + i, item: { key: 'ai-policy.md' }, scoring_details: { vector_score: 0.5, keyword_score: 0.2 } })) };
		const c = toManagedChunks(resp as never);
		expect(c).toHaveLength(AISEARCH.topK);
		expect(c[0]).toMatchObject({ key: 'ai-policy.md', vector: 0.5, keyword: 0.2, score: 0.9 });
		expect(toManagedChunks(null)).toEqual([]);
	});
	it('hybrid retrieval with no query rewriting; instance has no rewrite/rerank/cache; caps', () => {
		expect(searchRequest('q')).toEqual({ query: 'q', ai_search_options: { retrieval: { retrieval_type: 'hybrid', max_num_results: AISEARCH.topK }, query_rewrite: { enabled: false } } });
		expect(INSTANCE_CONFIG).toMatchObject({ id: 'cfplat-studio-handbook', rewrite_query: false, reranking: false, cache: false });
		expect(aiSearchCapCheck({ mine: AISEARCH.perPersonPerDay, all: 0 }, 20)).toEqual({ ok: false, scope: 'person' });
		expect(aiSearchCapCheck({ mine: 0, all: 20 }, 20)).toEqual({ ok: false, scope: 'studio' });
		expect([aiSearchCap(undefined), aiSearchCap('50')]).toEqual([20, 50]);
	});
});
