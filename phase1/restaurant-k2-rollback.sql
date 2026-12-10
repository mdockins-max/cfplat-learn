-- Rollback for restaurant-k2-schema.sql: drops ONLY the K2 read-model table.
DROP INDEX IF EXISTS rest_stream_reads_consumed;
DROP TABLE IF EXISTS rest_stream_reads;
