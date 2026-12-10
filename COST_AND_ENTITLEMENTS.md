# COST_AND_ENTITLEMENTS.md

Posture: **employee demo account — zero-incremental-cost plan.** Every billable creation is flagged before it happens.

## Verified entitlements (from live inventory)

| Entitlement | Evidence |
|---|---|
| Enterprise zones (Website plan) ×3 active | zone `plan` field: "Enterprise Website" (example-appsec.com, md2labs.com, example-demo.win) |
| Workers Paid | **inferred** — existing Queues (`aegis-arc-ingest`), Workers custom domains, D1/Vectorize in active use. *Confirm in dashboard → Billing* |
| R2 (25 buckets), D1 (3), KV (5), Queues (1) | live usage |
| Workers AI + AI Gateway (3 gateways) | models list + gateways list |
| Zero Trust suite incl. DLP profiles, Browser Isolation, WARP app, posture | Access/Gateway/DLP APIs respond |
| Secrets Store (1 store) | live |
| Turnstile (2 widgets), Images (active), Stream (7 videos) | live |
| Registrar (3 domains @ cost) | registrar list |

## Unverified / verify-before-use

| Item | Plan |
|---|---|
| Containers entitlement | Phase 5 probe; Workers Paid required |
| API Shield | config endpoint 403 → may lack entitlement; use SIM if so |
| AI Search (AutoRAG) | **Wave 2: used** (instance `cfplat-studio-handbook`, owner-approved 2026-11-02). Billing begins 2026-12-01; usage sits inside the included tier at the caps |
| Waiting Room / LB | Enterprise features — probe Phase 7 |
| Basin / K2 / Dynamic Workers (2026 products) | Basin + K2 live (Wave 1 / build-out 7); Dynamic Workers live in Studio (Wave 2) |

## Planned incremental cost

| Item | Cost | Notes |
|---|---|---|
| Workers, DOs, Queues, Workflows, KV, D1, R2, Vectorize, Access, Gateway, WAF (zone features), Turnstile | **$0** | free-tier capacity sufficient for a demo; Workers Paid already active (inferred) |
| Workers AI usage | **~$0–few $/mo** | pay-per-use; modest chat/embeddings volume; all via AI Gateway w/ caching to cut cost |
| Images transformation | **~$0** | low volume; Phase 6 caps keep it under the free 5,000/month |
| NEW billables explicitly NOT planned: Argo ($5/mo), Cache Reserve, Spectrum, paid Load Balancing tiers, external model providers | $0 | documented as skipped |

**Estimated total incremental: $0–$5/month**, dominated by AI inference at demo volumes.

## Phase 3.5 cost notes (2026-11-01)

| Item | Cost | Notes |
|---|---|---|
| R2 `cfplat-assets` | **$0** | 12 objects of ~30 KB in total. ~12 Class B reads per catalog page, well inside the free tier (10 M Class B per month). Egress is free. |
| KV `cfplat-cache` | **$0** | Free daily limits: 100k reads, 1k writes, 1k deletes. At most about one write per 60 s, plus one delete per stock change. |
| Assistant · Alex (Workers AI llama-4-scout) | **~$0** | Workers AI usage. |
| Assistant · **Bob / Sarah (Anthropic claude-sonnet-5, OpenAI gpt-4o-mini)** | **paid tokens** | Binding path uses a BYOK key under the `default` alias if one exists, otherwise **Unified Billing** credits. About $0.008 max per Bob reply (512 output tokens at $15/M) and about $0.0003 per Sarah reply. **Guarded**: $5 / $0.50 session limits and a **$3 per 24 h cap across all shoppers** (`AI_DAILY_PAID_CAP_USD`). The cap is enforced on recorded cost, so one in-flight call can overshoot it slightly. |

## Planned (Phases 3.6–4)
| Item | Cost | Notes |
|---|---|---|
| Storefront Shopping Assistant | ~$0 | Route else-branch → Workers AI llama-4-scout. Shares the `demo-lab-gateway` rate limit (50 / 60 s) with cloudflare.md2labs.com |
| Journey v5 boxes + vendor sprawl mode | $0 | Front-end only. Precursor **Monitor** mode is a zone setting change (approval needed, no cost expected; verify) |
| API Shield schema validation / endpoint management | verify | Operations API returned 400; confirm entitlement before relying on it |
| Phase 4 Containers CLI | **usage-billed** | Verify entitlement and expected cost before creating anything |

## Phase 3.6/3.7 actuals (2026-11-01)
- No new resources, $0 infrastructure. The portal move reused the existing custom domain and cert.
- Shopping Assistant: Workers AI tokens only (else branch), throttled to 8 per minute per visitor. Internal AI paid branches stay under the $3/24 h cap.
- Multi-vendor view: front-end only.

## Hygiene flags (user decision; no action taken)

1. ⚠️ Registrar **auto-renew OFF** for example-demo.com, md2labs.com, example-demo.win — expiry would break live demos. Recommend enabling auto-renew (at-cost) — needs user action in Registrar dashboard.
2. ⚠️ `md2labs.com` **min TLS 1.0** — recommend raising to 1.2; test existing clients (service-token curl users are TLS≥1.2, likely safe). Approval required before change.

## Phase 4A/4B actuals (2026-11-01)
- New Access apps (2), a service token, a DLP profile and 2 Gateway rules: **$0 incremental**. These are existing Zero Trust seat-based entitlements; the account already used Gateway with TLS decryption and DLP profiles.
- The VM adds one enrolled device (a seat, using the existing test identity).
- The journey Gateway lane makes one GraphQL query per click of "Delayed analytics": $0.
- **4C (Containers) is still unapproved:** lite instance, sleeps after 5 min, at most 1 instance; about $0 within included usage, worst case about $4.60/month always-on.

## Phase 4C actuals (2026-11-01, billing approved)
- Two container apps, both **lite** (1/16 vCPU, 256 MiB), **0 instances** at deploy. Billed per 10 ms only while running.
- CLI: runs only when a command is clicked and stops 5 min after the last one. Tunnel: runs only after "Start connector", idle-stops at 20 min, **hard-stops at 30 min**, max 1 instance.
- Expected: about $0 within Workers Paid included usage at demo volumes. The worst case if a lite instance somehow ran all month is about $4.60/month (earlier estimate, same instance size). The tunnel hard stop makes that practically impossible.
- Image pulls: the Docker Hub image isn't cached by Cloudflare (docs), so the first start of each new instance pulls it. No cost to us; it's subject to Docker Hub fair use.
- Tunnel, hostname route and Access private app: $0.

## Phase 6 actuals (2026-11-01) — Bank, Hyperdrive, Images
The account is a corporate account with no card on file. These figures are what the usage would cost under public pricing.
| Item | Cost | Notes (sources: developers.cloudflare.com pricing pages, 2026-11-01) |
|---|---|---|
| cfplat-bank Worker, D1 `bank_*` tables, Workflow `cfplat-bank-settlement`, R2 `bank/checks/` | **$0** | Inside existing included usage. Each check stores 3 small objects (~20–60 KB). |
| Bank assistant | **~$0** | Workers AI tokens only (route else branch), 6 per minute per customer. |
| Images | **$0 at the caps** | Free tier: 5,000 unique transformations/month. Each deposit = 2 transformations (+ `info()`). Caps: 5 per customer/day, **40/day account-wide** (`DEPOSITS_DAILY_CAP`) → worst case ~2,400 transformations/month (~3,600 if `info()` counted), under the free tier. |
| Hyperdrive | **$0** | Included in Free (100k queries/day) and Paid (unlimited). |
| Workers VPC service + Tunnel `cfplat-ledger` | **$0** | Workers VPC is free during the open beta; tunnels are free. |
| **Container `CfplatLedger` (basic: 1/4 vCPU, 1 GiB, 4 GB)** | **usage-billed; ~$0 at demo volume** | Billed per 10 ms only while running; starts only on an explicit click (bank `/admin` or `/statements`); idle-stop 15 min, **hard stop 40 min**, max 1 instance. One full 40-min session ≈ 0.67 GiB-h memory, ≤ 10 vCPU-min (CPU billed on use), 2.7 GB-h disk. Workers Paid includes 25 GiB-h, 375 vCPU-min and 200 GB-h per month (shared with the two lite containers) → roughly 35+ full sessions/month included. Beyond that, ≤ ~$0.02 per session. |
| Boot downloads | $0 | Each start pulls `postgres:17.11-trixie` from Docker Hub (not cached by Cloudflare) and downloads apt packages + cloudflared (inbound). |
| Vertex | $0 | Skipped; box removed 2026-11-01. |

## Restaurant + journey audit actuals (2026-11-01)
| Item | Cost | Notes |
|---|---|---|
| cfplat-restaurant Worker, D1 `rest_*`, KV `rest:menu:v1`, R2 `restaurant/menu/` | **$0 at demo volume** | Inside existing included usage. A menu view = 1 KV read (+1 D1 read and 1 KV write per 60 s) and 10 small R2 reads (Class B). |
| Queue `cfplat-restaurant-orders` | **$0 at demo volume** | Same entitlement as the existing `cfplat-events` queue. ~3 operations per order (write, read, ack). |
| Workflow `cfplat-restaurant-order` | **$0 at demo volume** | One instance per order, 5 short steps; the two 1-minute `step.sleep`s use no CPU. Bounded by 8 orders/guest/hour and **300/day** account-wide. |
| Turnstile | $0 | Free. |
| Journey policy feed | $0 | ≤ 1 Access-log REST call + 1 GraphQL query per 20 s per isolate while a board is open (shared GraphQL budget; a 30 s client poll). |
| Access app | $0 | Within the existing Zero Trust seats (same SE identities). |
Where cost *could* accrue: only if order volume exceeded the included Workers/Queues/Workflows/D1 allowances, which the caps above prevent at demo scale. Nothing here needs billing or a card.

## Phase 5 actuals (2026-11-01) — AI Developer Studio
| Item | Cost | Notes (sources: developers.cloudflare.com/workers-ai/platform/pricing and /workers/platform/pricing#vectorize, 2026-11-01) |
|---|---|---|
| cfplat-studio Worker, D1 `studio_*` tables, R2 `studio/kb/` (6 objects, ~5 KB) | **$0** | Inside existing included usage. One D1 row per model call; no prompt text stored. Cron every 15 min = 96 invocations/day, each one D1 read; it embeds only when the index is empty. |
| **Workers AI (Studio)** | **$0 inside 10,000 neurons/day; then $0.011 per 1,000 neurons on Workers Paid** | The 10,000 free neurons/day are **per account, shared with every other demo** on it. On Workers Free, calls beyond the allocation **fail** (error 4006, reset 00:00 UTC) instead of billing; the Studio shows that message. Measured on 2026-11-01: Llama Guard ≈ 9 neurons per screen, a short llama-4-scout reply ≈ 1–7, embeddings ≈ 0.3 per query. Worst case at the Studio cap (600 calls/day, mostly guard + scout) ≈ 3–6k neurons/day; the 70B model and reasoning models cost more per call, so the cap is the control, not a guarantee. |
| Vectorize `cfplat-studio-kb` | **$0** | ~25 vectors × 768 dims ≈ 19k stored dims (Free: 5 M stored, Paid: 10 M included). Each query ≈ (25 + 1) × 768 ≈ 20k queried dims; 1,000 queries ≈ 20 M (Free: 30 M/month, Paid: 50 M included). |
| AI Gateway `demo-lab-gateway` | **$0** | Existing gateway, unchanged. Logs + cache are features of the gateway; the Studio's calls count toward its shared 50 req/60 s limit. |
| Gateway rule `cfplat-demo-block-sports` | $0 | Zero Trust policy, no usage cost. |
| Managed AI Search | **$0 expected** (Wave 2) | Billing starts 2026-12-01. ~1.5K ingestion tokens for the handbook; ≤ 20 queries/day ≈ 620/month vs 1,000 semantic included. See "Wave 2 actuals". |
| Models that need Workers Paid (kimi-k2.x, glm-5.2) | not offered | None of the six curated Studio models is on that list (changelog 2026-07-28). |

- 2026-11-02: journey review adds no cost. If approved later: AI Gateway DLP is free on all plans; AI Gateway Guardrails bill as Workers AI inference (Llama Guard 3 8B, token-based); enforcing client-side security rules need the Client-Side Security Advanced add-on.

## Build-out 7 actuals (2026-11-02)
- **K2:** public beta, **billing not enabled** (docs: at least 30 days' notice before it starts). Future rates: $0.04/GB produced, $0.04/GB consumed (per subscription), $0.02/GB-month retained. Our records are ~100 bytes each × 5 per order × 3 subscribers, 24 h retention, so even at billing this is fractions of a cent. Beta account limit is 10 GB stored.
- **Agents SDK concierge:** Durable Objects (SQLite) on Workers Paid, usage-based; one small object per guest, hibernating between messages. AI goes through AI Gateway to Workers AI (same route and gateway rate limit as the other assistants; app limit 8 questions/10 min/guest).
- **Cron `* * * * *`:** 1,440 invocations/day on cfplat-restaurant. Without the token each run returns immediately (no subrequests).
- **MCP server portals:** available on all plans per docs; no charge found. OAuth upstream servers use each user's own Cloudflare login.
- **Entitlements checked (API 2026-11-02):** AI Security for Apps **not entitled** (`rulesets.fw_global_rulesets_execute_firewall_managed_cffai_allowed: false`; custom-topics 403 13101). It needs the Enterprise add-on via the account team. Client-Side Security Advanced **entitled** (`page_shield.zone_advanced: true`).

## Wave 1 actuals (2026-11-02, owner-approved billable above allowances)
| Product | Included (Workers Paid) | Usage so far | Guardrails |
|---|---|---|---|
| Browser Run | 10 browser-hours/month, then $0.09/h; Quick Actions bill duration only | 1 PDF (~2.3 s) | 5/customer + 30/day, no cron |
| Artifacts (beta) | 10k ops + 1 GB free; $0.15/1k ops, $0.50/GB-mo; billing starts 2026-11-12 | 1 repo, 3 commits (~1 KB each) | 10/person + 40/day; ~4 ops per save |
| Basin Pipelines | ingest free; transforms/sink 50 GB/month | KBs (5 Parquet files ≈ 54 KB in first 10 min) | allow-listed fields only; HTTP ingest off |
| Basin Catalog | 1M ops/month | a few ops per flush | — |
| Basin SQL | 10 GB scanned/month incl.; 10 MB minimum per query | a handful of refreshes | 2 fixed queries, 10-min cache, 12 refreshes/day (worst case ≈ 7 GB/month) |
| R2 (`cfplat-lake`) | standard R2 storage pricing | < 1 MB | roll interval 60 s |
Allowances are account-wide and shared with other use (e.g. the MCP portal's Browser Run server and Cloudflare OS PDF exports).

## Correction (2026-11-02): AI Search billing date
Earlier entries said AI Search billing started 2026-11-01. The current docs (Limits & pricing, updated 2026-11-02) say **billing begins December 1, 2026**. Included every month: 5M ingestion tokens, 10 GB-month storage, 1,000 semantic + 1,000 full-text queries, 5,000 instances. Overage: $0.75/M ingestion tokens, $2.00/GB-month, $0.75 per 1,000 semantic/hybrid queries, $0.10 per 1,000 full-text queries. Embedding/reranking is included in AI Search usage; generation still bills through Workers AI / AI Gateway.

## Wave 2 actuals (2026-11-02, owner-approved)
| Product | Included (Workers Paid) | Worst case at the caps | Guardrails |
|---|---|---|---|
| AI Search | from 2026-12-01: 5M ingestion tokens, 10 GB-mo, 1,000 semantic + 1,000 full-text queries/month; then $0.75/M tokens, $2/GB-mo, $0.75/1k semantic/hybrid, $0.10/1k full-text | ~1.5K tokens (only changed docs re-upload); ≤ 620 queries/month → **$0** | 10/person + 20/day Studio-wide (`AISEARCH_DAILY_CAP`); no rewrite/rerank; generation billed as normal Workers AI via AI Gateway |
| Dynamic Workers (isolate sandbox) | 1,000 unique Workers/month (shared with Cloudflare OS), then $0.002 each per day | ≤ 620 runs/month; same code reuses the same name → **$0**, or ≈ $1.25/month if Cloudflare OS used the allowance | 2 runs/task, 20/person, 20/day for the isolate type (`SANDBOX_DAILY_CAP`) |
| Containers (Linux sandbox, `lite`) | 25 GiB-h memory, 375 vCPU-min, 200 GB-h disk/month (shared with cfplat-ztc) | ~7.5 GiB-h + ~60 GB-h/month (2-min idle stop) → **$0**, or < $0.10/month past the allowance | one VM per person, 20/day for the Linux type, `timeout -s KILL 10` per run |
Embedding and indexing inside AI Search are included in its pricing and do not appear in AI Gateway logs. Usage so far: 6 items uploaded (cron, 22:45Z); 0 queries; 0 sandbox runs.

## Demo Blog + Reference (2026-11-02)
$0: static pages on existing Workers, no new bindings or resources.

## Reference cheat sheet + presets (2026-11-03)
$0. Presets only prepare forms; model calls still happen only when the presenter presses Run, under the existing budgets. The AI Gateway card starts on the free persona (Alex).

## AI Gateway caching (2026-11-03)
Cache hits return without calling the provider: no Workers AI neurons and no paid-provider tokens for that request. No configuration or billing change was made. Expected effect is small for chat (most turns are unique) and largest for repeated FAQ-style prompts.

### Does the compat endpoint cost more than the binding? (2026-11-03, session 2): No, per the evidence
- **CONFIG:** `demo-lab-gateway.workers_ai_billing_mode = "postpaid"`. The API schema says: "'postpaid' bills the account directly through Workers AI; 'unified' deducts credits via AI Gateway". So Workers AI calls through this gateway are never charged to AI Gateway credits, whichever endpoint is used.
- **OBSERVED (GraphQL `aiInferenceAdaptiveGroups`):** neurons are metered for binding (`/run`) calls too. On 11-03, llama-4-scout made 14 calls = 83 neurons, while the gateway log showed `cost: 0` for them. The compat path's log shows a cost because that path fills in the field. The inference charge is the same Workers AI neurons either way.
- **OBSERVED daily account totals (all demos):**
  - 11-01: about 293 neurons. 11-03: about 828. Both inside the free 10,000/day.
  - 11-02: about 48,229, of which `@cf/moonshotai/kimi-k2.7-code` = 46,424.
  - Kimi traced: 20 calls on gateway `demo-cloudflareos-ai`, 21:31–21:43 UTC, metadata `source: chat`, about 44k input tokens per call, logged cost $0.38. That's the Cloudflare OS chat, not this platform. The other 14 kimi calls aren't in any gateway log.
  - 11-02 is the only day over the free allocation. *Inference:* about 38k billable neurons ≈ $0.42 at $0.011/1k, if the account is on Workers Paid. Invoices were not checked (no Billing Read scope).
- **Guardrails:** each MISS on `demo-lab-gateway` runs Llama Guard 3 8B twice (prompt + response; about 320 and 500 tokens in, OBSERVED). That's Workers AI inference too. A cache HIT ran no guardrail (OBSERVED 21:48:00), so caching also saves that cost.
- **Net:** the switch to the compat endpoint (universal path) added $0 of configuration and should *reduce* Workers AI usage, because repeat questions now hit the cache.


## AI Gateway footer cost line (2026-11-03, session 3)
- $0 to ship: Workers deploys only; no new resources. The verify call reads one gateway log through the binding (`getLog`, free).
- The reply-time estimate now uses the rates the gateway logs (OBSERVED, exact match): claude-sonnet-5 $2/M in, $10/M out; gpt-4o-mini $0.075/M in, $0.30/M out; Workers AI = `usage.neurons` × $0.011/1k. A cache HIT = $0.
- The footer also says that on a MISS the gateway Guardrails make **2 extra Llama Guard calls** (prompt + response). They are logged separately with the same `event_id` and billed as Workers AI neurons (OBSERVED, about $0.0002 each on 11-03). That can exceed the cost of the answer itself on Workers AI.

## AI Gateway spend limits (2026-11-03, session 4)
- No new billable resources. Spend limits, Guardrails and DLP policies are gateway settings. Guardrails still run 2 Llama Guard calls per MISS (OBSERVED, about $0.0002 each, Workers AI postpaid).
- Gateway rules (cost, 24 h sliding): Bob $5, Sarah $0.50, all Portal $3, Claude in Portal $0.10 (then fallback to GPT-4o-mini). Worst-case Portal paid spend per day is therefore ≤ $3 at the gateway, matching `AI_DAILY_PAID_CAP_USD`.
- Store / Bank / Restaurant / Studio use Workers AI only and have no gateway spend rule.

## 2026-11-04 (session 6): AI Gateway prompt screen
- No new resources. Each Portal / Store / Bank / Restaurant chat turn now makes one extra gateway call: Workers AI `@cf/meta/llama-3.2-1b-instruct`, 1 output token, plus the gateway's Guardrails on it (Llama Guard on prompt and the 1-token reply; Prompt Guard for P1). Estimate (inference, check the logs): ~$0.0003–0.0005 per turn, Workers AI postpaid. Two gateway requests per turn count toward the 50 req / 60 s rate limit.
- `@cf/meta/prompt-guard-2-86m` cannot be called directly (code 5018, account not allowed); Firewall for AI not entitled on the zone (`cffai_allowed: false`).

## API Shield: complete setup for every demo endpoint (2026-11-04, session 6) — CONFIG + journey DEPLOYED, schema rule in Log, owner pass pending
- **Entitlements (OBSERVED, 2026-11-04):** endpoint management, user labels, session identifiers, Schema Validation upload (8 schemas) and rate-limit rules keyed on cookies/headers were all accepted by the API on md2labs.com. The earlier "operations API 400 / config 403" rows are superseded.
- **Cost:** no new billable product was turned on for API Shield (part of the zone's existing plan/entitlements; verify on the contract if a customer asks). Rate limiting with custom characteristics uses the existing rate-limit ruleset (4 of the ruleset's rules).
- **AI Security for Apps:** $0.50 per 1,000 clean LLM requests (internal PRD), on the 3 cf-llm HTTP chat ops scored by rule #0. The other 5 cf-llm ops (restaurant WebSocket upgrade, 4 Studio APIs) are labelled too. Per the docs, the `cf-llm` label alone starts scanning ("you must label endpoints with cf-llm so that AI Security for Apps starts scanning", developers.cloudflare.com/waf/detections/ai-security-for-apps/get-started/), so they are scanned even though no rule acts on them. *Inference:* the Studio scans count toward the per-request billing. Whether a body-less WebSocket upgrade is billed is unknown. If cost matters, remove `cf-llm` from the Studio ops (keep `cfplat-ai-chat`). Owner decision.

## Parallel prompt screen (2026-11-04, session 6)
- On a blocked turn the chat call may already have run (one extra model call, e.g. ≈$0.0002 on Workers AI Scout, more on the Portal's paid personas). The gateway spend limits count it; the app's persona budget does not. Passed turns cost the same as before.
