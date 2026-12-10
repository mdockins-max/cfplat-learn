/**
 * Product media (R2) + catalog cache (KV).
 *
 * R2 — bucket `cfplat-assets`, keys `products/<id>.svg`. Each object is a standalone SVG whose colours
 * are CSS variables WITH fallbacks, so it renders on its own (/media/products/<id>.svg) and inherits the
 * light/dark theme when inlined into a page. Pages render a code-generated copy wrapped in markers;
 * `resolveR2Art` swaps every marked block for the R2 object, so the R2 read sits inside the page's trace.
 * A missing object falls back to the code copy (reported honestly as `fallback`).
 *
 * KV — namespace `cfplat-cache`, key `catalog:v1`, 60 s TTL (KV minimum). Invalidated on stock changes.
 * KV is eventually consistent: other locations may serve the old value for up to ~60 s.
 */
import { CF_SPRITE } from '../brand/cf-icons';
import type { ProductRow } from './db';
import { listCatalog } from './db';
import type { Emitter } from '../journey/emit';

export const CATALOG_KEY = 'catalog:v1';
export const CATALOG_TTL_S = 60;
export const mediaKey = (id: string): string => `products/${id}.svg`;

/** Item silhouette + official Cloudflare product mark "printed" on it. 64-unit artboard. */
export const ART: Record<string, { body: string; detail?: string; print: [number, number, number] }> = {
	mug: { body: 'M14 20H46V50Q46 56 40 56H20Q14 56 14 50Z', detail: 'M46 27C56 27 56 45 46 45M24 14C24 11 27 11 27 8M33 14C33 11 36 11 36 8', print: [30, 38, 17] },
	tee: { body: 'M20 14L10 20L15 30L20 27V56H44V27L49 30L54 20L44 14C42 19 22 19 20 14Z', detail: 'M24 15C27 19 37 19 40 15', print: [32, 36, 15] },
	hoodie: { body: 'M22 14L12 20L8 40L15 42L17 30V58H47V30L49 42L56 40L52 20L42 14C40 22 24 22 22 14Z', detail: 'M22 14C22 6 42 6 42 14M24 47H40L42 55H22ZM29 20V27M35 20V27', print: [32, 35, 11] },
	cap: { body: 'M12 40C12 22 48 22 48 40H56C59 40 59 46 54 46H12Z', detail: 'M30 25V22M12 40H48', print: [30, 33, 10] },
	flask: { body: 'M25 13H39V24L46 48C47 54 42 57 32 57C22 57 17 54 18 48L25 24ZM23 7H41V13H23Z', detail: 'M21 38H43', print: [32, 46, 9] },
	stickers: { body: 'M14 14H34Q38 14 38 18V34Q38 38 34 38H14Q10 38 10 34V18Q10 14 14 14ZM38 26A16 16 0 1 1 37.9 26Z', print: [38, 42, 16] },
	socks: { body: 'M22 7H38V36C38 40 37 42 34 44L24 51C18 55 11 51 13 45C14 41 18 39 22 36Z', detail: 'M22 13H38M22 17H38', print: [30, 28, 9] },
	notebook: { body: 'M17 9H48Q51 9 51 12V54Q51 57 48 57H17Q14 57 14 54V12Q14 9 17 9Z', detail: 'M14 17H10M14 27H10M14 37H10M14 47H10M45 9V57', print: [29, 31, 15] },
	bottle: { body: 'M26 15H38V20L43 26V52Q43 57 38 57H26Q21 57 21 52V26L26 20ZM27 7H37V15H27Z', detail: 'M21 32H43', print: [32, 43, 12] },
	lanyard: { body: 'M20 30H44Q46 30 46 32V56Q46 58 44 58H20Q18 58 18 56V32Q18 30 20 30Z', detail: 'M18 4C18 21 46 21 46 4M27 17V30M37 17V30M25 53H39', print: [32, 42, 11] },
	poster: { body: 'M10 11H54V55H10Z', detail: 'M14 11V8M50 11V8', print: [32, 33, 24] },
	keychain: { body: 'M27 22H50Q54 22 54 26V48Q54 52 50 52H31Q27 52 27 48Z', detail: 'M19 10A8 8 0 1 0 19.1 10ZM24 23L28 26', print: [40.5, 37, 13] },
};

/** id → [silhouette kind, cf icon id, fallback hex for the category colour] */
export const MEDIA_SPEC: Record<string, [string, string, string]> = {
	'p-mug': ['mug', 'basin', '#d60cc5'],
	'p-tee': ['tee', 'bot', '#b52831'],
	'p-hoodie': ['hoodie', 'aigateway', '#00a36c'],
	'p-cap': ['cap', 'turnstile', '#b52831'],
	'p-flask': ['flask', 'queues', '#d60cc5'],
	'p-sticker': ['stickers', 'd1', '#d60cc5'],
	'p-socks': ['socks', 'cache', '#f6821f'],
	'p-notebook': ['notebook', 'workers', '#0a95ff'],
	'p-bottle': ['bottle', 'r2', '#d60cc5'],
	'p-lanyard': ['lanyard', 'access', '#0d9488'],
	'p-poster': ['poster', 'magictransit', '#b52831'],
	'p-keychain': ['keychain', 'kv', '#d60cc5'],
};

const symbolCache = new Map<string, { viewBox: string; inner: string } | null>();
function iconSymbol(name: string): { viewBox: string; inner: string } | null {
	if (symbolCache.has(name)) {
		return symbolCache.get(name) || null;
	}
	const open = CF_SPRITE.indexOf(`<symbol id="cf-${name}"`);
	let out: { viewBox: string; inner: string } | null = null;
	if (open >= 0) {
		const tagEnd = CF_SPRITE.indexOf('>', open);
		const close = CF_SPRITE.indexOf('</symbol>', tagEnd);
		const vb = /viewBox="([^"]+)"/.exec(CF_SPRITE.slice(open, tagEnd));
		out = { viewBox: vb ? vb[1] : '0 0 24 24', inner: CF_SPRITE.slice(tagEnd + 1, close) };
	}
	symbolCache.set(name, out);
	return out;
}

/** Standalone SVG for one product — the exact bytes stored in R2 (deterministic). */
export function productSvg(id: string): string {
	const [kind, ic, hex] = MEDIA_SPEC[id] || ['stickers', 'workers', '#f6821f'];
	const a = ART[kind] || ART.stickers;
	const [cx, cy, s] = a.print;
	const sym = iconSymbol(ic);
	const mark = sym
		? `<svg x="${cx - s / 2}" y="${cy - s / 2}" width="${s}" height="${s}" viewBox="${sym.viewBox}" style="color:var(--c,${hex})">${sym.inner}</svg>`
		: '';
	return (
		`<svg xmlns="http://www.w3.org/2000/svg" class="item" viewBox="0 0 64 64" role="img" aria-label="${id}" data-src="r2">` +
		`<path d="${a.body}" fill="var(--art,#ffffff)" stroke="var(--art-line,#d8ccc6)" stroke-width="1.2" stroke-linejoin="round"/>` +
		(a.detail ? `<path d="${a.detail}" fill="none" stroke="var(--art-line,#d8ccc6)" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>` : '') +
		mark +
		`</svg>`
	);
}

/** Marker-wrapped code copy used in page templates. */
export const artMarked = (id: string): string => `<!--r2:${id}-->${productSvg(id).replace(' data-src="r2"', ' data-src="code"')}<!--/r2-->`;

const MARK_RE = /<!--r2:([a-z0-9-]+)-->[\s\S]*?<!--\/r2-->/g;

/** Swap every marked art block for the R2 object. One aggregated journey event per page. */
export async function resolveR2Art(html: string, bucket: R2Bucket | undefined, emit: Emitter, ray?: string): Promise<string> {
	const ids = [...new Set([...html.matchAll(MARK_RE)].map((m) => m[1]))];
	if (!ids.length || !bucket) {
		return html;
	}
	const t0 = Date.now();
	const got = new Map<string, string>();
	let bytes = 0;
	await Promise.all(
		ids.map(async (id) => {
			try {
				const obj = await bucket.get(mediaKey(id));
				if (obj) {
					const txt = await obj.text();
					bytes += txt.length;
					got.set(id, txt);
				}
			} catch {
				// fall back to the code copy for this object
			}
		}),
	);
	emit({
		hop: 'r2',
		name: got.size === ids.length ? 'r2.media.read' : 'r2.media.partial',
		detail: { bucket: 'cfplat-assets', objects: got.size, requested: ids.length, kb: Math.round(bytes / 102.4) / 10, ...(got.size < ids.length ? { fallback: ids.length - got.size } : {}) },
		ms: Date.now() - t0,
		ray,
	});
	return html.replace(MARK_RE, (whole, id: string) => got.get(id) || whole);
}

/** Catalog read-through cache: KV first, D1 on miss (then write back with a 60 s TTL). */
export async function cachedCatalog(
	env: { DB: D1Database; CACHE?: KVNamespace },
	emit: Emitter,
	ctx: ExecutionContext | null,
	ray?: string,
): Promise<ProductRow[]> {
	if (env.CACHE) {
		const t0 = Date.now();
		try {
			const hit = await env.CACHE.get<ProductRow[]>(CATALOG_KEY, 'json');
			if (hit && Array.isArray(hit)) {
				emit({ hop: 'kv', name: 'kv.catalog.hit', detail: { key: CATALOG_KEY, rows: hit.length }, ms: Date.now() - t0, ray });
				return hit;
			}
			emit({ hop: 'kv', name: 'kv.catalog.miss', detail: { key: CATALOG_KEY }, ms: Date.now() - t0, ray });
		} catch {
			emit({ hop: 'kv', name: 'kv.catalog.error', detail: { key: CATALOG_KEY, fallback: 'd1' }, ms: Date.now() - t0, ray });
		}
	}
	const t1 = Date.now();
	const rows = await listCatalog(env.DB);
	emit({ hop: 'd1', name: 'd1.catalog.read', detail: { rows: rows.length, reason: env.CACHE ? 'kv miss' : 'no cache' }, ms: Date.now() - t1, ray });
	if (env.CACHE) {
		const w = env.CACHE.put(CATALOG_KEY, JSON.stringify(rows), { expirationTtl: CATALOG_TTL_S })
			.then(() => emit({ hop: 'kv', name: 'kv.catalog.write', detail: { key: CATALOG_KEY, ttl_s: CATALOG_TTL_S }, ray }))
			.catch(() => {});
		if (ctx) {
			ctx.waitUntil(w);
		}
	}
	return rows;
}

/** Invalidate the catalog cache after a stock change. Never throws. */
export async function invalidateCatalog(env: { CACHE?: KVNamespace }, emit: Emitter | null, reason: string, ray?: string): Promise<void> {
	if (!env.CACHE) {
		return;
	}
	try {
		await env.CACHE.delete(CATALOG_KEY);
		emit?.({ hop: 'kv', name: 'kv.catalog.invalidated', detail: { key: CATALOG_KEY, reason }, ray });
	} catch {
		// cache invalidation failure only means up to 60 s of stale stock display
	}
}
