/** Fire-and-forget journey event emitter — posts to the JourneyRoom DO. Never blocks the request. */
import type { JourneyEvent } from './do';

export type EmitInput = Omit<JourneyEvent, 'id' | 'ts' | 'verity'> & { verity?: JourneyEvent['verity'] };

export interface Emitter {
	(input: EmitInput): void;
}

export function makeEmitter(env: { JOURNEY?: DurableObjectNamespace }, ctx: ExecutionContext | null): Emitter {
	return (input) => {
		const ns = env.JOURNEY;
		if (!ns) {
			return;
		}
		const full: JourneyEvent = {
			id: crypto.randomUUID(),
			ts: Date.now(),
			verity: input.verity ?? 'OBSERVED',
			...input,
		};
		try {
			const stub = ns.get(ns.idFromName('global'));
			const p = stub
				.fetch('https://journey.do/event', { method: 'POST', body: JSON.stringify(full) })
				.then((r) => r.text())
				.catch(() => {});
			if (ctx) {
				ctx.waitUntil(p);
			}
		} catch {
			// journey telemetry must never break the storefront
		}
	};
}

/**
 * Journey noise control. A store page load is 1 document + N image subrequests (Workers Logs, 2026-11-01: `/` then
 * 5 × /media/products/*.svg, Sec-Fetch-Dest: image). Each used to animate a full request walk. Subresources and
 * background polls now emit only what the caller sends through `emitAll` (one compact event), plus any BLOCKED event,
 * tagged with `detail.sub` so the board collapses them instead of replaying the journey.
 */
export const SUBRESOURCE_DESTS = ['image', 'style', 'script', 'font', 'manifest', 'audio', 'video', 'track'] as const;

/** The browser's Sec-Fetch-Dest, lower-cased and allow-listed (unknown values become ''). */
export function fetchDest(request: Request): string {
	const d = (request.headers.get('sec-fetch-dest') || '').toLowerCase();
	return /^[a-z]{1,16}$/.test(d) ? d : '';
}

export const isSubresource = (dest: string): boolean => (SUBRESOURCE_DESTS as readonly string[]).includes(dest);

/** Drops routine events; keeps blocked ones (tagged with `sub`) so a denied subrequest still shows up. */
export function quietEmitter(all: Emitter, sub: string): Emitter {
	return (input) => {
		if (input.blocked) {
			all({ ...input, detail: { ...(input.detail || {}), sub } });
		}
	};
}

/**
 * Client-side security state of a response, for the board's browser-level box. Only HTML documents are reported:
 * 'enforced' when the response carries an enforcing Content-Security-Policy, 'monitor' otherwise (the zone's
 * client-side security monitoring may add a report-only header after the Worker; the Worker cannot see that).
 */
export function cspDetail(h: Headers): { csp?: 'enforced' | 'monitor' } {
	if (!String(h.get('content-type') || '').toLowerCase().startsWith('text/html')) {
		return {};
	}
	return { csp: h.has('content-security-policy') ? 'enforced' : 'monitor' };
}

/** Ray IDs only ever look like 16 hex chars plus an optional "-COLO" suffix; anything else is dropped. */
export const safeRay = (r: unknown): string | undefined => (typeof r === 'string' && /^[0-9a-f]{16}(-[A-Z]{3})?$/.test(r) ? r : undefined);

/** Awaitable variant for contexts without an ExecutionContext (e.g. Workflow steps). Never throws. */
export async function emitNow(env: { JOURNEY?: DurableObjectNamespace }, input: EmitInput): Promise<void> {
	const ns = env.JOURNEY;
	if (!ns) {
		return;
	}
	const full: JourneyEvent = { id: crypto.randomUUID(), ts: Date.now(), verity: input.verity ?? 'OBSERVED', ...input };
	try {
		await ns.get(ns.idFromName('global')).fetch('https://journey.do/event', { method: 'POST', body: JSON.stringify(full) });
	} catch {
		// telemetry must never break fulfilment
	}
}
