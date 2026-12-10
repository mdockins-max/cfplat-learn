-- Rollback for studio-wave2-schema.sql (drops only the Wave 2 tables).
DROP TABLE IF EXISTS studio_sandbox_runs;
DROP TABLE IF EXISTS studio_aisearch_queries;
DROP TABLE IF EXISTS studio_aisearch_docs;
