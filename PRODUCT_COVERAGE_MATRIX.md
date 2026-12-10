# PRODUCT_COVERAGE_MATRIX.md

Source of truth: https://developers.cloudflare.com/directory/ (enumerated 2026-11-01) and https://www.cloudflare.com/products/.
Statuses: **IN-USE** (verified live in account) · **AVAIL** (entitlement/platform available, we will create) · **VERIFY** (probe pending) · **SIM** (honest architectural demonstration — no live claim) · **N-A** (not applicable / excluded with reason).

## Compute & Developer Platform

| Product | Docs | Status | Planned integration (phase) | Cost |
|---|---|---|---|---|
| Workers | /workers/ | IN-USE (8 scripts) | All applications + APIs as modular Workers under `cfplat-*` (2,6) | $0 (Workers Paid inferred active) |
| Pages | /pages/ | IN-USE (1 project) | Not for new builds — Workers unified (note per migration guide) | $0 |
| Durable Objects | /durable-objects/ | AVAIL | `cfplat-journey` DO: real-time request-journey broadcast via WebSockets + scenario controller state (3) | incl. Workers Paid |
| Queues | /queues/ | IN-USE (1 other queue) | `cfplat-events`: order/transfer/fulfillment async events (2,6) | incl. |
| Workflows | /workflows/ | AVAIL | Checkout fulfillment + fraud-review multi-step orchestration (2,6) | incl. |
| Containers | /containers/ | **LIVE (cfplat)** | `cfplat-ztc`: offline CLI container (managed image, durable_object policy beta, outbound interception adds the service token via a broker) + cloudflared connector container (4C). AI Studio code interpreter still planned (5) | usage-billed; lite, on-demand, auto-stop |
| Browser Run / Rendering | /browser-run/ | **LIVE (Wave 1)** | Bank statement PDFs: `quickAction('pdf')`, inline HTML only, no network (cfplat-bank) | Workers Paid: 10 browser-h/mo incl. |
| Sandboxes / Dynamic Workers | /sandbox/, /dynamic-workers/ | **LIVE (Wave 2)** | Studio agent tool `run_code`: model-written JS on a synthetic menu/products snapshot, in a Dynamic Worker isolate (`LOADER`, no network, 50 ms CPU) or a Linux microVM (cfplat-sandbox Container, managed image, internet off), with a toggle and a "same code in the other sandbox" re-run | Containers + Dynamic Workers usage (within allowances at the caps) |
| Workers for Platforms | /cloudflare-for-platforms/workers-for-platforms/ | SIM | Documented multi-tenant storefront architecture slide only (8) | N-A live |
| Workers VPC | /workers-vpc/ | VERIFY | Documented as 2026 capability (7) | N-A |
| Workers Observability / Logs | /workers-observability/ | IN-USE | Real tracing for Request Journey (3) | $0 |
| Cloudflare CLI / Wrangler | /cf/ | IN-USE | Deployment tooling throughout | $0 |
| Flagship (feature flags) | /flagship/ | VERIFY | Controlled demo-scenario toggles (2) | verify |

## Storage & Data

| Product | Docs | Status | Planned integration | Cost |
|---|---|---|---|---|
| D1 | /d1/ | IN-USE (3 other DBs) | `cfplat-core`: customers, products, inventory, orders, accounts, transactions, audit (2) | free tier |
| KV | /kv/ | **LIVE (cfplat)** | `cfplat-cache`: catalog read-through cache (60 s TTL, invalidated on stock change) · journey `kv.*` events (3.5) | free |
| R2 | /r2/ | **LIVE (cfplat)** | `cfplat-assets`: 12 product SVGs read inside each page request + `/media/products/*` (3.5); AI documents bucket later (5) | free tier |
| Vectorize | /vectorize/ | **LIVE (cfplat, Phase 5)** | `cfplat-studio-kb` (768, cosine): Studio RAG + agent `search_knowledge_base`; 4 other indexes untouched | $0 (included dims) |
| Hyperdrive | /hyperdrive/ | IN-USE (Phase 6; go-live after owner secrets) | Bank core ledger: Hyperdrive → Workers VPC → Tunnel → Postgres in a Container | $0 |
| Cache Reserve | /cache/advanced-configuration/cache-reserve/ | N-A | Billable; skip | — |
| Artifacts | /artifacts/ | **LIVE (Wave 1, beta)** | Studio "Save to Artifacts": versioned agent outputs in repo `cfplat-studio-outputs` (isomorphic-git) | 10k ops + 1 GB free; billing from 2026-11-12 |
| Basin / Basin Catalog / Basin SQL | /basin* | **LIVE (Wave 1)** | Journey events → stream → Iceberg `journey.events` in R2 `cfplat-lake` → fixed Basin SQL on journey.md2labs.com/lake | free ingest; SQL 10 GB scanned incl. |
| K2 | /k2/ | VERIFY (new) | Durable event stream for journey telemetry (7) | verify |

## Artificial Intelligence

| Product | Docs | Status | Planned integration | Cost |
|---|---|---|---|---|
| Workers AI | /workers-ai/ | **LIVE (cfplat)** (25+ models) | Storefront Shopping Assistant (llama-4-scout via AI Gateway), Internal AI Alex branch, bank assistant, **Studio** (6 curated text models, streaming, Llama Guard 3, bge-base embeddings, function calling) (3.6, 5, 6) | neurons; 10k/day free per account |
| AI Gateway | /ai-gateway/ | **LIVE (cfplat)** | `demo-lab-gateway` dynamic route `AI_GW_Demo` serves two apps: the storefront Shopping Assistant (`user=shopper` → else branch, Workers AI) and the portal Internal AI assistant (personas → per-role branches, fallbacks, cache, logs, cost panel, gateway-log verification) (3.5/3.6) | $0 (provider tokens separate) |
| Agents SDK | /agents/ | AVAIL | Phase 5 agent is a plain bounded tool loop in a Worker (stateless, read-only); an Agents SDK version (state, WebSocket) stays on the roadmap | $0 |
| Agent Memory | /agent-memory/ | VERIFY (new) | Persistent assistant memory demo (5) | verify |
| AI Search (AutoRAG) | /ai-search/ | **LIVE (Wave 2)** | Studio Knowledge base "Managed" mode: instance `cfplat-studio-handbook` (built-in storage, hybrid retrieval) beside the DIY Vectorize RAG; "Both" shows them side by side; generation stays on Llama via AI Gateway | billed from 2026-12-01 (within the included tier at the caps) |
| AI Controls | /cloudflare-one/access-controls/ai-controls/ | VERIFY | MCP endpoint + Access policy for AI tool traffic (5,7) | $0 |
| AI Crawl Control | /ai-crawl-control/ | IN-USE (`ai_bots_protection: block` on 2 zones) | Security story: blocking AI scrapers (7) | $0 |
| Web Search API | /web-search/ | VERIFY | Grounding the assistants in Studio (5) | verify |
| AI Security for Apps (Firewall for AI) | (security center docs) | VERIFY (Enterprise zone) | Guardrail demo on assistant endpoints (7) | verify |

## Zero Trust & SASE

| Product | Docs | Status | Planned integration | Cost |
|---|---|---|---|---|
| Access | /cloudflare-one/access-controls/ | **LIVE (cfplat)** (29 apps) | Per-app apps + JWT validation in every Worker; zt.md2labs.com JWT inspector + policy evaluation; path-scoped Service Auth app `cfplat-api-m2m` for machine-to-machine (token pending) (1, 4A) | $0 |
| Gateway | /cloudflare-one/traffic-controls/ | **LIVE (cfplat)** (9 rules, 3 locations) | `cfplat-demo-block-social` (7020, category 149) + `cfplat-demo-dlp` (7010), test identity only, ahead of the existing isolate rule; hits in the journey DELAYED lane via `gatewayL7RequestsAdaptiveGroups` (4B) | $0 |
| DLP | /cloudflare-one/data-loss-prevention/ | **LIVE (cfplat)** (14 profiles, 1 enforcement rule) | Custom profile `cfplat-demo-confidential` (synthetic marker) enforced by Gateway HTTP block; upload test at zt.md2labs.com/device (4B) | included (seat-based) |
| Cloudflare One Client (WARP) | /cloudflare-one/team-and-resources/devices/ | IN-USE (Warp Login App) | Test-device enrollment + Gateway steering demo (4) | $0 |
| Device Posture | /cloudflare-one/reusable-components/posture-checks/ | IN-USE (1 rule) | Posture-gated Access policy demo (4) | $0 |
| Tunnel | /tunnel/ | **LIVE (cfplat)** (4 tunnels; 3 existing down, untouched) | `cfplat-private`: cloudflared in a Container, hostname route `wiki.private.md2labs.com` (WARP only, no public DNS) behind an Access private-hostname app (4C) | $0 (Tunnel) |
| Browser Isolation | /cloudflare-one/remote-browser-isolation/ | IN-USE (configured) | Demo: isolate social-media category → screenshot-worthy (4) | seats |
| CASB | /cloudflare-one/integrations/cloud-and-saas/ | VERIFY | Documented posture scanning demo (7) | verify seats |
| Digital Experience Monitoring | /cloudflare-one/insights/dex/ | VERIFY | Probe latency from enrolled device (7) | verify |
| Cloudflare Mesh | /mesh/ | VERIFY (new) | 2026-catalog briefing item (8) | verify |

## Application Security

| Product | Docs | Status | Planned integration | Cost |
|---|---|---|---|---|
| WAF (managed + custom) | /waf/ | IN-USE (all zones) | Storefront attack scenarios (SQLi/XSS/OWASP managed rules) on demo hostnames (2,7) | included Enterprise |
| WAF response rules / full transaction detection | /waf/ (blog 2026-10-21) | **PRESENT (managed default)** | "Cloudflare Managed Response Firewall Default" runs by default on md2labs.com (`http_response_firewall_custom`); journey box `wafresp` on the response path (position inferred §); no custom response rules (3.7) | included |
| WARP / device posture | /cloudflare-one/team-and-resources/devices/ | **LIVE (cfplat)** | Windows VM enrolled as the test identity; Access app `cfplat-zt-device` requires the `Gateway` posture check (4B) | $0 (seat) |
| DDoS Protection | /ddos-protection/ | IN-USE (ddos_l7 rulesets) | Story + rate-based adaptive demo (7) | included |
| Rate Limiting | /waf/rate-limiting-rules/ | IN-USE (Enterprise) | Checkout/login brute-force demo (7) | included |
| Bot Management / AI Crawl Control / Precursor | /bots/ | IN-USE | Journey v5: Bot Management score OBSERVED (scored, not enforced on cfplat hosts); AI Crawl Control box (block); Precursor box ON (owner-confirmed). Bot fight demo (7) | included |
| Turnstile | /turnstile/ | IN-USE (2 widgets) | Reuse `md2labs.com (Spin)` on storefront signup/checkout (2) | free |
| API Shield | /api-shield/ | VERIFY (operations API 400; session id `x-session-id` set) | Journey v5 shows detection + mitigation phase boxes (CONFIG). Discovery/schema demo after entitlement check (7) | verify |
| Client-side security (Page Shield) | /client-side-security/ | **IN-USE** (enabled on md2labs.com) | Journey v5 response-row box: sampled CSP report-only header, reports to csp-reporting.cloudflare.com (CONFIG, never blocks) (3.6) | included Enterprise |
| Leaked Credentials Detection | /waf/detections/leaked-credentials/ | VERIFY | Login-check demo (7) | verify |
| Challenges | /cloudflare-challenges/ | AVAIL | Managed-challenge on suspicious paths (7) | $0 |

## Networking & Performance

| Product | Docs | Status | Planned integration | Cost |
|---|---|---|---|---|
| Registrar | /registrar/ | IN-USE (3 domains) | Story only — not an HTTP hop (clarified in journey viz) | cost renewal |
| DNS | /dns/ | IN-USE | New demo records + DNS-resolver hop in journey viz (1) | $0 |
| CDN / Cache | /cache/ | IN-USE | Catalog image caching demo + cache HIT/MISS in journey (2) | $0 |
| SSL/TLS | /ssl/ | IN-USE (full; min TLS hardening flag) | TLS hop story + certificate transparency (1) | $0 |
| Smart Shield | /smart-shield/ | AVAIL | Origin protection story (7) | $0 |
| Speed | /speed/ | AVAIL | RUM on storefront (7) | $0 |
| Argo Smart Routing | /argo-smart-routing/ | N-A (billable) | Skip unless approved | $5/mo |
| Load Balancing / Health Checks | /load-balancing/ | VERIFY | Echo-east/west origins already exist → LB demo possible (7) | verify |
| Waiting Room | /waiting-room/ | VERIFY | Flash-sale scenario on storefront (7) | verify (Enterprise) |
| Spectrum | /spectrum/ | N-A | TCP app not in scope | — |
| Magic Transit / WAN / Network Firewall | | N-A | Enterprise network products — documented only (8) | — |
| Cloudflare WAN / One Appliance / Mesh | | N-A/SIM | Documented (8) | — |

## Analytics & Observability

| Product | Docs | Status | Planned integration | Cost |
|---|---|---|---|---|
| GraphQL Analytics API | /analytics/graphql-api/ | VERIFY (token scope check) | Journey dashboard: zone-level request analytics (3) | $0 |
| Workers Analytics Engine | /analytics/analytics-engine/ | AVAIL | Custom journey event telemetry (3) | free |
| Log Explorer / Workers Logs | /observability/logs/ | AVAIL | Admin security dashboard (4,7) | free |
| Security analytics | (security-center) | VERIFY | Attack-scenario dashboards (7) | verify |
| Radar | /radar/ | AVAIL (public) | Context slides on Internet trends (8) | $0 |

## Media & Integrations

| Product | Docs | Status | Planned integration | Cost |
|---|---|---|---|---|
| Images | /images/ | IN-USE (Phase 6) | Bank check deposits: `info()` + 2 transforms → R2 (store art stays SVG) | $0 at caps |
| Stream | /stream/ | AVAIL (7 private videos) | Demo scenario explainer videos w/ signed URLs (8) | low usage |
| Realtime / TURN / SFU / MoQ | /realtime/ | N-A | No live AV use case — documented only | — |
| Zaraz | /zaraz/ | VERIFY | Third-party tool management on storefront (7) | free tier |
| Web Analytics | /web-analytics/ | IN-USE (Pages project) | Public-page analytics (7) | free |
| Email Service / Routing | /email-service/ | VERIFY | Order-confirmation to synthetic inbox; OTP fallback (7) | free tier |
| Web3 / Monetization Gateway / Wallets / OHTTP / Time Services / Privacy Pass / Key Transparency | 2026 catalog | N-A / SIM | Catalog briefings only (8) | — |

## Excluded by instruction

Enterprise email security (Area 1), Brand & fraud protection (brand-protection), Cloudforce One threat intel (docs-only mention), Consumer 1.1.1.1/WARP personal — documented as non-applicable where useful.

**Live-integration target count: ~40 products with at least a verified or planned-live integration; ~15 SIM/2026-catalog briefings; enterprise-only network products documented honestly as N-A.**

## Customer-profile gap analysis (2026-11-01)
Services added to the journey after mapping one enterprise's vendor stack (anonymized). Status is from live API checks on this account.
| Service | Journey box | Status | Evidence |
|---|---|---|---|
| Zaraz (consent) | client · `zaraz` | **CONFIG on** | zone Zaraz config: 1 tool, consent on; `/cdn-cgi/zaraz/s.js` served on store pages (zone analytics) |
| Leaked credentials detection | pre-security · `leaked` (request path) | **CONFIG on** | `leaked-credential-checks: enabled` |
| Log Explorer | data center · `logx` | **CONFIG on** | datasets `http_requests`, `dns_logs` enabled |
| Argo Smart Routing + Tiered Cache · Aegis | cdn · `argo` | **CONFIG, N/A here** | both on for the zone; cfplat hosts have no origin fetch. Aegis not verified |
| Spectrum | network · `spectrum` | PLANNED | 0 apps |
| Cloudflare WAN | network · `wan` | PLANNED | no sites / IPsec tunnels |
| Email Security | zero trust · `emailsec` | PLANNED | entitled (active on another domain) |
| CASB | zero trust · `casb` | PLANNED | 0 integrations |
| Load Balancing | cdn · `lb` | PLANNED | 8 existing pools (not ours), 0 zone LBs |
| Email Service (sending) | compute · `emailsvc` | PLANNED | sending API 404 |
| Images | storage · `images` | **LIVE (Phase 6)** | cfplat-bank check deposits |
| Hyperdrive | storage · `hyperdrive` | **LIVE (Phase 6, bound 2026-11-02)** | config `cfplat-ledger` `a2551a87…` via VPC service `cfplat-ledger-pg`, binding `CORE` on cfplat-bank |
| AI Gateway → other providers | third-party · `aiother` ("Other LLM") | LIVE box (lit only when a response names another or no provider) | replaced the Vertex box, removed 2026-11-01 |
Also confirmed on the zone (already represented by the DNS box): Foundation DNS, advanced nameservers and multi-provider DNS are on.

Phase 6 additions also exercised: Workflows `waitForEvent`/`sendEvent` (human-in-the-loop), Workers VPC (TCP service), Cloudflare Tunnel in a Container as a database path, D1 batch transactions with CHECK constraints, Containers (third class `CfplatLedger`, basic).

## Restaurant + journey audit (2026-11-01)
| Product | Where | Status |
|---|---|---|
| Workers + custom domain | `cfplat-restaurant` → restaurant.md2labs.com | LIVE |
| Access (self-hosted app, JWT re-verified) | `cfplat-restaurant` app | LIVE |
| D1 batch transactions | `rest_*` tables (order + items + event + cart clear in one batch; guarded status changes) | LIVE |
| KV read-through cache | `rest:menu:v1`, 60 s | LIVE |
| R2 | `restaurant/menu/*.svg` read in the page request | LIVE |
| Queues (producer + consumer in one Worker) | `cfplat-restaurant-orders` | LIVE |
| Workflows `step.sleep` | `cfplat-restaurant-order` (1 min kitchen, 1 min courier) | LIVE |
| Turnstile (siteverify + hostname pin) | checkout | CONFIG until the owner sets the secret |
| Access audit logs → board | `/api/policy-feed` (DELAYED-ANALYTICS) | LIVE once the token has Access: Audit Logs Read |
| Gateway HTTP analytics → board | device lane (WARP → Gateway → DLP) | LIVE (DELAYED-ANALYTICS) |

## Phase 5 — AI Developer Studio (2026-11-01)
| Product / feature | Where | Status |
|---|---|---|
| Workers AI streaming (SSE, normalised in the Worker) | `/playground` | LIVE |
| Workers AI reasoning models (`reasoning_content` shown separately) | Qwen3 30B A3B, Gemma 4 26B A4B | LIVE |
| Workers AI function calling | `/agent` (llama-4-scout, 3 read-only tools, ≤ 4 turns) | LIVE |
| Llama Guard 3 (`@cf/meta/llama-guard-3-8b`) | every Studio prompt, fails closed, toggle | LIVE |
| Embeddings (`@cf/baai/bge-base-en-v1.5`, 768) | KB index + queries | LIVE |
| Vectorize (upsert, deleteByIds, query) | `cfplat-studio-kb` | LIVE (first index = owner click) |
| R2 as the document source | `studio/kb/*.md` | LIVE |
| D1 (chunk text, usage ledger, atomic index claim) | `studio_*` | LIVE |
| AI Gateway (logs, cache flag from the log, metadata per mode) | `demo-lab-gateway` | LIVE (existing gateway) |
| App DLP before inference | `validateSyntheticField` on every prompt | LIVE |
| Journey: Vectorize box | board | LIVE (was CONFIG) |
| Cron Triggers | cfplat-studio `*/15 * * * *`: builds the KB when empty | LIVE |
| Gateway HTTP category block (Sports) | `cfplat-demo-block-sports` 7030, test identity | LIVE (2026-11-02) |

## Multi-vendor mapping v2 (2026-11-02): one provider per function
| Function (boxes) | Generic AWS/GCP profile | Reference enterprise |
|---|---|---|
| Network DDoS (ddos4) | Akamai Prolexic | AWS Shield Standard |
| Edge TLS, rules, CDN, edge compute, route optimisation (tls, rpre, rcfg, rpost, cache, snippets, argo, errors, mtresp, rhtr, compress) | Akamai (edge TLS + DigiCert, Property Manager, Ion, EdgeWorkers, SureRoute) | Amazon CloudFront (+ Functions, Lambda@Edge) |
| WAF, HTTP DDoS, rate limiting (ddos7, wafc, wafm, rlresp) | Akamai App & API Protector | AWS WAF |
| Response-side WAF, response data leaks (wafresp, sdd) | **gap** (not documented for the edge WAF) | **gap** |
| Bots (bots, precursor) | HUMAN (edge enforcer + sensor) | AWS WAF Bot Control / gap |
| ZTNA, SWG, DLP (access, gateway4, dlp4, warp4, tunnel4) | Zscaler (ZPA + Okta, ZIA, Zscaler DLP, ZCC, App Connector) | SonicWall CSE + Okta, Fortinet (confirmed, two agents) |
| CASB (casb) | Microsoft Defender for Cloud Apps (API mode) | Wiz (partial) |
| Client-side (csp, cspc) | Jscrambler | gap |
Removed: Imperva, Fastly, F5 (LTM, iRules, Advanced WAF, NGINX), Netskope, AWS Shield Advanced, AWS Global Accelerator, plus the reference profile's prior WAF.

| Cloudflare capability | Board box | Status |
|---|---|---|
| Client-side security (CSP enforced in the browser) | `cspc` (client column) | **LIVE** for Bank/Restaurant/Studio (enforced app CSP); Store = monitoring only. Content security rules: 0. Client-Side Security Advanced **is entitled** on md2labs.com (`page_shield.zone_advanced: true`, zone entitlements API 2026-11-02); no rules configured yet |
| AI Gateway Guardrails / DLP | AI Gateway chips | **CONFIGURED** on demo-lab-gateway (CONFIG, session 4, 2026-11-03): Guardrails S3/S4/S11/S12 + P1 BLOCK (prompt + response), S1/S9/S10 and others FLAG (owner-set 2026-11-03 22:59 UTC); prompt screen of the user's message alone (session 6, 2026-11-04); DLP Policy 1 FLAG on request + response (8 profiles) + Policy 2 BLOCK on request (secrets, ID numbers, financial). Chips also show app-level DLP / Llama Guard / dynamic route |

## Wave 1 status (2026-11-02)
| Product | Where | Status |
|---|---|---|
| K2 (durable log, beta) | Restaurant: order lifecycle stream → kitchen-display / loyalty / analytics subscriptions; Journey box `k2` | **LIVE (produce)**, consumers wait on owner secret `CFPLAT_K2_TOKEN` |
| Agents SDK | Restaurant `/concierge`: FoodConcierge (DO + SQLite state, hibernating WebSocket, `schedule()`); Journey box `agents` | **LIVE** (live E2E pending) |
| MCP server portals | `https://mcp.md2labs.com/mcp` aggregating 7 Cloudflare MCP servers behind Access, Code Mode opt-in, Gateway-logged | **CONFIG LIVE**; 5 OAuth servers need a one-time owner authentication |
| AI Security for Apps (Firewall for AI) | planned for the store/bank/restaurant assistants | **BLOCKED: not entitled** (Enterprise paid add-on; API 403 13101) |
| Browser Run · Basin · Artifacts | Bank statements · Journey analytics · Studio outputs | ✅ LIVE + owner-tested 2026-11-02 |
| Sandboxes · AI Search | Studio agent `run_code` · Studio Knowledge base "Managed" | 🟨 LIVE in Studio 2026-11-02 (owner test pending; board deploy pending approval) |
| Stream · RealtimeKit | Wave 3 (billable; ask first) | PLANNED |
| Cloudflare OS ↔ MCP portal | gatekeeper-mcp-portal on the existing CFOS instance | **LIVE** 2026-11-02 (rehearsed first; MCP connect verified on the rehearsal by the owner) |

## Wave 1 delivered (2026-11-02, owner-tested)
| Product | Where | Journey box | AWS / GCP equivalent | Reference profile |
|---|---|---|---|---|
| Browser Run | cfplat-bank `POST /statements/pdf` | AI column, `browserrun` | Lambda + Chromium / Cloud Run + Chrome | gap (no headless browser service) |
| Artifacts | cfplat-studio `/artifacts`, Agent → Save | AI column, `artifacts` | S3 Versioning / GCS versioning (versions, not Git) | gap (no versioned artifact repo) |
| Basin (Pipelines + Catalog + SQL) | cfplat-journey (DO tee) + `/lake` | compute column, `basin` | Firehose + S3 Tables / BigQuery (Iceberg) | Vector → Databricks (inferred) |
None of the three is on the scored store path, so sprawl scores are unchanged.

## Wave 2 delivered (2026-11-02; owner test pending)
| Product | Where | Journey box | AWS / GCP equivalent | Reference profile |
|---|---|---|---|---|
| Sandboxes (Dynamic Workers + Containers) | cfplat-studio Agent → `run_code`, toggle Isolate / Linux microVM; Linux side in cfplat-sandbox (no hostname) | AI column, `sandbox` | Bedrock AgentCore Code Interpreter / Agent Engine Code Execution | gap (no code sandbox for agents) |
| AI Search | cfplat-studio Knowledge base → Retrieval: Managed / Both | AI column, `aisearch` | Bedrock Knowledge Bases / Vertex AI RAG Engine | gap (no managed RAG / search) |
Neither is on the scored store path, so sprawl scores are unchanged; the Reference header shows 9 gaps. Board boxes are built and reviewed but **not deployed** until the owner approves the screenshots.

## Reference page (2026-11-02)
`portal.md2labs.com/reference` is the customer-facing summary of this matrix: 44 products with Developer Docs and demo links. Keep both in step when a product is added (test/portal.test.ts requires the core products to be listed).

## Reference cheat sheet (2026-11-03)
Every product row used in the demo now has a start link on `/reference`. When adding a product, add its `start` and `steps` too (test/portal.test.ts checks hosts and Studio preset keys).

## AI Gateway caching (2026-11-03)
Caching is now demonstrable on the dynamic route and already on Studio's direct calls. The dynamic route caches via the binding's universal method to the compat endpoint, verified 2026-11-03 21:48 UTC. The earlier explicit-cache-key attempt on `env.AI.run` did not cache. Guardrails (P1 BLOCK) and DLP (FLAG) on `demo-lab-gateway` are live and visible in the logs.


## AI Gateway footer + identity (2026-11-03, session 3)
| Capability | Where shown | Label |
|---|---|---|
| Caching (HIT/MISS, N× faster) | footer under every chatbot reply | OBSERVED (response header, then gateway log) |
| Dynamic routing (rule, served provider, step) | footer | CONFIG (route snapshot) + OBSERVED (log step) |
| Cost | footer | estimate → OBSERVED (gateway log) |
| Custom metadata identity (app / assistant / persona) | footer + gateway dashboard logs | OBSERVED once the first post-deploy log is checked |
| Guardrails / DLP outcome | footer + Journey GUARD chip | OBSERVED when the log reports it; otherwise CONFIG |

## AI Gateway policy (2026-11-03, session 4)
| Capability | Status |
|---|---|
| Spend limits (per custom metadata) | **CONFIGURED**: 4 Portal rules (Bob $5, Sarah $0.50, Portal $3, Claude $0.10 per 24 h). Footer shows the matching rules |
| Dynamic routing on custom metadata | **CONFIGURED**: route v`0db7e34e` branches on `metadata.app` first, then `metadata.user` |
| Guardrails BLOCK / DLP BLOCK | **CONFIGURED** (see the row above). Guardrails P1 block OBSERVED 2026-11-04 (Store, 424 / 2016); a misspelled injection was missed (S1 FLAG only), so the prompt screen was added; screen block NOT yet OBSERVED. DLP block NOT yet OBSERVED |
| Budget-driven route fallback | **CONFIGURED**, documented behavior, NOT yet OBSERVED |

## Journey path honesty (2026-11-03, session 5)
Boxes shown but not travelled (CONFIG off / n/a / pass-through): Waiting Room, Configuration + Origin Rules, API Shield mitigate, post-security Rules (Bulk Redirects, Managed Transforms, Request Header Transform), Cache Rules, Snippets, Cloud Connector, Custom Errors, Managed Transforms (response), Response Header Transform, Response rate limiting, Logpush custom fields.

## AI Security for Apps at the edge (2026-11-04, session 6) — CONFIG, owner test pending
- Owner: entitlement `firewall_for_ai.allowed = true` on md2labs.com; AI Security for Apps enabled; WAF custom rule #0 "md2labs Injection Score lt 20 [Block]" (14:14 UTC).
- Fixed (owner approved): rule #0 expression `http.host wildcard r"md2labs.com"` matched only the apex, so it never fired on the demo hosts. Now `(http.host in {"portal.md2labs.com" "store.md2labs.com" "bank.md2labs.com"} and cf.llm.prompt.injection_score lt 20)`, action Block, still before the cfplat skip rule (#4, which skips the rest of the custom ruleset). Ruleset `11daf74f…` v69 → v70. Backup: `backups/md2labs_waf-custom-rule0_2026-11-04_pre-fix.json`.
- Added Web assets operations, label `cf-llm`: `POST portal.md2labs.com/api/ai` (`836ab2f3…`), `POST store.md2labs.com/api/shop-assistant` (`55634dd1…`), `POST bank.md2labs.com/api/assistant` (`ce8d95a0…`). Unlabeled requests score 100 (not scored), so without labels nothing is blocked.
- Billing: $0.50 per 1,000 clean LLM requests (internal PRD, Mini PRD: Entitlement for AI Security). Restaurant concierge (WebSocket) is not covered at the edge; it keeps the AI Gateway prompt screen.
- Rollback: PATCH rule `a34f40bd…` with the backed-up expression; `DELETE /zones/…/api_gateway/operations/{id}` for the three ids.

## API Shield: complete setup for every demo endpoint (2026-11-04, session 6) — CONFIG + journey DEPLOYED, schema rule in Log, owner pass pending
| Capability | Status | Evidence |
|---|---|---|
| Endpoint management (Web assets) | **CONFIG** | 66 cfplat operations saved (zone total 69) |
| Labels (managed + user) | **CONFIG** | cf-llm ×8, cf-log-in, cf-sign-up, cf-add-cart, cf-purchase, cf-add-payment, cf-check-value, cf-api-endpoint; 22 `cfplat-*` |
| Session identifiers | **CONFIG** | `CF_Authorization` cookie, `cf-access-client-id` header, `x-session-id` header |
| Schema validation | **CONFIG (Log)** | 8 uploaded schemas enabled; WAF rule `7b7f9339…` logs `cf.schema_validation.uploaded.violated`; Block after a clean pass |
| Rate limiting per session | **CONFIG** | 4 rules in `677a3b9f…` (20 / 60 / 300 per session, 120 per token), JSON 429 |
| AI Security for Apps | **CONFIG + OBSERVED by owner** | rule #0 injection_score < 20 Block on portal/store/bank chat |
| Volumetric Abuse Detection | **DELAYED-ANALYTICS** | recommendations need accrued session traffic |
| Sequence analytics / mitigation | **PLANNED** | not configured |
| Journey boxes | **CONFIG** text | apidet / WAF rows / apimit notes updated (journey `3a275051`); apimit still pass-through |

Supersedes the earlier "API Shield: VERIFY (operations API 400)" and "AI Security for Apps: BLOCKED: not entitled" rows above.
