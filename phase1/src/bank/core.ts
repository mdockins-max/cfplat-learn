/**
 * Core ledger over Hyperdrive (build-out 2).
 *
 * Worker → Hyperdrive (pooling + query cache) → Workers VPC service → Tunnel cfplat-ledger → cloudflared in the
 * cfplat-ztc container → Postgres on 127.0.0.1. The database has no public address; Hyperdrive is the only way in.
 *
 * The core is EPHEMERAL in this demo (a fresh container is a fresh, empty database), so the Bank's system of record
 * stays in D1 and the core is rebuilt from it idempotently: INSERT … ON CONFLICT DO NOTHING keyed by posting_ref.
 * The app role can only SELECT and INSERT, so the Worker cannot rewrite or delete core history.
 *
 * Caching (Hyperdrive docs, "Query caching"): plain SELECTs may be served from Hyperdrive's cache (default max_age
 * 60 s); writes never invalidate it. The reconciliation query deliberately calls now(), a STABLE function, which
 * Hyperdrive never caches, so the balance check is always a live read. The Worker cannot see whether a given
 * SELECT was a cache hit, so the UI only says "may be cached".
 */
import { Client } from 'pg';
import type { AccountRow, TxnRow } from './types';
import { sha256Hex } from './audit';

export const CORE_TIMEOUT_MS = 8000;

export interface CoreBinding {
	connectionString: string;
}

/** Postings are keyed by the D1 txn id, so a replay or a re-sync can never post twice. */
export const postingRef = (t: Pick<TxnRow, 'id'>): string => `txn-${t.id}`;

export function postingRows(txns: TxnRow[]): Array<[string, string, number, string, string]> {
	return txns.filter((t) => Number.isSafeInteger(t.amount_cents) && t.amount_cents !== 0).map((t) => [postingRef(t), t.account_id, t.amount_cents, t.description.slice(0, 120), t.posted_at]);
}

/** Builds one multi-row parameterised INSERT (never string-concatenated values). */
export function multiInsert(table: string, cols: string[], rows: unknown[][], conflict: string): { text: string; values: unknown[] } {
	const values: unknown[] = [];
	const tuples = rows.map((r) => `(${r.map((v) => {
		values.push(v);
		return `$${values.length}`;
	}).join(',')})`);
	return { text: `INSERT INTO ${table} (${cols.join(', ')}) VALUES ${tuples.join(', ')} ${conflict}`, values };
}

async function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([p, new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Error(`${what}_timeout`)), ms)))]);
	} finally {
		if (timer) {
			clearTimeout(timer);
		}
	}
}

export async function withCore<T>(core: CoreBinding, ctx: ExecutionContext | null, fn: (c: Client) => Promise<T>): Promise<T> {
	const client = new Client({ connectionString: core.connectionString });
	try {
		await withTimeout(client.connect(), CORE_TIMEOUT_MS, 'core_connect');
		return await withTimeout(fn(client), CORE_TIMEOUT_MS, 'core_query');
	} finally {
		const end = client.end().catch(() => {});
		if (ctx) {
			ctx.waitUntil(end);
		}
	}
}

export interface SyncResult {
	accounts: number;
	postingsSent: number;
	postingsInserted: number;
	ms: number;
}

/** Idempotent rebuild of one customer's accounts and postings in the core. */
export async function syncCustomer(c: Client, customerId: string, accts: AccountRow[], txns: TxnRow[]): Promise<SyncResult> {
	const t0 = Date.now();
	const owner = `own-${(await sha256Hex(customerId)).slice(0, 20)}`;
	if (accts.length) {
		const a = multiInsert('core_accounts', ['acct_ref', 'owner_ref', 'product', 'opened_at'], accts.map((x) => [x.id, owner, x.kind, x.created_at]), 'ON CONFLICT (acct_ref) DO NOTHING');
		await c.query(a.text, a.values);
	}
	let inserted = 0;
	const rows = postingRows(txns);
	for (let i = 0; i < rows.length; i += 100) {
		const q = multiInsert('core_postings', ['posting_ref', 'acct_ref', 'amount_cents', 'memo', 'value_date'], rows.slice(i, i + 100), 'ON CONFLICT (posting_ref) DO NOTHING');
		const r = await c.query(q.text, q.values);
		inserted += r.rowCount || 0;
	}
	return { accounts: accts.length, postingsSent: rows.length, postingsInserted: inserted, ms: Date.now() - t0 };
}

export interface CoreStatement {
	rows: Array<{ posting_ref: string; acct_ref: string; amount_cents: number; memo: string; value_date: string }>;
	/** Live (uncacheable) per-account balances from the core. */
	balances: Record<string, number>;
	meta: Record<string, string>;
	readMs: number;
	reconcileMs: number;
	checkedAt: string;
}

export async function readStatement(c: Client, accountIds: string[]): Promise<CoreStatement> {
	const t0 = Date.now();
	// Cacheable: no STABLE/VOLATILE functions, so Hyperdrive may answer this from its query cache (max_age 60 s).
	const list = await c.query(
		'SELECT posting_ref, acct_ref, amount_cents::bigint AS amount_cents, memo, value_date FROM core_postings WHERE acct_ref = ANY($1::text[]) ORDER BY value_date DESC, id DESC LIMIT 60',
		[accountIds],
	);
	const meta = await c.query('SELECT k, v FROM core_meta');
	const readMs = Date.now() - t0;
	const t1 = Date.now();
	// Uncacheable on purpose: now() is STABLE, so this reconciliation read always reaches Postgres.
	const bal = await c.query(
		'SELECT acct_ref, COALESCE(SUM(amount_cents), 0)::bigint AS balance, now()::text AS checked_at FROM core_postings WHERE acct_ref = ANY($1::text[]) GROUP BY acct_ref',
		[accountIds],
	);
	const balances: Record<string, number> = {};
	let checkedAt = new Date().toISOString();
	for (const r of bal.rows as Array<{ acct_ref: string; balance: string; checked_at: string }>) {
		balances[r.acct_ref] = Number(r.balance);
		checkedAt = r.checked_at;
	}
	return {
		rows: (list.rows as Array<Record<string, unknown>>).map((r) => ({
			posting_ref: String(r.posting_ref), acct_ref: String(r.acct_ref), amount_cents: Number(r.amount_cents), memo: String(r.memo),
			value_date: r.value_date instanceof Date ? r.value_date.toISOString() : String(r.value_date),
		})),
		balances,
		meta: Object.fromEntries((meta.rows as Array<{ k: string; v: string }>).map((r) => [r.k, r.v])),
		readMs,
		reconcileMs: Date.now() - t1,
		checkedAt,
	};
}

export interface Reconciliation {
	account: string;
	d1LedgerCents: number;
	coreCents: number | null;
	ok: boolean;
}

/** D1 ledger balance vs the live core sum, per account. */
export function reconcile(accts: AccountRow[], core: Record<string, number>): Reconciliation[] {
	return accts.map((a) => {
		const coreCents = Object.prototype.hasOwnProperty.call(core, a.id) ? core[a.id] : null;
		return { account: a.id, d1LedgerCents: a.ledger_cents, coreCents, ok: coreCents === a.ledger_cents };
	});
}

/** Error text safe to show/log: never the connection string or a password. */
export function safeCoreError(e: unknown): string {
	const s = String((e as Error)?.message || e);
	if (/timeout/.test(s)) {
		return s.match(/core_(connect|query)_timeout/)?.[0] || 'timeout';
	}
	return s.replace(/postgres(ql)?:\/\/\S+/gi, '<redacted-url>').replace(/password[^,;\s]*/gi, 'password=<redacted>').slice(0, 160);
}
