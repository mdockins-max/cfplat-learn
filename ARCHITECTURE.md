# ARCHITECTURE.md — Flagship Cloudflare Demo Platform

## Guiding principle

One shared design system + one shared data/API spine; industry experiences (retail, finance) and internal tools (portal, studio, journey, ZT lab) compose from it. Every externally reachable hostname sits behind the corporate Access boundary at `your-team.cloudflareaccess.com`.

## Topology (target state)

```
                        Cloudflare Global Network (Enterprise zones)
 ┌────────────┐   TLS 1.2+   ┌──────────────────────────────────────────────────────┐
 │  Browser   │─────────────▶│ DNS (md2labs.com) → WAF/Bot/DDoS/RateLimit → Access  │
 │ (WARP or   │              │   JWT check in Workers ↘                             │
 │  corporate │              │ ┌──────────────────────────────────────────────────┐ │
 │  session)  │              │ │ WORKERS (cfplat-*)                               │ │
 └────────────┘              │ │  cfplat-app      — SPA shell + design system     │ │
      │ Access JWT           │ │  cfplat-api      — retail+finance APIs           │ │
      ▼                      │ │  cfplat-portal   — internal launcher (SSO apps)  │ │
 ┌──────────────────────┐    │ │  cfplat-studio   — AI Developer Studio           │ │
 │ Zero Trust services  │    │ │  cfplat-journey  — DO + WS event fan-out         │ │
 │ Gateway/DLP/WARP/Tunnel   │ │  cfplat-admin    — scenario controller + admin   │ │
 └──────────────────────┘    │ └───────┬──────────────┬───────────────┬──────────┘ │
                             │         ▼              ▼               ▼            │
                             │   D1 cfplat-core   R2 cfplat-docs   KV cache       │
                             │   Queues/Workflows  Vectorize cfplat-rag           │
                             │        → AI Gateway demo-lab-gateway → Workers AI  │
                             └──────────────────────────────────────────────────────┘
```

## Hostnames (proposed — approval required)

All under the **primary zone `md2labs.com`** (Enterprise, active, zone-wide Access app exists):

| Hostname | Worker | Audience |
|---|---|---|
| `store.md2labs.com` | cfplat-app (retail) | public-customer demo *inside* Access |
| `bank.md2labs.com` | **cfplat-bank** (Phase 6; was cfplat-app) | same |
| `portal.md2labs.com` | **cfplat-app** (since 3.6: portal home + Internal AI `/ai`; cfplat-portal kept idle as the rollback target) | employees only (Access + in-Worker domain check) |
| `studio.md2labs.com` | cfplat-studio (Phase 5: AI Developer Studio) | employees only (+ e-mail claim required for model calls) |
| `journey.md2labs.com` | cfplat-journey | employees (presentation mode) |
| `zt.md2labs.com` | cfplat-ztlab | employees (Zero Trust lab) |
| `api.md2labs.com` | cfplat-api | Access-protected APIs + m2m service-token paths |
| `cfplat-worker-preview.your-subdomain.workers.dev` | transient previews | Access catch-all "All Workers" verified |

No new purchases. No changes to existing hostnames. DNS additions only.

### AI Gateway usage (Phase 3.6)
Since 2026-11-03 (session 2), all route callers (store, portal, bank, restaurant concierge) go through `runRoute`.
- It calls `env.AI.gateway('demo-lab-gateway').run({provider:'compat', endpoint:'chat/completions', headers:{'cf-aig-metadata'}, query:{model:'dynamic/AI_GW_Demo', messages, max_tokens}})`. That's the gateway's compat endpoint, authenticated by the AI binding, so it needs no token.
- Unlike `env.AI.run('dynamic/…')`, it caches (OBSERVED HIT, 35 ms).
- `env.AI.run('dynamic/AI_GW_Demo', …, {gateway:{id, metadata}})` remains only as a fallback for pre-inference rejections.

Only `metadata.user` decides the route branch. Since 2026-11-03 every caller also sends a readable identity, 5 keys in a fixed order (`AigIdentity` in `assistant.ts`; AI Gateway keeps at most 5 custom metadata entries): `user · app · assistant · persona · tier`, e.g. `alex · Portal · Internal AI Assistant · Alex · economy`. `requestedModel` is no longer sent to the gateway (it stays in D1 and the reply meta).
- **Storefront Shopping Assistant** (`store`): `user=shopper` takes the else branch, Workers AI. Grounded on the KV catalog, history kept in the browser, 8 per minute per visitor.
- **Internal AI assistant** (`portal/ai`): `user=alex|sarah|bob` takes the persona branches. D1 history and spend are keyed by an identity hash.

Authoritative cost and step come from `getLog` in `waitUntil` → D1 `ai_calls` → journey `ai.gateway.log` annotation.

### Journey v5 model
`src/journey/model.ts` is the single source for boxes, phase order, CONFIG states, the vendor map (names only), the check-row wording and the sprawl math. The UI serialises it to JSON, and the tests assert the phase order, the absence of overlaps, the vendor coverage and that only synthetic IPs appear.

### Response path and device path (Phases 3.7 / 4B)
- **Response path:** every response, including Cloudflare-generated block pages, leaves through the response phases. That includes WAF response rules (full transaction detection, position inferred §) and Sensitive Data Detection. The journey draws it in blue.
- **Device path:** WARP → Gateway (HTTP inspection + DLP) runs **before** traffic reaches md2labs.com. No cfplat Worker can observe a Gateway block, so the journey shows those hits only from Gateway analytics (DELAYED).
- **Posture as a signal:** `zt.md2labs.com/device` is its own Access app requiring the `Gateway` posture check. The zt Worker accepts that AUD only on `/device*`.

### Containers + Tunnel (Phase 4C)
- `cfplat-zt` ⇄ `cfplat-ztc` over service bindings only (named entrypoints `ZtcApi` and `M2mBroker`). cfplat-ztc has no public surface.
- **Credential broker pattern:** container → `http://m2m.cfplat` (intercepted) → `M2mInjector` (cfplat-ztc) → `M2mBroker` (cfplat-zt, holds the token) → Access `cfplat-api-m2m` → cfplat-api. The container is offline and secret-free.
- **Private access:** WARP device → Gateway (hostname route, initial resolved IP 172.64.128.0/20) → Tunnel `cfplat-private` → cloudflared in a Container → private origin (intercepted inside the container network). Access private-hostname app in front. No public DNS.

### Journey noise control + profiles (2026-11-01)
- **Subresources**: `fetchDest()` reads `Sec-Fetch-Dest`. For `image|style|script|font|manifest|audio|video|track`, the app uses `quietEmitter`: only blocked events plus one compact event tagged `detail.sub`. The board collapses them.
- **One Ray ID per CLI exec**: zt → `ZtcApi.runCli(cmd, ray)` → DO → `M2mInjector` (props.ray) → `M2mBroker.m2m(path, ray)`; `safeRay()` validates at every hop. Broker subrequests to cfplat-api carry `cfplat-journey-via: cfplat-zt-broker` and are annotated, not replayed.
- **Profiles**: `Profile = 'aws' | 'gcp' | 'ref'`. `vendorKey(id, profile)` applies `REF_MAP`. `crossings(profile)` and `sprawlScore(profile)` are per profile. Switching to or from `ref` rebuilds the SVG, because crossings change.

### Bank (Phase 6)
```
Browser ─Access─▶ cfplat-bank (JWT re-verified · inner customer session · Origin check · CSP)
   ├─ D1 cfplat-core bank_*   (system of record; guarded batch + audit row per change; CHECK no overdraft)
   ├─ Workflow cfplat-bank-settlement: load → [open review → waitForEvent(30 min) ◀─ /admin sendEvent] → settle → post-to-core
   ├─ Images binding → R2 cfplat-assets/bank/checks/   (synthetic check deposits)
   ├─ AI binding → AI Gateway demo-lab-gateway (route AI_GW_Demo, user=bank-customer → Workers AI; no tools)
   ├─ service binding LEDGER → cfplat-ztc LedgerApi → CfplatLedger container (start/status/stop)
   └─ Hyperdrive cfplat-ledger → Workers VPC cfplat-ledger-pg → Tunnel cfplat-ledger → cloudflared ┐ same
                                                                          Postgres 127.0.0.1:5432 ┘ container
```
- The core ledger has **no public address**: Postgres listens on loopback; cloudflared dials out; only Hyperdrive (via the VPC service) can reach it. The app role is SELECT + INSERT only.
- The core is ephemeral and rebuilt from D1 idempotently (`posting_ref txn-<id>`). Statement SELECTs may be served from Hyperdrive's cache (60 s); the reconciliation query calls `now()`, which Hyperdrive never caches.

### Restaurant (build-out 4, 2026-11-01)
`restaurant.md2labs.com` → Worker **`cfplat-restaurant`** (own Access app, JWT re-verified). Mobile ordering for a synthetic restaurant:
- **Menu:** KV `cfplat-cache` key `rest:menu:v1` (60 s read-through) → D1 `rest_menu`; menu art read from R2 `cfplat-assets/restaurant/menu/*.svg` inside the page request.
- **Cart + guest session:** random token in an HttpOnly cookie, SHA-256 stored in D1 `rest_guests`; cart in `rest_cart_items`. Orders are always read by (order id AND guest id).
- **Checkout:** server-side prices (8.75% demo tax + $1.99 fee), app DLP on the name field, Turnstile when the owner sets the secret (siteverify hostname pinned), payment = one of two labelled TEST methods (no card field). One D1 batch writes order + items + first event and empties the cart.
- **Fulfilment:** D1 → Queue **`cfplat-restaurant-orders`** → same Worker's consumer → Workflow **`cfplat-restaurant-order`** (instance `food-<order>`, so a redelivery cannot start a second one): simulated capture → *preparing* → `step.sleep('1 minute')` → *ready for pickup* → `step.sleep('1 minute')` → *delivered*. Every status change is a guarded one-step-forward UPDATE plus one event row in the same batch.
- **Tracking:** `/orders/<id>` polls `/api/orders/<id>` every 4 s (quiet: never animates a walk on the board); the Workflow's own steps animate the board. `/kitchen` is employee-only (server-side re-check).
- **Journey:** uses existing boxes only (Workers, KV, R2, D1, Turnstile, Queues, Workflows), so the multi-vendor view maps it automatically (Lambda, DynamoDB, S3, RDS, reCAPTCHA, SQS, Step Functions).

### AI Developer Studio (Phase 5, 2026-11-01)
`studio.md2labs.com` → Worker **`cfplat-studio`** (own Access app `97d554d4…`, JWT re-verified; model calls also need an e-mail claim, so service tokens cannot run models). Five pages:
- **Playground:** one curated Workers AI model, **streamed**. The Worker reads the Workers AI event stream, normalises it (`{t}` text, `{r}` reasoning, final `{done, usage, latency, first-token}`) and forwards only that; usage comes from the provider's own counters (neurons).
- **Compare:** one prompt to ≤ 3 models in parallel (non-streaming, comparable latency). Gateway log IDs are not matched for parallel calls (they share one binding object), so Compare never claims a cache hit.
- **Knowledge base (RAG):** R2 `cfplat-assets/studio/kb/*.md` (6 synthetic handbook docs) → chunk by heading → `@cf/baai/bge-base-en-v1.5` (768 dims) → Vectorize **`cfplat-studio-kb`** (cosine; vectors + `{doc, ord}` only) and D1 **`studio_chunks`** (text). Question → embed → top 4 → `llama-4-scout` with numbered sources fenced as *data, not instructions*; citations are checked against the real source count. Optional "answer without retrieval" for contrast. Re-index button on Home, Knowledge base and (when empty) Agent; a cron (`*/15 * * * *`) builds the index automatically when it is empty. One run per 10 min, claimed atomically in D1.
- **Agent:** `llama-4-scout` function calling, ≤ 4 model turns, ≤ 3 tool calls per turn, final turn without tools. Tools are **read-only**: `search_knowledge_base` (Vectorize + D1, ≤ 3 per task), `get_menu` (D1 `rest_menu`), `get_store_products` (D1 `products` + `inventory`). Unknown tool names are refused; arguments are parsed defensively (string values ≤ 80 chars).
- **Usage:** last 24 h from D1 `studio_runs` (one row per model call: mode, model, status, tokens, neurons, latency, cache flag, pseudonymous actor hash). No prompt or reply text is stored by the Studio.
- **Guardrails, in order:** Access → Origin + JSON content-type + 16 KB body cap → app DLP (`validateSyntheticField`, never echoed) → budget (15 calls/min/user, 600/day Studio-wide, checked for the whole action before the first call) → **Llama Guard 3** (`@cf/meta/llama-guard-3-8b`, fails closed, user can switch it off) → model.
- **Every call** (guard, embeddings, generation) goes through AI Gateway `demo-lab-gateway` with metadata `user=studio, app=Studio, assistant=AI Studio, persona=Studio user, mode=<mode>` (since 2026-11-03; was `app=studio, mode`); single calls read the gateway log afterwards for the cache flag.
- **Journey:** Vectorize box is now live (*studio knowledge base*); a guard block is red at Workers AI, a DLP or budget block is red at Workers. Workers box sub adds *studio*. The multi-vendor view maps Vectorize to Pinecone automatically.

### Journey audit (2026-11-01)
- **Every successful AI Gateway call ends at an LLM box:** Workers AI (sub *LLM · @cf models*, stat = the model that answered), Anthropic, OpenAI, or the new **Other LLM** box (any other AI Gateway provider, or *provider not reported*, said honestly). The Google Vertex box and its edge were **removed** (Vertex remains only as a competitor name in the multi-vendor view).
- **Device lane:** the Zero Trust column is ordered Access, WARP, Gateway, DLP, Tunnel. A faint lane Browser → WARP → Gateway → DLP → Tunnel is drawn on the board.
- **Policy feed (DELAYED-ANALYTICS):** `GET /api/policy-feed?since=` on cfplat-journey (memoised 20 s, window 1–30 min). Access logins/denials for cfplat apps come from the REST Access audit log (`/access/logs/access_requests`); Gateway policy hits for the WARP test identity come from GraphQL `gatewayL7RequestsAdaptiveGroups`. The board polls every 30 s (toggle *Policy feed*), and replays: Access deny → red at Access → block page via the response row; Access login → Access → edge response (redirect); Gateway block → Browser → WARP → Gateway → red back to the Browser (never reaches the edge or a Worker); DLP block → … → DLP; WARP-only private app login → … → Tunnel. Identity fields (e-mail, user ID, IP, device ID, ray) never leave the Worker. GraphQL `accessLoginRequestsAdaptiveGroups` returned no rows for cfplat apps, so it is not used.

## Two identity layers (non-negotiable)

1. **Outer — corporate Cloudflare Access**: `MyIdentity (Federated)` OIDC IdP at `your-team.cloudflareaccess.com`; policy allow `email_domain = @cloudflare.com`; MFA/OTP available; deny-by-default. All eight hostnames inherit via the zone-wide app (verify include rules) or get explicit apps.
2. **Inner — application identities**: synthetic users (`customer_id`, `demo-password-hashes`), clearly labeled SYNTHETIC DATA ONLY; no real PII collected (forms use synthetic generation buttons; free-text discouraged).

Workers validate the Access JWT (Cf-Access-Jwt-Assertion / CF Access cookie) on every request — see SECURITY_AND_PRIVACY.md.

## Data spine

- **D1 `cfplat-core`** — schema modules: `retail` (products, inventory, customers, carts, orders, order_items), `finance` (accounts, transactions, transfers, audit_log), `ai` (chat_threads), `platform` (scenario_configs, journey_events summary, users).
- **R2 `cfplat-docs`** — synthetic KB docs for RAG; **R2 `cfplat-media`** — generated product/branding images.
- **Vectorize `cfplat-studio-kb`** (Phase 5; replaces the planned `cfplat-rag`) — 768-dim `bge-base-en-v1.5` embeddings of the Studio handbook. Managed AI Search was not used (its billing starts 2026-12-01); the DIY pipeline stays inside included allocations.
- **KV `cfplat-cache`** — catalog cache, rate-limit counters, scenario state.
- **Queues `cfplat-events`** + **Workflows** — order fulfillment, transfer settlement, fraud-review steps.
- **AI Gateway `demo-lab-gateway`** (existing; rename-free reuse) — all model calls logged; unified cost/latency.
- **Workers AI models** — chat (gpt-oss-120b / glm-5.3-flash), embeddings (qwen3-embedding-0.6b), vision (llava), image (flux-1-schnell), whisper if voice demos added.

## Request Journey instrumentation (signature feature)

Real hops only, each labeled OBSERVED / DELAYED-ANALYTICS / CONFIG / SIM:

| Hop | Source of truth |
|---|---|
| DNS | zone config + `dns_records` API |
| TLS | zone SSL settings + cert data |
| WAF/Bot/DDoS/rate-limit | zone rulesets (read via API) + security events API (delayed) |
| Access | Access JWT claim inspection in Worker (observed live) + Access logs |
| Gateway/DLP | Gateway audit events (from test device) |
| Worker execution | Workers Logs + `ctx` timing + Workers Analytics Engine custom events (observed) |
| DO | DO WebSocket messages (observed, sub-second) |
| D1/KV/R2/Vectorize | Worker-side instrumentation + bindings latency (observed) |
| AI Gateway | gateway request logs + analytics (observed) |
| Cache | CF-Cache-Status header (observed) |
| Ray ID | `cf-ray` surfaced end-to-end (observed) |

Journey events flow: Worker → `cfplat-journey` Durable Object → WebSocket → UI timeline (animated graph mode + timeline mode + fullscreen presentation mode). Backend analytics (GraphQL/Security events) shown in a separate "delayed analytics" lane with timestamps.

## Rollback

Every phase is additive: new resources under `cfplat-`; no modification to existing resources without approval; each phase ships a documented teardown list (DEPLOYMENT_GUIDE.md).

## Journey board: AI Gateway indicators and browser-level client-side security (2026-11-02)
- **AI Gateway box:** APP DLP · GUARD · ROUTE chips. Each lights only from the Worker's own event detail (`ai.gateway.routing.appDlp`, `ai.guard.*`, `ai.gateway.routing.route`). AI Gateway's built-in Guardrails/DLP are not configured on demo-lab-gateway, so the chips represent the app-level checks: the synthetic-data DLP in the Worker before every AI call, Llama Guard in the Studio (through the gateway), and the dynamic route `AI_GW_Demo`. The answering provider box (Workers AI / Anthropic / OpenAI / Other) lights from `ai.provider.response.provider`.
- **Client-side security (client column, above Zaraz):** represents CSP enforcement in the browser. `response.sent` carries `csp: 'enforced' | 'monitor'` for HTML responses only (`cspDetail()` in `src/journey/emit.ts`, computed from the final response headers). Bank, Restaurant and Studio send enforced CSPs; the Store/portal do not yet (monitoring only).
- **Multi-vendor view:** one provider per function (see PRODUCT_COVERAGE_MATRIX). Sprawl numbers are derived from that mapping only.

## Build-out 7 (2026-11-02): restaurant event stream + concierge agent
```
checkout (Worker) ──D1 order──► Queue ──► Workflow (paid → preparing → ready → delivered)
      │                                        │ (inside each step, only on a real change)
      └──── K2 produce (binding ORDER_EVENTS) ◄┘
                    │  cfplat_restaurant_events · 24 h · records = {type, order_no, total_cents, at}
     cron 1/min + POST /stream/pull (employee) ─► HTTP consume+ack ×3 subscriptions
                    ├─ kitchen-display ─┐
                    ├─ loyalty ─────────┼─► D1 rest_stream_reads (idempotent PK) ─► /stream (employees)
                    └─ analytics ───────┘
Browser /concierge ──WS /agent/concierge──► Worker (Access JWT + guest cookie + Origin; instance = sha256(guest))
                                              └─► FoodConcierge DO (Agents SDK; SQLite state; hibernating WS)
                                                    ├─ app DLP + rate limit → AI Gateway (AI_GW_Demo) → Workers AI
                                                    └─ this.schedule(15 s) → D1 order status → push to the tab
```
Queues still hand each order to ONE consumer (the Workflow starter). K2 is the fan-out: every subscriber reads every record at its own pace and can replay within retention. The MCP portal (`mcp.md2labs.com`) is a separate Access-protected control plane for MCP clients, not on the request path.

## Wave 1 (2026-11-02): Browser Run, Artifacts, Basin
- **Browser Run (cfplat-bank):** Worker reads the caller's accounts/transactions from D1 → builds an escaped, self-contained statement (CSP `default-src 'none'`) → `env.BROWSER.quickAction('pdf', {html, rejectResourceTypes: all but document})` → PDF streamed back as an attachment. No `url` is ever passed, so the headless browser cannot reach Access-protected pages. Attempts are reserved in D1 `bank_pdf_renders` before the call.
- **Artifacts (cfplat-studio):** agent answers are stored server-side in D1 (`studio_agent_outputs`). Save → app DLP → Worker mints a 300 s write token → isomorphic-git (in-memory FS) shallow-clones `main` (or inits an empty repo) → commit `outputs/<slug>.md` → push → token revoked. Init vs clone is decided by the binding's `log()` (the repo's `last_push_at` stays null after git pushes). Reads use `repo.readFile({ref: sha, path})`. D1 `studio_artifact_commits` indexes versions.
- **Basin (cfplat-journey):** JourneyRoom DO → `toLakeRow` allow-list → `lakeRecord` (empty fields omitted, never null) → stream `cfplat_journey_events` (binding `LAKE`, HTTP ingest off) → pipeline `cfplat_journey_pipeline` → sink `cfplat_journey_lake` (Iceberg `journey.events`, R2 `cfplat-lake`, 60 s roll) → `/api/lake` runs 2 fixed Basin SQL queries over REST with a read-only, bucket-scoped token; result cached 10 min in DO storage, 12 refreshes/day budget.

## Wave 2 (2026-11-02): Sandboxes, AI Search
- **Sandboxes (cfplat-studio + cfplat-sandbox):** the agent loop gains tool `run_code`. Studio checks the code (≤ 2,000 chars, app DLP), reserves a run in D1 (`studio_sandbox_runs`, caps count attempts), reads a synthetic snapshot (≤ 40 menu items + ≤ 40 products) and runs it in the chosen sandbox:
  - **Isolate:** `env.LOADER.get('cfplat-sb-<sha256(code)>', …)` → Dynamic Worker with a fixed wrapper module + the model's module, `globalOutbound: null`, no bindings, `limits.cpuMs: 50`, 5 s timeout. Identical code reuses the same Worker.
  - **Linux microVM:** service binding `SANDBOX` → cfplat-sandbox `SandboxService.run(actor, code, data)` → DO `CodeSandbox` named `sb-<actor16>` → `ctx.container` (managed image `cloudflare/debian-trixie`, `lite`, `enableInternet: false`, idle 2 min) → `exec(['timeout','-s','KILL','10','node','-e',RUNNER,json], {user:'node', cwd:'/tmp'})`. cfplat-sandbox has no hostname; Studio has already verified the Access JWT, DLP and caps.
  - Output (JSON, ≤ 2,000 chars, ≤ 20 log lines) is DLP-screened, rendered with textContent only and returned to the model as data. Re-runs in the other sandbox reuse the server-stored code (own run, < 1 h), never browser-supplied code.
- **AI Search (cfplat-studio):** single-instance binding `AI_SEARCH` → `cfplat-studio-handbook` (built-in storage). Sync (button + cron): read R2 `cfplat-assets/studio/kb/*.md` → SHA-256 → upload only new/changed items (old item deleted first), state in `studio_aisearch_docs`. Query: `search({query, retrieval_type:'hybrid', max_num_results:4, query_rewrite off})` → chunks labelled with handbook title/heading → same `ragMessages` prompt → Llama 4 Scout via AI Gateway `demo-lab-gateway`. `engine=both` runs DIY and managed retrieval and returns both answers.
- **Journey:** new hops `sandbox` (events `sandbox.run.ok|failed`, `sandbox.output.withheld`, `sandbox.refused`, `app.sandbox.capped`) and `aisearch` (`aisearch.search`, `aisearch.items.synced`, `app.aisearch.capped`). Board boxes in the AI column under Artifacts (deploy pending).

## Demo Blog + Reference (2026-11-02)
- Served by cfplat-app on `portal.md2labs.com` (`/blog`, `/blog/<slug>`, `/reference`), so they inherit the portal's Access app and its employee-only check (`@cloudflare.com`, re-verified in the Worker). Content is data in `src/portal/blog.ts` and `src/portal/reference.ts`; `src/portal/pages.ts` renders it server-side with no client script.
- The shared layout's black utility bar has a second group (`DEMO_LINKS`) after the experiences: Demo Blog, Reference.

## Demo presets (2026-11-03)
- Reference cards (`src/portal/reference.ts`) carry `start`, `steps`, `why`, `watch`, `needs`. Rendered server-side by `src/portal/pages.ts`.
- Studio: `page()` in `src/studio/app.ts` appends `presetHtml(path, ?demo)` on GET. It emits a hidden `#st-demo` carrier plus a small applier that sets `.value` / `.checked` and the model select, then inserts a banner after `h1.page`.
- Journey: an IIFE after `build(); connect(); runner();` reads `view` (aws/gcp/ref → `setArch('vs')` + `setCloud`) and `phases=1` (`togglePhaseIds`).

## AI Gateway caching (2026-11-03)
All dynamic-route callers go through `runRoute` (`src/store/assistant.ts`), which sends `gateway: { id, metadata, cacheKey, cacheTtl: 300 }`. Studio's direct-model calls keep the gateway default key (they already hit). The Portal panel shows the cache result from the authoritative gateway log, the short key and a MISS reason; the board's AI Gateway event reads `cache HIT` / `MISS` / `MISS · follow-up`.


## AI Gateway footer (2026-11-03, session 3)
- `src/store/aigfooter.ts` has `routeFooter(res)` (route calls), `directFooter()` (Studio), `aigLogResponse()` (the `GET /api/aig/log/:id` handler), `gatewayChecks()` (guard/dlp for the Journey event) and `AIGF_ASSETS` (CSS + the `window.AIGF` client, textContent only, no backslashes/backticks).
- Flow: Worker → `runRoute` (reads `cf-aig-cache-status`, `cf-aig-log-id`, `cf-aig-step`, `usage.neurons`) → reply JSON `meta.aig` → `AIGF.mount()` under the bubble → ~2 s later `GET /api/aig/log/:id` → `fetchGatewayLog` (binding `getLog`) → summary with cached, step, cost, tokens, neurons, guardrails, dlp, identity → footer re-rendered as "verified".
- The HIT speed-up compares against the MISS latency stored in the browser per request fingerprint (hash only).

## AI Gateway policy layer (2026-11-03, session 4)
```
request (cf-aig-metadata: user · app · assistant · persona · tier)
  → demo-lab-gateway: auth → rate limit 50/60 s → spend limits (app=Portal rules) → DLP (Policy 2 BLOCK req) → Guardrails (BLOCK set) → cache
  → route AI_GW_Demo v0db7e34e:
       START → metadata.app ∈ {Store, Bank, Restaurant} ? Workers AI llama-4-scout
             : metadata.user == bob   ? Claude sonnet-5 › GPT-4o-mini › Workers AI
             : metadata.user == sarah ? GPT-4o-mini › Claude sonnet-5 › Workers AI
             : Workers AI llama-4-scout
```
Evaluation order inside the gateway is our reading of the docs, not observed. Code mirror: `ROUTE_CONFIG.appBranch` + `branches` (footer text only; the gateway decides).

## Journey path model (2026-11-03, session 5)
`REQ_PHASES` / `RESP_PHASES` = official phase order (badges). `REQ_PATH` / `RESP_PATH` = `filter(onPath)`: box st on | always | def, minus `PASS_THROUGH` (`apimit`). `SKIPPED` = the rest. The client draws edges between consecutive travelled boxes and routes around any box in between (`boxBetween`, `boxAbove`); the sprawl score, crossings and gaps derive from the travelled path.

## AI Gateway prompt screen (2026-11-04, session 6)
```
user message ──► screenPrompt: env.AI.run('@cf/meta/llama-3.2-1b-instruct', {messages:[{role:'user', content: message}], max_tokens:1},
                 {gateway:{id:'demo-lab-gateway', metadata, skipCache:true}})   ← Guardrails (P1 + S1–S14) and DLP on the message alone
   ├─ 424 / 2016 / "security configuration" → blocked: chat route NOT called; error kind guardrail|dlp; Journey event stage='prompt screen'
   ├─ other error → skipped (fail open)
   └─ passed ──► runRouteCall: dynamic/AI_GW_Demo with system prompt + history (Guardrails again on the whole request)
```
- `runRoute(ai, metadata, messages, { screen })` in `phase1/src/store/assistant.ts`; opt-in per caller (Portal, Store, Bank, Restaurant). `RouteResult.screen`; footer row via `screenRow()` in `aigfooter.ts`.

## API Shield: complete setup for every demo endpoint (2026-11-04, session 6) — CONFIG + journey DEPLOYED, schema rule in Log, owner pass pending
```
browser ──► Access (JWT → CF_Authorization cookie)
        ──► API Shield detect: operation match (66 ops, labels) + session id + schema check
              └─ sets cf.schema_validation.uploaded.violated, cf.llm.prompt.injection_score (cf-llm ops)
        ──► WAF custom rules: #0 AI Security (injection < 20 → Block, portal/store/bank chat)
                              #1 schema violation (Log → Block)
                              … cfplat skip rule (legacy demo rules skipped for cfplat hosts)
        ──► WAF rate limiting: per CF_Authorization (LLM 20 · writes 60 · reads 300 /min), per service token (M2M 120/min) → JSON 429
        ──► Worker (app limits, DLP, Turnstile, AI Gateway prompt screen + Guardrails)
```
- **Defence in depth:** edge rules return before the Worker runs, so the app never sees schema-invalid, rate-limited or injection-blocked requests once Block is on. App limits stay lower and authoritative; edge limits are a safety net set above them.
- **Restaurant concierge:** it is a WebSocket. After the upgrade, frames are invisible to the WAF, so only the upgrade request is labelled, rate-limited and schema-checked; prompts there rely on the AI Gateway prompt screen.

## Prompt screen in parallel (2026-11-04, session 6)
- `runRoute` starts the chat call and `screenPrompt` together. The screen decides: the reply is used only if the screen passed, otherwise it is discarded. Latency ≈ max(screen, chat) instead of their sum.
