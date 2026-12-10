# EXISTING_RESOURCE_INVENTORY.md — Demo Lab (work)

Account ID: `00000000000000000000000000000000` · Zero Trust org: `your-team.cloudflareaccess.com`
Account member: `mdockins@cloudflare.com` (Super Administrator — sole member).
Discovery date: 2026-11-01 · Method: read-only Cloudflare API (OAuth).

Classification key: **1** = Reusable without modification · **2** = Reusable with approved modifications · **3** = Shared — leave untouched · **4** = Not suitable for this project · **5** = Requires further investigation.

## 1. Zones & DNS

| Zone | Plan | Status | Class | Notes |
|---|---|---|---|---|
| `example-appsec.com` | Enterprise | active, 17 DNS records | **3** shared, but new subdomains OK w/ approval | AppSec demo zone. Records: `app.`, `www.`, `api1/api2.`, `echo_east/echo_west.`, `self.demo.`, `ryan.`, `proxy-fallback.` 20 rulesets (managed WAF + DDoS). Bot mgmt JS checks on. SSL full, min TLS 1.2. |
| `md2labs.com` | Enterprise | active, 6 DNS records | **3** shared; **primary zone candidate** | Workers custom domains: `saas.demo`, `cfos-factory`, `cloudflare`, `api-demo` (+route `/api/*`). 14 rulesets incl. zone-level custom firewall. Bot mgmt: AI bots blocked. **min TLS 1.0 — hardening candidate**. |
| `example-demo.win` | Enterprise | active, 22 DNS records | **3** shared | Busy demo zone: `ai.`, `api2.`, `attack.`, `blog.`, `grafana.`, `home.`, `images.`, `connectwith.` (Pages), `fallback.`, `cf-object.` etc. 22 rulesets. AI bots blocked. |
| `example-demo.com` | Enterprise | **paused** | **4** — do not touch | Registrar domain, auto-renew OFF. Access app + Juiceshop app exist. |

## 2. Workers platform

| Resource | Details | Class |
|---|---|---|
| Workers subdomain | `your-subdomain.workers.dev` | **1** reuse |
| `2026-ai-gateway-demo` | AI gateway demo; custom domain `cloudflare.md2labs.com`; Access apps exist (incl. deny rule) | **3** leave as-is (reference pattern) |
| `api-demo` | + custom domain `api-demo.md2labs.com`, zone route `/api/*`, service token `api-demo-curl` | **3** (shows existing service-token pattern to mirror) |
| `connect-demo-worker` | `saas.demo.md2labs.com` | **3** |
| `customer-os-demo-factory` | `cfos-factory.md2labs.com` | **3** |
| `demo-cloudflareos` + `-backend`, `-gk-context`, `-gk-scheduler` | Customer-OS stack on workers.dev, Access-protected | **3** |
| Pages project `social-media-landing` | Hugo, GitHub `mdockins77`, `connectwith.example-demo.win` | **3** |

Existing Access **app-launcher pattern** (`your-team.cloudflareaccess.com`) is the model for our internal portal.

## 3. Data services

| Resource | Details | Class |
|---|---|---|
| D1: `aegis-arc-prod`, `aegis_memory`, `demo_kb` | Active projects | **3** — do not modify; our new DB: `cfplat-core` |
| KV: 5 namespaces (`OAUTH_KV`, `Links`, 3× demo-cloudflareos-*) | | **3** |
| R2: 25 buckets | incl. `demo-kb-docs`, `images`, `presentation-*`, `demo-r2/logs`, `cf-terraform-artifacts` | **3**; new: `cfplat-docs`, `cfplat-media` |
| Queue: `aegis-arc-ingest` | | **3**; new: `cfplat-events` |
| Vectorize: `aegis_vectors`, `demo-kb-vectors`, `edgeposture-catalog-index`, `slide-embeddings` | Working RAG precedent | **3** (untouched); new: `cfplat-studio-kb` (Phase 5) |
| Durable Objects | namespace list endpoint 404 (legacy path) | **5** — inspect worker bindings in Phase 2 |
| Workflows / Hyperdrive / Pipelines | none exist | **1** — greenfield for us |
| Secrets Store | `default_secrets_store` `cc5a8fc7d01e45ab99f3beea86b67e75` | **1** reuse |

## 4. AI stack

| Resource | Details | Class |
|---|---|---|
| Workers AI | Available; 25+ models verified (gpt-oss-120b, glm-5.3(+flash), llama-3.1-8b-fp8, qwen3-embedding-0.6b, bge-m3, whisper, flux-1-schnell, llava 1.5…) | **1** reuse |
| AI Gateways: `demo-lab-gateway`, `demo-cloudflareos-ai`, `connect-demo` | Existing gateway w/ cost/latency history | **2** — reuse `demo-lab-gateway` for the Studio (approved) or new `cfplat-ai` |
| AI Search (AutoRAG) | list 404 (Phase 5); list OK, 0 instances (2026-11-02) | **5** → Wave 2 created `cfplat-studio-handbook` (see below). AI Search billing starts 2026-12-01 |
| AI Crawl Control | `ai_bots_protection: block` on md2labs + example-demo.win | **1** reuse (story for AI crawler demos) |

## 5. Zero Trust (`your-team.cloudflareaccess.com`)

| Resource | Details | Class |
|---|---|---|
| IdPs | `onetimepin` (email OTP), `Cloudflare account members`, **`MyIdentity (Federated)` OIDC** | **1** reuse — corporate boundary uses MyIdentity; OTP/members as documented fallbacks |
| Access apps | 28 apps. Zone-wide: `md2labs.com`, `example-appsec.com`, `example-demo.win`, `example-demo.com`, plus `All Workers` (workers.dev catch-all), SaaS SSO (AWS, Salesforce), `Warp Login App` (type warp), Browser Isolation, App Launcher, per-app apps | **2** — verify policies; reuse zone-wide coverage for new subdomains |
| Access groups | none exist | **2** — will use `email_domain` rules (`@cloudflare.com`) per user's choice, no group creation needed (or create `cfplat-demo-employees` group if cleaner) |
| Service tokens | `aegis-fleet-nodes`, `connect-demo-gpdwin4`, `api-demo-curl` | **3** — do not rotate others; create `cfplat-m2m` in Phase 4 |
| Gateway rules | 7: enabled = `Isolate Social Networks` (isolate), an existing internal test resolver rule (resolve; name redacted for anonymity); disabled = Block ESPN, Block Streaming, Tenant Control + Google, SEED, Block Gambling/Gaming | **2** — add demo-scoped block rules (approval required); never org-wide |
| Gateway locations | `HQ`, `Test Site 1`, `test resolver` | **1** reuse for DNS-filtering demo |
| DLP | 12 predefined profiles + custom `connect-demo-pii` (5 entries). No DLP-enforcement Gateway rules visible | **2** — create HTTP DLP demo rules Phase 4 |
| Device posture | 1 rule type `gateway` | **2** |
| Tunnels | `GCP East/West (API_ECHO)`, `connect-demo-pi` — all **down** (0 connections) | **2** — either revive one or create `cfplat-tunnel` w/ approval |
| Enrolled devices | not enumerated (permission) | **5** — user enrolls a test device in Phase 4 |

## 6. Security products (zones)

| Resource | State | Class |
|---|---|---|
| WAF | Managed + custom rulesets on all 3 zones (ddos_l7, firewall_managed, response rules) | **1** reuse; add demo scenario on our subdomains only |
| Bot Management | ON all zones; `ai_bots_protection: block` on 2 | **1** |
| Turnstile | 2 widgets (`Beta-S` → www.travis.com [not our zone], `md2labs.com (Spin)` → localhost/md2labs.com) | **2** — reuse `md2labs.com (Spin)` widget for storefront forms |
| API Shield | config endpoint 403 | **5** verify entitlement Phase 7 |
| Page Shield / Zaraz / Waiting Room / LB | not yet probed | **5** verify Phase 7 |

## 7. Media, registrar, billing

| Resource | Details | Class |
|---|---|---|
| Stream | 7 videos (old webinars/pitches), signed-URL-capable | **4** not for customer-facing demos (personal content); could demo signed playback w/ own upload |
| Images | 1 image (`USMC.jpeg`) | **4** |
| Registrar | example-demo.com, md2labs.com, example-demo.win — **auto-renew OFF on all three** ⚠️ | **3** + hygiene flag |
| Subscriptions | API 403 (OAuth scope) | **5** — confirm Workers Paid in dashboard |
| Logpush | none found | **1** — optional Phase 7 (Workers→R2 via Logpush) |

## Notable hygiene flags (need user decision, no action taken)

1. **Registrar auto-renew OFF** for all 3 domains → expiry risk.
2. **`md2labs.com` min TLS = 1.0** (others 1.2/1.3) → recommend 1.2+; affects existing apps → needs approval + test.
3. `security_level: off` on example-appsec.com (intentional for attack demos, presumably — leave).
4. Pages listing intermittently returns HTTP 400 (transient API quirk; retried OK).
5. DLP profiles exist but **no enforcement policies** — safe blank canvas for Phase 4 demo rules.
6. Service token **`connect-demo-gpdwin4` expired 2026-09-30** (last seen 2026-08-31). Not ours; no action taken.
7. All 7 enrolled WARP devices were last seen 2023–2024 (stale). Phase 4B enrolls a new VM.
8. Phase 4B added (all `cfplat-*`, nothing existing edited): DLP profile `cfplat-demo-confidential`, Gateway rules at 7010/7020, Access app `cfplat-zt-device`. Gateway HTTP rule count 7 → 9 (DNS/resolver rules unchanged).
9. Phase 4C added: tunnel `cfplat-private` (tunnels 3 → 4; the 3 existing stay down and untouched), hostname route `wiki.private.md2labs.com` (first hostname route), Access private app `cfplat-private-wiki`, Worker `cfplat-ztc` with container apps `cfplat-ztc-cfplatcli` / `cfplat-ztc-cfplattunnel`.
10. Live check: `root_certificate_installation_enabled` is **on** org-wide (WARP installs the Gateway cert). The Gateway UDP proxy is off. Not changed.

## Changes made by this project — Phase 6 (2026-11-01)
New (all `cfplat-`): Worker `cfplat-bank`, Workflow `cfplat-bank-settlement`, 11 `bank_*` tables in D1 `cfplat-core`, container app `cfplat-ztc-cfplatledger`, tunnel `cfplat-ledger` (`4d839462…`), Workers VPC service `cfplat-ledger-pg` (`01a1993a…`; the account had 0 before), Hyperdrive `cfplat-ledger` (pending, owner-created; the account had 0). R2 prefix `bank/checks/` in `cfplat-assets`.
Modified: custom domain `bank.md2labs.com` (record `d834092c…`, cert unchanged) re-pointed cfplat-app → cfplat-bank. Pre-existing (non-cfplat) resources: **none touched** (dependency check: only cfplat-app served that hostname).

## Changes made by this project — Restaurant + journey audit (2026-11-01)
New (all `cfplat-`): Worker `cfplat-restaurant` (custom domain `restaurant.md2labs.com`; no DNS record existed before), Access app `cfplat-restaurant — Flagship Demo Restaurant` (`0b4f7581-42b8-48dd-b074-ecdac7092f72`, policies `249f0d7e…` allow `cloudflare.com`, `968cfcdf…` default deny), queue `cfplat-restaurant-orders` (`3fd2810bca2f4a2eb02332a1858cd643`), Workflow `cfplat-restaurant-order`, D1 tables `rest_menu`, `rest_guests`, `rest_cart_items`, `rest_orders`, `rest_order_items`, `rest_order_events` (+3 indexes) in `cfplat-core`, R2 prefix `restaurant/menu/` (10 objects) in `cfplat-assets`, KV key `rest:menu:v1` (60 s TTL) in `cfplat-cache`.
Modified: cfplat-journey code only. Turnstile widget unchanged (its `md2labs.com` entry already covers subdomains, per the hostname-management docs). Pre-existing (non-cfplat) resources: **none touched**.

## Changes made by this project — Phase 5 Studio + top-bar redeploy (2026-11-01)
New (all `cfplat-` / `studio_`): Vectorize index `cfplat-studio-kb` (indexes 4 → 5; the 4 existing untouched), D1 tables `studio_runs`, `studio_chunks`, `studio_index_runs` in `cfplat-core`, R2 objects `cfplat-assets/studio/kb/*.md` (6).
Modified: cfplat-studio code + bindings (stub → Studio; same route and Access app), cfplat-journey code, and a layout-only redeploy of cfplat-app / bank / zt / api (top-bar Restaurant link). AI Gateway `demo-lab-gateway`: **not modified** (reused; its settings — logs on, cache 300 s, 50 req/60 s — apply to Studio calls). Pre-existing (non-cfplat) resources: **none touched**.

## Changes made by this project — 2026-11-02
New: Gateway HTTP rule `cfplat-demo-block-sports` (`5df39bb5…`, 7030, test identity only; HTTP rules 9 → 10). Cron trigger `*/15 * * * *` on cfplat-studio. Pre-existing resources: **none touched** (the disabled *Block ESPN* DNS rule stays as is).
New (2026-11-02): Hyperdrive config `cfplat-ledger` (`a2551a87…`, created by the owner; Hyperdrive configs 0 → 1). cfplat-ztc boot-script fixes; cfplat-bank `CORE` binding.

- 2026-11-02 (journey review): no new resources. Read-only checks: client-side security enabled (Cloudflare reporting endpoint, 0 content security rules); demo-lab-gateway has no Guardrails/DLP configured (untouched). New versions only for cfplat-journey/app/bank/restaurant/studio.

## Changes made by this project — 2026-11-02 (build-out 7, MCP portal, launcher)
- **New:** K2 stream `cfplat_restaurant_events` (`ad6842e414ed44b38fba188c464536c1`); DO class `FoodConcierge` on cfplat-restaurant; cron trigger `* * * * *` on cfplat-restaurant; D1 table `rest_stream_reads` in cfplat-core.
- **New (Zero Trust):** MCP portal `cfplat-mcp` + 7 MCP servers; Access apps `b14be403-…` (mcp_portal) and `d8e803c2-…` (mcp); reusable policy `1b6e213b-…`; bookmark `81848b3a-…`.
- **New (DNS md2labs.com):** CNAME `mcp` → `gateway.agents.cloudflare.com`, proxied (`f7592b97adb1558a97a3b188ff579342`).
- **Read-only discovery:** existing Cloudflare OS hosted instance `demo-cloudflareos` (router/backend/gk-context/gk-scheduler, release r001635, Access app `cbfd0593-…`). **Not modified.** Eject plan prepared locally only.
- Unchanged: Gateway rules 7010/7020/7030/8000, App Launcher app, all existing Access apps.

## Changes made by this project — 2026-11-02 (Cloudflare OS rehearsal, THROWAWAY)
- Workers `cfplat-osr`, `cfplat-osr-backend`, `cfplat-osr-gk-context`, `cfplat-osr-gk-scheduler`, `cfplat-osr-gk-custom`, `cfplat-osr-errors` (only the router has a workers.dev URL behind Access; the others 404). KV `35fe64f4…` (blueprints), `65b7da9d…` (context), `573bc8b6…` (avatars); R2 `cfplat-osr-blueprint-content`; AI Gateway `cfplat-osr-ai`; Access app `52e943d3-d030-421d-a740-c10ac0ba446d`. Teardown order in `~/projects/cfplat-osr-v1/REHEARSAL.md` (Workers → KV/R2/gateway → Access app last). Production `demo-cloudflareos*` untouched.

## Changes made by this project — 2026-11-02 (Cloudflare OS production)
- **Modified (owner-approved):** Cloudflare OS `demo-cloudflareos` upgraded from hosted release r001635 to cloudflare-os `a6794421` via cloudflare-os-starter (backend DO tag v3). Access app `cbfd0593-…` now also allows MyIdentity (Federated).
- **New:** Workers `demo-cloudflareos-errors`, `-gk-custom`, `-gk-mcp-portal`, `-gk-websearch` (no public URLs).
- **Deleted:** the entire `cfplat-osr*` rehearsal (Workers, KV, R2, AI Gateway, Access app).
- **Modified (owner-approved):** md2labs.com custom rule `e817b9fd…` (cfplat skip) now includes `mcp.md2labs.com`.

## Changes made by this project — 2026-11-02 (Wave 1)
| Resource | Created by | Notes |
|---|---|---|
| R2 bucket `cfplat-lake` + Basin Catalog (warehouse `…_cfplat-lake`) | project | Journey lake (synthetic, allow-listed fields only) |
| Basin stream `cfplat_journey_events` (`aec82de5…`) | project | HTTP ingest off; Worker binding only |
| Basin sink `cfplat_journey_lake` (`68c4e183…`) | owner | Iceberg `journey.events`; uses an owner-created Admin R&W R2 token |
| Account API token `cfplat-journey-basin-sql-read` | owner (script) | read-only, cfplat-lake only → secret CFPLAT_BASIN_SQL_TOKEN on cfplat-journey |
| Basin pipeline `cfplat_journey_pipeline` (`45ad31ed…`) | project | `INSERT INTO cfplat_journey_lake SELECT * FROM cfplat_journey_events` (immutable) |
| Artifacts namespace `cfplat-studio` / repo `cfplat-studio-outputs` (id `0ovbg1uttqdb37rb`) | cfplat-studio (first save, 2026-11-02 21:39Z) | 3 commits on `main` |
| D1 tables `bank_pdf_renders`, `studio_agent_outputs`, `studio_artifact_commits`, `studio_artifact_attempts` | project | additive; rollback SQL files in phase1/ |

## Changes made by this project — 2026-11-02 (Wave 2)
| Resource | Created by | Notes |
|---|---|---|
| Worker `cfplat-sandbox` (`2db2058a`) | project | No hostname (workers_dev + previews off, no route; workers.dev returns 404). DO class `CodeSandbox` (SQLite, migration v1) + Container (durable_object policy, managed image `cloudflare/debian-trixie`). RPC entrypoint `SandboxService` |
| AI Search instance `cfplat-studio-handbook` | project (API, 2026-11-02 22:44Z) | default namespace, built-in storage; embedding `@cf/qwen/qwen3-embedding-0.6b`; vector + keyword index; rewrite/rerank/cache off; max 4 results; `ai_gateway_id` "default" (no gateway of that name exists; none was created as of 22:47Z). 6 handbook items uploaded by the Studio cron, all `completed` |
| D1 tables `studio_sandbox_runs`, `studio_aisearch_queries`, `studio_aisearch_docs` | project | additive; rollback `phase1/studio-wave2-rollback.sql` |
| cfplat-studio bindings `LOADER` (Worker Loader), `SANDBOX` (service → cfplat-sandbox#SandboxService), `AI_SEARCH` (instance) + vars `SANDBOX_DAILY_CAP` 20, `AISEARCH_DAILY_CAP` 20 | project | Studio `5c75181f` (rollback `bedfde46`) |
No existing resource was modified or deleted. The shared R2 bucket `cfplat-assets` is not connected to AI Search (the Worker uploads copies of the handbook files).

## Changes 2026-11-02 evening (Demo Blog + Reference)
No resources created, modified or deleted. New Worker versions only: cfplat-app `499dbdbc`, cfplat-zt `b520be60`, cfplat-bank `d639aae9`, cfplat-studio `0bf31cf2`. Access policies unchanged (read-only log check).

## Changes 2026-11-03 (Reference cheat sheet)
No resources created, modified or deleted. New Worker versions only: cfplat-app `69f80135`, cfplat-zt `97f23ad8`, cfplat-studio `8d5a4c51`.

## Changes 2026-11-03 (Wave 2 board + AI Gateway cache key)
No resources created, modified or deleted. Read-only checks of `demo-lab-gateway` (cache_ttl 300, rate limit 50/60 s fixed, guardrails, DLP flag), route `AI_GW_Demo` (version `d096da20`, unchanged since 2026-07-21) and its logs. Worker versions: journey `a790ba81`, restaurant `1e58c747`, app `a5bca439`, bank `ede1c75e`.
Note: journey `623739b1` is a secret-only version (owner, 2026-11-02 21:38Z) on top of code `4b0d6619`.

## Changes 2026-11-03 (session 4: AI Gateway configured)
Modified (owner approved): `demo-lab-gateway` settings `guardrails`, `dlp` (added Policy 2), `spend_limits` (4 rules). Route `AI_GW_Demo`: new version `0db7e34e` deployed (previous `d096da20` kept for rollback). Backup: `backups/demo-lab-gateway_2026-11-03_pre-config.json`. No resources created or deleted; no other gateway touched. Worker versions: journey `0c2b695c`, app `8121b83c`, bank `b35c3a90`, restaurant `9a2cb7d9`, studio `80734201`.

## Changes 2026-11-03 (session 5: Journey path)
No resources created, modified or deleted. Worker version: journey `3861bb7d`.

## 2026-11-04 (session 6)
No resources created, modified or deleted. Workers redeployed: cfplat-app, cfplat-bank, cfplat-restaurant (code only). Read-only: gateway logs, audit log (gateway_config updates 2026-11-03 22:59:24 / 22:59:43 UTC by the owner via UI), zone entitlements (Firewall for AI not entitled).

## AI Security for Apps at the edge (2026-11-04, session 6) — CONFIG, owner test pending
- Owner: entitlement `firewall_for_ai.allowed = true` on md2labs.com; AI Security for Apps enabled; WAF custom rule #0 "md2labs Injection Score lt 20 [Block]" (14:14 UTC).
- Fixed (owner approved): rule #0 expression `http.host wildcard r"md2labs.com"` matched only the apex, so it never fired on the demo hosts. Now `(http.host in {"portal.md2labs.com" "store.md2labs.com" "bank.md2labs.com"} and cf.llm.prompt.injection_score lt 20)`, action Block, still before the cfplat skip rule (#4, which skips the rest of the custom ruleset). Ruleset `11daf74f…` v69 → v70. Backup: `backups/md2labs_waf-custom-rule0_2026-11-04_pre-fix.json`.
- Added Web assets operations, label `cf-llm`: `POST portal.md2labs.com/api/ai` (`836ab2f3…`), `POST store.md2labs.com/api/shop-assistant` (`55634dd1…`), `POST bank.md2labs.com/api/assistant` (`ce8d95a0…`). Unlabeled requests score 100 (not scored), so without labels nothing is blocked.
- Billing: $0.50 per 1,000 clean LLM requests (internal PRD, Mini PRD: Entitlement for AI Security). Restaurant concierge (WebSocket) is not covered at the edge; it keeps the AI Gateway prompt screen.
- Rollback: PATCH rule `a34f40bd…` with the backed-up expression; `DELETE /zones/…/api_gateway/operations/{id}` for the three ids.

## API Shield: complete setup for every demo endpoint (2026-11-04, session 6) — CONFIG + journey DEPLOYED, schema rule in Log, owner pass pending
| Resource | ID | Note |
|---|---|---|
| Schema portal / store / bank / restaurant | `029ef1a2-6758-497e-9616-ca185b21ff94` / `83c1ecc4-389d-4de5-b706-e6e5a963b3fc` / `6924ea3c-7d00-4203-ad9f-15de68be0af0` / `2f979484-746f-40a7-8341-1c8589415500` | `cfplat-<host>.openapi.json`, enabled |
| Schema studio / zt / api / journey | `87e48284-7500-4023-882a-471ad2882817` / `7d10beb1-1276-4d48-adf3-8c7e2bf9bf9d` / `f3479c29-4fe4-423f-a843-ab8d0e5e20e4` / `7467fb9b-8b6d-4327-a22e-bcc26dead671` | enabled |
| Schema (pre-existing, NOT cfplat) | `abaac0f1…` `openapi.yaml` | untouched |
| WAF custom rule (schema) | `7b7f933973af4685bb0eda2f977ed3e4` | ruleset `11daf74f…` index 1, Log |
| Rate-limit rules | `01899b38…` LLM · `cbeffae6…` writes · `0ca695a4…` reads · `06e61be9…` M2M | ruleset `677a3b9f…` v16 |
| Operations | 66 cfplat (label `cfplat-demo`) | +3 honeypot ops = 69 in zone |
| User labels | 22 `cfplat-*` | metadata owner=cfplat |
| Session identifiers | `x-session-id` (header), `CF_Authorization` (cookie), `cf-access-client-id` (header) | zone API Shield config |
| Worker versions | cfplat-journey `3a275051` (prev `3861bb7d`); cfplat-app `b22ebfd8` (prev `fe9a4a09`); cfplat-bank `4b2b9757` (prev `eb02dee5`) | |

Non-cfplat resources seen and left alone: custom rules "DEBUG 1/2" (Log) sit before the cfplat skip rule. Legacy rate rule `/miked 404` does not exclude `restaurant.md2labs.com`.
