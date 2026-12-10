-- cfplat-restaurant (build-out 4): mobile food ordering, synthetic data only.
-- Applied to D1 cfplat-core. New rest_* tables only; no existing table is touched.
-- Rollback: restaurant-rollback.sql (drops the rest_* tables only).

CREATE TABLE IF NOT EXISTS rest_menu (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	description TEXT NOT NULL,
	cat TEXT NOT NULL,
	price_cents INTEGER NOT NULL CHECK (price_cents > 0),
	art TEXT NOT NULL,
	active INTEGER NOT NULL DEFAULT 1,
	sort INTEGER NOT NULL DEFAULT 0
);

-- Guest sessions: only the SHA-256 of the cookie token is stored.
CREATE TABLE IF NOT EXISTS rest_guests (
	id TEXT PRIMARY KEY,
	token_hash TEXT NOT NULL UNIQUE,
	display_name TEXT NOT NULL,
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rest_cart_items (
	guest_id TEXT NOT NULL,
	item_id TEXT NOT NULL,
	qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 10),
	PRIMARY KEY (guest_id, item_id)
);

-- status: placed → paid → preparing → ready_for_pickup → delivered (or cancelled)
CREATE TABLE IF NOT EXISTS rest_orders (
	id TEXT PRIMARY KEY,
	order_no TEXT NOT NULL UNIQUE,
	guest_id TEXT NOT NULL,
	pickup_name TEXT NOT NULL,
	payment_method TEXT NOT NULL CHECK (payment_method IN ('demo-card', 'demo-wallet')),
	subtotal_cents INTEGER NOT NULL,
	tax_cents INTEGER NOT NULL,
	fee_cents INTEGER NOT NULL,
	total_cents INTEGER NOT NULL,
	status TEXT NOT NULL CHECK (status IN ('placed', 'paid', 'preparing', 'ready_for_pickup', 'delivered', 'cancelled')),
	created_at TEXT NOT NULL DEFAULT (datetime('now')),
	paid_at TEXT,
	preparing_at TEXT,
	ready_at TEXT,
	delivered_at TEXT,
	updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS rest_orders_guest ON rest_orders (guest_id, created_at);
CREATE INDEX IF NOT EXISTS rest_orders_created ON rest_orders (created_at);

CREATE TABLE IF NOT EXISTS rest_order_items (
	order_id TEXT NOT NULL,
	item_id TEXT NOT NULL,
	name TEXT NOT NULL,
	qty INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 10),
	price_cents INTEGER NOT NULL,
	PRIMARY KEY (order_id, item_id)
);

CREATE TABLE IF NOT EXISTS rest_order_events (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id TEXT NOT NULL,
	ts TEXT NOT NULL DEFAULT (datetime('now')),
	status TEXT NOT NULL,
	note TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS rest_order_events_order ON rest_order_events (order_id, id);

INSERT OR IGNORE INTO rest_menu (id, name, description, cat, price_cents, art, sort) VALUES
	('m-burger', 'Edge Smash Burger', 'Double smashed patty, cheddar, pickles, house sauce.', 'mains', 1295, 'burger', 1),
	('m-pizza', 'Worker Margherita', 'Wood-fired, tomato, mozzarella, basil. Personal size.', 'mains', 1450, 'pizza', 2),
	('m-tacos', 'Tunnel Tacos (3)', 'Grilled chicken, salsa verde, pickled onion.', 'mains', 1175, 'taco', 3),
	('m-bowl', 'Durable Grain Bowl', 'Farro, roasted vegetables, tahini, soft egg.', 'mains', 1325, 'bowl', 4),
	('m-sushi', 'Queue Roll (8 pc)', 'Salmon, avocado, cucumber, sesame.', 'mains', 1550, 'sushi', 5),
	('m-salad', 'Zero Trust Caesar', 'Romaine, parmesan, croutons, lemon dressing.', 'sides', 925, 'salad', 6),
	('m-fries', 'Cache Fries', 'Crispy fries, sea salt, garlic aioli.', 'sides', 545, 'fries', 7),
	('m-cookie', 'R2 Cookie', 'Brown-butter chocolate chip, baked daily.', 'sweets', 375, 'cookie', 8),
	('m-lemonade', 'KV Lemonade', 'Fresh lemon, mint, lightly sweet.', 'drinks', 450, 'drink', 9),
	('m-coffee', 'Cold Brew', 'Slow-steeped, served over ice.', 'drinks', 495, 'coffee', 10);
