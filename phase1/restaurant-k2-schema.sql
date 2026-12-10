-- Build-out 7: K2 subscriber read models for cfplat-restaurant. NEW table only; nothing existing is altered.
-- One row per (subscriber, order, event type): idempotent under K2's at-least-once delivery. Pruned after 24 h.
-- No PII: order number, event type, total and timestamps only. Rollback: restaurant-k2-rollback.sql
CREATE TABLE IF NOT EXISTS rest_stream_reads (
	subscriber TEXT NOT NULL CHECK (subscriber IN ('kitchen-display', 'loyalty', 'analytics')),
	event_type TEXT NOT NULL CHECK (event_type IN ('order.placed', 'order.paid', 'order.preparing', 'order.ready', 'order.delivered')),
	order_no TEXT NOT NULL,
	total_cents INTEGER NOT NULL DEFAULT 0,
	produced_ms INTEGER NOT NULL,
	consumed_ms INTEGER NOT NULL,
	PRIMARY KEY (subscriber, order_no, event_type)
);
CREATE INDEX IF NOT EXISTS rest_stream_reads_consumed ON rest_stream_reads (consumed_ms);
