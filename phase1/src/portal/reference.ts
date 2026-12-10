/**
 * Reference (portal.md2labs.com/reference): the presenter's cheat sheet. Every Cloudflare product the demo uses, its
 * Developer Docs page, the exact place where its demo STARTS, two or three steps to show it, and one line on why it
 * matters. Docs URLs were checked to return 200 (test/portal.test.ts keeps them on developers.cloudflare.com).
 * Start links never run anything on their own: Studio `?demo=` presets only prepare the form (src/studio/presets.ts),
 * Journey `?view=` / `?phases=1` only change the view. Status: pending = deployed, owner test still pending.
 * Steps and `why` use the inline grammar from ./pages.ts (**bold**, `code`, [text](https://… or /path)).
 */
import type { CfIcon } from '../brand/cf-icons';

export interface RefProduct {
	name: string;
	icon: CfIcon;
	docs: string;
	/** where this part of the demo starts (the primary button on the card) */
	start: { label: string; href: string };
	/** 2–3 short presenter steps */
	steps: string[];
	/** one line: what the customer should take away */
	why: string;
	/** open the Journey board (or a board view) alongside */
	watch?: string;
	/** prerequisite chip, e.g. "Enrolled VM" or "Bank sign-in" */
	needs?: string;
	status?: 'pending';
}
export interface RefGroup {
	id: string;
	title: string;
	cat: 'compute' | 'storage' | 'ai' | 'security' | 'sase' | 'network';
	blurb: string;
	items: RefProduct[];
}

const D = 'https://developers.cloudflare.com';
const STORE = 'https://store.md2labs.com';
const BANK = 'https://bank.md2labs.com';
const REST = 'https://restaurant.md2labs.com';
const STUDIO = 'https://studio.md2labs.com';
const ZT = 'https://zt.md2labs.com';
export const JOURNEY = 'https://journey.md2labs.com';
const PORTAL = 'https://portal.md2labs.com';
const CFOS = 'https://demo-cloudflareos.your-subdomain.workers.dev';
/** Documented dashboard deep-link form (`?to=/:account/...`): the dashboard picks the account, no ID on the page. */
const DASH_OBS = 'https://dash.cloudflare.com/?to=/:account/workers-and-pages/observability/';
const DASH_WP = 'https://dash.cloudflare.com/?to=/:account/workers-and-pages';
const PRODUCT = `${STORE}/product/p-hoodie`;
const VM = 'Enrolled VM (WARP)';
const SIGNIN = 'Bank sign-in';

/** Quick board views for the strip at the top of the page. */
export const BOARD_VIEWS: Array<{ label: string; href: string; key: string }> = [
	{ label: 'Cloudflare', href: JOURNEY, key: '' },
	{ label: 'vs AWS', href: `${JOURNEY}/?view=aws`, key: 'V' },
	{ label: 'vs Google Cloud', href: `${JOURNEY}/?view=gcp`, key: 'V' },
	{ label: 'vs Reference enterprise', href: `${JOURNEY}/?view=ref`, key: 'V' },
	{ label: 'Phase IDs', href: `${JOURNEY}/?phases=1`, key: 'P' },
	{ label: 'Lakehouse (Basin)', href: `${JOURNEY}/lake`, key: '' },
];

/** Before the session: what to have open and signed in. */
export const PREP: string[] = [
	'Open the [Journey board](https://journey.md2labs.com) in a second window (press **F** for full screen). Most cards light it up.',
	'Bank cards need a synthetic customer: [open an account](https://bank.md2labs.com/register) or [sign in](https://bank.md2labs.com/login) once.',
	'Cards marked **Enrolled VM (WARP)** only work from the test VM with WARP connected. On a laptop, Access denies them by design.',
	'Start links only prepare the page: nothing runs, and no model budget is spent, until you press the button named in the steps.',
];

export const REFERENCE: RefGroup[] = [
	{
		id: 'edge',
		title: 'Network and application security',
		cat: 'security',
		blurb: 'Every request passes these in one pass, in the published phase order, before any code runs.',
		items: [
			{
				name: 'DNS',
				icon: 'dns',
				docs: `${D}/dns/`,
				start: { label: 'Store product page', href: PRODUCT },
				watch: JOURNEY,
				steps: ['With the board open, load the start page.', 'The first box is DNS, answered on the same network that serves the request.', 'Press **V** on the board: the same step becomes a separate DNS vendor, with a hop marker.'],
				why: 'Resolution, protection and compute on one network: no extra provider in the path.',
			},
			{
				name: 'DDoS Protection',
				icon: 'ddos',
				docs: `${D}/ddos-protection/`,
				start: { label: 'Store product page', href: PRODUCT },
				watch: JOURNEY,
				steps: ['Load the start page with the board open.', 'The DDoS box shows **ALWAYS ON**: it is configuration (L3/4 and L7), not a per-request event.'],
				why: 'Mitigation runs in every data center ahead of everything else, with no traffic diversion to set up.',
			},
			{
				name: 'SSL/TLS',
				icon: 'ssl',
				docs: `${D}/ssl/`,
				start: { label: 'Store product page', href: PRODUCT },
				watch: JOURNEY,
				steps: ['Load the start page with the board open.', 'The SSL/TLS chip shows the real TLS version, HTTP protocol and data center of your request.', 'Minimum TLS is 1.2 (raised on day one after a dependency check).'],
				why: 'One TLS termination at the edge. The multi-vendor view counts three.',
			},
			{
				name: 'Rules (ruleset phases)',
				icon: 'network',
				docs: `${D}/ruleset-engine/reference/phases-list/`,
				start: { label: 'Board with phase IDs', href: `${JOURNEY}/?phases=1` },
				steps: ['Open the start link (or press **P** on the board).', 'Load [any store page](https://store.md2labs.com) in another window: the dot walks the columns in the published phase order.', 'Each box shows APPLIES / OFF / N/A from a zone snapshot.'],
				why: 'Every rule type is a phase in one engine, so ordering is documented, not guessed.',
			},
			{
				name: 'WAF',
				icon: 'waf',
				docs: `${D}/waf/`,
				start: { label: 'Journey board, then press B', href: JOURNEY },
				steps: ['Load a store page: WAF shows passed (managed and custom rules as configured on the zone).', 'Press **B** (Demo block): a red dot shows the block path back to the browser. It is labelled **SIM**.'],
				why: 'The board never invents WAF events. Real blocks in this demo come from Access, app DLP, budgets and Turnstile.',
			},
			{
				name: 'Bot Management',
				icon: 'bot',
				docs: `${D}/bots/`,
				start: { label: 'Store sign-in', href: `${STORE}/login` },
				watch: JOURNEY,
				steps: ['Open the start link with the board open.', 'Bot Management shows the bot score; where a skip rule applies it says "scored, not enforced".', 'Sign in: the one-time code hand-off exists because the managed challenge was eating the login response.'],
				why: 'Bot scoring sees every request, so you can tune enforcement per path instead of per vendor.',
			},
			{
				name: 'Turnstile',
				icon: 'turnstile',
				docs: `${D}/turnstile/`,
				start: { label: 'Bank transfer', href: `${BANK}/transfer` },
				watch: JOURNEY,
				needs: SIGNIN,
				steps: ['Open the start link (signed in), complete the widget and send a transfer of synthetic money.', 'The Worker verifies the token with Siteverify first; Turnstile lights green on the board, red if verification fails.'],
				why: 'A human check without a puzzle, verified server-side before anything moves.',
			},
			{
				name: 'Client-side security',
				icon: 'apishield',
				docs: `${D}/client-side-security/`,
				start: { label: 'Studio (enforced CSP)', href: STUDIO },
				watch: JOURNEY,
				steps: ['Open the start link with the board open.', 'The client column shows the enforced Content Security Policy that Bank, Restaurant and Studio send.', 'Content security rules are entitled but not created yet (the store needs report-only first).'],
				why: 'The browser is part of the attack surface; the same platform sets and watches its policy.',
			},
		],
	},
	{
		id: 'zt',
		title: 'Zero Trust (SASE)',
		cat: 'sase',
		blurb: 'One identity and policy layer in front of every app, API, device and private resource.',
		items: [
			{
				name: 'Access',
				icon: 'access',
				docs: `${D}/cloudflare-one/access-controls/`,
				start: { label: 'Zero Trust lab', href: ZT },
				steps: ['Open the start link: the checklist shows signature, issuer, audience, expiry and employee checks on your own token.', 'Point at the **aud** row: a token from another app fails here.', 'Open any demo link in a private window: Access asks you to sign in first.'],
				why: 'Deny by default on every hostname, and every Worker re-verifies the token itself.',
			},
			{
				name: 'Service tokens',
				icon: 'access',
				docs: `${D}/cloudflare-one/access-controls/service-credentials/service-tokens/`,
				start: { label: 'Zero Trust lab · service tokens', href: `${ZT}/#m2m` },
				watch: JOURNEY,
				steps: ['Press **Run the 3 checks**.', 'No credentials → denied at the edge. Valid token → Access ✓ and Worker ✓. Wrong secret → denied at the edge.', 'The token is attached server-side and never shown.'],
				why: 'Machines get their own identity, with rotation and revocation in the same console as people.',
			},
			{
				name: 'App Launcher',
				icon: 'cfone',
				docs: `${D}/cloudflare-one/access-controls/access-settings/app-launcher/`,
				start: { label: 'App Launcher', href: 'https://your-team.cloudflareaccess.com' },
				steps: ['Open the start link.', 'It lists only the apps your identity may open, including a bookmark for the Container CLI.'],
				why: 'One portal for every private app, driven by the same policies that protect them.',
			},
			{
				name: 'Gateway',
				icon: 'gateway',
				docs: `${D}/cloudflare-one/traffic-controls/`,
				start: { label: 'Device page (WARP only)', href: `${ZT}/device` },
				needs: VM,
				steps: ['On the VM, open the start link: it lists the Gateway rules for the test identity.', 'Try a social or sports site: Gateway blocks it for the test identity only.', 'The blocks appear on the board under Delayed analytics a few minutes later.'],
				why: 'The same policy engine filters the device, the web and private apps.',
			},
			{
				name: 'DLP',
				icon: 'dlp',
				docs: `${D}/cloudflare-one/data-loss-prevention/`,
				start: { label: 'Device page · DLP upload test', href: `${ZT}/device` },
				needs: VM,
				steps: ['On the VM, open the start link and press **Upload clean text** (allowed), then **Upload with marker** (blocked by Gateway DLP).', 'No VM? [App DLP in Studio](https://studio.md2labs.com/playground?demo=dlp) refuses a test card number in any browser.'],
				why: 'One DLP profile inspects traffic in both directions, from the device and in the app.',
			},
			{
				name: 'WARP and device posture',
				icon: 'warp',
				docs: `${D}/cloudflare-one/team-and-resources/devices/`,
				start: { label: 'Device page (WARP only)', href: `${ZT}/device` },
				needs: VM,
				steps: ['On the VM with WARP connected, open the start link: "This device passed a posture check."', 'On a normal laptop the same link says "That account does not have access". That denial is the demo.'],
				why: 'Access decisions can require a healthy, managed device, not just a password.',
			},
			{
				name: 'Cloudflare Tunnel',
				icon: 'tunnel',
				docs: `${D}/tunnel/`,
				start: { label: 'Zero Trust lab · CLI', href: `${ZT}/cli` },
				needs: 'VM for the wiki',
				steps: ['Open the start link and press **Start connector** (cloudflared in a Container).', 'On the VM, open `http://wiki.private.md2labs.com`: no public DNS, reachable only over WARP.'],
				why: 'Private apps publish outbound-only: no open inbound ports, no public IP.',
			},
			{
				name: 'MCP server portals',
				icon: 'agents',
				docs: `${D}/cloudflare-one/access-controls/ai-controls/mcp-portals/`,
				start: { label: 'Cloudflare OS', href: CFOS },
				steps: ['Open the start link and make sure **Cloudflare MCP Portal (md2labs)** is connected (one time).', 'Ask a question that needs Cloudflare data: the tool calls go through `mcp.md2labs.com`, behind Access and logged by Gateway.'],
				why: 'Seven MCP servers behind one endpoint and one policy, instead of one integration per tool.',
			},
		],
	},
	{
		id: 'compute',
		title: 'Developer Platform: compute',
		cat: 'compute',
		blurb: 'Every experience is a Worker on the same network, with products attached as bindings.',
		items: [
			{
				name: 'Workers',
				icon: 'workers',
				docs: `${D}/workers/`,
				start: { label: 'Store product page', href: PRODUCT },
				watch: JOURNEY,
				steps: ['Load the start page with the board open.', 'The Worker box is where the request meets code. Every experience is a Worker on a custom domain.', 'The Ray ID ties the browser, the board and Workers Logs together.'],
				why: 'Code runs in the same data center that just did DNS, TLS and security: zero extra hops.',
			},
			{
				name: 'Durable Objects',
				icon: 'durableobjects',
				docs: `${D}/durable-objects/`,
				start: { label: 'Journey board', href: JOURNEY },
				steps: ['The board itself is one Durable Object fanning events out over hibernating WebSockets.', 'Then [start a concierge](https://restaurant.md2labs.com/concierge): one agent, one Durable Object, per guest.'],
				why: 'Strongly consistent state and real-time coordination without running a database or a socket tier.',
			},
			{
				name: 'Queues',
				icon: 'queues',
				docs: `${D}/queues/`,
				start: { label: 'Restaurant: place an order', href: REST },
				watch: JOURNEY,
				steps: ['Add a dish and check out with the board open.', 'Queue lights as the order is enqueued; the consumer starts the order Workflow.'],
				why: 'Checkout stays fast because fulfilment is asynchronous, on the same platform.',
			},
			{
				name: 'Workflows',
				icon: 'workflows',
				docs: `${D}/workflows/`,
				start: { label: 'Restaurant: place an order', href: REST },
				watch: JOURNEY,
				steps: ['Place an order, then watch the order tracker.', 'Durable steps (reserve, pay simulated, prepare, deliver); it waits with `step.sleep`: 1 minute kitchen, 1 minute courier.'],
				why: 'Long-running processes survive restarts without a separate orchestration product.',
			},
			{
				name: 'Cron Triggers',
				icon: 'workers',
				docs: `${D}/workers/configuration/cron-triggers/`,
				start: { label: 'Studio Knowledge base', href: `${STUDIO}/rag` },
				steps: ['Studio cron rebuilds the knowledge base and syncs AI Search every 15 minutes.', 'The restaurant cron reads the K2 subscriptions every minute ([event stream](https://restaurant.md2labs.com/stream)).'],
				why: 'Scheduled jobs are one line of config on the Worker that needs them.',
			},
			{
				name: 'Containers',
				icon: 'containers',
				docs: `${D}/containers/`,
				start: { label: 'Zero Trust lab · CLI', href: `${ZT}/cli` },
				watch: JOURNEY,
				steps: ['Run `env`: no credential-like variables in the container.', 'Run `egress-test`: **BLOCKED**, it has no internet.', 'Run `whoami` or `inventory`: the Worker injects the service token on its one allowed call.'],
				why: 'A real Linux container, scheduled by a Worker, with nothing in it worth stealing.',
			},
			{
				name: 'Sandboxes',
				icon: 'sandboxes',
				docs: `${D}/sandbox/`,
				start: { label: 'Studio Agent · Linux microVM', href: `${STUDIO}/agent?demo=linux` },
				steps: ['The start link pre-selects the Linux microVM. Press **Run agent** (the first run is a cold start).', 'The model writes JavaScript; the runtime line shows `user node`: unprivileged, internet off, one VM per person.'],
				why: 'Run model-written code in a real VM without building a sandbox platform.',
				status: 'pending',
			},
			{
				name: 'Dynamic Workers',
				icon: 'workers',
				docs: `${D}/dynamic-workers/`,
				start: { label: 'Studio Agent · Isolate', href: `${STUDIO}/agent?demo=code` },
				steps: ['The start link pre-selects the Isolate. Press **Run agent**: the code runs in a fresh V8 isolate in milliseconds.', 'Press **Run the same code in the Linux microVM**: same code, side by side.'],
				why: 'No network, no bindings, 50 ms CPU: the cheapest safe place for small model-written code.',
				status: 'pending',
			},
			{
				name: 'Browser Run',
				icon: 'browserrun',
				docs: `${D}/browser-run/`,
				start: { label: 'Bank statements', href: `${BANK}/statements` },
				needs: SIGNIN,
				steps: ['Press **Download PDF statement**: a headless browser renders it inside the Worker.', 'It gets inline HTML only, never a URL, and every subresource is blocked, so it cannot reach anything behind Access.'],
				why: 'Headless Chrome as a binding: no browser fleet to patch.',
			},
			{
				name: 'Agents SDK',
				icon: 'agents',
				docs: `${D}/agents/`,
				start: { label: 'Restaurant concierge', href: `${REST}/concierge` },
				watch: JOURNEY,
				steps: ['Press **Start my concierge**.', 'Ask "What is vegetarian?": the agent keeps its own state, WebSocket and scheduled follow-ups per guest.', 'The server picks the agent from the guest session, so a browser cannot reach another guest\'s concierge.'],
				why: 'Stateful agents are just Durable Objects with an SDK: no separate agent hosting.',
			},
		],
	},
	{
		id: 'storage',
		title: 'Developer Platform: storage and data',
		cat: 'storage',
		blurb: 'Databases, objects, caches, streams and a lakehouse, all on the same account and network.',
		items: [
			{
				name: 'D1',
				icon: 'd1',
				docs: `${D}/d1/`,
				start: { label: 'Store product page', href: PRODUCT },
				watch: JOURNEY,
				steps: ['Open the start link and press **Add to cart** with the board open.', 'Every read and write lights D1 with its timing (catalog, carts, orders).'],
				why: 'A SQL database that is one binding away, with no connection strings.',
			},
			{
				name: 'Workers KV',
				icon: 'kv',
				docs: `${D}/kv/`,
				start: { label: 'Store home', href: STORE },
				watch: JOURNEY,
				steps: ['Load the start page twice: KV shows a miss, then a hit (60 s read-through cache).', 'An [admin stock edit](https://store.md2labs.com/admin) shows the invalidation.'],
				why: 'Global read cache in front of the database without a cache cluster.',
			},
			{
				name: 'R2',
				icon: 'r2',
				docs: `${D}/r2/`,
				start: { label: 'Store home', href: STORE },
				watch: JOURNEY,
				steps: ['Load the start page: the R2 box shows "+N images" for the product art.', 'The same R2 holds the Studio handbook and the Basin Iceberg lake.'],
				why: 'Object storage with no egress fees, next to the compute that reads it.',
			},
			{
				name: 'Images',
				icon: 'images',
				docs: `${D}/images/`,
				start: { label: 'Bank check deposit', href: `${BANK}/deposit` },
				watch: JOURNEY,
				needs: SIGNIN,
				steps: ['Draw and deposit a synthetic check.', 'The image is stored in R2 and transformed by Images; the box shows the transform.'],
				why: 'Resize and convert on the fly instead of running an image pipeline.',
			},
			{
				name: 'Hyperdrive',
				icon: 'hyperdrive',
				docs: `${D}/hyperdrive/`,
				start: { label: 'Bank statements · core ledger', href: `${BANK}/statements` },
				watch: JOURNEY,
				needs: SIGNIN,
				steps: ['Press **Start the core ledger** (Postgres in a Container) and wait for ready.', '[Make a transfer](https://bank.md2labs.com/transfer), then come back: the statement comes from the core and reconciliation shows ✓.', 'Ledger stopped? Transfers honestly record "core: not connected".'],
				why: 'Pooled, cached connections from the edge to an existing Postgres.',
			},
			{
				name: 'Workers VPC',
				icon: 'network',
				docs: `${D}/workers-vpc/`,
				start: { label: 'Bank statements · core ledger', href: `${BANK}/statements` },
				needs: SIGNIN,
				steps: ['Same flow as Hyperdrive: press **Start the core ledger**.', 'Hyperdrive reaches it as a VPC service over a Tunnel. There is no public database endpoint.'],
				why: 'Workers reach private networks without exposing them.',
			},
			{
				name: 'K2',
				icon: 'queues',
				docs: `${D}/k2/`,
				start: { label: 'Restaurant event stream', href: `${REST}/stream` },
				steps: ['Place an order in [the restaurant](https://restaurant.md2labs.com), then open the start link.', 'The order events (placed, paid, preparing, ready, delivered) and the three subscriptions appear: [kitchen](https://restaurant.md2labs.com/kitchen), loyalty, analytics.'],
				why: 'A durable event log with independent consumers, without running a streaming cluster.',
			},
			{
				name: 'Artifacts',
				icon: 'agents',
				docs: `${D}/artifacts/`,
				start: { label: 'Studio Agent · save an answer', href: `${STUDIO}/agent?demo=artifacts` },
				steps: ['Press **Run agent**, then **Save to Artifacts**: each save is a Git commit.', 'Run the same task again and save (v2), then open [Artifacts](https://studio.md2labs.com/artifacts) to see both versions.'],
				why: 'Versioned, Git-compatible storage for what agents produce.',
			},
			{
				name: 'Basin',
				icon: 'basin',
				docs: `${D}/basin/`,
				start: { label: 'Journey lakehouse', href: `${JOURNEY}/lake` },
				steps: ['Use any app for a minute, then open the start link.', 'Run a query: board events land in an Iceberg table in R2, about a minute behind live. Operational fields only.'],
				why: 'Stream to a SQL-queryable lakehouse on the same storage, with no ETL vendor.',
			},
		],
	},
	{
		id: 'ai',
		title: 'AI',
		cat: 'ai',
		blurb: 'Inference, retrieval, guardrails and an AI control plane, measured on every call.',
		items: [
			{
				name: 'Workers AI',
				icon: 'workersai',
				docs: `${D}/workers-ai/`,
				start: { label: 'Studio Playground · streaming', href: `${STUDIO}/playground?demo=stream` },
				watch: JOURNEY,
				steps: ['Press **Run (stream)**: tokens stream with neurons and latency per call.', 'Try [a reasoning model](https://studio.md2labs.com/playground?demo=reasoning): its thinking shows separately.', 'Or [compare three models](https://studio.md2labs.com/compare?demo=latency) in parallel.'],
				why: 'Open models on the same network as the app: no GPU fleet, pay per use.',
			},
			{
				name: 'Llama Guard',
				icon: 'workersai',
				docs: `${D}/workers-ai/models/llama-guard-3-8b/`,
				start: { label: 'Studio Playground · unsafe prompt', href: `${STUDIO}/playground?demo=guard` },
				watch: JOURNEY,
				steps: ['Press **Run (stream)**: Llama Guard screens the prompt first and blocks it (fails closed).', 'The block is counted in [Usage](https://studio.md2labs.com/usage).'],
				why: 'A safety model in front of every prompt, as one more call on the same platform.',
			},
			{
				name: 'AI Gateway',
				icon: 'aigateway',
				docs: `${D}/ai-gateway/`,
				start: { label: 'Portal Internal AI · Alex', href: `${PORTAL}/ai?persona=alex` },
				watch: JOURNEY,
				steps: ['Ask a question as Alex (Workers AI only, free): open **AI Gateway · Dynamic Route Details** for the routed model, cost and `MISS`.', 'Press **Reset Alex** and ask the exact same question within 5 minutes: **⚡ cache HIT**, the provider is not called, and the board says `cache HIT`.', 'A follow-up shows `MISS · follow-up` (history is part of the key). Bob or Sarah route to paid models (billed to the provider keys stored on the gateway, BYOK), where a HIT saves real money.'],
				why: 'Logging, caching, rate limits, guardrails and routing for every model, in one place.',
			},
			{
				name: 'Vectorize',
				icon: 'vectorize',
				docs: `${D}/vectorize/`,
				start: { label: 'Studio RAG · grounding', href: `${STUDIO}/rag?demo=grounding` },
				steps: ['Press **Ask**: the answer cites handbook chunks retrieved from Vectorize.', '"Answer without retrieval" is ticked too, so the ungrounded answer shows beside it.'],
				why: 'DIY RAG with full control: R2 → embeddings → Vectorize → D1 chunks.',
			},
			{
				name: 'AI Search',
				icon: 'aisearch',
				docs: `${D}/ai-search/`,
				start: { label: 'Studio RAG · DIY vs managed', href: `${STUDIO}/rag?demo=both` },
				steps: ['Press **Ask**: DIY Vectorize and managed AI Search answer side by side, with the same model.', '[Not in the docs](https://studio.md2labs.com/rag?demo=unknown): both should say they do not know.'],
				why: 'Build vs buy, on the same handbook: only the retrieval differs.',
				status: 'pending',
			},
		],
	},
	{
		id: 'ops',
		title: 'Observability and operations',
		cat: 'network',
		blurb: 'One place to look: the same account shows every log, metric and change.',
		items: [
			{
				name: 'Workers Logs',
				icon: 'logs',
				docs: `${D}/workers/observability/logs/workers-logs/`,
				start: { label: 'Dashboard · Observability', href: DASH_OBS },
				steps: ['Make a request in any app and note its Ray ID on the board.', 'Open the start link and pick the demo account: the same request is in that Worker\'s logs.'],
				why: 'Every bug in the build log was diagnosed here, on one account.',
			},
			{
				name: 'Custom domains',
				icon: 'workers',
				docs: `${D}/workers/configuration/routing/custom-domains/`,
				start: { label: 'Dashboard · Workers & Pages', href: DASH_WP },
				steps: ['Open any `cfplat-` Worker and its **Settings**: the domains section lists its custom domain.', 'Each experience is a custom domain with a managed certificate; the portal moved Workers in one atomic switch.'],
				why: 'DNS, certificate and routing in one step, with no gap in service.',
			},
			{
				name: 'Service bindings',
				icon: 'workers',
				docs: `${D}/workers/runtime-apis/bindings/service-bindings/`,
				start: { label: 'Zero Trust lab · CLI', href: `${ZT}/cli` },
				steps: ['Run `whoami`: the CLI Worker reaches the broker by binding; the broker has no hostname.', 'The Studio sandbox Worker (Linux microVM) is binding-only too.'],
				why: 'Nothing to expose, nothing to protect at the edge.',
			},
			{
				name: 'Zaraz',
				icon: 'analytics',
				docs: `${D}/zaraz/`,
				start: { label: 'Store home', href: STORE },
				watch: JOURNEY,
				steps: ['Load the start page with the board open.', 'Zaraz shows **CONFIG** in the client column: on for the zone with consent management.'],
				why: 'Third-party tags load from the edge instead of the browser.',
			},
		],
	},
];
