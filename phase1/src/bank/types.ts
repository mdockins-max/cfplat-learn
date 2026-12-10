/** cfplat-bank Worker environment (bindings in wrangler.cfplat-bank.jsonc). */
export interface LedgerState {
	configured: boolean;
	running: boolean;
	ready: boolean;
	stage: string;
	failedAt?: string;
	connections?: number;
	startedAt?: number;
	stopsBy?: number;
	detail: string;
	/** Redacted boot-log tail, only when the boot failed. */
	log?: string;
}

/** RPC surface of cfplat-ztc entrypoint LedgerApi (service binding; no public route). */
export interface LedgerRpc {
	ledgerStart(): Promise<LedgerState>;
	ledgerStatus(): Promise<LedgerState>;
	ledgerStop(): Promise<LedgerState>;
}

export interface SettleParams {
	transfer_id: string;
}

export interface BankEnv {
	DB: D1Database;
	AI: Ai;
	/** R2 cfplat-assets — synthetic check images under bank/checks/ */
	MEDIA?: R2Bucket;
	/** Cloudflare Images binding (transformations) */
	IMAGES?: ImagesBinding;
	JOURNEY?: DurableObjectNamespace;
	/** Workflow cfplat-bank-settlement */
	SETTLE: Workflow<SettleParams>;
	/** cfplat-ztc LedgerApi (core-ledger container lifecycle) */
	LEDGER?: LedgerRpc;
	/** Hyperdrive cfplat-ledger → Workers VPC → tunnel cfplat-ledger → Postgres (added once the owner creates it) */
	CORE?: Hyperdrive;
	TEAM_DOMAIN: string;
	ACCESS_AUD: string;
	SERVICE_NAME: string;
	TURNSTILE_SITEKEY?: string;
	CFPLAT_TURNSTILE_SECRET?: string;
	/** Account-wide daily cap on deposits (each = 2 Images transformations). Default 40. */
	DEPOSITS_DAILY_CAP?: string;
	/** Browser Run binding (Wave 1): statement PDFs via quickAction('pdf') with inline HTML only. */
	BROWSER?: import('./pdf').BrowserRunBinding;
	/** Account-wide rolling-24 h cap on statement PDF attempts. Default 30. */
	PDF_DAILY_CAP?: string;
}

export interface BankCustomer {
	id: string;
	email: string;
	display_name: string;
}

export interface AccountRow {
	id: string;
	customer_id: string;
	kind: 'checking' | 'savings';
	nickname: string;
	number_tail: string;
	available_cents: number;
	ledger_cents: number;
	created_at: string;
}

export interface PayeeRow {
	id: string;
	customer_id: string;
	name: string;
	ref_tail: string;
	created_at: string;
}

export interface TransferRow {
	id: string;
	customer_id: string;
	kind: 'transfer' | 'deposit';
	from_account: string | null;
	to_account: string | null;
	payee_id: string | null;
	amount_cents: number;
	memo: string;
	status: 'pending' | 'review' | 'approved' | 'settled' | 'declined';
	decision: 'allow' | 'review';
	risk_score: number;
	risk_reasons: string;
	decline_reason: string | null;
	core_status: string;
	ray: string | null;
	created_at: string;
	updated_at: string;
}

export interface TxnRow {
	id: number;
	account_id: string;
	transfer_id: string | null;
	amount_cents: number;
	description: string;
	posted_at: string;
}
