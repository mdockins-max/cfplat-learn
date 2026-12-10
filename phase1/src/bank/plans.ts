/**
 * cfplat-bank write plans — every state change is a list of SQL statements run as ONE D1 batch (a transaction).
 * Pure: builders return { sql, params } so tests can prove the invariants without a database:
 *   1. Every plan writes exactly one audit row, in the same batch, keyed by a unique event_key.
 *   2. The audit row is only written if the change really happened (guarded on the new state).
 *   3. Money moves only behind a guard, so a replayed Workflow step can never move it twice.
 *   4. Status changes only follow TRANSITIONS (the guard lists the legal "from" states).
 * Balances cannot go negative: bank_accounts has CHECK (available_cents >= 0 AND ledger_cents >= 0), so an overdraft
 * race aborts the whole batch instead of committing a partial transfer.
 */
import { detailJson } from './audit';
import { fromStates, type RiskResult } from './rules';

export type Param = string | number | null;
export interface Stmt {
	sql: string;
	params: Param[];
}
export interface Plan {
	name: string;
	stmts: Stmt[];
}

const inList = (xs: string[]): string => xs.map((x) => `'${x.replace(/[^a-z_]/g, '')}'`).join(',');

interface AuditSpec {
	ts: string;
	actor: string;
	action: string;
	subject: string;
	detail: string;
	key: string;
	/** SQL condition that must be true for the audit row to be written (the change happened). */
	when: string;
	whenParams: Param[];
}

export const AUDIT_INSERT = 'INSERT OR IGNORE INTO bank_audit (ts, actor, action, subject, detail, event_key)';

function audit(a: AuditSpec): Stmt {
	return { sql: `${AUDIT_INSERT} SELECT ?,?,?,?,?,? WHERE ${a.when}`, params: [a.ts, a.actor, a.action, a.subject, a.detail, a.key, ...a.whenParams] };
}

const transferIs = (status: string): string => `EXISTS (SELECT 1 FROM bank_transfers WHERE id = ? AND status = '${status.replace(/[^a-z_]/g, '')}')`;

/* ---------------------------------------------------------------- customers */
export interface NewCustomer {
	id: string;
	email: string;
	passwordHash: string;
	salt: string;
	displayName: string;
}
export interface NewAccount {
	id: string;
	kind: 'checking' | 'savings';
	nickname: string;
	tail: string;
	openingCents: number;
}
export interface SeedTxn {
	accountId: string;
	amountCents: number;
	description: string;
	postedAt: string;
}

export function planRegister(c: NewCustomer, accounts: NewAccount[], seed: SeedTxn[], payees: Array<{ id: string; name: string; tail: string }>, ts: string): Plan {
	const stmts: Stmt[] = [
		{
			sql: 'INSERT INTO bank_customers (id, email, password_hash, salt, display_name, failed_logins, created_at) VALUES (?,?,?,?,?,0,?)',
			params: [c.id, c.email, c.passwordHash, c.salt, c.displayName, ts],
		},
	];
	for (const a of accounts) {
		stmts.push({
			sql: 'INSERT INTO bank_accounts (id, customer_id, kind, nickname, number_tail, available_cents, ledger_cents, created_at) VALUES (?,?,?,?,?,?,?,?)',
			params: [a.id, c.id, a.kind, a.nickname, a.tail, a.openingCents, a.openingCents, ts],
		});
	}
	for (const t of seed) {
		stmts.push({ sql: 'INSERT INTO bank_txns (account_id, transfer_id, amount_cents, description, posted_at) VALUES (?,NULL,?,?,?)', params: [t.accountId, t.amountCents, t.description, t.postedAt] });
	}
	for (const p of payees) {
		// Seeded payees are backdated so a first demo transfer is not flagged as "new payee".
		stmts.push({ sql: 'INSERT INTO bank_payees (id, customer_id, name, ref_tail, created_at) VALUES (?,?,?,?,?)', params: [p.id, c.id, p.name, p.tail, '2026-01-01T00:00:00.000Z'] });
	}
	stmts.push(
		audit({
			ts, actor: `cust:${c.id}`, action: 'customer.registered', subject: c.id,
			detail: detailJson({ accounts: accounts.length, openingCents: accounts.reduce((s, a) => s + a.openingCents, 0), synthetic: true }),
			key: `customer:${c.id}:registered`, when: 'EXISTS (SELECT 1 FROM bank_customers WHERE id = ?)', whenParams: [c.id],
		}),
	);
	return { name: 'register', stmts };
}

export function planAddPayee(customerId: string, p: { id: string; name: string; tail: string }, ts: string): Plan {
	return {
		name: 'add-payee',
		stmts: [
			{ sql: 'INSERT INTO bank_payees (id, customer_id, name, ref_tail, created_at) VALUES (?,?,?,?,?)', params: [p.id, customerId, p.name, p.tail, ts] },
			audit({
				ts, actor: `cust:${customerId}`, action: 'payee.added', subject: p.id, detail: detailJson({ tail: p.tail }),
				key: `payee:${p.id}:added`, when: 'EXISTS (SELECT 1 FROM bank_payees WHERE id = ? AND customer_id = ?)', whenParams: [p.id, customerId],
			}),
		],
	};
}

/* ---------------------------------------------------------------- transfers + deposits */
export interface NewTransfer {
	id: string;
	customerId: string;
	kind: 'transfer' | 'deposit';
	fromAccount: string | null;
	toAccount: string | null;
	payeeId: string | null;
	amountCents: number;
	memo: string;
	risk: RiskResult;
	idemKey: string;
	ray: string | null;
	ts: string;
}

/**
 * Creates the transfer and (for transfers) places a hold on the available balance, atomically.
 * The INSERT and the hold are both conditional on the customer owning the source (or, for deposits, the target)
 * account, so a forged account ID writes nothing even if the app check were skipped.
 */
export function planCreateTransfer(t: NewTransfer, deposit?: { originalKey: string; processedKey: string; thumbKey: string; format: string; width: number | null; height: number | null; inBytes: number; outBytes: number }): Plan {
	const ownedAcct = t.kind === 'transfer' ? t.fromAccount : t.toAccount;
	const stmts: Stmt[] = [
		{
			sql: `INSERT INTO bank_transfers (id, customer_id, kind, from_account, to_account, payee_id, amount_cents, memo, status, decision, risk_score, risk_reasons, idem_key, ray, created_at, updated_at)
SELECT ?,?,?,?,?,?,?,?,'pending',?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM bank_accounts WHERE id = ? AND customer_id = ?)`,
			params: [t.id, t.customerId, t.kind, t.fromAccount, t.toAccount, t.payeeId, t.amountCents, t.memo, t.risk.decision, t.risk.score, JSON.stringify(t.risk.reasons), t.idemKey, t.ray, t.ts, t.ts, ownedAcct, t.customerId],
		},
	];
	if (t.kind === 'transfer') {
		stmts.push({
			sql: 'UPDATE bank_accounts SET available_cents = available_cents - ? WHERE id = ? AND customer_id = ? AND EXISTS (SELECT 1 FROM bank_transfers WHERE id = ? AND status = \'pending\')',
			params: [t.amountCents, t.fromAccount, t.customerId, t.id],
		});
	}
	if (deposit) {
		stmts.push({
			sql: `INSERT INTO bank_deposits (transfer_id, customer_id, original_key, processed_key, thumb_key, in_format, in_width, in_height, in_bytes, out_bytes, created_at)
SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM bank_transfers WHERE id = ?)`,
			params: [t.id, t.customerId, deposit.originalKey, deposit.processedKey, deposit.thumbKey, deposit.format, deposit.width, deposit.height, deposit.inBytes, deposit.outBytes, t.ts, t.id],
		});
	}
	stmts.push(
		audit({
			ts: t.ts, actor: `cust:${t.customerId}`, action: `${t.kind}.created`, subject: t.id,
			detail: detailJson({ amountCents: t.amountCents, decision: t.risk.decision, score: t.risk.score, reasons: t.risk.reasons, hold: t.kind === 'transfer' }),
			key: `transfer:${t.id}:created`, when: 'EXISTS (SELECT 1 FROM bank_transfers WHERE id = ?)', whenParams: [t.id],
		}),
	);
	return { name: `create-${t.kind}`, stmts };
}

export function planOpenReview(id: string, customerId: string, reasons: string[], ts: string): Plan {
	return {
		name: 'open-review',
		stmts: [
			{ sql: `UPDATE bank_transfers SET status = 'review', updated_at = ? WHERE id = ? AND status IN (${inList(fromStates('open_review'))})`, params: [ts, id] },
			{
				sql: `INSERT OR IGNORE INTO bank_reviews (transfer_id, customer_id, reasons, status, created_at) SELECT ?,?,?,'open',? WHERE ${transferIs('review')}`,
				params: [id, customerId, JSON.stringify(reasons), ts, id],
			},
			audit({ ts, actor: 'system:fraud-screen', action: 'transfer.review_opened', subject: id, detail: detailJson({ reasons }), key: `transfer:${id}:review`, when: transferIs('review'), whenParams: [id] }),
		],
	};
}

/** Employee decision (admin console). Only an OPEN review can be decided, once. The Workflow then applies it. */
export function planReviewDecision(id: string, decision: 'approved' | 'declined', reviewer: string, ts: string): Plan {
	return {
		name: 'review-decision',
		stmts: [
			{ sql: "UPDATE bank_reviews SET status = ?, reviewer = ?, decided_at = ? WHERE transfer_id = ? AND status = 'open'", params: [decision, reviewer, ts, id] },
			audit({
				ts, actor: reviewer, action: `review.${decision}`, subject: id, detail: detailJson({ decision }), key: `review:${id}:decision`,
				when: 'EXISTS (SELECT 1 FROM bank_reviews WHERE transfer_id = ? AND status = ? AND reviewer = ?)', whenParams: [id, decision, reviewer],
			}),
		],
	};
}

export function planApprove(id: string, ts: string): Plan {
	return {
		name: 'approve',
		stmts: [
			{ sql: `UPDATE bank_transfers SET status = 'approved', updated_at = ? WHERE id = ? AND status IN (${inList(fromStates('approve'))})`, params: [ts, id] },
			audit({ ts, actor: 'system:settlement', action: 'transfer.approved', subject: id, detail: detailJson({ by: 'fraud review' }), key: `transfer:${id}:approved`, when: transferIs('approved'), whenParams: [id] }),
		],
	};
}

/** Declines and releases the hold exactly once (hold_released flag), whatever the reason. */
export function planDecline(id: string, reason: string, ts: string): Plan {
	const declinedUnreleased = "id = ? AND kind = 'transfer' AND status = 'declined' AND hold_released = 0";
	return {
		name: 'decline',
		stmts: [
			{ sql: `UPDATE bank_transfers SET status = 'declined', decline_reason = ?, updated_at = ? WHERE id = ? AND status IN (${inList(fromStates('decline'))})`, params: [reason, ts, id] },
			{ sql: "UPDATE bank_reviews SET status = 'expired', decided_at = ? WHERE transfer_id = ? AND status = 'open' AND ? = 'review_expired'", params: [ts, id, reason] },
			{
				sql: `UPDATE bank_accounts SET available_cents = available_cents + (SELECT amount_cents FROM bank_transfers WHERE ${declinedUnreleased})
WHERE id = (SELECT from_account FROM bank_transfers WHERE ${declinedUnreleased})`,
				params: [id, id],
			},
			{ sql: `UPDATE bank_transfers SET hold_released = 1 WHERE ${declinedUnreleased}`, params: [id] },
			audit({ ts, actor: 'system:settlement', action: 'transfer.declined', subject: id, detail: detailJson({ reason, holdReleased: true }), key: `transfer:${id}:declined`, when: transferIs('declined'), whenParams: [id] }),
		],
	};
}

export interface SettleInput {
	id: string;
	kind: 'transfer' | 'deposit';
	fromAccount: string | null;
	toAccount: string | null;
	amountCents: number;
	debitText: string;
	creditText: string;
}

/**
 * Posts the money. The first UPDATE moves the status; every balance and history write is guarded on
 * "settled AND settle_applied = 0", and the last statement flips settle_applied, so a replay is a no-op.
 */
export function planSettle(s: SettleInput, ts: string): Plan {
	const G = "EXISTS (SELECT 1 FROM bank_transfers WHERE id = ? AND status = 'settled' AND settle_applied = 0)";
	const stmts: Stmt[] = [{ sql: `UPDATE bank_transfers SET status = 'settled', updated_at = ? WHERE id = ? AND status IN (${inList(fromStates('settle'))})`, params: [ts, s.id] }];
	if (s.kind === 'transfer' && s.fromAccount) {
		stmts.push({ sql: `UPDATE bank_accounts SET ledger_cents = ledger_cents - ? WHERE id = ? AND ${G}`, params: [s.amountCents, s.fromAccount, s.id] });
		stmts.push({ sql: `INSERT INTO bank_txns (account_id, transfer_id, amount_cents, description, posted_at) SELECT ?,?,?,?,? WHERE ${G}`, params: [s.fromAccount, s.id, -s.amountCents, s.debitText, ts, s.id] });
	}
	if (s.toAccount) {
		stmts.push({ sql: `UPDATE bank_accounts SET available_cents = available_cents + ?, ledger_cents = ledger_cents + ? WHERE id = ? AND ${G}`, params: [s.amountCents, s.amountCents, s.toAccount, s.id] });
		stmts.push({ sql: `INSERT INTO bank_txns (account_id, transfer_id, amount_cents, description, posted_at) SELECT ?,?,?,?,? WHERE ${G}`, params: [s.toAccount, s.id, s.amountCents, s.creditText, ts, s.id] });
	}
	stmts.push({ sql: "UPDATE bank_transfers SET settle_applied = 1 WHERE id = ? AND status = 'settled' AND settle_applied = 0", params: [s.id] });
	stmts.push(audit({ ts, actor: 'system:settlement', action: `${s.kind}.settled`, subject: s.id, detail: detailJson({ amountCents: s.amountCents }), key: `transfer:${s.id}:settled`, when: transferIs('settled'), whenParams: [s.id] }));
	return { name: 'settle', stmts };
}

export function planCoreStatus(id: string, status: 'posted' | 'queued' | 'not_connected' | 'failed', detail: Record<string, string | number>, ts: string): Plan {
	return {
		name: 'core-status',
		stmts: [
			{ sql: 'UPDATE bank_transfers SET core_status = ? WHERE id = ?', params: [status, id] },
			audit({
				ts, actor: 'system:core-sync', action: `core.${status}`, subject: id, detail: detailJson(detail), key: `transfer:${id}:core:${status}`,
				when: 'EXISTS (SELECT 1 FROM bank_transfers WHERE id = ? AND core_status = ?)', whenParams: [id, status],
			}),
		],
	};
}

/** Statements that move money (touch balances) — used by tests to check each one is guarded. */
export const movesMoney = (s: Stmt): boolean => /UPDATE bank_accounts SET (available_cents|ledger_cents)/.test(s.sql);
