-- Wave 2 (Sandboxes + AI Search) migration for cfplat-core: additive only. Rollback: studio-wave2-rollback.sql.
-- npx wrangler d1 execute cfplat-core --remote --file studio-wave2-schema.sql
-- One row per sandbox run (agent tool call or re-run). `code` is the model-written snippet (synthetic data only,
-- app-DLP screened before it is stored); kept so "run it in the other sandbox" re-runs what the model wrote, not
-- browser-supplied code. Rows older than 7 days are pruned on insert.
CREATE TABLE IF NOT EXISTS studio_sandbox_runs (
	id TEXT PRIMARY KEY,
	actor TEXT NOT NULL,
	env TEXT NOT NULL CHECK (env IN ('isolate', 'linux')),
	code TEXT NOT NULL,
	status TEXT NOT NULL,
	ms INTEGER,
	cold INTEGER,
	out_chars INTEGER,
	origin TEXT NOT NULL,
	created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_sandbox_runs_actor ON studio_sandbox_runs (actor, created_at);
CREATE INDEX IF NOT EXISTS studio_sandbox_runs_env ON studio_sandbox_runs (env, created_at);
-- AI Search: one row per managed-retrieval query (caps count attempts) ...
CREATE TABLE IF NOT EXISTS studio_aisearch_queries (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	actor TEXT NOT NULL,
	ts INTEGER NOT NULL,
	status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_aisearch_queries_ts ON studio_aisearch_queries (ts);
-- ... and the sync state of each handbook document uploaded to instance cfplat-studio-handbook (built-in storage).
CREATE TABLE IF NOT EXISTS studio_aisearch_docs (
	key TEXT PRIMARY KEY,
	sha TEXT NOT NULL,
	item_id TEXT,
	status TEXT NOT NULL,
	synced_at INTEGER NOT NULL
);
