/** Wave 1 — Browser Run statement PDFs: pure pieces (document builder, options, caps, result handling). */
import { describe, expect, it } from 'vitest';
import { PDF_PER_CUSTOMER_PER_DAY, REJECT_TYPES, isPdf, pdfCap, pdfCapCheck, pdfFilename, pdfOptions, pdfPages, renderPdf, statementHtml } from '../src/bank/pdf';
import type { AccountRow, TxnRow } from '../src/bank/types';

const acct = (id: string, nickname: string, tail: string, cents: number): AccountRow => ({
	id, customer_id: 'bc_1', kind: 'checking', nickname, number_tail: tail, available_cents: cents, ledger_cents: cents, created_at: '2026-11-01T00:00:00.000Z',
});
const txn = (id: number, account_id: string, amount_cents: number, description: string, posted_at: string): TxnRow => ({ id, account_id, transfer_id: null, amount_cents, description, posted_at });
const A = [acct('ac_aaaaaaaaaaaaaaaa', 'Everyday Checking', '1234', 250_000), acct('ac_bbbbbbbbbbbbbbbb', 'Rainy-day Savings', '5678', 1_000_000)];
const T = [
	txn(1, A[0].id, 300_000, 'Opening deposit (synthetic)', '2026-10-24T10:00:00.000Z'),
	txn(2, A[0].id, -4_218, '<img src=x onerror=alert(1)> & "quotes"', '2026-10-27T10:00:00.000Z'),
	txn(3, A[1].id, 1_250, 'Interest (simulated)', '2026-11-01T10:00:00.000Z'),
];
const fakePdf = (pages = 2) => new TextEncoder().encode('%PDF-1.7\n' + '1 0 obj << /Type /Pages /Count 2 >>\n' + '<< /Type /Page >>\n'.repeat(pages) + '%%EOF');

describe('statement document (inline HTML for Browser Run)', () => {
	const html = statementHtml({ displayName: 'Riley Chen (synthetic)', accounts: A, txns: T, generatedAt: '2026-11-02T21:00:00.000Z', scope: 'all' });
	it('is self-contained: CSP default-src none, no scripts, links, external URLs or src attributes', () => {
		expect(html).toContain(`http-equiv="Content-Security-Policy" content="default-src 'none'`);
		expect(html).not.toMatch(/<script|<link|<iframe|<object|<embed|@import|url\(/i);
		expect(html).not.toMatch(/https?:\/\//i);
		expect(html).not.toMatch(/<[a-z][^>]*\ssrc=/i);
	});
	it('escapes every value (a hostile description cannot inject markup)', () => {
		expect(html).not.toContain('<img');
		expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;quotes&quot;');
	});
	it('labels itself synthetic, masks account numbers, and drops the "(synthetic)" suffix from the greeting only', () => {
		expect(html).toContain('SYNTHETIC DATA');
		expect(html).toContain('SYN ••1234');
		expect(html).toContain('Statement for <b>Riley Chen</b>');
		expect(html).toContain('3 transactions');
	});
	it('scopes to one owned account when asked', () => {
		const one = statementHtml({ displayName: 'Riley', accounts: A, txns: T, generatedAt: '2026-11-02T21:00:00.000Z', scope: A[1].id });
		expect(one).toContain('Rainy-day Savings');
		expect(one).not.toContain('Everyday Checking');
		expect(one).toContain('1 account · 1 transaction');
	});
});

describe('Browser Run options and caps', () => {
	it('passes inline html only (never a url) and rejects every subresource type except the document itself', () => {
		const o = pdfOptions('<p>x</p>');
		expect(o.html).toBe('<p>x</p>');
		expect('url' in o).toBe(false);
		for (const t of ['script', 'xhr', 'fetch', 'websocket', 'image', 'stylesheet', 'font', 'prefetch']) {
			expect(REJECT_TYPES).toContain(t);
		}
		expect(REJECT_TYPES).not.toContain('document');
		expect(o).toMatchObject({ pdfOptions: { format: 'letter', displayHeaderFooter: true }, gotoOptions: { timeout: 15000 }, actionTimeout: 20000 });
	});
	it('caps per customer first, then account-wide; the account cap var is clamped', () => {
		expect(pdfCapCheck(0, 0, 30)).toEqual({ ok: true });
		expect(pdfCapCheck(PDF_PER_CUSTOMER_PER_DAY, 0, 30)).toEqual({ ok: false, scope: 'customer' });
		expect(pdfCapCheck(1, 30, 30)).toEqual({ ok: false, scope: 'account' });
		expect([pdfCap(undefined), pdfCap('12'), pdfCap('9999'), pdfCap('-4'), pdfCap('nope')]).toEqual([30, 12, 200, 0, 0]);
	});
	it('reads a Response result, its X-Browser-Ms-Used header and the page count; rejects non-PDF and HTTP errors', async () => {
		const ok = await renderPdf({ quickAction: async () => new Response(fakePdf(2), { headers: { 'x-browser-ms-used': '1834' } }) }, '<p>x</p>');
		expect(isPdf(ok.bytes)).toBe(true);
		expect(ok.browserMs).toBe(1834);
		expect(pdfPages(ok.bytes)).toBe(2);
		await expect(renderPdf({ quickAction: async () => new Response('<html>nope</html>') }, 'x')).rejects.toThrow('browser_run_not_pdf');
		await expect(renderPdf({ quickAction: async () => new Response('err', { status: 500 }) }, 'x')).rejects.toThrow('browser_run_http_500');
		await expect(renderPdf({ quickAction: async () => ({ weird: true }) }, 'x')).rejects.toThrow('browser_run_unexpected_result');
		const raw = await renderPdf({ quickAction: async () => fakePdf(1).buffer }, 'x');
		expect(raw.browserMs).toBeNull();
		const streamed = await renderPdf({ quickAction: async () => new Response(fakePdf(3)).body }, 'x');
		expect(pdfPages(streamed.bytes)).toBe(3);
	});
	it('builds a safe attachment filename', () => {
		expect(pdfFilename('1234', '2026-11-02T21:00:00.000Z')).toBe('statement-1234-2026-11-02.pdf');
		expect(pdfFilename('"; rm', '2026-11-02T21:00:00.000Z')).toBe('statement-rm-2026-11-02.pdf');
		expect(pdfFilename('', '2026-11-02')).toBe('statement-all-2026-11-02.pdf');
	});
});
