-- Synthetic catalog seed — fictional "EdgeWorks" demo brand; no real products/PII
INSERT OR IGNORE INTO products (id, sku, name, description, category, price_cents, accent) VALUES
('p-hoodie','EW-HOOD-01','Edge Runner Hoodie','Brushed fleece hoodie with reflective edge piping. Runs warm at every hop.','apparel',6500,'#f6821f'),
('p-tee','EW-TEE-01','Cache Hit Tee','100% cotton. Guaranteed instant recall.','apparel',2400,'#fbad41'),
('p-cap','EW-CAP-01','Anycast Cap','One size. Routes to the nearest head.','apparel',1900,'#f6821f'),
('p-mug','EW-MUG-01','Zero Latency Mug','Ceramic, 12oz. Coffee arrives before you ask.','kitchen',1600,'#f6821f'),
('p-flask','EW-FLSK-01','Origin Shield Flask','Insulated stainless steel. Keeps origins warm.','kitchen',2900,'#405d75'),
('p-sticker','EW-STK-01','Edge Pack Stickers','12 die-cut vinyl stickers. Weatherproof on the edge.','swag',600,'#fbad41'),
('p-socks','EW-SOCK-01','Rate Limit Socks','Pair of socks. 429 requests per hour max.','apparel',1400,'#405d75'),
('p-notebook','EW-NOTE-01','Workers Notebook','Dotted pages, 192 sheets. Infinite scale.','office',2200,'#f6821f'),
('p-bottle','EW-BTTL-01','TTL Water Bottle','1L vacuum bottle. Refreshes every 30 minutes.','kitchen',2700,'#405d75'),
('p-lanyard','EW-LNYD-01','Access Pass Lanyard','Woven lanyard with clip. Deny-by-default look.','office',900,'#f6821f'),
('p-poster','EW-PSTR-01','Global Network Poster','36x24 map of the edge. Pin your POPs.','office',3400,'#fbad41'),
('p-keychain','EW-KEY-01','DoS Shield Keychain','Aluminum keychain. Absorbs bad days.','swag',1100,'#405d75');
INSERT OR IGNORE INTO inventory (product_id, stock, reserved) VALUES
('p-hoodie',42,0),('p-tee',120,0),('p-cap',75,0),('p-mug',88,0),('p-flask',31,0),
('p-sticker',500,0),('p-socks',64,0),('p-notebook',45,0),('p-bottle',52,0),
('p-lanyard',210,0),('p-poster',18,0),('p-keychain',97,0);
