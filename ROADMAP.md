# ROADMAP.md — Phased Delivery

Each phase: objective → reuse → security gate → approval → implement → automated tests → authorization/security tests → deploy → verify → document → approval to proceed. Failed tests are never silently skipped.

## Phase 0 — Discovery & security planning ✅ (complete — see PROJECT_STATUS.md)

## Phase 1 — Secure foundation *(blocked on approvals)*
**Objective:** Access boundary proven BEFORE any app exists.
1. (read-only) Full Access policy JSON for `md2labs.com`, `example-appsec.com`, `All Workers` apps; re-read include values properly.
2. Create dedicated Access apps for `store/bank/portal/studio/journey/zt/api .md2labs.com` (only if zone-wide include rules don't already cover): allow `email_domain @cloudflare.com`, deny-everyone trailing policy, session duration, MFA where supported.
3. DNS records for the 8 hostnames → proxied; create scaffold Workers `cfplat-app/-api/-portal` returning a locked-down "Phase 1 stub" (Access JWT validated server-side).
4. Secrets: nothing stored yet except placeholder; scoped deploy via current OAuth session.
5. Security tests: negative test unauthenticated curl → Access redirect/deny for EVERY hostname; positive test with your authenticated session; JWT aud check unit test; no public endpoint without a green negative test.
**Deliverable:** VERIFICATION.md entry per hostname (expected/actual). **Rollback:** delete `cfplat-*` resources; no existing resource touched.

## Phase 2 — Retail application
Storefront on `store.md2labs.com`: synthetic catalog (generated), inventory (D1), cart, test checkout (Turnstile `md2labs.com (Spin)` on signup/checkout), orders persisted, fulfillment via Workflows + `cfplat-events` queue, AI shopping assistant (Workers AI via `demo-lab-gateway`), admin inventory (employees), API endpoints on `api.md2labs.com` (JWT-validated), image delivery via Images/R2, caching demo (CF-Cache-Status). Security: app-level PII validators on; inner identity layer (synthetic users) distinct from Access; rate-limit rule on `/api/*` (demo-scoped); automated vitest suite + authz matrix tests (customer A cannot read customer B's orders).

## Phase 3 — Live Request Journey
`journey.md2labs.com`: `cfplat-journey` DO + WebSocket fan-out; instrument Phase 2 requests end-to-end (Worker logs, DO events, bindings timing, CF-Ray, cache status, Access JWT claims); animated graph + timeline + fullscreen modes; "delayed analytics" lane (GraphQL analytics + security events when available) clearly separated from OBSERVED events; scenario injection for WAF/Access/Gateway branches. Verify: event latency <1s for observed hops; every event type traceable to a real source.

## Phase 3.5 — R2 + KV live, journey v4, AI Gateway assistant ✅ (deployed 2026-11-01; see PROJECT_STATUS.md)
Turnstile activated by the user 2026-11-01 (verified: secret `CFPLAT_TURNSTILE_SECRET` set on cfplat-app; widget `md2labs.com (Spin)` lists store + bank).

## Phase 3.6 — Experience split + journey v5 (full security box set) · $0 · no zone changes ✅ (deployed 2026-11-01; option A chosen: portal.md2labs.com/ai)
**Objective:** separate the internal AI tool from the shopper experience, and give every security product a box. Log every check.
1. **Internal AI Assistant** (today's `/assistant`). Remove all "Shopping assistant" branding and catalog grounding. Restyle as an internal employee tool: app shell, "Signed in via Cloudflare Access" identity, role switcher Intern / Security Engineer / CEO, the persona system prompts from the AI Gateway demo, the AI Gateway details panel, route tree, budget guard, synthetic-data PII guard.
   **Placement decision:**
   - (A, recommended) Move it to `portal.md2labs.com/ai`: route the portal hostname to cfplat-app, add the portal AUD, retire the cfplat-portal stub.
   - (B) Keep it at `store.md2labs.com/assistant` under an "Internal" nav item.
   Option A puts internal tools on the employee portal, where Phase 4's stronger Zero Trust policy lands.
2. **True Shopping Assistant on the storefront home page.** An inline "Ask the store" panel plus a floating chat on every store page, grounded on the KV catalog, with add-to-cart links. Same gateway `demo-lab-gateway` and route `AI_GW_Demo` with `metadata.user="shopper"`, which takes the route's *else* branch (Workers AI llama-4-scout, $0). Shows a compact "Powered by AI Gateway" footer (model · cache · ms). Note: it shares the gateway's 50 req / 60 s rate limit with cloudflare.md2labs.com.
3. **New journey boxes (Cloudflare view):**
   - **API Shield** as its own box. Split into the two internal phases the phases list defines: *detection* (between Waiting Room and Config Rules) and *mitigation* (after Rate limiting). Zone has session identifier `x-session-id`. Endpoint Management / Schema validation entitlement to verify (the operations API returned 400).
   - **Client-side security (formerly Page Shield)**: enabled on md2labs.com and using the Cloudflare reporting endpoint. Not a ruleset phase. It adds a `Content-Security-Policy-Report-Only` header on the response, and the browser posts reports to `csp-reporting.cloudflare.com`. Shown on the response row near the browser, plus a dashed browser → report arc.
   - **Bot Management cluster**:
     - *Bot Management*: score OBSERVED via `request.cf.botManagement`.
     - *AI Crawl Control*: zone `ai_bots_protection: block`; managed robots.txt off; per-behaviour Search / Agent / Training controls.
     - *Precursor*: client-side JS for session-based detection (GA Jul 2026; Off / Monitor / Arm since Oct 2026). Zone status to verify. If off, the box shows OFF; enabling **Monitor** first is a zone change that needs approval.
     - Optional OBSERVED extras from `request.cf.botManagement`: `verifiedBot`, `jsDetection.passed`, `detectionIds`.
   - Layout: the request band becomes **two rows** (edge/rules row, then security row) so every box stays readable. The glowing dot still starts at the Browser, hits the necessary boxes, and returns to the Browser. There is no Response box (already removed in v4).
4. **Every check goes into the log.** As the dot passes each box, the timeline adds a row (e.g. `phase.check http_request_firewall_managed · APPLIES · passed`, `phase.check http_request_snippets · OFF · skipped`). These are labelled **CONFIG** (derived from the snapshot plus the observed outcome) and kept distinct from OBSERVED events. A filter toggles "observed only" vs "all checks".
5. Tests: unit tests for phase order, the new boxes, and the check-row generator. Playwright run for Store home assistant, Internal AI, and journey v5. curl 302 on all hosts.

## Phase 3.7 — "Vendor sprawl" journey mode · $0 · front-end only, SIM-labelled ✅ (deployed 2026-11-01 as "Multi-vendor"; vertical columns replaced the two-row plan)
**Objective:** one toggle flips every Cloudflare box to the competing point product, so the same real Store/Bank request visibly bounces between vendors. A "Cloudflare platform" tab flips it back to the clean v5 board.
1. Segmented control `Cloudflare platform | Vendor sprawl` (keyboard `V`); the data center selector `AWS us-east-1 | GCP us-central1`.
2. **Data-driven skin.** Each box gets `alt: {vendor, product, venue}`. Venue is one of on-prem DC / vendor SaaS / scrubbing center / browser / AWS / GCP. In sprawl mode boxes regroup into **vendor enclosures**, each with its own boundary, and the path crosses every boundary. Examples:
   - Infoblox DNS lives in the **on-prem data center**, so the dot travels all the way there and back first.
   - Every vendor hop shows a "+ TLS / + egress" chip.
3. **Timing.** The same event-driven engine plays the real request, with an extra inter-vendor delay per boundary crossing. Delays are labelled **"illustrative — not a measurement of any vendor"**. No numeric competitor latency claims without a cited public source (Legal: comparisons must be backed up).
4. **Optional: SIM vendor logs.** For each real hop, the timeline adds a **SIM** row in that vendor's log *style*, translated from the real event. Field names come only from the vendor's **public** log documentation, researched during the build. Examples: AWS WAF `action` / `terminatingRuleId`, Lambda `REPORT … Duration / Billed Duration`, CloudFront `x-edge-result-type`, Okta System Log `eventType`. Values are never presented as real vendor output.
5. **Brand / legal guardrails** (Cloudflare Legal guidelines):
   - **Names only, no competitor logos** (logos need written permission). Neutral monogram tiles instead.
   - Footer disclaimer: "No affiliation with or endorsement by the vendors shown. Names are trademarks of their respective owners."
   - Product-level, factual framing; no disparagement.
   - Check the competitive intel battle cards (Akamai, Fastly, Imperva in the Competitive Insights wiki) before showing it to customers.
6. A "sprawl score" panel: vendors, consoles, contracts, log pipelines, TLS terminations and boundary crossings for this request (counted from the map). Latency stays qualitative.
7. **Zero Trust boxes get mappings too**, so Phase 4's lane flips automatically.

### Vendor map (draft, for SE review; primary pick first)
| Cloudflare box | Sprawl vendor · product | Alternates | Venue |
|---|---|---|---|
| DNS | Infoblox NIOS (on-prem) | DigiCert UltraDNS, Amazon Route 53 | on-prem DC |
| DDoS L3/4 | Akamai Prolexic | AWS Shield Advanced, Radware | scrubbing center |
| SSL/TLS | F5 BIG-IP + DigiCert certificates | AWS ALB + ACM | on-prem DC / AWS |
| Rules (redirects, rewrites, config, origin, transforms) | F5 BIG-IP iRules | NGINX Plus, Fastly VCL | on-prem DC |
| Waiting Room | Queue-it | — | vendor SaaS |
| Cache Rules / CDN | Fastly | Akamai, Amazon CloudFront | vendor edge |
| Snippets | Fastly Compute | Lambda@Edge, CloudFront Functions | vendor edge |
| Cloud Connector | AWS ALB routing rules | Fastly backends | AWS |
| HTTP DDoS | Akamai App & API Protector | AWS Shield Advanced | vendor edge |
| WAF custom + managed | Imperva Cloud WAF (Thales) | Akamai App & API Protector, AWS WAF | vendor SaaS |
| Rate limiting | AWS WAF rate-based rules | Imperva | AWS |
| API Shield | Salt Security (traffic mirror, out-of-band) | Akamai API Security (ex-Noname), Traceable | vendor SaaS |
| Bot Management | HUMAN Bot Defender (formerly PerimeterX) | DataDome, Akamai Bot Manager | vendor SaaS |
| Precursor | HUMAN client-side sensor | DataDome device checks | browser + SaaS |
| AI Crawl Control | TollBit | DataDome, Fastly bot controls | vendor SaaS |
| Turnstile | Google reCAPTCHA | hCaptcha | vendor SaaS |
| Access | Zscaler Private Access + Okta (IdP) | Netskope Private Access, Palo Alto Prisma Access | vendor SaaS |
| Workers | AWS Lambda | Google Cloud Run | AWS / GCP |
| D1 | Amazon RDS (PostgreSQL) | Cloud SQL | AWS / GCP |
| KV | Amazon DynamoDB / ElastiCache | Memorystore | AWS / GCP |
| R2 | Amazon S3 (egress fees) | Cloud Storage | AWS / GCP |
| Queues | Amazon SQS | Pub/Sub | AWS / GCP |
| Workflows | AWS Step Functions | Google Workflows | AWS / GCP |
| Vectorize | Pinecone | Amazon OpenSearch | vendor SaaS |
| AI Gateway | Kong AI Gateway | Portkey, LiteLLM (self-hosted) | vendor SaaS |
| Workers AI | Amazon Bedrock | Vertex AI | AWS / GCP |
| Containers | Amazon ECS on Fargate | Cloud Run | AWS / GCP |
| Anthropic / OpenAI | unchanged (third-party in both views) | — | provider |
| Custom Errors / Managed + Response Header Transforms | Fastly VCL | F5 iRules | vendor edge |
| Rate limiting (response) | AWS WAF | Imperva | AWS |
| Compression | NGINX at origin | Fastly | AWS |
| Client-side security (Page Shield) | Jscrambler | Akamai Page Integrity Manager, Feroot | browser + SaaS |
| Sensitive Data Detection | Imperva Cloud WAF data-leak rules (*verify*) | Akamai (*verify*) | vendor SaaS |
| Logpush | Splunk (+ Cribl pipeline) | Datadog | vendor SaaS |
| *Phase 4:* WARP | Zscaler Client Connector | Netskope Client | device |
| *Phase 4:* Gateway (DNS/HTTP, social block) | Zscaler Internet Access | Netskope SWG, Palo Alto Prisma Access | vendor SaaS |
| *Phase 4:* DLP | Netskope DLP | Symantec DLP (Broadcom), Zscaler DLP | vendor SaaS |
| *Phase 4:* Tunnel | ZPA App Connector | Palo Alto GlobalProtect / legacy VPN | on-prem DC |
| *Phase 4:* Browser Isolation / CASB | Menlo Security / Netskope CASB | Microsoft Defender for Cloud Apps | vendor SaaS |
Rows marked *verify* need competitive-intel confirmation. Every row can be swapped in one config table.

## Phase 4 — Zero Trust Lab
**Status 2026-11-01:** **Phase 4 (4A/4B/4C) complete and live-verified end to end** (evidence table in PROJECT_STATUS). Decisions:
- 4B: test identity `you@example.com`, test device a VM.
- 4C: Tunnel origin is cloudflared inside a Container. Needs a short test that a container can reach Cloudflare's edge on port 7844, plus billing approval. Lite instance, sleeps after 5 min, at most 1 instance; about $0 inside the included usage, worst case about $4.60/month if always on.
- 4C CLI: the container never holds the service-token secret; a Worker on its outbound traffic adds the headers.

**Journey additions:** Zero Trust lane boxes WARP → Gateway (social media block) → DLP → Access → Tunnel / Containers CLI. Each box has a vendor-sprawl mapping (Phase 3.7 table). Gateway blocks happen on the device path, not through our Worker, so they appear from Gateway logs as **DELAYED**, never as OBSERVED. **Containers CLI:** restricted read-only CLI (order/inventory queries) reached through Access. Containers is usage-billed: verify entitlement and cost first. Per ZERO_TRUST_CONFIGURATION.md target state: SSO/MFA walkthrough, JWT claim inspector, service-token m2m demo (create `cfplat-m2m`, prove deny→allow→rotate→revoke; secret only via `wrangler secret put`), Gateway social-media block demo-scoped (test identity/device), DNS filtering via `Test Site 1`, DLP demo (existing predefined profiles + custom `cfplat-demo-confidential`; permitted vs blocked upload; audit evidence), WARP enrollment walkthrough, posture-gated policy, Tunnel (revive `connect-demo-pi` with approval, else `cfplat-tunnel`). Verify each control with recorded expected/actual + audit evidence links.

## Phase 4.5 — Reference enterprise build-outs (proposed; each needs approval)
The board now shows these as PLANNED. Each item lights up only after it is built and verified, with entitlement checked first.
| # | Service | Replaces (reference profile) | Build | Cost / entitlement |
|---|---|---|---|---|
| 1 | AI Gateway → Google Vertex provider | gap (LLM gateway requested) | **SKIPPED by the owner (2026-11-01)**; box removed in the journey audit (generic *Other LLM* box instead) | needs a GCP project + service-account key; Vertex usage billed by Google |
| 2 | Hyperdrive | direct DB connections | **BUILT (Phase 6)**: Hyperdrive `cfplat-ledger` → Workers VPC → Tunnel → Postgres in a Container (the Bank's core ledger). Go-live waits on owner secrets | Hyperdrive included in Free and Paid; Workers VPC free in beta; Containers usage (basic, capped) |
| 3 | Images | CloudFront + S3 variants | **BUILT (Phase 6)**: synthetic check deposits through the Images binding (info + 2 transforms → R2). Store art stays SVG (Images does not rasterise SVG) | Free: 5,000 unique transformations/month; caps keep worst case at ~2,400/month |
| 4 | Email Service | SES / SendGrid / Mailgun | Synthetic order-confirmation mail from the Worker | sending API returned 404: entitlement to confirm |
| 5 | Load Balancing | ALB + Envoy | LB on a `cfplat-` hostname with two Worker/Container origins | 8 existing pools (not ours, untouched); LB billing to confirm |
| 6 | Spectrum (TCP/MQTT) | NLB | MQTT echo in a Container behind Spectrum | entitlement not verified; usually add-on |
| 7 | Email Security | Defender for O365 | onboard a test domain (API mode) | entitled (active on another domain) |
| 8 | CASB | Wiz (partial) | connect a test SaaS tenant | entitlement to confirm |
| 9 | Cloudflare WAN | FortiGate SD-WAN | IPsec from a VM router (no physical hardware) | entitlement not verified |
Already live and now on the board: Zaraz (consent), leaked credentials detection, Log Explorer, Argo + Tiered Cache (N/A for Worker-only hosts).

## Phase 5 — AI Developer Studio — 🟨 DEPLOYED 2026-11-01 (index builds itself via cron; live E2E pending)
Done: playground (streaming, 6 curated models, reasoning panel), compare (≤ 3 in parallel), Vectorize RAG over R2 documents with citations and a no-retrieval contrast, bounded read-only agent (function calling), usage dashboard (neurons, latency, blocks, cache), Llama Guard 3 (fails closed, toggle) + app DLP on every prompt, budgets, journey Vectorize box live. Choices: AI Search skipped (billing starts 2026-12-01); the agent is a plain Worker loop, not the Agents SDK.
Later (ask before anything billable):
- Agents SDK version of the agent (state + WebSocket, multi-turn memory) — $0 expected.
- Cross-check Studio neuron totals against AI Gateway analytics for a day (GraphQL, ≤ 1-week ranges).
- Per-request `collectLog: false` option for the Studio if the owner prefers no prompt bodies in gateway logs (loses the cache flag).
- AI Controls / MCP endpoint behind Access (verify entitlement first).
- Firewall for AI on the Studio API (Enterprise zone; verify entitlement).

## Phase 6 — Financial services — 🟨 DEPLOYED 2026-11-01 (see PROJECT_STATUS)
`bank.md2labs.com`: synthetic banking (reuse Phase 2 components): registration/login (inner layer), accounts, balances, transaction history, simulated transfers (D1 transactions + Workflows settlement + fraud-review queue), fraud controls demo, AI financial assistant, secure APIs, audit trails, admin console. Security: transfer authorization tests, audit-log completeness test, no real funds claim anywhere in UI.

Phase 6 follow-ups: Hyperdrive go-live (owner secrets → `CORE` binding); Origin CA cert for the ledger (`verify_ca`); optional Turnstile on transfers; optional Workers VPC HTTP service demo; vitest upgrade.

## Build-out 4 — Restaurant (mobile ordering) — 🟨 DEPLOYED 2026-11-01
Follow-ups: Turnstile secret (owner); optional AI "what should I order?" assistant through AI Gateway; optional Email Service order receipts once entitled; optional kitchen actions (Workflow `sendEvent` to mark a dish 86'd); redeploy the other experiences so the top bar shows *Restaurant*.

## Phase 7 — Advanced integrations
Zaraz, deeper API Shield (schema validation / sequence mitigation if entitled; journey box lands in 3.6), Client-side security policies (journey box lands in 3.6), leaked-credentials, challenges, waiting room/LB probes, Basin/K2 (flag cost first), email service, Stream signed playback, Speed/RUM, observability dashboards, security-analytics views. Each: verify entitlement first; SIM fallback documented honestly.

## Phase 8 — Presentation & validation
Guided demo scenarios controller (`cfplat-admin`): one-click scenario runs (storefront attack, ZT walkthrough, DLP block, journey tour), product-matrix completion check, full security-boundary retest, customer demo scripts + value narratives per product, final docs pass.

## Standing exit criteria (every phase)
- [ ] No public endpoint without Access verification evidence
- [ ] No real PII/credentials in logs, docs, code
- [ ] No unapproved billable creation
- [ ] Existing resources untouched (diff list empty)
- [ ] Docs updated (this set) + verification table filled

## Journey follow-ups (2026-11-02)
- Optional, needs approval: a new `cfplat-studio-gw` AI Gateway with **Guardrails** (Llama Guard on Workers AI, billed as Workers AI usage) and **DLP** (free on all plans; the account's DLP profiles are shared with Cloudflare One). The board chips would then show gateway-level enforcement instead of app-level checks. The existing demo-lab-gateway stays untouched.
- Optional: an enforced CSP on the Store/portal (cfplat-app). It must allow Zaraz, Turnstile and the analytics beacon; validate in report-only first. Content security rules from client-side security itself need Client-Side Security Advanced, which **is entitled** on md2labs.com (`page_shield.zone_advanced: true`, verified 2026-11-02).

## Wave plan (2026-11-02)
- **Wave 1:** ✅ K2 + Agents (restaurant), ✅ Browser Run (bank statement PDFs), ✅ Artifacts (Studio versioned outputs), ✅ Basin (Journey lake + /lake). All deployed and owner-tested 2026-11-02.
- **Wave 2:** ✅ Sandboxes (Studio `run_code`, isolate + Linux microVM), ✅ AI Search (Studio "Managed" RAG). Studio + cfplat-sandbox deployed 2026-11-02; Journey boxes waiting on owner approval of the screenshots; owner test pending. **Wave 3 (billable, ask first):** Stream, RealtimeKit. **Mesh:** needs a Linux host.
- **MCP:** ✅ portal `cfplat-mcp` aggregating the Cloudflare MCP servers. ✅ Cloudflare OS upgraded and wired to the portal (2026-11-02, rehearsed first).

## Wave 1 follow-ups (optional)
- Browser Run: report browser time if the binding exposes it (currently wall time).
- Artifacts: a diff view between versions; optional read-only share token for a version.
- Basin: add a third fixed query (p95 latency per app) only if the SQL budget allows; consider a Logpush job → Basin to make "one log platform" end to end.
- Next: Wave 2 owner test, then **Wave 3 — Stream, RealtimeKit** (billable; ask first).

## Wave 2 follow-ups (optional)
- Sandboxes: a Python runtime would need a custom image (Dockerfile + local Docker build); the managed image is Node only. Optional: show the generated code on the page before it runs.
- AI Search: try reranking or query rewrite as a toggle (each adds a model call; check cost first). Consider moving the instance's `ai_gateway_id` from "default" to a dedicated gateway if embedding logs are wanted.
- Board labels: Google renamed Vertex AI to "Gemini Enterprise Agent Platform"; the GCP boxes still use Vertex names (Vertex AI, RAG Engine, Agent Engine). Rename across the board in one pass if wanted.

## Morning checklist (owner, 2026-11-03)
1. Read the Demo Blog and the Reference (portal.md2labs.com/blog, /reference); send any wording changes.
2. Approve (or adjust) the Wave 2 board screenshots in `~/Desktop/journey-wave2-review/`, then the agent deploys cfplat-journey (rollback `4b0d6619`) and cfplat-restaurant (banner links only).
3. Test Wave 2: Studio Agent → "Average price (code)" (Isolate, then "Run the same code in the Linux microVM", check `user node`); Knowledge base → Managed, then Both.
4. Optional: open zt.md2labs.com/device from the enrolled VM to confirm the posture demo still works.
5. Then: Wave 3 (Stream, RealtimeKit; billable, ask first) and Phases 7–8.

## Morning checklist update (2026-11-03)
- Reference is now the cheat sheet: skim it and click a few **Start demo** buttons (try `/agent?demo=linux` and `/rag?demo=both`, which also cover the Wave 2 tests).
- Approving the Wave 2 board screenshots also turns on the Journey `?view=` / `?phases=1` links.

## Parked (2026-11-03)
- **Browser-rendered access to the VM (RDP / VNC / SSH via Access): NOT PURSUED (owner decision 2026-11-03).** The VM runs on the owner's work laptop, and exposing it, even behind Access, was judged too risky. Findings kept for reference: browser RDP needs Windows Pro/Enterprise (the VM is Home); browser VNC or SSH would work on Home. Nothing was created; only read-only checks were made (0 infrastructure targets, `rdp.md2labs.com` unused, default virtual network belongs to the existing GCP demo). If revisited, use a disposable cloud VM rather than the work machine.

## Next (2026-11-03, after the cache fix)
1. ~~Owner: run Scenario 21 once. Agent confirms `cached: true`.~~ **Done (session 2):** the explicit cacheKey on `env.AI.run` still missed. Switched to `env.AI.gateway().run()` → compat endpoint and verified a HIT (21:48:00 UTC, 35 ms).
2. Optional: draft an AIG question/bug. `env.AI.run('dynamic/…')` never caches (0/45, even with `cacheKey`/`cacheTtl`), which contradicts `/ai-gateway/usage/worker-binding-methods/`. Also ask whether `AiGateway.run()` (still in workers-types, gone from the docs) is supported long-term.
3. Watch item: if `AiGateway.run()` goes away, `runRoute` falls back automatically (no outage, no caching). The documented replacement is the REST API `/ai/v1/chat/completions` with `cf-aig-gateway-id`, which needs an API token secret (owner `wrangler secret put`).
4. Optional: Store stock in the prompt as buckets (in stock / low / out) to raise store-assistant hit rates; trade-off is less precise stock answers.


## Done 2026-11-03 (session 3)
- Journey lifecycle: L3/4 DDoS before DNS; Precursor as an off-path signal; Access right after the bot phase (both views).
- AI Gateway footer under every chatbot reply, plus a 5-key dashboard identity for every chatbot.
- **Next:** owner test of every chat; confirm the binding `getLog` returns `metadata` / `guardrails` / `dlp_action`. If it doesn't, read them from the REST log API in a server-side job, or drop the verify step for those fields. Optional: give the verify step a final "log not readable" state; extend the footer to the non-cfplat `2026-ai-gateway-demo` and Cloudflare OS chats (needs owner approval).

## Done 2026-11-03 (session 4)
- AI Gateway configured: spend limits (4 Portal rules), route app branch (v`0db7e34e`), Guardrails/DLP BLOCK sets; code follow-up deployed (footer Spend limit row, `budget` error kind).

## Next (from session 4)
- Observe and record: spend-limit 429 body, Claude budget fallback, a DLP block and a Guardrails block in the logs (owner test script in HANDOFF_2026-11-03.md).
- Confirm the spend-limit `window` unit (86400 assumed seconds).
- If the footer should read live spend usage, add a server-side read of the gateway spend status (API token needed; not with the wrangler OAuth token).
- Consider extending spend rules to Studio (`app=Studio`) if paid models are added there.

## Done 2026-11-03 (session 5)
- Journey: packet travels only used boxes (no more Snippets / Cloud Connector / other off phases); edges route around unused boxes; Multi-vendor counts follow the travelled path.

## Next (from session 5)
- If API Shield schema validation or sequence mitigation is configured, remove `apimit` from `PASS_THROUGH` and set its st with CONFIG evidence.

## 2026-11-04 (session 6)
- Done: AI Gateway prompt screen (user message alone through Guardrails) for Portal, Store, Bank, Restaurant.
- Next: owner test (DEMO_SCENARIOS Scenario 23); fix the Journey GUARD tooltip / gateway note text to the owner-set Guardrails (needs a journey redeploy); Journey streaming indicator / per-request highlight (owner to choose).

## Done 2026-11-04 (session 6, API Shield)
- **Done:**
  - Complete API Shield setup: 66 ops, labels, 3 session identifiers, 8 schemas (Log), 4 per-session rate limits.
  - Journey notes updated (`3a275051`).
  - Edge-block UI (app `b22ebfd8`, bank `4b2b9757`).
- **Next:**
  1. Owner demo pass, then zero violations, then the schema rule to Block.
  2. Review Volumetric Abuse Detection recommendations once traffic accrues.
  3. Optional: a friendly Bank `edge_rate_limited` message.
  4. Optional: add WAF/firewall events to the Journey feed so edge blocks light the board.
  5. Decide on `cf-llm` on the Studio ops (AI Security cost).
  6. Journey streaming display: owner to choose option 1 (STREAM indicator), 2 (per-request highlight), or both.
  7. Sequence analytics / mitigation (PLANNED).
- The ROADMAP item "remove `apimit` from `PASS_THROUGH` if schema validation is configured" is deliberately not done: mitigation is done by WAF rules, and there is no separate hop on the request path.
