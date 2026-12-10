/**
 * cfplat-ztc policy (Phase 4C) — pure, testable.
 *
 * CLI: callers pick a command NAME from a fixed allow-list. Each maps to a fixed argv. No user text ever reaches
 * the container, a shell or argv. The container runs the Cloudflare-managed image with enableInternet:false; the
 * only hostname that resolves inside it is the virtual host m2m.cfplat, which the Worker intercepts. The Worker
 * (not the container) asks cfplat-zt's M2mBroker to call api.md2labs.com/m2m with the cfplat-m2m service token.
 *
 * Tunnel: cloudflared (pinned image) runs in its own container with internet egress for port 7844. The "private app"
 * is a hostname that is intercepted inside that container network and answered by a Worker entrypoint, so it has
 * no public DNS, no public IP and no listening port anywhere.
 */

export const M2M_VHOST = 'm2m.cfplat';
export const PRIVATE_HOST = 'wiki.private.md2labs.com';
export const CLOUDFLARED_IMAGE = 'docker.io/cloudflare/cloudflared:2026.10.7';
export const OUTPUT_LIMIT = 4096;
export const EXEC_TIMEOUT_MS = 15_000;
export const CLI_IDLE_MS = 5 * 60_000;
export const TUNNEL_IDLE_MS = 20 * 60_000;
export const TUNNEL_MAX_MS = 30 * 60_000;

/** Allowed m2m paths, relative to /m2m on api.md2labs.com. */
export const M2M_PATHS = ['/whoami', '/inventory'] as const;
export type M2mPath = (typeof M2M_PATHS)[number];
export const isM2mPath = (p: string): p is M2mPath => (M2M_PATHS as readonly string[]).includes(p);

const fetchScript = (path: M2mPath): string =>
	`fetch('http://${M2M_VHOST}${path}').then(r=>r.text().then(t=>{console.log('HTTP '+r.status);console.log(t)})).catch(e=>{console.log('ERR '+e.message);process.exit(1)})`;

const ENV_SCRIPT =
	"const k=Object.keys(process.env).sort();const s=k.filter(x=>/SECRET|TOKEN|CF_ACCESS|CLIENT_ID|PASSWORD/i.test(x));" +
	"console.log(k.length+' variables: '+k.join(', '));console.log(s.length?'CREDENTIAL-LIKE VARIABLES: '+s.join(', '):'No credential-like variables in this container.')";

const EGRESS_SCRIPT =
	"const c=new AbortController();setTimeout(()=>c.abort(),4000);" +
	"fetch('https://example.com',{signal:c.signal}).then(r=>console.log('REACHED example.com: HTTP '+r.status)).catch(e=>console.log('BLOCKED: '+(e.cause&&e.cause.code||e.name||e.message)))";

export interface CliCommand {
	name: string;
	desc: string;
	argv: string[];
	shows: string;
}

export const CLI_COMMANDS: CliCommand[] = [
	{ name: 'whoami', desc: 'Call api /m2m/whoami through the Worker', argv: ['node', '-e', fetchScript('/whoami')], shows: 'Service-token principal, added by the Worker, never by the container' },
	{ name: 'inventory', desc: 'Synthetic inventory summary from D1 via /m2m', argv: ['node', '-e', fetchScript('/inventory')], shows: 'Read-only data through Access, with no credential in the container' },
	{ name: 'env', desc: 'List environment variable names', argv: ['node', '-e', ENV_SCRIPT], shows: 'The container holds no secret' },
	{ name: 'egress-test', desc: 'Try to reach example.com', argv: ['node', '-e', EGRESS_SCRIPT], shows: 'Internet is off: only the Worker-handled host resolves' },
	{ name: 'uname', desc: 'Kernel and architecture', argv: ['uname', '-a'], shows: 'A real Linux container on Cloudflare' },
	{ name: 'node-version', desc: 'Runtime in the managed image', argv: ['node', '--version'], shows: 'cloudflare/debian-trixie (Node.js 24)' },
];

export function findCommand(name: unknown): CliCommand | null {
	if (typeof name !== 'string' || !/^[a-z-]{1,20}$/.test(name)) {
		return null;
	}
	return CLI_COMMANDS.find((c) => c.name === name) || null;
}

/** Defence in depth: never return anything that looks like an Access credential, and cap the size. */
export function sanitizeOutput(s: string): string {
	return String(s || '')
		.replace(/(cf-access-client-secret|cf-access-client-id|cf-access-token|cf_authorization)\s*[:=]\s*\S+/gi, '$1: [redacted]')
		.replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[jwt redacted]')
		.slice(0, OUTPUT_LIMIT);
}

/** Only GET http://m2m.cfplat/<allowed path> is forwarded; everything else from the container is refused. */
export function routeVhost(method: string, url: string): { ok: true; path: M2mPath } | { ok: false; status: number; reason: string } {
	let u: URL;
	try {
		u = new URL(url);
	} catch {
		return { ok: false, status: 400, reason: 'bad_url' };
	}
	if (u.hostname !== M2M_VHOST) {
		return { ok: false, status: 403, reason: 'host_not_allowed' };
	}
	if (method !== 'GET') {
		return { ok: false, status: 405, reason: 'read_only' };
	}
	if (!isM2mPath(u.pathname) || u.search) {
		return { ok: false, status: 404, reason: 'path_not_allowed' };
	}
	return { ok: true, path: u.pathname };
}

export interface TunnelState {
	configured: boolean;
	running: boolean;
	ready: boolean;
	detail: string;
	startedAt?: number;
	stopsBy?: number;
}

/** cloudflared /ready returns 200 only with an active edge connection; the body reports readyConnections. */
export function readyFrom(status: number, body: string): { ready: boolean; connections: number } {
	let n = 0;
	try {
		n = Number((JSON.parse(body) as { readyConnections?: number }).readyConnections || 0);
	} catch {
		n = 0;
	}
	return { ready: status === 200 && n > 0, connections: n };
}

/** Ray IDs only ever look like 16 hex chars plus an optional "-COLO" suffix; anything else is dropped. */
export const safeRay = (r: unknown): string | undefined => (typeof r === 'string' && /^[0-9a-f]{16}(-[A-Z]{3})?$/.test(r) ? r : undefined);
