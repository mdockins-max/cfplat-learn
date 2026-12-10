-- Wave 1 (Browser Run) migration for cfplat-core: additive only.
-- npx wrangler d1 execute cfplat-core --remote --file bank-pdf-schema.sql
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
