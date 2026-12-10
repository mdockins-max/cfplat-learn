-- Rollback for studio-schema.sql: drops ONLY the studio_* tables. Nothing else in cfplat-core is touched.
DROP TABLE IF EXISTS studio_artifact_attempts;
DROP TABLE IF EXISTS studio_artifact_commits;
DROP TABLE IF EXISTS studio_agent_outputs;
DROP TABLE IF EXISTS studio_index_runs;
DROP TABLE IF EXISTS studio_chunks;
DROP INDEX IF EXISTS studio_runs_actor;
DROP INDEX IF EXISTS studio_runs_created;
DROP TABLE IF EXISTS studio_runs;
