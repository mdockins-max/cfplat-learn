/**
 * cfplat-ztc — Phase 4C Zero Trust containers. NO public route, no workers.dev, no previews: reachable only through
 * the service binding from cfplat-zt (which enforces Access + employee-only). Entry points:
 *  - ZtcApi (RPC, called by cfplat-zt): runCli / commands / tunnelStart / tunnelStatus / tunnelStop
 *  - CfplatCli (DO, durable_object scheduling policy): managed image, enableInternet:false, allow-listed exec only
 *  - M2mInjector (outbound handler for http://m2m.cfplat): forwards to cfplat-zt M2mBroker, which holds the token
 *  - CfplatTunnel (DO, default policy, pinned cloudflared image): remotely-managed tunnel cfplat-private, auto-stops
 *  - PrivateWiki (outbound handler for wiki.private.md2labs.com inside the tunnel container's network)
 *  - CfplatLedger (DO, default policy, pinned postgres image + verified cloudflared): synthetic core ledger for the
 *    Bank, reachable only via Hyperdrive → Workers VPC → tunnel cfplat-ledger (Phase 6, build-out 2)
 *  - LedgerApi (RPC, called by cfplat-bank): ledgerStart / ledgerStatus / ledgerStop
 */
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import {
	CLI_COMMANDS,
	CLI_IDLE_MS,
	EXEC_TIMEOUT_MS,
	M2M_VHOST,
	PRIVATE_HOST,
	TUNNEL_IDLE_MS,
	TUNNEL_MAX_MS,
	findCommand,
	readyFrom,
	routeVhost,
	safeRay,
	sanitizeOutput,
	type M2mPath,
	type TunnelState,
} from './policy';
import { privateWikiPage } from './wiki';
import { BOOT_FILE, BOOT_LOG, LEDGER_IDLE_MS, LEDGER_MAX_MS, STAGE_LABEL, ledgerBootScript, parseBootFile, redactLog, type LedgerState } from './ledger';

/* ---- container API surface used here (per developers.cloudflare.com/containers/api/durable-object-container) ---- */
interface ExecOutput {
	exitCode: number;
	stdout: Uint8Array;
	stderr: Uint8Array;
}
interface ContainerApi {
	running: boolean;
	start(opts?: { image?: string; entrypoint?: string[]; env?: Record<string, string>; enableInternet?: boolean; instance?: string }): void;
	exec(argv: string[], opts?: { signal?: AbortSignal }): Promise<{ output(): Promise<ExecOutput> }>;
	interceptOutboundHttp(host: string, worker: unknown): Promise<void>;
	setInactivityTimeout(ms: number): Promise<void>;
	getTcpPort(port: number): { fetch(url: string, init?: RequestInit): Promise<Response> };
	destroy(reason?: unknown): Promise<void>;
}
type Loopback = Record<string, (o: { props: Record<string, unknown> }) => unknown>;

interface Broker {
	m2m(path: M2mPath, ray?: string): Promise<{ status: number; body: string }>;
}

export interface Env {
	CLI: DurableObjectNamespace<CfplatCli>;
	TUNNEL: DurableObjectNamespace<CfplatTunnel>;
	LEDGER: DurableObjectNamespace<CfplatLedger>;
	ZT_BROKER: Broker;
	TUNNEL_TOKEN?: string;
	/** Token for tunnel cfplat-ledger (owner sets it; never in git/chat). */
	LEDGER_TUNNEL_TOKEN?: string;
	/** Password for the ledger role cfplat_app; the same value goes into the Hyperdrive config (owner sets both). */
	LEDGER_PG_PASSWORD?: string;
}

const container = (ctx: DurableObjectState): ContainerApi => (ctx as unknown as { container: ContainerApi }).container;
const loopback = (ctx: DurableObjectState | ExecutionContext): Loopback => (ctx as unknown as { exports: Loopback }).exports;
const dec = new TextDecoder();

export interface CliResult {
	ok: boolean;
	cmd: string;
	argv?: string[];
	exitCode?: number;
	stdout?: string;
	stderr?: string;
	ms?: number;
	coldStart?: boolean;
	error?: string;
}

export class CfplatCli extends DurableObject<Env> {
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		const c = container(ctx);
		if (c?.running) {
			void ctx.blockConcurrencyWhile(async () => {
				await c.interceptOutboundHttp(M2M_VHOST, loopback(ctx).M2mInjector({ props: {} }));
				await c.setInactivityTimeout(CLI_IDLE_MS);
			});
		}
	}

	async run(name: string, ray?: string): Promise<CliResult> {
		const cmd = findCommand(name);
		if (!cmd) {
			return { ok: false, cmd: String(name).slice(0, 20), error: 'command_not_allowed' };
		}
		const c = container(this.ctx);
		const cold = !c.running;
		// Intercept first, so the only hostname that resolves in the container is the Worker-handled vhost.
		// Re-registered per exec so the handler carries this exec's Ray ID (journey correlation only; validated, never a secret).
		await c.interceptOutboundHttp(M2M_VHOST, loopback(this.ctx).M2mInjector({ props: { ray: safeRay(ray) || '' } }));
		if (cold) {
			c.start({ image: 'cloudflare/debian-trixie', entrypoint: ['sleep', 'infinity'], enableInternet: false, instance: 'lite' });
		}
		await c.setInactivityTimeout(CLI_IDLE_MS);
		const t0 = Date.now();
		try {
			const proc = await c.exec(cmd.argv, { signal: AbortSignal.timeout(EXEC_TIMEOUT_MS) });
			const out = await proc.output();
			return {
				ok: out.exitCode === 0,
				cmd: cmd.name,
				argv: cmd.argv[0] === 'node' ? ['node', '-e', '<fixed script>'] : cmd.argv,
				exitCode: out.exitCode,
				stdout: sanitizeOutput(dec.decode(out.stdout)),
				stderr: sanitizeOutput(dec.decode(out.stderr)),
				ms: Date.now() - t0,
				coldStart: cold,
			};
		} catch (e) {
			return { ok: false, cmd: cmd.name, error: 'exec_failed: ' + String(e).slice(0, 160), ms: Date.now() - t0, coldStart: cold };
		}
	}
}

/** Outbound handler for http://m2m.cfplat — the ONLY place a container request becomes a credentialed call. */
export class M2mInjector extends WorkerEntrypoint<Env> {
	async fetch(request: Request): Promise<Response> {
		const r = routeVhost(request.method, request.url);
		if (!r.ok) {
			return new Response(JSON.stringify({ error: r.reason }), { status: r.status, headers: { 'content-type': 'application/json' } });
		}
		const props = (this.ctx as unknown as { props?: { ray?: string } }).props || {};
		const res = await this.env.ZT_BROKER.m2m(r.path, safeRay(props.ray));
		return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json', 'cfplat-injected-by': 'cfplat-ztc outbound handler' } });
	}
}

/** The "private app": answered inside the tunnel container's network only. */
export class PrivateWiki extends WorkerEntrypoint<Env> {
	async fetch(request: Request): Promise<Response> {
		return new Response(privateWikiPage(new URL(request.url).hostname, new Date().toISOString()), {
			headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-cfplat-origin': 'private-wiki-in-tunnel-container' },
		});
	}
}

export class CfplatTunnel extends DurableObject<Env> {
	async start(): Promise<TunnelState> {
		if (!this.env.TUNNEL_TOKEN) {
			return { configured: false, running: false, ready: false, detail: 'TUNNEL_TOKEN is not set on cfplat-ztc yet.' };
		}
		const c = container(this.ctx);
		if (!c.running) {
			await c.interceptOutboundHttp(PRIVATE_HOST, loopback(this.ctx).PrivateWiki({ props: {} }));
			c.start({
				entrypoint: ['cloudflared', 'tunnel', '--no-autoupdate', '--metrics', '0.0.0.0:2000', 'run'],
				env: { TUNNEL_TOKEN: this.env.TUNNEL_TOKEN },
				enableInternet: true,
			});
			const now = Date.now();
			await this.ctx.storage.put('startedAt', now);
			await this.ctx.storage.setAlarm(now + TUNNEL_MAX_MS);
		}
		await c.setInactivityTimeout(TUNNEL_IDLE_MS);
		return this.status();
	}

	async status(): Promise<TunnelState> {
		const configured = !!this.env.TUNNEL_TOKEN;
		const c = container(this.ctx);
		const startedAt = (await this.ctx.storage.get<number>('startedAt')) || undefined;
		const base = { configured, startedAt, stopsBy: startedAt ? startedAt + TUNNEL_MAX_MS : undefined };
		if (!c.running) {
			return { ...base, running: false, ready: false, detail: 'Connector is stopped.' };
		}
		try {
			const r = await c.getTcpPort(2000).fetch('http://container/ready', { signal: AbortSignal.timeout(2500) });
			const rd = readyFrom(r.status, await r.text());
			return { ...base, running: true, ready: rd.ready, detail: rd.ready ? `cloudflared connected (${rd.connections} edge connections)` : `cloudflared starting (HTTP ${r.status})` };
		} catch {
			return { ...base, running: true, ready: false, detail: 'cloudflared starting (metrics not up yet)' };
		}
	}

	async stop(): Promise<TunnelState> {
		const c = container(this.ctx);
		if (c.running) {
			await c.destroy();
		}
		await this.ctx.storage.deleteAlarm();
		await this.ctx.storage.delete('startedAt');
		return { configured: !!this.env.TUNNEL_TOKEN, running: false, ready: false, detail: 'Connector stopped.' };
	}

	/** Hard cap: never run longer than TUNNEL_MAX_MS, even if the lab page is left open. */
	async alarm(): Promise<void> {
		await this.stop();
	}
}

/**
 * Synthetic core-banking Postgres (ephemeral). Boots on demand from the Bank, idles out after 15 min, and is
 * hard-stopped after 40 min by an alarm. Readiness = boot stage file + cloudflared /ready on the metrics port.
 */
export class CfplatLedger extends DurableObject<Env> {
	private configured(): boolean {
		return !!(this.env.LEDGER_TUNNEL_TOKEN && this.env.LEDGER_PG_PASSWORD);
	}

	async start(): Promise<LedgerState> {
		if (!this.configured()) {
			return { configured: false, running: false, ready: false, stage: 'stopped', detail: 'LEDGER_TUNNEL_TOKEN / LEDGER_PG_PASSWORD are not set on cfplat-ztc yet.' };
		}
		const c = container(this.ctx);
		if (!c.running) {
			c.start({
				entrypoint: ['bash', '-c', ledgerBootScript()],
				env: { TUNNEL_TOKEN: this.env.LEDGER_TUNNEL_TOKEN as string, PG_APP_PASSWORD: this.env.LEDGER_PG_PASSWORD as string },
				enableInternet: true,
			});
			const now = Date.now();
			await this.ctx.storage.put('startedAt', now);
			await this.ctx.storage.setAlarm(now + LEDGER_MAX_MS);
		}
		await c.setInactivityTimeout(LEDGER_IDLE_MS);
		return this.status();
	}

	async status(): Promise<LedgerState> {
		const configured = this.configured();
		const c = container(this.ctx);
		const startedAt = (await this.ctx.storage.get<number>('startedAt')) || undefined;
		const base = { configured, startedAt, stopsBy: startedAt ? startedAt + LEDGER_MAX_MS : undefined };
		if (!c.running) {
			return { ...base, running: false, ready: false, stage: 'stopped', detail: STAGE_LABEL.stopped };
		}
		await c.setInactivityTimeout(LEDGER_IDLE_MS);
		let boot: ReturnType<typeof parseBootFile> = { stage: 'unknown' };
		try {
			const proc = await c.exec(['cat', BOOT_FILE], { signal: AbortSignal.timeout(3000) });
			const out = await proc.output();
			boot = parseBootFile(dec.decode(out.stdout));
		} catch {
			// exec can fail while the container is still being placed; report "starting"
		}
		if (boot.stage === 'failed') {
			let log = '';
			try {
				const p2 = await c.exec(['tail', '-c', '4000', BOOT_LOG], { signal: AbortSignal.timeout(3000) });
				log = redactLog(dec.decode((await p2.output()).stdout), [this.env.LEDGER_TUNNEL_TOKEN, this.env.LEDGER_PG_PASSWORD]);
			} catch {
				// log unavailable; the stage name is still reported
			}
			return { ...base, running: true, ready: false, stage: 'failed', failedAt: boot.failedAt, log, detail: `${STAGE_LABEL.failed} Stage: ${boot.failedAt || 'unknown'}. Stop it and start again.` };
		}
		if (boot.stage !== 'tunnel') {
			return { ...base, running: true, ready: false, stage: boot.stage, detail: STAGE_LABEL[boot.stage] };
		}
		try {
			const r = await c.getTcpPort(2000).fetch('http://container/ready', { signal: AbortSignal.timeout(2500) });
			const rd = readyFrom(r.status, await r.text());
			return rd.ready
				? { ...base, running: true, ready: true, stage: 'ready', connections: rd.connections, detail: `${STAGE_LABEL.ready} ${rd.connections} edge connections.` }
				: { ...base, running: true, ready: false, stage: 'tunnel', detail: STAGE_LABEL.tunnel };
		} catch {
			return { ...base, running: true, ready: false, stage: 'tunnel', detail: STAGE_LABEL.tunnel };
		}
	}

	async stop(): Promise<LedgerState> {
		const c = container(this.ctx);
		if (c.running) {
			await c.destroy();
		}
		await this.ctx.storage.deleteAlarm();
		await this.ctx.storage.delete('startedAt');
		return { configured: this.configured(), running: false, ready: false, stage: 'stopped', detail: 'Core ledger stopped. Its data is gone; the Bank re-syncs it from D1 on the next start.' };
	}

	async alarm(): Promise<void> {
		await this.stop();
	}
}

/** RPC surface for cfplat-bank (service binding, entrypoint LedgerApi). No public route. */
export class LedgerApi extends WorkerEntrypoint<Env> {
	private stub() {
		return this.env.LEDGER.get(this.env.LEDGER.idFromName('cfplat-ledger'));
	}
	ledgerStart(): Promise<LedgerState> {
		return this.stub().start();
	}
	ledgerStatus(): Promise<LedgerState> {
		return this.stub().status();
	}
	ledgerStop(): Promise<LedgerState> {
		return this.stub().stop();
	}
}

/** RPC surface for cfplat-zt (service binding, entrypoint ZtcApi). */
export class ZtcApi extends WorkerEntrypoint<Env> {
	commands(): Array<{ name: string; desc: string; shows: string }> {
		return CLI_COMMANDS.map((c) => ({ name: c.name, desc: c.desc, shows: c.shows }));
	}
	runCli(name: string, ray?: string): Promise<CliResult> {
		return this.env.CLI.get(this.env.CLI.idFromName('cfplat-cli')).run(name, safeRay(ray));
	}
	tunnelStart(): Promise<TunnelState> {
		return this.env.TUNNEL.get(this.env.TUNNEL.idFromName('cfplat-private')).start();
	}
	tunnelStatus(): Promise<TunnelState> {
		return this.env.TUNNEL.get(this.env.TUNNEL.idFromName('cfplat-private')).status();
	}
	tunnelStop(): Promise<TunnelState> {
		return this.env.TUNNEL.get(this.env.TUNNEL.idFromName('cfplat-private')).stop();
	}
}

export default {
	async fetch(): Promise<Response> {
		return new Response(JSON.stringify({ error: 'not_found', note: 'cfplat-ztc has no public surface' }), { status: 404, headers: { 'content-type': 'application/json' } });
	},
} satisfies ExportedHandler<Env>;
