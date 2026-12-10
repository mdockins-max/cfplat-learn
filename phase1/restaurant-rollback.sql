-- Rollback for restaurant-schema.sql: drops ONLY the rest_* tables (synthetic data). Nothing else in cfplat-core is touched.
DROP INDEX IF EXISTS rest_order_events_order;
DROP TABLE IF EXISTS rest_order_events;
DROP TABLE IF EXISTS rest_order_items;
DROP INDEX IF EXISTS rest_orders_created;
DROP INDEX IF EXISTS rest_orders_guest;
DROP TABLE IF EXISTS rest_orders;
DROP TABLE IF EXISTS rest_cart_items;
DROP TABLE IF EXISTS rest_guests;
DROP TABLE IF EXISTS rest_menu;
