/**
 * Wave 1 — Browser Run: synthetic bank statement PDFs.
 *
 * The statement HTML is built here from D1 rows (every value escaped) and handed to Browser Run's pdf Quick Action as
 * inline `html`. The renderer never navigates anywhere: no `url` is passed (so it can never be pointed at an
 * Access-protected page), the document carries a `default-src 'none'` CSP, and every subresource type is rejected.
 * Caps keep usage inside the Workers Paid allowance (10 browser-hours/month): 5 per customer and PDF_DAILY_CAP
 * (default 30) account-wide per rolling 24 h. Attempts are reserved in D1 BEFORE the browser is called.
 */
import { e } from '../store/html';
import { maskedNumber, usd } from './rules';
import type { AccountRow, TxnRow } from './types';

/** The subset of the Browser Run binding used here (`env.BROWSER.quickAction`, compat date ≥ 2026-03-24). */
export interface BrowserRunBinding {
	quickAction(action: 'pdf', options: Record<string, unknown>): Promise<unknown>;
}

export const PDF_PER_CUSTOMER_PER_DAY = 5;
export const PDF_DEFAULT_DAILY_CAP = 30;
export const PDF_MAX_ROWS = 200;
const MAX_PDF_BYTES = 5 * 1024 * 1024;

export const pdfCap = (raw: string | undefined): number => Math.max(0, Math.min(200, Math.floor(Number(raw ?? PDF_DEFAULT_DAILY_CAP)) || 0));

export type PdfCapVerdict = { ok: true } | { ok: false; scope: 'customer' | 'account' };
export function pdfCapCheck(mine: number, all: number, cap: number): PdfCapVerdict {
	if (mine >= PDF_PER_CUSTOMER_PER_DAY) {
		return { ok: false, scope: 'customer' };
	}
	if (all >= cap) {
		return { ok: false, scope: 'account' };
	}
	return { ok: true };
}

/** Resource types the renderer may not load. `document` is omitted on purpose (the page itself is set inline). */
export const REJECT_TYPES = ['stylesheet', 'image', 'media', 'font', 'script', 'texttrack', 'xhr', 'fetch', 'prefetch', 'eventsource', 'websocket', 'manifest', 'signedexchange', 'ping', 'cspviolationreport', 'preflight'];

/** No network for the rendered document, enforced by the browser itself. */
export const STATEMENT_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";

export interface StatementInput {
	displayName: string;
	accounts: AccountRow[];
	txns: TxnRow[];
	generatedAt: string;
	scope: 'all' | string;
}

/** Self-contained statement document: inline CSS only, no scripts, no links, no external URLs. */
export function statementHtml(s: StatementInput): string {
	const accts = s.scope === 'all' ? s.accounts : s.accounts.filter((a) => a.id === s.scope);
	const ids = new Set(accts.map((a) => a.id));
	const rows = s.txns
		.filter((t) => ids.has(t.account_id))
		.sort((a, b) => (a.posted_at < b.posted_at ? 1 : a.posted_at > b.posted_at ? -1 : b.id - a.id))
		.slice(0, PDF_MAX_ROWS);
	const name = String(s.displayName || '').replace(/\s*\(synthetic\)\s*/i, '');
	const section = (a: AccountRow): string => {
		const mine = rows.filter((t) => t.account_id === a.id);
		const credits = mine.filter((t) => t.amount_cents > 0).reduce((n, t) => n + t.amount_cents, 0);
		const debits = mine.filter((t) => t.amount_cents < 0).reduce((n, t) => n + t.amount_cents, 0);
		return `<section><h2>${e(a.nickname)} <span class="mask">${e(maskedNumber(a.number_tail))}</span></h2>
<table class="sum"><tr><td>Ledger balance</td><td class="r">${e(usd(a.ledger_cents))}</td><td>Available</td><td class="r">${e(usd(a.available_cents))}</td></tr>
<tr><td>Credits in period</td><td class="r">${e(usd(credits))}</td><td>Debits in period</td><td class="r">${e(usd(debits))}</td></tr></table>
<table class="tx"><thead><tr><th>Posted</th><th>Description</th><th class="r">Amount</th></tr></thead><tbody>${
			mine.map((t) => `<tr><td class="mono">${e(t.posted_at.slice(0, 10))}</td><td>${e(t.description)}</td><td class="r${t.amount_cents > 0 ? ' in' : ''}">${e(usd(t.amount_cents))}</td></tr>`).join('') ||
			'<tr><td colspan="3" class="muted">No transactions.</td></tr>'
		}</tbody></table></section>`;
	};
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${STATEMENT_CSP}"><title>Statement (synthetic)</title><style>
body{font-family:Helvetica,Arial,sans-serif;color:#1d1f20;font-size:11px;margin:0}
.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #f6821f;padding-bottom:10px;margin-bottom:14px}
.brand{font-size:20px;font-weight:700}.brand small{display:block;font-size:10px;font-weight:400;color:#6b7280;margin-top:2px}
.meta{text-align:right;color:#4b5563;line-height:1.5}
.banner{background:#fff4e5;border:1px solid #f6821f;border-radius:4px;padding:6px 10px;margin-bottom:14px;font-weight:600;color:#9a4b00}
h2{font-size:13px;margin:18px 0 6px}.mask{color:#6b7280;font-weight:400}
table{width:100%;border-collapse:collapse}.sum td{padding:3px 6px;background:#f7f7f8}.tx th{text-align:left;border-bottom:1px solid #d1d5db;padding:5px 6px;font-size:10px;color:#4b5563;text-transform:uppercase}
.tx td{padding:4px 6px;border-bottom:1px solid #eef0f2}.r{text-align:right}.in{color:#047857}.mono{font-family:Menlo,Consolas,monospace}.muted{color:#6b7280}
.ft{margin-top:22px;color:#6b7280;font-size:9px;line-height:1.5}
</style></head><body>
<div class="hd"><div class="brand">Flagship Demo Bank<small>bank.md2labs.com · demo environment</small></div>
<div class="meta">Statement for <b>${e(name)}</b><br>Generated ${e(s.generatedAt.slice(0, 19).replace('T', ' '))} UTC<br>${accts.length} account${accts.length === 1 ? '' : 's'} · ${rows.length} transaction${rows.length === 1 ? '' : 's'}</div></div>
<div class="banner">SYNTHETIC DATA. This is a demo statement. It is not issued by a real financial institution and has no monetary value.</div>
${accts.map(section).join('')}
<div class="ft">Rendered from the bank's D1 ledger by a Cloudflare Worker and printed by Cloudflare Browser Run (pdf Quick Action, inline HTML, no network access). Account numbers are masked synthetic references.${rows.length >= PDF_MAX_ROWS ? ` Showing the latest ${PDF_MAX_ROWS} transactions.` : ''}</div>
</body></html>`;
}

/** Quick Action options: inline HTML only; subresources rejected; bounded time. */
export function pdfOptions(html: string): Record<string, unknown> {
	return {
		html,
		rejectResourceTypes: REJECT_TYPES,
		gotoOptions: { waitUntil: 'load', timeout: 15000 },
		actionTimeout: 20000,
		pdfOptions: {
			format: 'letter',
			printBackground: true,
			displayHeaderFooter: true,
			headerTemplate: '<div></div>',
			footerTemplate: '<div style="width:100%;font-size:8px;color:#6b7280;padding:0 36px;display:flex;justify-content:space-between"><span>Flagship Demo Bank · SYNTHETIC</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>',
			margin: { top: '36px', bottom: '48px', left: '36px', right: '36px' },
		},
	};
}

export interface PdfResult {
	bytes: Uint8Array<ArrayBuffer>;
	browserMs: number | null;
}

/** Calls the binding and normalises the result. Throws a short, value-free reason on failure. */
export async function renderPdf(browser: BrowserRunBinding, html: string): Promise<PdfResult> {
	const out = await browser.quickAction('pdf', pdfOptions(html));
	let bytes: Uint8Array<ArrayBuffer>;
	let browserMs: number | null = null;
	if (out instanceof Response) {
		if (!out.ok) {
			await out.body?.cancel().catch(() => undefined);
			throw new Error(`browser_run_http_${out.status}`);
		}
		const used = Number(out.headers.get('x-browser-ms-used'));
		browserMs = Number.isFinite(used) && used > 0 ? used : null;
		bytes = new Uint8Array(await out.arrayBuffer());
	} else if (out instanceof ArrayBuffer) {
		bytes = new Uint8Array(out);
	} else if (out instanceof Uint8Array) {
		bytes = new Uint8Array(out);
	} else if (out instanceof ReadableStream) {
		bytes = new Uint8Array(await new Response(out).arrayBuffer());
	} else {
		throw new Error('browser_run_unexpected_result');
	}
	if (bytes.byteLength > MAX_PDF_BYTES) {
		throw new Error('browser_run_too_large');
	}
	if (!isPdf(bytes)) {
		throw new Error('browser_run_not_pdf');
	}
	return { bytes, browserMs };
}

export const isPdf = (b: Uint8Array): boolean => b.byteLength > 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d;

/** Rough page count from the PDF's /Type /Page objects (display only). */
export function pdfPages(b: Uint8Array): number | null {
	const s = new TextDecoder('latin1').decode(b.subarray(0, Math.min(b.byteLength, 2 * 1024 * 1024)));
	const n = (s.match(/\/Type\s*\/Page(?!s)/g) || []).length;
	return n > 0 ? n : null;
}

export const pdfFilename = (scopeTail: string, iso: string): string => `statement-${scopeTail.replace(/[^0-9a-z]/gi, '').slice(0, 8) || 'all'}-${iso.slice(0, 10)}.pdf`;
