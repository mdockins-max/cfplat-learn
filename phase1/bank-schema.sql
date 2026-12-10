-- cfplat-bank schema (Phase 6) — additive, idempotent, bank_* tables only, inside D1 cfplat-core. All data synthetic.
-- Apply:    npx wrangler d1 execute cfplat-core --remote --file bank-schema.sql
-- Rollback: bank-rollback.sql (drops the bank_* tables only; store/portal tables are untouched)
CREATE TABLE IF NOT EXISTS bank_customers (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  display_name TEXT NOT NULL,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL
);
-- Session tokens are stored only as SHA-256 hashes; the raw token lives in the HttpOnly cookie.
CREATE TABLE IF NOT EXISTS bank_sessions (
  token_hash TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES bank_customers(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
-- One-time sign-in continuation codes (hash only), 90 s, single use.
CREATE TABLE IF NOT EXISTS bank_auth_codes (
  code_hash TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES bank_customers(id),
  used INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bank_accounts (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES bank_customers(id),
  kind TEXT NOT NULL CHECK (kind IN ('checking','savings')),
  nickname TEXT NOT NULL,
  number_tail TEXT NOT NULL,
  available_cents INTEGER NOT NULL CHECK (available_cents >= 0),
  ledger_cents INTEGER NOT NULL CHECK (ledger_cents >= 0),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bank_payees (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES bank_customers(id),
  name TEXT NOT NULL,
  ref_tail TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bank_transfers (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES bank_customers(id),
  kind TEXT NOT NULL CHECK (kind IN ('transfer','deposit')),
  from_account TEXT,
  to_account TEXT,
  payee_id TEXT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  memo TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending','review','approved','settled','declined')),
  decision TEXT NOT NULL DEFAULT 'allow',
  risk_score INTEGER NOT NULL DEFAULT 0,
  risk_reasons TEXT NOT NULL DEFAULT '[]',
  decline_reason TEXT,
  idem_key TEXT NOT NULL,
  settle_applied INTEGER NOT NULL DEFAULT 0,
  hold_released INTEGER NOT NULL DEFAULT 0,
  core_status TEXT NOT NULL DEFAULT 'pending',
  ray TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (customer_id, idem_key)
);
CREATE TABLE IF NOT EXISTS bank_txns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES bank_accounts(id),
  transfer_id TEXT,
  amount_cents INTEGER NOT NULL,
  description TEXT NOT NULL,
  posted_at TEXT NOT NULL,
  UNIQUE (transfer_id, account_id)
);
CREATE TABLE IF NOT EXISTS bank_reviews (
  transfer_id TEXT PRIMARY KEY REFERENCES bank_transfers(id),
  customer_id TEXT NOT NULL,
  reasons TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','approved','declined','expired')),
  reviewer TEXT,
  created_at TEXT NOT NULL,
  decided_at TEXT
);
CREATE TABLE IF NOT EXISTS bank_deposits (
  transfer_id TEXT PRIMARY KEY REFERENCES bank_transfers(id),
  customer_id TEXT NOT NULL,
  original_key TEXT NOT NULL,
  processed_key TEXT NOT NULL,
  thumb_key TEXT NOT NULL,
  in_format TEXT NOT NULL,
  in_width INTEGER,
  in_height INTEGER,
  in_bytes INTEGER,
  out_bytes INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bank_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  subject TEXT NOT NULL,
  detail TEXT NOT NULL,
  event_key TEXT UNIQUE NOT NULL,
  prev_hash TEXT,
  hash TEXT
);
CREATE TABLE IF NOT EXISTS bank_ai_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  who TEXT NOT NULL,
  ts INTEGER NOT NULL,
  model TEXT,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  log_id TEXT,
  latency_ms INTEGER,
  status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bank_accounts_customer ON bank_accounts(customer_id);
CREATE INDEX IF NOT EXISTS idx_bank_payees_customer ON bank_payees(customer_id);
CREATE INDEX IF NOT EXISTS idx_bank_transfers_customer ON bank_transfers(customer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_bank_transfers_status ON bank_transfers(status);
CREATE INDEX IF NOT EXISTS idx_bank_txns_account ON bank_txns(account_id, posted_at);
CREATE INDEX IF NOT EXISTS idx_bank_reviews_status ON bank_reviews(status);
CREATE INDEX IF NOT EXISTS idx_bank_audit_unsealed ON bank_audit(hash) WHERE hash IS NULL;
CREATE INDEX IF NOT EXISTS idx_bank_sessions_expiry ON bank_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_bank_ai_calls_who ON bank_ai_calls(who, ts);
-- Wave 1 (Browser Run): one row per statement-PDF attempt, reserved BEFORE the browser is called (caps count attempts).
CREATE TABLE IF NOT EXISTS bank_pdf_renders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  scope TEXT NOT NULL,
  status TEXT NOT NULL,
  ms INTEGER,
  browser_ms INTEGER,
  bytes INTEGER
);
CREATE INDEX IF NOT EXISTS idx_bank_pdf_renders_ts ON bank_pdf_renders(ts);
