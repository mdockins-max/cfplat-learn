/**
 * cfplat-sandbox (Wave 2): the Linux sandbox behind the Studio agent's run_code tool.
 *
 * No hostname: workers_dev and preview URLs are off and there is no route, so the only way in is the service binding
 * from cfplat-studio (entrypoint SandboxService), which has already verified the caller's Access JWT, applied app
 * DLP, budgets and caps. fetch() answers 404 to anything else.
 *
 * CodeSandbox is a Durable Object that owns one Container per person (name = sb-<actor hash prefix>):
 *   image cloudflare/debian-trixie (Cloudflare-managed, Node 24), instance lite, enableInternet false,
 *   inactivity timeout 2 min, each run = `timeout -s KILL 10 node -e <fixed runner> <input json>` as user `node`.
 * The DO holds no secrets and the container gets no environment variables, bindings or credentials.
 */
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { SANDBOX, linuxArgv, parseLinuxStdout, type RawRun, type SnapshotData } from './studio/sandbox';

export const SANDBOX_IDLE_MS = 120_000;
const EXEC_TIMEOUT_MS = 15_000;

interface Env {
	CODE_SANDBOX: DurableObjectNamespace<CodeSandbox>;
}

const dec = new TextDecoder();
const text = (b: ArrayBuffer | Uint8Array | undefined): string => (b ? dec.decode(b) : '');

export const validActor = (a: unknown): a is string => typeof a === 'string' && /^[0-9a-f]{16,64}$/.test(a);

export function validInput(code: unknown, data: unknown): data is SnapshotData {
	if (typeof code !== 'string' || !code.trim() || code.length > SANDBOX.codeChars) {
		return false;
	}
	const d = data as SnapshotData;
	return !!d && Array.isArray(d.menu) && Array.isArray(d.products) && d.menu.length <= 50 && d.products.length <= 50 && JSON.stringify(d).length <= 20_000;
}

export class CodeSandbox extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		const c = ctx.container;
		if (c?.running) {
			// the timeout does not survive a DO restart (deploys); set it again so an idle VM still stops
			void ctx.blockConcurrencyWhile(() => c.setInactivityTimeout(SANDBOX_IDLE_MS));
		}
	}

	async run(code: string, data: SnapshotData): Promise<RawRun> {
		if (!validInput(code, data)) {
			return { ok: false, error: 'invalid input' };
		}
		const c = this.ctx.container;
		if (!c) {
			return { ok: false, error: 'no container configured' };
		}
		const cold = !c.running;
		if (cold) {
			c.start({ image: 'cloudflare/debian-trixie', entrypoint: ['sleep', 'infinity'], enableInternet: false, instance: 'lite' });
		}
		await c.setInactivityTimeout(SANDBOX_IDLE_MS);
		try {
			const proc = await c.exec(linuxArgv(code, data), { user: 'node', cwd: '/tmp', signal: AbortSignal.timeout(EXEC_TIMEOUT_MS) });
			const out = await proc.output();
			return { ...parseLinuxStdout(text(out.stdout), out.exitCode, text(out.stderr)), cold };
		} catch (e) {
			return { ok: false, error: 'exec failed: ' + String((e as Error)?.message || e).slice(0, 200), cold };
		}
	}
}

/** RPC entrypoint for cfplat-studio's service binding. */
export class SandboxService extends WorkerEntrypoint<Env> {
	async run(actor: string, code: string, data: SnapshotData): Promise<RawRun> {
		if (!validActor(actor) || !validInput(code, data)) {
			return { ok: false, error: 'invalid input' };
		}
		return this.env.CODE_SANDBOX.getByName('sb-' + actor.slice(0, 16)).run(code, data);
	}
}

export default {
	async fetch(): Promise<Response> {
		return new Response('Not found', { status: 404 });
	},
} satisfies ExportedHandler<Env>;
