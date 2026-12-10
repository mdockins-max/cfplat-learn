/** cfplat-restaurant bindings (wrangler.cfplat-restaurant.jsonc). */
import type { K2Binding } from './k2';

export interface RestEnv {
	/** Workers AI (calls go through AI Gateway demo-lab-gateway, dynamic route AI_GW_Demo) — concierge only */
	AI?: unknown;
	/** K2 stream cfplat_restaurant_events (producer binding; consumption is HTTP-only) */
	ORDER_EVENTS?: K2Binding;
	/** Agents SDK: FoodConcierge Durable Object (SQLite), one instance per guest */
	CONCIERGE?: DurableObjectNamespace;
	/** K2 stream endpoint (https://<stream id>.k2.cloudflarestorage.com) */
	K2_ENDPOINT?: string;
	/** Optional secret (owner): API token with K2 Consume. Without it the readers show "awaiting token". */
	CFPLAT_K2_TOKEN?: string;
	DB: D1Database;
	/** KV cfplat-cache: menu read-through cache (key rest:menu:v1, 60 s TTL) */
	CACHE?: KVNamespace;
	/** R2 cfplat-assets: menu art under restaurant/menu/<id>.svg */
	MEDIA?: R2Bucket;
	/** Queue cfplat-restaurant-orders (producer; this Worker is also the consumer) */
	FOOD_ORDERS: Queue<unknown>;
	/** Workflow cfplat-restaurant-order */
	FOOD_FLOW: Workflow;
	JOURNEY?: DurableObjectNamespace;
	TEAM_DOMAIN: string;
	ACCESS_AUD: string;
	SERVICE_NAME: string;
	TURNSTILE_SITEKEY?: string;
	/** Optional secret set by the owner (wrangler secret put CFPLAT_TURNSTILE_SECRET -c wrangler.cfplat-restaurant.jsonc) */
	CFPLAT_TURNSTILE_SECRET?: string;
}
