-- cfplat-studio (Phase 5): AI Developer Studio. New studio_* tables in D1 cfplat-core only.
-- Rollback: studio-rollback.sql.

-- One row per model call (guard, embedding, generation). actor = first 16 hex of SHA-256(Access e-mail), never the e-mail.
CREATE TABLE IF NOT EXISTS studio_runs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	actor TEXT NOT NULL,
	mode TEXT NOT NULL CHECK (mode IN ('playground', 'compare', 'rag', 'agent', 'guard', 'embed', 'index')),
	model TEXT NOT NULL,
	status TEXT NOT NULL CHECK (status IN ('ok', 'blocked', 'error')),
	reason TEXT,
	tokens_in INTEGER NOT NULL DEFAULT 0,
	tokens_out INTEGER NOT NULL DEFAULT 0,
	neurons REAL NOT NULL DEFAULT 0,
	latency_ms INTEGER,
	log_id TEXT,
	cached INTEGER NOT NULL DEFAULT 0,
	ray TEXT
);
CREATE INDEX IF NOT EXISTS studio_runs_created ON studio_runs (created_at);
CREATE INDEX IF NOT EXISTS studio_runs_actor ON studio_runs (actor, created_at);

-- Knowledge-base chunks (text lives here; Vectorize holds only the vectors + {doc, ord}).
CREATE TABLE IF NOT EXISTS studio_chunks (
	id TEXT PRIMARY KEY,
	doc TEXT NOT NULL,
	title TEXT NOT NULL,
	heading TEXT NOT NULL,
	ord INTEGER NOT NULL,
	text TEXT NOT NULL,
	indexed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS studio_index_runs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	docs INTEGER NOT NULL,
	chunks INTEGER NOT NULL,
	status TEXT NOT NULL
);
-- Wave 1 (Artifacts) migration for cfplat-core: additive only. Rollback: studio-artifacts-rollback.sql.
-- The agent's last answers, kept server-side so "Save to Artifacts" commits what the model produced, not what a browser sends.
CREATE TABLE IF NOT EXISTS studio_agent_outputs (
	id TEXT PRIMARY KEY,
	actor TEXT NOT NULL,
	task TEXT NOT NULL,
	answer TEXT NOT NULL,
	model TEXT NOT NULL,
	tools TEXT NOT NULL,
	created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_agent_outputs_actor ON studio_agent_outputs (actor, created_at);
-- One row per commit pushed to Artifacts repo cfplat-studio/cfplat-studio-outputs (index for the history page).
CREATE TABLE IF NOT EXISTS studio_artifact_commits (
	sha TEXT PRIMARY KEY,
	path TEXT NOT NULL,
	title TEXT NOT NULL,
	version INTEGER NOT NULL,
	actor TEXT NOT NULL,
	output_id TEXT NOT NULL,
	bytes INTEGER NOT NULL,
	ms INTEGER,
	created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_artifact_commits_path ON studio_artifact_commits (path, version);
CREATE INDEX IF NOT EXISTS studio_artifact_commits_created ON studio_artifact_commits (created_at);
-- Every save attempt (caps count attempts, including failures).
CREATE TABLE IF NOT EXISTS studio_artifact_attempts (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	actor TEXT NOT NULL,
	ts INTEGER NOT NULL,
	status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS studio_artifact_attempts_ts ON studio_artifact_attempts (ts);

-- ---- Wave 2 (Sandboxes + AI Search): same statements as studio-wave2-schema.sql ----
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
