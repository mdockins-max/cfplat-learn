/** cfplat-bank D1 access. Every customer query is scoped by customer_id; admin queries are called only after the employee check. */
import { randomBytes } from 'node:crypto';
import { GENESIS, sealRows, sha256Hex, type AuditRow } from './audit';
import type { Plan } from './plans';
import type { AccountRow, BankCustomer, PayeeRow, TransferRow, TxnRow } from './types';

export const nowIso = (): string => new Date().toISOString();
export const randHex = (bytes: number): string => randomBytes(bytes).toString('hex');
export const newBankId = (prefix: string): string => `${prefix}_${randHex(8)}`;

/** Runs a plan as one D1 batch (transaction). Returns per-statement change counts. */
export async function runPlan(db: D1Database, plan: Plan): Promise<number[]> {
	const res = await db.batch(plan.stmts.map((s) => db.prepare(s.sql).bind(...s.params)));
	return res.map((r) => Number(r.meta?.changes || 0));
}

/* ---------------- identity (inner layer) ---------------- */
export const SESSION_COOKIE = 'cfplat_bank';
const SESSION_DAYS = 1;

export function bankSessionCookie(token: string): string {
	return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
export function clearBankCookie(): string {
	return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
export function readBankCookie(request: Request): string | null {
	const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)cfplat_bank=([0-9a-f]{64})(?:;|$)/);
	return m ? m[1] : null;
}

export async function findCustomerByEmail(db: D1Database, email: string) {
	return db
		.prepare('SELECT id, email, display_name, password_hash, salt, failed_logins, locked_until FROM bank_customers WHERE email = ?')
		.bind(email)
		.first<BankCustomer & { password_hash: string; salt: string; failed_logins: number; locked_until: string | null }>();
}

export async function recordLoginFailure(db: D1Database, id: string, maxFailed: number, lockMinutes: number): Promise<void> {
	await db
		.prepare(
			`UPDATE bank_customers SET failed_logins = failed_logins + 1,
			 locked_until = CASE WHEN failed_logins + 1 >= ? THEN strftime('%Y-%m-%dT%H:%M:%fZ','now','+' || ? || ' minutes') ELSE locked_until END
			 WHERE id = ?`,
		)
		.bind(maxFailed, lockMinutes, id)
		.run();
}

export async function clearLoginFailures(db: D1Database, id: string): Promise<void> {
	await db.prepare('UPDATE bank_customers SET failed_logins = 0, locked_until = NULL WHERE id = ?').bind(id).run();
}

export async function createSession(db: D1Database, customerId: string): Promise<string> {
	const token = randHex(32);
	await db
		.prepare(`INSERT INTO bank_sessions (token_hash, customer_id, expires_at, created_at) VALUES (?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+${SESSION_DAYS} days'),?)`)
		.bind(await sha256Hex(token), customerId, nowIso())
		.run();
	return token;
}

export async function customerForSession(db: D1Database, token: string | null): Promise<BankCustomer | null> {
	if (!token) {
		return null;
	}
	return db
		.prepare(
			`SELECT c.id, c.email, c.display_name FROM bank_sessions s JOIN bank_customers c ON c.id = s.customer_id
			 WHERE s.token_hash = ? AND s.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
		)
		.bind(await sha256Hex(token))
		.first<BankCustomer>();
}

export async function dropSession(db: D1Database, token: string): Promise<void> {
	await db.prepare('DELETE FROM bank_sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run();
}

/** A one-time code that survives a zone challenge intercepting the POST response; the session is minted on use. */
export async function authCodeFor(db: D1Database, customerId: string): Promise<string> {
	const code = randHex(24);
	await db
		.prepare(`INSERT INTO bank_auth_codes (code_hash, customer_id, expires_at) VALUES (?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now','+90 seconds'))`)
		.bind(await sha256Hex(code), customerId)
		.run();
	return `/auth/continue?code=${code}`;
}

export async function consumeAuthCode(db: D1Database, code: string): Promise<string | null> {
	await db.prepare(`DELETE FROM bank_auth_codes WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%fZ','now')`).run();
	if (!/^[0-9a-f]{48}$/.test(code)) {
		return null;
	}
	const h = await sha256Hex(code);
	const r = await db
		.prepare(`UPDATE bank_auth_codes SET used = 1 WHERE code_hash = ? AND used = 0 AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now') RETURNING customer_id`)
		.bind(h)
		.first<{ customer_id: string }>();
	return r ? r.customer_id : null;
}

/* ---------------- accounts, payees, history ---------------- */
export async function accounts(db: D1Database, customerId: string): Promise<AccountRow[]> {
	const r = await db.prepare('SELECT * FROM bank_accounts WHERE customer_id = ? ORDER BY kind ASC').bind(customerId).all<AccountRow>();
	return r.results || [];
}

export async function account(db: D1Database, customerId: string, id: string): Promise<AccountRow | null> {
	return db.prepare('SELECT * FROM bank_accounts WHERE id = ? AND customer_id = ?').bind(id, customerId).first<AccountRow>();
}

export async function payees(db: D1Database, customerId: string): Promise<PayeeRow[]> {
	const r = await db.prepare('SELECT * FROM bank_payees WHERE customer_id = ? ORDER BY name').bind(customerId).all<PayeeRow>();
	return r.results || [];
}

export async function payee(db: D1Database, customerId: string, id: string): Promise<PayeeRow | null> {
	return db.prepare('SELECT * FROM bank_payees WHERE id = ? AND customer_id = ?').bind(id, customerId).first<PayeeRow>();
}

export async function history(db: D1Database, customerId: string, accountId?: string, limit = 25): Promise<Array<TxnRow & { nickname: string }>> {
	const r = await db
		.prepare(
			`SELECT t.*, a.nickname FROM bank_txns t JOIN bank_accounts a ON a.id = t.account_id
			 WHERE a.customer_id = ? AND (? IS NULL OR a.id = ?) ORDER BY t.posted_at DESC, t.id DESC LIMIT ?`,
		)
		.bind(customerId, accountId || null, accountId || null, limit)
		.all<TxnRow & { nickname: string }>();
	return r.results || [];
}

/** Every txn for the customer (used to rebuild the ephemeral core ledger). Bounded. */
export async function allTxns(db: D1Database, customerId: string): Promise<TxnRow[]> {
	const r = await db
		.prepare('SELECT t.* FROM bank_txns t JOIN bank_accounts a ON a.id = t.account_id WHERE a.customer_id = ? ORDER BY t.id ASC LIMIT 1000')
		.bind(customerId)
		.all<TxnRow>();
	return r.results || [];
}

export async function transfers(db: D1Database, customerId: string, limit = 20): Promise<TransferRow[]> {
	const r = await db.prepare('SELECT * FROM bank_transfers WHERE customer_id = ? ORDER BY created_at DESC LIMIT ?').bind(customerId, limit).all<TransferRow>();
	return r.results || [];
}

export async function transfer(db: D1Database, customerId: string, id: string): Promise<TransferRow | null> {
	return db.prepare('SELECT * FROM bank_transfers WHERE id = ? AND customer_id = ?').bind(id, customerId).first<TransferRow>();
}

export async function transferByIdem(db: D1Database, customerId: string, idem: string): Promise<TransferRow | null> {
	return db.prepare('SELECT * FROM bank_transfers WHERE customer_id = ? AND idem_key = ?').bind(customerId, idem).first<TransferRow>();
}

/** Internal (Workflow / admin) read, not customer-scoped. */
export async function transferById(db: D1Database, id: string): Promise<TransferRow | null> {
	return db.prepare('SELECT * FROM bank_transfers WHERE id = ?').bind(id).first<TransferRow>();
}

/** sent24h = money leaving the customer (to payees) in 24 h; moves between own accounts are not outgoing. recent = all transfers. */
export async function outgoingStats(db: D1Database, customerId: string, windowMin: number): Promise<{ sent24h: number; recent: number }> {
	const r = await db
		.prepare(
			`SELECT
			  COALESCE(SUM(CASE WHEN kind = 'transfer' AND payee_id IS NOT NULL AND status IN ('pending','review','approved','settled') AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day') THEN amount_cents END), 0) AS sent24h,
			  COALESCE(SUM(CASE WHEN kind = 'transfer' AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-' || ? || ' minutes') THEN 1 END), 0) AS recent
			 FROM bank_transfers WHERE customer_id = ?`,
		)
		.bind(windowMin, customerId)
		.first<{ sent24h: number; recent: number }>();
	return { sent24h: Number(r?.sent24h || 0), recent: Number(r?.recent || 0) };
}

export async function depositCounts(db: D1Database, customerId: string): Promise<{ mine: number; all: number }> {
	const r = await db
		.prepare(
			`SELECT COALESCE(SUM(CASE WHEN customer_id = ? THEN 1 END),0) AS mine, COUNT(*) AS all_n
			 FROM bank_deposits WHERE created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')`,
		)
		.bind(customerId)
		.first<{ mine: number; all_n: number }>();
	return { mine: Number(r?.mine || 0), all: Number(r?.all_n || 0) };
}

export async function depositFor(db: D1Database, transferId: string) {
	return db.prepare('SELECT * FROM bank_deposits WHERE transfer_id = ?').bind(transferId).first<{
		transfer_id: string; customer_id: string; original_key: string; processed_key: string; thumb_key: string; in_format: string;
		in_width: number | null; in_height: number | null; in_bytes: number; out_bytes: number; created_at: string;
	}>();
}

/* ---------------- admin (employee-only call sites) ---------------- */
export async function openReviews(db: D1Database) {
	const r = await db
		.prepare(
			`SELECT r.transfer_id, r.reasons, r.created_at, t.amount_cents, t.kind, t.risk_score, t.memo, t.status, c.display_name
			 FROM bank_reviews r JOIN bank_transfers t ON t.id = r.transfer_id JOIN bank_customers c ON c.id = t.customer_id
			 WHERE r.status = 'open' ORDER BY r.created_at ASC LIMIT 50`,
		)
		.all<Record<string, unknown>>();
	return r.results || [];
}

export async function recentTransfersAll(db: D1Database, limit = 25) {
	const r = await db
		.prepare(
			`SELECT t.id, t.kind, t.amount_cents, t.status, t.risk_score, t.core_status, t.created_at, c.display_name
			 FROM bank_transfers t JOIN bank_customers c ON c.id = t.customer_id ORDER BY t.created_at DESC LIMIT ?`,
		)
		.bind(limit)
		.all<Record<string, unknown>>();
	return r.results || [];
}

export async function recentDepositsAll(db: D1Database, limit = 8) {
	const r = await db
		.prepare(
			`SELECT d.transfer_id, d.in_format, d.in_width, d.in_height, d.in_bytes, d.out_bytes, d.created_at, t.amount_cents, t.status
			 FROM bank_deposits d JOIN bank_transfers t ON t.id = d.transfer_id ORDER BY d.created_at DESC LIMIT ?`,
		)
		.bind(limit)
		.all<Record<string, unknown>>();
	return r.results || [];
}

export async function recentAudit(db: D1Database, limit = 30): Promise<AuditRow[]> {
	const r = await db.prepare('SELECT * FROM bank_audit ORDER BY id DESC LIMIT ?').bind(limit).all<AuditRow>();
	return r.results || [];
}

export async function bankStats(db: D1Database) {
	return db
		.prepare(
			`SELECT (SELECT COUNT(*) FROM bank_customers) AS customers, (SELECT COUNT(*) FROM bank_transfers) AS transfers,
			 (SELECT COUNT(*) FROM bank_reviews WHERE status = 'open') AS open_reviews, (SELECT COUNT(*) FROM bank_audit) AS audit_rows,
			 (SELECT COUNT(*) FROM bank_audit WHERE hash IS NULL) AS unsealed`,
		)
		.first<Record<string, number>>();
}

/* ---------------- audit chain sealing ---------------- */
/** Seals up to `max` unsealed rows onto the chain. Deterministic, so concurrent sealers agree. */
export async function sealAudit(db: D1Database, max = 200): Promise<number> {
	const last = await db.prepare('SELECT id, hash FROM bank_audit WHERE hash IS NOT NULL ORDER BY id DESC LIMIT 1').first<{ id: number; hash: string }>();
	const r = await db
		.prepare('SELECT * FROM bank_audit WHERE hash IS NULL AND id > ? ORDER BY id ASC LIMIT ?')
		.bind(last?.id || 0, max)
		.all<AuditRow>();
	const rows = r.results || [];
	if (!rows.length) {
		return 0;
	}
	const seals = await sealRows(last?.hash || GENESIS, rows);
	await db.batch(seals.map((s) => db.prepare('UPDATE bank_audit SET prev_hash = ?, hash = ? WHERE id = ? AND hash IS NULL').bind(s.prev_hash, s.hash, s.id)));
	return seals.length;
}

export async function auditForVerify(db: D1Database, limit = 5000): Promise<AuditRow[]> {
	const r = await db.prepare('SELECT * FROM bank_audit ORDER BY id ASC LIMIT ?').bind(limit).all<AuditRow>();
	return r.results || [];
}

/** Non-reversible key for an identity (raw emails are never stored with AI calls). */
export async function whoKey(prefix: string, s: string): Promise<string> {
	return `${prefix}:${(await sha256Hex(s.trim().toLowerCase())).slice(0, 32)}`;
}

export async function recentAiCalls(db: D1Database, who: string, seconds: number): Promise<number> {
	const r = await db.prepare('SELECT COUNT(*) AS n FROM bank_ai_calls WHERE who = ? AND ts > ?').bind(who, Date.now() - seconds * 1000).first<{ n: number }>();
	return Number(r?.n || 0);
}

export async function insertAiCall(db: D1Database, who: string, c: { model: string | null; tokensIn: number; tokensOut: number; logId: string | null; latencyMs: number; status: string }): Promise<void> {
	await db
		.prepare('INSERT INTO bank_ai_calls (who, ts, model, tokens_in, tokens_out, log_id, latency_ms, status) VALUES (?,?,?,?,?,?,?,?)')
		.bind(who, Date.now(), c.model, c.tokensIn, c.tokensOut, c.logId, c.latencyMs, c.status)
		.run();
}

/* ---------------- Browser Run statement PDFs (Wave 1) ---------------- */
export async function pdfCounts(db: D1Database, customerId: string): Promise<{ mine: number; all: number }> {
	const r = await db
		.prepare('SELECT COALESCE(SUM(CASE WHEN customer_id = ? THEN 1 END),0) AS mine, COUNT(*) AS all_n FROM bank_pdf_renders WHERE ts > ?')
		.bind(customerId, Date.now() - 86_400_000)
		.first<{ mine: number; all_n: number }>();
	return { mine: Number(r?.mine || 0), all: Number(r?.all_n || 0) };
}

/** Reserves one attempt (counted by the caps even if rendering fails). Returns the row id. */
export async function reservePdf(db: D1Database, customerId: string, scope: string): Promise<number> {
	const r = await db.prepare("INSERT INTO bank_pdf_renders (customer_id, ts, scope, status) VALUES (?,?,?,'pending') RETURNING id").bind(customerId, Date.now(), scope).first<{ id: number }>();
	return Number(r?.id || 0);
}

export async function finishPdf(db: D1Database, id: number, o: { status: string; ms: number; browserMs: number | null; bytes: number | null }): Promise<void> {
	await db.prepare('UPDATE bank_pdf_renders SET status = ?, ms = ?, browser_ms = ?, bytes = ? WHERE id = ?').bind(o.status, o.ms, o.browserMs, o.bytes, id).run();
}
