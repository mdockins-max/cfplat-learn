/**
 * Synthetic check deposit (build-out 3: Cloudflare Images binding).
 *
 * The browser draws a SYNTHETIC check on a canvas (clearly marked, fictional bank, no real numbers) and uploads the
 * PNG. The Worker:
 *   1. caps the upload (size, per-customer and account-wide daily limits, so Images usage stays inside the free
 *      5,000 unique transformations / month),
 *   2. asks Images for metadata (info) and rejects anything that is not a raster image of a sane size,
 *   3. produces a normalised archive copy (≤ 1200 px, greyscale, sharpened, WebP) and a 320 px thumbnail,
 *   4. stores original + both outputs in R2 under bank/checks/<transfer>/, then the deposit goes through the same
 *      fraud screen and settlement Workflow as a transfer.
 * Nothing is OCR'd or sent to a model; the amount is what the customer typed (shown next to the image for review).
 */

export const DEPOSIT_MAX_BYTES = 2 * 1024 * 1024;
export const ACCEPTED_FORMATS = ['image/png', 'image/jpeg', 'image/webp'];
export const MIN_SIDE = 400;
export const MAX_SIDE = 4000;

export interface DepositCheck {
	ok: boolean;
	reason?: 'too_large' | 'empty' | 'not_image' | 'bad_format' | 'bad_dimensions';
}

export function checkUploadSize(bytes: number): DepositCheck {
	if (!bytes) {
		return { ok: false, reason: 'empty' };
	}
	return bytes > DEPOSIT_MAX_BYTES ? { ok: false, reason: 'too_large' } : { ok: true };
}

export function checkInfo(info: { format: string; width?: number; height?: number } | null): DepositCheck {
	if (!info) {
		return { ok: false, reason: 'not_image' };
	}
	if (!ACCEPTED_FORMATS.includes(info.format)) {
		return { ok: false, reason: 'bad_format' };
	}
	const w = Number(info.width || 0);
	const h = Number(info.height || 0);
	if (w < MIN_SIDE || h < 200 || w > MAX_SIDE || h > MAX_SIDE) {
		return { ok: false, reason: 'bad_dimensions' };
	}
	return { ok: true };
}

export const checkKeys = (transferId: string): { original: string; processed: string; thumb: string } => ({
	original: `bank/checks/${transferId}/original.png`,
	processed: `bank/checks/${transferId}/archive.webp`,
	thumb: `bank/checks/${transferId}/thumb.webp`,
});

const streamOf = (buf: ArrayBuffer): ReadableStream<Uint8Array> => new Blob([buf]).stream() as ReadableStream<Uint8Array>;

export interface ProcessedCheck {
	format: string;
	width: number | null;
	height: number | null;
	inBytes: number;
	archive: ArrayBuffer;
	thumb: ArrayBuffer;
	ms: number;
}

/** Runs the two Images transformations. Throws a short code on rejection. */
export async function processCheck(images: ImagesBinding, buf: ArrayBuffer): Promise<ProcessedCheck> {
	const t0 = Date.now();
	let info: { format: string; width?: number; height?: number } | null = null;
	try {
		info = (await images.info(streamOf(buf))) as { format: string; width?: number; height?: number };
	} catch {
		info = null;
	}
	const v = checkInfo(info);
	if (!v.ok) {
		throw new Error(`deposit_${v.reason}`);
	}
	const archive = await (
		await images
			.input(streamOf(buf))
			.transform({ width: 1200, fit: 'scale-down' })
			.transform({ saturation: 0, contrast: 1.15, sharpen: 1 })
			.output({ format: 'image/webp', quality: 82 })
	)
		.response()
		.arrayBuffer();
	const thumb = await (await images.input(streamOf(buf)).transform({ width: 320, fit: 'scale-down' }).output({ format: 'image/webp', quality: 70 })).response().arrayBuffer();
	return { format: info!.format, width: info!.width ?? null, height: info!.height ?? null, inBytes: buf.byteLength, archive, thumb, ms: Date.now() - t0 };
}
