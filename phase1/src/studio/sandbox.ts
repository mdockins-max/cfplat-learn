/**
 * Wave 2: Sandboxes for the Studio agent's `run_code` tool.
 *
 * The model writes a short JavaScript function body. It runs against a read-only snapshot of the synthetic menu and
 * store products, in one of two sandboxes the caller picks:
 *   - isolate: a Dynamic Worker (V8 isolate) created through the LOADER binding. globalOutbound = null (no network),
 *     no bindings, CPU limit 50 ms, 5 s wall-clock timeout. Starts in milliseconds.
 *   - linux:   a Firecracker microVM (Container, managed image cloudflare/debian-trixie, Node 24) in the separate Worker
 *     cfplat-sandbox, reached only through a service binding. enableInternet = false, runs as the unprivileged `node`
 *     user, `timeout -s KILL 10`, one sandbox per person, stops 2 min after the last run.
 * Either way the output is untrusted: it is JSON-encoded, truncated, DLP-screened and rendered with textContent only.
 * No credentials, bindings or personal data ever enter a sandbox; the snapshot is synthetic catalog data.
 */
import { containsConfidentialMarker, looksLikeCardNumber, looksLikeSSN } from '../store/pii';
import { LIMITS } from './core';

export type SandboxEnv = 'isolate' | 'linux';
export const isSandboxEnv = (v: unknown): v is SandboxEnv => v === 'isolate' || v === 'linux';

export const SANDBOX = {
	codeChars: LIMITS.codeChars,
	outChars: 2000,
	logLines: 20,
	perTask: 2,
	perPersonPerDay: 20,
	/** Studio-wide rolling-24 h cap per sandbox type (owner-approved cost bound; override with SANDBOX_DAILY_CAP). */
	perEnvPerDay: 20,
	isolateCpuMs: 50,
	isolateTimeoutMs: 5_000,
	/** includes a cold start of the microVM */
	linuxTimeoutMs: 30_000,
	compatibilityDate: '2026-10-01',
} as const;

export const sandboxCap = (v: unknown): number => {
	const n = Number(v);
	return Number.isInteger(n) && n > 0 && n <= 200 ? n : SANDBOX.perEnvPerDay;
};

export interface SnapshotData {
	menu: Array<{ name: string; category: string; price_cents: number; description: string }>;
	products: Array<{ name: string; category: string; price_cents: number; stock: number }>;
}

/** What a sandbox returns, before screening. `json` is the JSON text of the function's return value. */
export interface RawRun {
	ok: boolean;
	json?: string;
	logs?: string[];
	error?: string;
	/** linux only: what the VM reported about itself */
	meta?: { kernel?: string; node?: string; user?: string };
	cold?: boolean;
}

export interface SandboxRun {
	ok: boolean;
	env: SandboxEnv;
	output: string;
	logs: string[];
	error?: string;
	ms: number;
	cold?: boolean;
	runtime: string;
	withheld?: boolean;
}

export const RUNTIME_LABEL: Record<SandboxEnv, string> = {
	isolate: 'V8 isolate · Dynamic Worker',
	linux: 'Linux microVM · Container',
};

/**
 * App DLP for code and sandbox output. Same three detectors as validateSyntheticField, but the card check runs per
 * digit run (digits with optional spaces/dashes), not on every digit in the text: code and JSON results are full of
 * unrelated numbers, and Luhn over their concatenation would withhold about 1 in 10 harmless outputs.
 */
export function sandboxDlp(text: string): { ok: true } | { ok: false; reason: 'card_number' | 'ssn' | 'confidential_marker' } {
	for (const m of String(text).matchAll(/\d(?:[ -]?\d){12,18}/g)) {
		if (looksLikeCardNumber(m[0])) {
			return { ok: false, reason: 'card_number' };
		}
	}
	if (looksLikeSSN(text)) {
		return { ok: false, reason: 'ssn' };
	}
	if (containsConfidentialMarker(text)) {
		return { ok: false, reason: 'confidential_marker' };
	}
	return { ok: true };
}

/** Model code gate: non-empty, bounded, and not carrying anything that looks like real sensitive data. */
export function checkCode(code: unknown): { ok: true; code: string } | { ok: false; reason: string } {
	const s = typeof code === 'string' ? code.trim() : '';
	if (!s) {
		return { ok: false, reason: 'empty code' };
	}
	if (s.length > SANDBOX.codeChars) {
		return { ok: false, reason: `code longer than ${SANDBOX.codeChars} characters` };
	}
	const v = sandboxDlp(s);
	if (!v.ok) {
		return { ok: false, reason: `refused by app DLP (${v.reason})` };
	}
	return { ok: true, code: s };
}

const clip = (s: unknown, n: number): string => String(s ?? '').slice(0, n);

/** Untrusted sandbox output → what the model and the page may see. */
export function screenRun(env: SandboxEnv, raw: RawRun, ms: number): SandboxRun {
	const logs = (Array.isArray(raw.logs) ? raw.logs : []).slice(0, SANDBOX.logLines).map((l) => clip(l, 300));
	const output = clip(raw.ok ? (raw.json ?? 'null') : '', SANDBOX.outChars);
	const error = raw.ok ? undefined : clip(raw.error || 'failed', 300);
	const all = [output, error || '', ...logs].join('\n');
	const runtime = env === 'linux' && raw.meta ? `${RUNTIME_LABEL.linux} · ${clip(raw.meta.kernel, 40)} · Node ${clip(raw.meta.node, 12)} · user ${clip(raw.meta.user, 12)}` : RUNTIME_LABEL[env];
	if (!sandboxDlp(all).ok) {
		return { ok: false, env, output: '', logs: [], error: 'output withheld: it looked like sensitive data (app DLP)', ms, cold: raw.cold, runtime, withheld: true };
	}
	return { ok: raw.ok, env, output, logs, ...(error ? { error } : {}), ms, cold: raw.cold, runtime };
}

/* ---------------- isolate (Dynamic Worker) ---------------- */

/** Module sources for the Dynamic Worker: the model's code is its own module, a fixed wrapper calls it. */
export function isolateModules(code: string): Record<string, string> {
	return {
		'main.js': [
			"import { WorkerEntrypoint } from 'cloudflare:workers';",
			"import userFn from './user.js';",
			"const fmt = (v) => (typeof v === 'string' ? v : JSON.stringify(v));",
			'export class Code extends WorkerEntrypoint {',
			'\tasync run(data) {',
			'\t\tconst logs = [];',
			`\t\tconst con = { log: (...a) => { if (logs.length < ${SANDBOX.logLines}) logs.push(a.map(fmt).join(' ').slice(0, 300)); } };`,
			'\t\ttry {',
			'\t\t\tconst r = await userFn(data.menu, data.products, con);',
			"\t\t\tconst json = JSON.stringify(r === undefined ? null : r);",
			"\t\t\treturn { ok: true, json: json === undefined ? 'null' : json, logs };",
			'\t\t} catch (e) {',
			'\t\t\treturn { ok: false, error: String((e && e.message) || e).slice(0, 300), logs };',
			'\t\t}',
			'\t}',
			'}',
			'export default { fetch() { return new Response(null, { status: 404 }); } };',
		].join('\n'),
		'user.js': `export default async function (menu, products, console) {\n${code}\n}\n`,
	};
}

/** Stable Dynamic Worker name per code: identical code reuses a warm isolate and is not a new unique worker. */
export async function isolateName(code: string): Promise<string> {
	const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SANDBOX.compatibilityDate + '\n' + code)));
	return 'cfplat-sb-' + [...d.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

interface CodeStub {
	run(data: SnapshotData): Promise<RawRun>;
}

export async function runIsolate(loader: WorkerLoader, code: string, data: SnapshotData): Promise<RawRun> {
	const name = await isolateName(code);
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const stub = loader.get(name, () => ({
			compatibilityDate: SANDBOX.compatibilityDate,
			mainModule: 'main.js',
			modules: isolateModules(code),
			globalOutbound: null,
			limits: { cpuMs: SANDBOX.isolateCpuMs },
		}));
		const ep = stub.getEntrypoint('Code') as unknown as CodeStub;
		const timeout = new Promise<RawRun>((resolve) => {
			timer = setTimeout(() => resolve({ ok: false, error: `did not finish within ${SANDBOX.isolateTimeoutMs} ms` }), SANDBOX.isolateTimeoutMs);
		});
		return { ...(await Promise.race([ep.run(data), timeout])), cold: false };
	} catch (e) {
		return { ok: false, error: 'isolate error: ' + String((e as Error)?.message || e).slice(0, 240) };
	} finally {
		if (timer) {
			clearTimeout(timer);
		}
	}
}

/* ---------------- linux (Container in cfplat-sandbox) ---------------- */

/**
 * The fixed Node program the microVM runs (`node -e RUNNER <input-json>`). The model's code becomes the body of an
 * AsyncFunction(menu, products, console); the program prints one JSON line and exits. No network (enableInternet off).
 */
export const LINUX_RUNNER = [
	"const os = require('os');",
	'const logs = [];',
	"const fmt = (v) => (typeof v === 'string' ? v : JSON.stringify(v));",
	`const con = { log: (...a) => { if (logs.length < ${SANDBOX.logLines}) logs.push(a.map(fmt).join(' ').slice(0, 300)); } };`,
	"let user = '?'; try { user = os.userInfo().username; } catch (e) {}",
	"const meta = { kernel: os.type() + ' ' + os.release(), node: process.version, user };",
	'(async () => {',
	'\ttry {',
	'\t\tconst input = JSON.parse(process.argv[process.argv.length - 1]);',
	'\t\tconst AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;',
	"\t\tconst fn = new AsyncFunction('menu', 'products', 'console', input.code);",
	'\t\tconst r = await fn(input.menu, input.products, con);',
	'\t\tconst json = JSON.stringify(r === undefined ? null : r);',
	"\t\tprocess.stdout.write(JSON.stringify({ ok: true, json: json === undefined ? 'null' : json, logs, meta }));",
	'\t} catch (e) {',
	'\t\tprocess.stdout.write(JSON.stringify({ ok: false, error: String((e && e.message) || e).slice(0, 300), logs, meta }));',
	'\t}',
	'})();',
].join('\n');

export const linuxArgv = (code: string, data: SnapshotData): string[] => ['timeout', '-s', 'KILL', '10', 'node', '-e', LINUX_RUNNER, JSON.stringify({ code, menu: data.menu, products: data.products })];

/** Parse the microVM's stdout (one JSON object). Anything else is reported as an error, never passed through raw. */
export function parseLinuxStdout(stdout: string, exitCode: number, stderr = ''): RawRun {
	try {
		const o = JSON.parse(stdout.trim());
		if (o && typeof o === 'object' && typeof o.ok === 'boolean') {
			return { ok: o.ok, json: typeof o.json === 'string' ? o.json : undefined, logs: Array.isArray(o.logs) ? o.logs.map(String) : [], error: o.error ? String(o.error) : undefined, meta: o.meta && typeof o.meta === 'object' ? o.meta : undefined };
		}
	} catch {
		/* fall through */
	}
	if (exitCode === 137) {
		return { ok: false, error: 'killed after 10 s (timeout)' };
	}
	return { ok: false, error: `exit ${exitCode}` + (stderr ? ': ' + stderr.trim().split('\n').pop()!.slice(0, 200) : '') };
}

/** RPC surface of cfplat-sandbox (entrypoint SandboxService), as seen from Studio. */
export interface LinuxSandbox {
	run(actor: string, code: string, data: SnapshotData): Promise<RawRun>;
}

export async function runLinux(svc: LinuxSandbox, actor: string, code: string, data: SnapshotData): Promise<RawRun> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const timeout = new Promise<RawRun>((resolve) => {
			timer = setTimeout(() => resolve({ ok: false, error: `no answer within ${SANDBOX.linuxTimeoutMs / 1000} s` }), SANDBOX.linuxTimeoutMs);
		});
		return await Promise.race([svc.run(actor, code, data), timeout]);
	} catch (e) {
		return { ok: false, error: 'linux sandbox error: ' + String((e as Error)?.message || e).slice(0, 240) };
	} finally {
		if (timer) {
			clearTimeout(timer);
		}
	}
}

/** Caps: per person across both types, and Studio-wide per type. Counts attempts (failures count too). */
export function sandboxCapCheck(n: { mine: number; env: number }, cap: number): { ok: true } | { ok: false; scope: 'person' | 'studio' } {
	if (n.mine >= SANDBOX.perPersonPerDay) {
		return { ok: false, scope: 'person' };
	}
	if (n.env >= cap) {
		return { ok: false, scope: 'studio' };
	}
	return { ok: true };
}
