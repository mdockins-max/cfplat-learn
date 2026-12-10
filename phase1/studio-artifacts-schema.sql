-- Wave 1 (Artifacts) migration for cfplat-core: additive only. Rollback: studio-artifacts-rollback.sql.
-- npx wrangler d1 execute cfplat-core --remote --file studio-artifacts-schema.sql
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
