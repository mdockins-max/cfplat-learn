/**
 * cfplat-bank rules — pure and unit-tested. Every balance, transfer and deposit here is SIMULATED with synthetic data.
 *
 * Authorization is deterministic (ownership, limits, balance, velocity, sensitive-data guard) and runs server-side on
 * every request. Fraud screening is a small, explainable rules engine: it raises a score from named signals and sends
 * high scores to human review. It is a demo of the pattern, not a model, and it will miss things and flag good
 * transfers (false negatives and false positives are expected); the UI says so.
 */
import { validateSyntheticField } from '../store/pii';

export const LIMITS = {
	/** Largest single transfer, cents ($25,000.00). */
	maxTransferCents: 2_500_000,
	/** Outgoing (to payees) total per customer per rolling 24 h, cents ($10,000.00). Own-account moves don't count. */
	dailyOutCents: 1_000_000,
	/** Transfers allowed per rolling 10 minutes before the velocity block. */
	velocityMax: 5,
	velocityWindowMin: 10,
	/** Risk score at or above which a transfer waits for human review. */
	reviewScore: 50,
	/** Largest synthetic check deposit, cents ($5,000.00). */
	maxDepositCents: 500_000,
	depositsPerDay: 5,
	/** Fraud review waits this long for an employee decision, then auto-declines. */
	reviewTimeout: '30 minutes',
	/** Failed sign-ins before a temporary lock, and its length. */
	maxFailedLogins: 5,
	lockMinutes: 15,
} as const;

/** "1,234.56" / "12" / "0.5" → integer cents, or null. Never floats in the ledger. */
export function parseAmount(input: unknown): number | null {
	const s = String(input ?? '').trim().replace(/,/g, '');
	const m = s.match(/^(\d{1,7})(?:\.(\d{1,2}))?$/);
	if (!m) {
		return null;
	}
	const cents = Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0'));
	return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export const usd = (cents: number): string =>
	(cents < 0 ? '−' : '') + '$' + (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface AccountLike {
	id: string;
	customer_id: string;
	available_cents: number;
	kind?: string;
}
export interface PayeeLike {
	id: string;
	customer_id: string;
	created_at: string;
}

export type Destination = { kind: 'own'; account: AccountLike | null } | { kind: 'payee'; payee: PayeeLike | null };

export interface AuthzInput {
	customerId: string;
	from: AccountLike | null;
	to: Destination;
	amountCents: number | null;
	memo: string;
	/** Cents sent to payees in the last 24 h (pending + review + approved + settled). */
	sentLast24hCents: number;
	/** Transfers created in the last velocityWindowMin minutes. */
	recentCount: number;
}

export type AuthzCode =
	| 'bad_amount'
	| 'from_not_owned'
	| 'to_not_owned'
	| 'same_account'
	| 'over_max'
	| 'insufficient_funds'
	| 'daily_limit'
	| 'velocity'
	| 'memo_sensitive';

export type AuthzResult = { ok: true } | { ok: false; code: AuthzCode; message: string };

const deny = (code: AuthzCode, message: string): AuthzResult => ({ ok: false, code, message });

/** Server-side transfer authorization. Order matters: ownership is checked before anything that reveals balances. */
export function authorizeTransfer(i: AuthzInput): AuthzResult {
	if (!i.from || i.from.customer_id !== i.customerId) {
		return deny('from_not_owned', 'You can only move money out of your own accounts.');
	}
	if (i.to.kind === 'own') {
		if (!i.to.account || i.to.account.customer_id !== i.customerId) {
			return deny('to_not_owned', 'That destination is not one of your accounts.');
		}
		if (i.to.account.id === i.from.id) {
			return deny('same_account', 'Pick two different accounts.');
		}
	} else if (!i.to.payee || i.to.payee.customer_id !== i.customerId) {
		return deny('to_not_owned', 'That payee is not in your payee list.');
	}
	if (i.amountCents === null || !Number.isSafeInteger(i.amountCents) || i.amountCents <= 0) {
		return deny('bad_amount', 'Enter an amount such as 125.00.');
	}
	if (i.amountCents > LIMITS.maxTransferCents) {
		return deny('over_max', `The largest single transfer is ${usd(LIMITS.maxTransferCents)}.`);
	}
	if (i.amountCents > i.from.available_cents) {
		return deny('insufficient_funds', 'The available balance does not cover this transfer.');
	}
	if (i.sentLast24hCents + i.amountCents > LIMITS.dailyOutCents) {
		return deny('daily_limit', `This would pass the ${usd(LIMITS.dailyOutCents)} daily outgoing limit.`);
	}
	if (i.recentCount >= LIMITS.velocityMax) {
		return deny('velocity', `Too many transfers in ${LIMITS.velocityWindowMin} minutes. Wait a few minutes and try again.`);
	}
	const v = validateSyntheticField(i.memo);
	if (!v.ok) {
		return deny('memo_sensitive', `The memo looked like sensitive data (${v.reason}). Use synthetic text only.`);
	}
	return { ok: true };
}

export interface RiskInput {
	kind: 'transfer' | 'deposit';
	amountCents: number;
	/** Hours since the payee was added; null for transfers between your own accounts or deposits. */
	payeeAgeHours: number | null;
	recentCount: number;
	/** OBSERVED from request.cf.botManagement.score when present (1 = bot, 99 = human). */
	botScore?: number;
	depositsToday?: number;
}

export interface RiskResult {
	score: number;
	reasons: string[];
	decision: 'allow' | 'review';
}

/** Explainable rules: each signal adds points; ≥ reviewScore goes to a human. */
export function assessRisk(i: RiskInput): RiskResult {
	const reasons: string[] = [];
	let score = 0;
	const add = (pts: number, why: string) => {
		score += pts;
		reasons.push(why);
	};
	if (i.kind === 'deposit') {
		if (i.amountCents >= 100_000) {
			add(50, 'large_deposit');
		}
		if ((i.depositsToday || 0) >= 3) {
			add(20, 'deposit_velocity');
		}
	} else {
		if (i.amountCents >= 250_000) {
			add(50, 'large_amount');
		} else if (i.amountCents >= 100_000) {
			add(20, 'elevated_amount');
		}
		if (i.payeeAgeHours !== null && i.payeeAgeHours < 24) {
			add(30, 'new_payee');
		}
		if (i.recentCount >= 3) {
			add(20, 'velocity');
		}
	}
	if (typeof i.botScore === 'number' && i.botScore > 0 && i.botScore < 30) {
		add(40, 'low_bot_score');
	}
	return { score: Math.min(score, 100), reasons, decision: score >= LIMITS.reviewScore ? 'review' : 'allow' };
}

export const REASON_LABEL: Record<string, string> = {
	large_amount: 'Large amount (≥ $2,500)',
	elevated_amount: 'Elevated amount (≥ $1,000)',
	new_payee: 'Payee added less than 24 h ago',
	velocity: 'Several transfers in a few minutes',
	low_bot_score: 'Bot Management score below 30',
	large_deposit: 'Large check deposit (≥ $1,000)',
	deposit_velocity: 'Several deposits today',
	review_expired: 'No reviewer decision in time',
	reviewer_declined: 'Declined by a fraud reviewer',
};

/* ---------------- transfer state machine (the only legal transitions) ---------------- */
export type TransferStatus = 'pending' | 'review' | 'approved' | 'settled' | 'declined';
export type TransferEvent = 'open_review' | 'approve' | 'decline' | 'settle';

export const TRANSITIONS: Record<TransferStatus, Partial<Record<TransferEvent, TransferStatus>>> = {
	pending: { open_review: 'review', settle: 'settled', decline: 'declined' },
	review: { approve: 'approved', decline: 'declined' },
	approved: { settle: 'settled' },
	settled: {},
	declined: {},
};

export function nextStatus(from: TransferStatus, ev: TransferEvent): TransferStatus | null {
	return TRANSITIONS[from]?.[ev] ?? null;
}

/** SQL list of the states an event may start from (used as the guard in every UPDATE). */
export const fromStates = (ev: TransferEvent): TransferStatus[] =>
	(Object.keys(TRANSITIONS) as TransferStatus[]).filter((s) => TRANSITIONS[s][ev] !== undefined);

export const isTerminal = (s: string): boolean => s === 'settled' || s === 'declined';

/** Synthetic-only display numbers: never resemble real routing or account numbers. */
export const maskedNumber = (tail: string): string => `SYN ••${tail}`;
