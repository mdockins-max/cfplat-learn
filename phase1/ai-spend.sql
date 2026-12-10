-- Phase 3.5 — AI Gateway assistant spend + call metadata (additive; synthetic data only)
-- Rollback: DROP TABLE ai_calls; (extra assistant_messages columns are ignored by older code)
CREATE TABLE IF NOT EXISTS ai_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  persona TEXT NOT NULL,
  requested_model TEXT NOT NULL DEFAULT 'auto',
  provider TEXT,
  model TEXT,
  step INTEGER,
  cached INTEGER NOT NULL DEFAULT 0,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  cost_source TEXT NOT NULL DEFAULT 'estimate',
  log_id TEXT,
  latency_ms INTEGER,
  status TEXT NOT NULL DEFAULT 'ok',
  ray TEXT,
  cleared INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_calls_cust ON ai_calls(customer_id, persona, cleared);
CREATE INDEX IF NOT EXISTS idx_ai_calls_created ON ai_calls(created_at);
ALTER TABLE assistant_messages ADD COLUMN persona TEXT NOT NULL DEFAULT 'alex';
ALTER TABLE assistant_messages ADD COLUMN call_id INTEGER;
