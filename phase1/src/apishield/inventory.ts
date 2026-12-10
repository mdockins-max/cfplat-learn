/**
 * API Shield inventory for the cfplat demo hosts (2026-11-04, session 6).
 *
 * One source of truth for: the saved Web Assets operations, their labels (managed + cfplat user labels), the uploaded
 * OpenAPI 3.0 schemas (one per hostname), and the per-session rate-limit expressions. Built from the endpoint inventory
 * of every Worker (handlers + client callers). Enums come from the same constants the apps use, so a model or persona
 * change shows up here (and in the test) instead of silently drifting.
 *
 * Schema principle: the schema enforces the STRUCTURAL contract (required fields, types, maximum sizes, formats of
 * machine-set values such as hidden ids, idempotency keys and enums, and no unexpected fields). Business rules
 * (password strength, name format, money limits) stay in the app, so a user typo gets the app's friendly form error
 * instead of an edge block once enforcement moves from Log to Block.
 *
 * Not in the schemas: HTML pages, static assets, legacy routes (store /assistant, /api/assistant* → 410), handlers with
 * no caller (journey /events and POST /clear, bank /deposit/{id}/original, restaurant /media/menu/*), the Access-owned
 * /cdn-cgi/access/get-identity, and non-HTTP entry points (queues, crons, RPC, the journey Durable Object).
 */
import { MODELS } from '../studio/core';
import { PERSONAS, REQUESTED_MODELS } from '../store/assistant';

export type Method = 'GET' | 'POST';
type Schema = Record<string, unknown>;

export interface ApiOp {
	host: string;
	method: Method;
	/** OpenAPI path template, e.g. /api/orders/{orderId} */
	path: string;
	summary: string;
	managed: string[];
	user: string[];
	/** JSON or form body schema (top-level object); omitted when the request has no body or a body that SV cannot validate */
	body?: { type: 'json' | 'form'; schema: Schema };
	pathParams?: Record<string, Schema>;
	query?: Record<string, Schema & { required?: boolean }>;
	/** websocket upgrade (GET) */
	ws?: boolean;
}

export const ZONE = 'md2labs.com';
export const HOSTS = ['portal', 'store', 'bank', 'restaurant', 'studio', 'zt', 'api', 'journey'].map((h) => `${h}.${ZONE}`);

/* ---------- reusable fragments ---------- */
const str = (maxLength: number, extra: Schema = {}): Schema => ({ type: 'string', maxLength, ...extra });
const pat = (pattern: string, extra: Schema = {}): Schema => ({ type: 'string', pattern, ...extra });
const en = (values: string[]): Schema => ({ type: 'string', enum: values });
const bool: Schema = { type: 'boolean' };
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({
	type: 'object',
	properties,
	...(required.length ? { required } : {}),
	additionalProperties: false,
});
const UUID = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
const TURNSTILE = str(4096);
const EMAIL = str(120, { pattern: '^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$' });
const PASSWORD = str(128);
const HISTORY: Schema = {
	type: 'array',
	maxItems: 6,
	// content carries full earlier replies (the server trims to 600 chars itself), so only a generous size cap here
	items: obj({ role: en(['user', 'assistant']), content: str(8000) }, ['role', 'content']),
};
const PERSONA_IDS = Object.keys(PERSONAS);
const STUDIO_MODELS = MODELS.map((m) => m.id);
const ID = {
	transfer: '^tr_[0-9a-f]{16}$',
	account: '^ac_[0-9a-f]{16}$',
	order: '^r_[0-9a-f]{16}$',
	product: '^p-[a-z0-9-]{2,32}$',
	menuItem: '^m-[a-z]{2,16}$',
	qty: '^[0-9]{1,2}$',
	code48: '^[0-9a-f]{48}$',
};
const logId = { logId: pat(UUID) };

const health = (host: string, extra: string[] = []): ApiOp => ({
	host,
	method: 'GET',
	path: '/health',
	summary: 'Health check (JSON)',
	managed: ['cf-api-endpoint'],
	user: ['cfplat-health', ...extra],
});
const aigLog = (host: string, app: string): ApiOp => ({
	host,
	method: 'GET',
	path: '/api/aig/log/{logId}',
	summary: `AI Gateway log verify for the reply footer (metadata.app must be ${app})`,
	managed: ['cf-api-endpoint'],
	user: ['cfplat-ai-gateway'],
	pathParams: logId,
});

const P = `portal.${ZONE}`;
const S = `store.${ZONE}`;
const B = `bank.${ZONE}`;
const R = `restaurant.${ZONE}`;
const ST = `studio.${ZONE}`;
const Z = `zt.${ZONE}`;
const A = `api.${ZONE}`;
const J = `journey.${ZONE}`;

export const API_OPS: ApiOp[] = [
	/* ---------- portal (employee only) ---------- */
	{
		host: P, method: 'POST', path: '/api/ai', summary: 'Internal AI assistant turn (dynamic route via AI Gateway)',
		managed: ['cf-llm', 'cf-api-endpoint'], user: ['cfplat-ai-chat'],
		body: { type: 'json', schema: obj({ message: str(800, { minLength: 1 }), persona: en(PERSONA_IDS), requestedModel: en(REQUESTED_MODELS.map((m) => m.value)) }, ['message', 'persona']) },
	},
	{ host: P, method: 'POST', path: '/api/ai/reset', summary: 'Reset a persona chat history', managed: ['cf-api-endpoint'], user: [], body: { type: 'json', schema: obj({ persona: en(PERSONA_IDS) }) } },
	{ host: P, method: 'GET', path: '/api/ai/call/{callId}', summary: 'AI call cost/details poll', managed: ['cf-api-endpoint'], user: ['cfplat-poll'], pathParams: { callId: { type: 'integer', minimum: 1 } } },
	aigLog(P, 'Portal'),
	health(P),

	/* ---------- store ---------- */
	{
		host: S, method: 'POST', path: '/api/shop-assistant', summary: 'Shopping assistant turn (dynamic route via AI Gateway)',
		managed: ['cf-llm', 'cf-api-endpoint'], user: ['cfplat-ai-chat'],
		body: { type: 'json', schema: obj({ message: str(500, { minLength: 1 }), history: HISTORY }, ['message']) },
	},
	aigLog(S, 'Store'),
	{ host: S, method: 'POST', path: '/cart/add', summary: 'Add a product to the cart', managed: ['cf-add-cart'], user: ['cfplat-cart'], body: { type: 'form', schema: obj({ product_id: pat(ID.product), qty: pat(ID.qty) }, ['product_id']) } },
	{ host: S, method: 'POST', path: '/cart/update', summary: 'Update or remove a cart line', managed: [], user: ['cfplat-cart'], body: { type: 'form', schema: obj({ product_id: pat(ID.product), qty: pat(ID.qty), remove: en(['1']) }, ['product_id']) } },
	{ host: S, method: 'POST', path: '/checkout', summary: 'Place the order (Turnstile when enabled)', managed: ['cf-purchase'], user: ['cfplat-checkout'], body: { type: 'form', schema: obj({ note: str(200), 'cf-turnstile-response': TURNSTILE }) } },
	{ host: S, method: 'POST', path: '/register', summary: 'Create a store account', managed: ['cf-sign-up'], user: [], body: { type: 'form', schema: obj({ display_name: str(60), email: EMAIL, password: PASSWORD }, ['display_name', 'email', 'password']) } },
	{ host: S, method: 'POST', path: '/login', summary: 'Store sign-in', managed: ['cf-log-in'], user: [], body: { type: 'form', schema: obj({ email: str(120), password: PASSWORD }, ['email', 'password']) } },
	{ host: S, method: 'GET', path: '/auth/continue', summary: 'One-time sign-in code → session cookie', managed: [], user: ['cfplat-session'], query: { code: pat(ID.code48, { required: true }) } },
	{ host: S, method: 'GET', path: '/logout', summary: 'Sign out (clears the session cookie)', managed: [], user: ['cfplat-session'] },
	{ host: S, method: 'POST', path: '/admin/inventory', summary: 'Employee: set product stock', managed: [], user: ['cfplat-admin'], body: { type: 'form', schema: obj({ product_id: pat(ID.product), stock: pat('^[0-9]{1,4}$') }, ['product_id', 'stock']) } },
	health(S),

	/* ---------- bank ---------- */
	{
		host: B, method: 'POST', path: '/api/assistant', summary: 'Read-only banking assistant turn (dynamic route via AI Gateway)',
		managed: ['cf-llm', 'cf-api-endpoint'], user: ['cfplat-ai-chat'],
		body: { type: 'json', schema: obj({ message: str(400, { minLength: 1 }), history: HISTORY }, ['message']) },
	},
	aigLog(B, 'Bank'),
	{ host: B, method: 'POST', path: '/register', summary: 'Open a bank account', managed: ['cf-sign-up'], user: [], body: { type: 'form', schema: obj({ display_name: str(60), email: EMAIL, password: PASSWORD }, ['display_name', 'email', 'password']) } },
	{ host: B, method: 'POST', path: '/login', summary: 'Bank sign-in (lockout after 5 failures)', managed: ['cf-log-in'], user: [], body: { type: 'form', schema: obj({ email: str(120), password: PASSWORD }, ['email', 'password']) } },
	{ host: B, method: 'GET', path: '/auth/continue', summary: 'One-time sign-in code → session cookie', managed: [], user: ['cfplat-session'], query: { code: pat(ID.code48, { required: true }) } },
	{ host: B, method: 'GET', path: '/logout', summary: 'Sign out', managed: [], user: ['cfplat-session'] },
	{
		host: B, method: 'POST', path: '/transfer', summary: 'Transfer funds (idempotent; risk scoring; Turnstile when enabled)', managed: [], user: ['cfplat-transfer-funds'],
		body: { type: 'form', schema: obj({ idem: pat('^[0-9a-f]{32}$'), from: pat(ID.account), to: pat('^(acct:ac_[0-9a-f]{16}|payee:py_[0-9a-f]{16})$'), amount: str(16), memo: str(80), 'cf-turnstile-response': TURNSTILE }, ['idem', 'from', 'to', 'amount']) },
	},
	{ host: B, method: 'GET', path: '/api/transfers/{transferId}', summary: 'Transfer / deposit status poll', managed: ['cf-check-value', 'cf-api-endpoint'], user: ['cfplat-poll'], pathParams: { transferId: pat(ID.transfer) } },
	{ host: B, method: 'POST', path: '/payees', summary: 'Add a payee (synthetic 4-digit reference)', managed: ['cf-add-payment'], user: [], body: { type: 'form', schema: obj({ name: str(40), tail: pat('^[0-9]{4}$') }, ['name', 'tail']) } },
	// multipart/form-data: Schema Validation does not validate multipart bodies, so no requestBody (operation still tracked)
	{ host: B, method: 'POST', path: '/api/deposit', summary: 'Mobile check deposit (multipart image upload, ≤ 2 MiB)', managed: ['cf-api-endpoint'], user: ['cfplat-upload'] },
	{ host: B, method: 'POST', path: '/statements/pdf', summary: 'Download a statement PDF (Browser Run)', managed: ['cf-check-value'], user: [], body: { type: 'form', schema: obj({ account: pat('^(all|ac_[0-9a-f]{16})$') }) } },
	{ host: B, method: 'POST', path: '/api/core/start', summary: 'Start the core-ledger container', managed: ['cf-api-endpoint'], user: [] },
	{ host: B, method: 'GET', path: '/api/core/status', summary: 'Core-ledger status poll', managed: ['cf-api-endpoint'], user: ['cfplat-poll'] },
	{ host: B, method: 'POST', path: '/admin/review', summary: 'Employee: approve/decline a flagged transfer', managed: [], user: ['cfplat-admin'], body: { type: 'form', schema: obj({ id: pat(ID.transfer), decision: en(['approved', 'declined']) }, ['id', 'decision']) } },
	{ host: B, method: 'POST', path: '/admin/core', summary: 'Employee: start/stop the core-ledger container', managed: [], user: ['cfplat-admin'], body: { type: 'form', schema: obj({ op: en(['start', 'stop']) }, ['op']) } },
	health(B),

	/* ---------- restaurant ---------- */
	{ host: R, method: 'GET', path: '/agent/concierge', summary: 'Food concierge agent (WebSocket upgrade; Agents SDK)', managed: ['cf-llm'], user: ['cfplat-ai-chat', 'cfplat-websocket'], ws: true },
	aigLog(R, 'Restaurant'),
	{ host: R, method: 'POST', path: '/cart/add', summary: 'Add a menu item to the cart', managed: ['cf-add-cart'], user: ['cfplat-cart'], body: { type: 'form', schema: obj({ item_id: pat(ID.menuItem) }, ['item_id']) } },
	{ host: R, method: 'POST', path: '/cart/update', summary: 'Update a cart quantity', managed: [], user: ['cfplat-cart'], body: { type: 'form', schema: obj({ item_id: pat(ID.menuItem), qty: pat(ID.qty) }, ['item_id', 'qty']) } },
	{ host: R, method: 'POST', path: '/checkout', summary: 'Place a food order (simulated payment; Turnstile when enabled)', managed: ['cf-purchase'], user: ['cfplat-checkout'], body: { type: 'form', schema: obj({ pickup_name: str(40), payment: en(['demo-card', 'demo-wallet']), 'cf-turnstile-response': TURNSTILE }, ['pickup_name', 'payment']) } },
	{ host: R, method: 'GET', path: '/api/orders/{orderId}', summary: 'Order status poll', managed: ['cf-api-endpoint'], user: ['cfplat-poll'], pathParams: { orderId: pat(ID.order) } },
	{ host: R, method: 'POST', path: '/concierge/start', summary: 'Start a concierge guest session (empty form)', managed: [], user: ['cfplat-session'] },
	{ host: R, method: 'POST', path: '/stream/pull', summary: 'Employee: manual K2 stream pull (empty form)', managed: [], user: ['cfplat-admin'] },
	health(R),

	/* ---------- studio ---------- */
	{
		host: ST, method: 'POST', path: '/api/playground', summary: 'Streaming playground run (Workers AI via AI Gateway; SSE reply)',
		managed: ['cf-llm', 'cf-api-endpoint'], user: ['cfplat-ai-chat'],
		body: { type: 'json', schema: obj({ model: en(STUDIO_MODELS), system: str(1000), prompt: str(4000, { minLength: 1 }), temperature: { type: 'number', minimum: 0, maximum: 1.5 }, max_tokens: { type: 'integer', minimum: 16, maximum: 1024 }, guard: bool }, ['model', 'prompt']) },
	},
	{
		host: ST, method: 'POST', path: '/api/compare', summary: 'Compare up to 3 models in parallel', managed: ['cf-llm', 'cf-api-endpoint'], user: ['cfplat-ai-chat'],
		body: { type: 'json', schema: obj({ models: { type: 'array', minItems: 1, maxItems: 3, items: en(STUDIO_MODELS) }, prompt: str(4000, { minLength: 1 }), guard: bool }, ['models', 'prompt']) },
	},
	{
		host: ST, method: 'POST', path: '/api/rag', summary: 'Knowledge-base question (Vectorize / AI Search)', managed: ['cf-llm', 'cf-api-endpoint'], user: ['cfplat-ai-chat'],
		body: { type: 'json', schema: obj({ question: str(4000, { minLength: 1 }), engine: en(['vectorize', 'aisearch', 'both']), baseline: bool, guard: bool }, ['question']) },
	},
	{
		host: ST, method: 'POST', path: '/api/agent', summary: 'Agent run (read-only tools + run_code sandbox)', managed: ['cf-llm', 'cf-api-endpoint'], user: ['cfplat-ai-chat', 'cfplat-sandbox'],
		body: { type: 'json', schema: obj({ task: str(4000, { minLength: 1 }), guard: bool, sandbox: en(['isolate', 'linux']) }, ['task']) },
	},
	{ host: ST, method: 'POST', path: '/api/kb/index', summary: 'Re-index the knowledge base (≤ once per 10 min)', managed: ['cf-api-endpoint'], user: [], body: { type: 'json', schema: obj({}) } },
	{ host: ST, method: 'POST', path: '/api/aisearch/sync', summary: 'Sync AI Search from R2', managed: ['cf-api-endpoint'], user: [], body: { type: 'json', schema: obj({}) } },
	{ host: ST, method: 'POST', path: '/api/artifacts/save', summary: 'Save agent output as an Artifacts commit', managed: ['cf-api-endpoint'], user: [], body: { type: 'json', schema: obj({ output_id: pat('^ao_[0-9a-f]{32}$') }, ['output_id']) } },
	{ host: ST, method: 'POST', path: '/api/sandbox/rerun', summary: 'Re-run code in the other sandbox', managed: ['cf-api-endpoint'], user: ['cfplat-sandbox'], body: { type: 'json', schema: obj({ run_id: pat('^sb_[0-9a-f]{32}$'), env: en(['isolate', 'linux']) }, ['run_id', 'env']) } },
	aigLog(ST, 'Studio'),
	health(ST),

	/* ---------- zt (employee only; /device* is a separate Access app with device posture) ---------- */
	{ host: Z, method: 'POST', path: '/api/m2m/run', summary: 'Run the service-token M2M checks (calls api.md2labs.com)', managed: ['cf-api-endpoint'], user: ['cfplat-m2m'] },
	{ host: Z, method: 'POST', path: '/api/cli/run', summary: 'Run an allow-listed CLI command in the container', managed: ['cf-api-endpoint'], user: ['cfplat-sandbox'], body: { type: 'json', schema: obj({ cmd: pat('^[a-z-]{1,20}$') }, ['cmd']) } },
	{ host: Z, method: 'POST', path: '/api/tunnel/start', summary: 'Start the Tunnel container', managed: ['cf-api-endpoint'], user: [] },
	{ host: Z, method: 'POST', path: '/api/tunnel/stop', summary: 'Stop the Tunnel container', managed: ['cf-api-endpoint'], user: [] },
	{ host: Z, method: 'GET', path: '/api/tunnel/status', summary: 'Tunnel status poll', managed: ['cf-api-endpoint'], user: ['cfplat-poll'] },
	// text/plain DLP test body: not validated by Schema Validation (operation still tracked)
	{ host: Z, method: 'POST', path: '/device/upload', summary: 'Device-posture DLP test upload (text/plain, ≤ 16 KiB)', managed: [], user: ['cfplat-upload'] },
	health(Z),

	/* ---------- api (Access service tokens only) ---------- */
	{ host: A, method: 'GET', path: '/m2m/whoami', summary: 'Machine-to-machine identity check (service token)', managed: ['cf-api-endpoint'], user: ['cfplat-m2m'] },
	{ host: A, method: 'GET', path: '/m2m/inventory', summary: 'Machine-to-machine inventory summary (service token)', managed: ['cf-api-endpoint'], user: ['cfplat-m2m'] },
	health(A),

	/* ---------- journey ---------- */
	{ host: J, method: 'GET', path: '/ws', summary: 'Live journey event feed (WebSocket upgrade)', managed: ['cf-api-endpoint'], user: ['cfplat-websocket'], ws: true },
	{ host: J, method: 'GET', path: '/api/policy-feed', summary: 'Access + Gateway policy decisions (delayed analytics)', managed: ['cf-api-endpoint'], user: ['cfplat-poll'], query: { since: { type: 'integer', minimum: 1, maximum: 30 } } },
	{ host: J, method: 'GET', path: '/api/analytics', summary: 'Delayed zone + Gateway analytics', managed: ['cf-api-endpoint'], user: ['cfplat-poll'] },
	{ host: J, method: 'GET', path: '/api/lake', summary: 'Basin SQL results (memoised; 12 refreshes/day)', managed: ['cf-api-endpoint'], user: [], query: { refresh: en(['1']) } },
	health(J),
];

/** Short app label per host (user label cfplat-<app>). */
export const appLabel = (host: string): string => `cfplat-${host.split('.')[0]}`;

/** All user labels with descriptions (created once; attach is idempotent). */
export const USER_LABELS: Record<string, string> = {
	'cfplat-demo': 'Every operation of the Cloudflare Platform Demo (cfplat) Workers',
	...Object.fromEntries(HOSTS.map((h) => [appLabel(h), `cfplat demo app on ${h}`])),
	'cfplat-ai-chat': 'Chat / LLM turns (AI Gateway; AI Security for Apps on HTTP endpoints)',
	'cfplat-ai-gateway': 'Reads an AI Gateway log for the reply footer',
	'cfplat-cart': 'Cart changes',
	'cfplat-checkout': 'Order placement (Turnstile when enabled)',
	'cfplat-transfer-funds': 'Money movement (synthetic bank)',
	'cfplat-session': 'Sign-in hand-off / sign-out / guest session',
	'cfplat-admin': 'Employee-only admin actions',
	'cfplat-poll': 'Polled by the UI (status / cost / feed)',
	'cfplat-websocket': 'WebSocket upgrade',
	'cfplat-m2m': 'Machine-to-machine (Access service tokens)',
	'cfplat-sandbox': 'Runs code / commands in a sandbox or container',
	'cfplat-upload': 'File / raw-body upload (body not schema-validated)',
	'cfplat-health': 'Health check',
};

export const userLabelsFor = (op: ApiOp): string[] => ['cfplat-demo', appLabel(op.host), ...op.user];

/** OpenAPI path template → API Shield endpoint ({name} → {varN}, left to right). */
export const endpointOf = (path: string): string => {
	let n = 0;
	return path.replace(/\{[^}]+\}/g, () => `{var${++n}}`);
};

/** One OpenAPI 3.0.3 document per hostname. */
export function openApiFor(host: string): Record<string, unknown> {
	const paths: Record<string, Record<string, unknown>> = {};
	for (const op of API_OPS.filter((o) => o.host === host)) {
		const parameters: unknown[] = [];
		for (const [name, schema] of Object.entries(op.pathParams || {})) {
			parameters.push({ name, in: 'path', required: true, schema });
		}
		for (const [name, q] of Object.entries(op.query || {})) {
			const { required, ...schema } = q;
			parameters.push({ name, in: 'query', required: !!required, schema });
		}
		const operation: Record<string, unknown> = {
			summary: op.summary,
			operationId: `${op.method.toLowerCase()}_${host.split('.')[0]}_${op.path.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '')}`,
			tags: userLabelsFor(op).slice(1),
			...(parameters.length ? { parameters } : {}),
			...(op.body
				? { requestBody: { required: true, content: { [op.body.type === 'json' ? 'application/json' : 'application/x-www-form-urlencoded']: { schema: op.body.schema } } } }
				: {}),
			responses: { default: { description: op.ws ? 'Switching Protocols (WebSocket) or JSON error' : 'See the app; responses are not validated' } },
		};
		(paths[op.path] ||= {})[op.method.toLowerCase()] = operation;
	}
	return {
		openapi: '3.0.3',
		info: {
			title: `cfplat demo API — ${host}`,
			version: '2026-11-04',
			description: 'Cloudflare Platform Demo (synthetic data only). Generated from phase1/src/apishield/inventory.ts; upload with validation_enabled=false, save operations, then enable.',
		},
		servers: [{ url: `https://${host}` }],
		paths,
	};
}

/* ---------- rate limits (per session; demo-safe, above every app limit) ---------- */
const hostSet = (hosts: string[]) => `{${hosts.map((h) => `"${h}"`).join(' ')}}`;
const BROWSER_HOSTS = HOSTS.filter((h) => h !== A);
const LLM_OPS = API_OPS.filter((o) => o.managed.includes('cf-llm'));
const opMatch = (o: ApiOp) => `(http.host eq "${o.host}" and http.request.method eq "${o.method}" and http.request.uri.path eq "${o.path}")`;
/** API GET paths on the browser hosts: anything with a JSON/api shape (parameterised paths matched by prefix). */
const readPrefixes = ['/api/', '/health', '/auth/continue', '/logout', '/agent/', '/ws'];

export const SESSION_COOKIE = 'CF_Authorization';
export const M2M_HEADER = 'cf-access-client-id';
const HAS_SESSION = `len(http.request.cookies["${SESSION_COOKIE}"]) gt 0`;

export interface RateRule {
	ref: string;
	description: string;
	expression: string;
	characteristics: string[];
	requests_per_period: number;
	period: number;
	mitigation_timeout: number;
}
export const RATE_RULES: RateRule[] = [
	{
		ref: 'cfplat_rl_llm_per_session',
		description: 'cfplat API Shield — LLM/chat endpoints: 20 req/min per Access session',
		expression: `(${LLM_OPS.map(opMatch).join(' or ')}) and ${HAS_SESSION}`,
		characteristics: ['cf.colo.id', `http.request.cookies["${SESSION_COOKIE}"][0]`],
		requests_per_period: 20,
		period: 60,
		mitigation_timeout: 60,
	},
	{
		ref: 'cfplat_rl_writes_per_session',
		description: 'cfplat API Shield — write calls (POST/PUT/PATCH/DELETE): 60 req/min per Access session',
		expression: `http.host in ${hostSet(BROWSER_HOSTS)} and http.request.method in {"POST" "PUT" "PATCH" "DELETE"} and ${HAS_SESSION}`,
		characteristics: ['cf.colo.id', `http.request.cookies["${SESSION_COOKIE}"][0]`],
		requests_per_period: 60,
		period: 60,
		mitigation_timeout: 60,
	},
	{
		ref: 'cfplat_rl_reads_per_session',
		description: 'cfplat API Shield — API reads incl. polling: 300 req/min per Access session',
		expression: `http.host in ${hostSet(BROWSER_HOSTS)} and http.request.method eq "GET" and (${readPrefixes.map((p) => `starts_with(http.request.uri.path, "${p}")`).join(' or ')}) and ${HAS_SESSION}`,
		characteristics: ['cf.colo.id', `http.request.cookies["${SESSION_COOKIE}"][0]`],
		requests_per_period: 300,
		period: 60,
		mitigation_timeout: 60,
	},
	{
		ref: 'cfplat_rl_m2m_per_token',
		description: 'cfplat API Shield — api.md2labs.com M2M: 120 req/min per Access service token',
		expression: `http.host eq "${A}" and len(http.request.headers["${M2M_HEADER}"]) gt 0`,
		characteristics: ['cf.colo.id', `http.request.headers["${M2M_HEADER}"][0]`],
		requests_per_period: 120,
		period: 60,
		mitigation_timeout: 60,
	},
];
export const RATE_LIMIT_RESPONSE = {
	status_code: 429,
	content_type: 'application/json',
	content: JSON.stringify({
		error: 'edge_rate_limited',
		kind: 'api_shield_rate_limit',
		reason: 'edge rate limit (per session)',
		message: 'Cloudflare API Shield rate limit reached for this session at the edge. The app never saw this request. Try again in a minute.',
	}),
};

/** Schema enforcement rule (WAF custom rule); ships as Log, flipped to Block after a clean demo pass. */
export const SCHEMA_RULE = {
	ref: 'cfplat_schema_violation',
	description: 'cfplat API Shield — schema violation (uploaded OpenAPI) [Log → Block after a clean pass]',
	expression: `cf.schema_validation.uploaded.violated and http.host in ${hostSet(HOSTS)}`,
};
