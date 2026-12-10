# DEPLOYMENT_GUIDE.md

## Conventions

- Project root: `~/cf projects/flagship-demo-platform/`
- Resource naming: `cfplat-*` · Account: `00000000000000000000000000000000` · Zone: `md2labs.com` (`11111111111111111111111111111111`)
- Deploys: `npx wrangler deploy -c wrangler.cfplat-<name>.jsonc` (wrangler 4.59.2, OAuth `mdockins@cloudflare.com`)
- Access config: via scoped OAuth API session (portal executor)

## Phase 1 — Secure Foundation (executed 2026-11-01)

### Created resources

**Access applications** (all: `allow email_domain cloudflare.com` precedence 1 + `deny everyone` precedence 2, session 24h):

| App | Domain | App ID | AUD |
|---|---|---|---|
| cfplat-store — Flagship Demo Storefront | store.md2labs.com | `8bd067ad-c614-4ed3-9c1f-083f453919c8` | `c1f9b96e…adb92d` |
| cfplat-bank — Flagship Demo Bank | bank.md2labs.com | `fd18217d-f56c-4cee-ab2f-c5ca2c8717a3` | `62df1b9a…29a6b7` |
| cfplat-portal — Flagship Employee Portal | portal.md2labs.com | `efee63fe-6e57-410f-bbcf-17698eb11a43` | `327138cb…36398` |
| cfplat-studio — Flagship AI Developer Studio | studio.md2labs.com | `97d554d4-1e56-4999-bbd5-d71f40f45f50` | `67f708ac…a526b` |
| cfplat-journey — Flagship Request Journey | journey.md2labs.com | `f1939511-e66c-45b9-b720-5a4e9af725ce` | `6f4e658f…6d610` |
| cfplat-zt — Flagship Zero Trust Lab | zt.md2labs.com | `4f7975a6-05ef-4374-866b-b3e5a924ff06` | `f9178b56…4e5f` |
| cfplat-api — Flagship Demo API | api.md2labs.com | `35121ab6-6885-436f-9c7e-ef942701915b` | `9167e24b…43bc2` |

**Workers** (source `phase1/src/`, strict Access-JWT validation: RS256+JWKS, iss, exp, per-app aud; multi-AUD on cfplat-app for store+bank):

| Worker | Custom domain(s) | Version ID |
|---|---|---|
| cfplat-app | store.md2labs.com, bank.md2labs.com | `ede48524-6f90-4561-8973-7552304d4946` |
| cfplat-api | api.md2labs.com | `b8f7b21e-d47d-4013-847e-63f736db5ff6` |
| cfplat-portal | portal.md2labs.com | `5475194b-b67f-4b84-ad0a-b54f6eddc39a` |
| cfplat-studio | studio.md2labs.com | `d77ff20e-4f72-4da6-b3c4-5be02062ac02` |
| cfplat-journey | journey.md2labs.com | `a8d92f95-83f9-414e-b76a-b81be1167a4e` |
| cfplat-zt | zt.md2labs.com | `93013c9f-bd04-4b74-a819-edfb1ebf5ef2` |

Custom-domain attachment auto-created the 7 proxied DNS records. No existing records touched.

**Modified (approved):** `md2labs.com` min TLS 1.0 → **1.2** (settings API).

### Verification evidence

| Test | Expected | Actual | Result |
|---|---|---|---|
| TLS 1.2 reach on 4 existing Workers domains + zone | 302 Access | 302 ×4 (apex 000 pre-existing, no origin) | ✅ no breakage |
| TLS 1.0 to cloudflare.md2labs.com | refused | `tlsv1 alert protocol version` | ✅ hardened |
| Unauthenticated request ×7 new hostnames | Access login redirect | 302 → your-team.cloudflareaccess.com ×7, correct per-app kid | ✅ deny-by-default |
| Worker-level JWT validation | verified at login (positive test) | pending user browser test | ⏳ |

### Rollback (Phase 1)

```
wrangler delete -c wrangler.cfplat-app.jsonc    # then repeat for api/portal/studio/journey/zt
# (deletes worker + custom domains + DNS records it created)
# Access: DELETE /accounts/{id}/access/apps/{app_id} for the 7 cfplat-* app IDs
# TLS: PATCH /zones/{zid}/settings/min_tls_version {"value":"1.0"}  (not recommended)
```

### Gotchas (see TROUBLESHOOTING.md)

- Wrangler non-interactive needs `account_id` pinned (3 accounts on OAuth).
- cf-portal MCP token expiry presents as "Server requires re-authentication" — fix via `opencode mcp logout cf-portal && opencode mcp auth cf-portal`.

## Phase 2 — Retail Application (deployed 2026-11-01, user E2E pending)

### Created resources

| Resource | ID / Version | Purpose |
|---|---|---|
| D1 `cfplat-core` | `00000000-0000-0000-0000-000000000000` | products, inventory, customers, sessions, auth_codes, carts, orders, assistant_messages, audit_log |
| Queue `cfplat-events` | (producer+consumer on cfplat-app) | order.placed events → workflow kick |
| Workflow `cfplat-order-fulfillment` | `02cacc3c-6e67-479c-ace0-7d62c7bc6d1e` | load-order → reserve-inventory → simulated-payment → complete-order (backordered branch on stock miss) |
| cfplat-app v2 | `fbe806ac…` → `7560069d…` | full storefront + bindings (DB, ORDER_EVENTS, FULFILLMENT, AI) |

Storefront: catalog (12 synthetic products), cart, checkout, orders, synthetic registration/login (PBKDF2-100k, HttpOnly session cookies), AI shopping assistant (Workers AI llama-3.1-8b-instruct-fp8 via AI Gateway `demo-lab-gateway`), employee inventory admin, audit trail. Bank host = Phase 6 stub.

### Integration finding + fix (challenge ↔ Set-Cookie)

Zone-managed challenges (md2labs security_level medium) intercept POST responses — the 303+Set-Cookie never lands, though the server-side work completed. **Fix: single-use 90-second auth codes** (`auth_codes` table): POST login/register creates the session server-side and redirects to `/auth/continue?code=…`; the GET sets the HttpOnly cookie. Challenge-proof, no security downgrade. Automated E2E triggered the challenge as expected (bot management works); the code path was verified via D1 state after each attempt.

### Verification evidence (Phase 2)

| Test | Result |
|---|---|
| Unauthenticated storefront request | ✅ 302 → Access (edge still enforcing) |
| Unit tests (PII validators, cart math, multi-AUD) | ✅ 7/7 (`npx vitest run`) |
| Registration persisted through challenge | ✅ customer + audit rows in D1 |
| Sessions created per login attempt | ✅ 3 rows (cookie delivery fixed via auth-code) |
| Workflow registered | ✅ listed via API |
| Browser E2E (login → buy → fulfilled → assistant) | ⏳ user manual pass |
| Turnstile enforcement | ⏳ awaiting widget domain add + secret (graceful skip meanwhile) |

### Rollback (Phase 2 additions)

```
npx wrangler delete -c wrangler.cfplat-app.jsonc            # removes worker + triggers (keeps D1 data)
wrangler d1 delete cfplat-core --skip-confirmation          # drop DB
wrangler queues delete cfplat-events                        # drop queue
# workflow auto-removed with the worker; Access apps deleted per Phase 1 list
```

### Zone security coexistence fixes (2026-11-01, user-approved)

The storefront's E2E failed due to **pre-existing shared-zone rules** tuned for earlier demos, not the app:

| Rule | Problem | Fix applied (scoped) |
|---|---|---|
| Rate limit `/miked 404 5req_1min block` (`aa2091e5…`) | Expression matched ALL md2labs hosts; **4 req/min per IP → 60s block** — normal storefront browsing trips it | Expression now ends with `and not http.host in {"store|bank|api|portal|studio|journey|zt .md2labs.com"}` — all other hosts still protected identically |
| Custom ruleset bot-score rules (`Mitigate likely bot [2-29]` → managed_challenge; `[Score 1]` → block) + sequence demo rules | Zone-wide legacy rules challenged storefront POSTs repeatedly | **New first rule**: `cfplat demo hostnames — skip legacy zone demo rules` — `http.host in {7 cfplat hosts}` → action `skip` `{ruleset: "current"}`. All 11 legacy rules preserved below it |

**Rollback:** (1) remove the appended `not http.host in {...}` clause from the rate rule; (2) delete the first rule of the `http_request_firewall_custom` entrypoint.

**Coverage honesty:** with the skip rule, cfplat hostnames rely on: corporate Access (outer), app-level Turnstile (pending activation), Workers-side validation. Bot-management demos should run on `example-appsec.com` attack hostnames.

Note: zone-ruleset writes require the **phase entrypoint PUT** form (`PUT /zones/{zid}/rulesets/phases/<phase>/entrypoint`) — `GET/PUT /rulesets/{id}` returns 403 for this OAuth grant.



## Phase 3 — Live Request Journey (deployed 2026-11-01; v3 design 2026-11-01)

### Resources
| Resource | Detail |
|---|---|
| Worker `cfplat-journey` | `journey.md2labs.com` (Access app AUD `6f4e658f…d610`), current version `27c9dd14-0a24-4a2d-b6ca-30519a423bba` |
| Durable Object `JourneyRoom` | class in `cfplat-journey` (SQLite-backed migration), single instance `idFromName('global')`, ring buffer of 200 events, WebSocket hibernation |
| Cross-worker DO binding | `cfplat-app` → `JOURNEY` = `JourneyRoom@cfplat-journey` |
| `cfplat-app` | current version `942953ab-e340-4fb5-b7fd-b270964df08d` (instrumented, emits journey events) |
| Stub workers | portal `83542018`, studio `bd301721`, zt `73024e5d`, api `f6f36b4d` (shared design system) |
| D1 data change | `phase1/products-rebrand.sql` (product names/descriptions only, same IDs/prices/stock) |
| Optional secret | `CF_API_TOKEN` on `cfplat-journey` (read-only Analytics scope) for the DELAYED lane |

### Deploy
```
cd phase1 && npx tsc --noEmit && npx vitest run
npx wrangler deploy -c wrangler.cfplat-journey.jsonc   # DO host first
npx wrangler deploy -c wrangler.cfplat-app.jsonc
```

### Rollback (Phase 3)
```
# 1. Roll back to the previous version (no data loss):
npx wrangler rollback -c wrangler.cfplat-app.jsonc        # pick prior version
npx wrangler rollback -c wrangler.cfplat-journey.jsonc
# 2. Remove journey telemetry entirely: delete the "durable_objects" JOURNEY binding from
#    wrangler.cfplat-app.jsonc and redeploy (the emitter no-ops without the binding).
# 3. Remove the journey service: npx wrangler delete cfplat-journey  (also removes the DO + its storage)
# 4. Revert product names: re-run phase1/seed.sql product rows (IDs unchanged).
```


## Phase 3.5 — R2 + KV, journey v4, AI Gateway assistant (deployed 2026-11-01)

### Resources (all new, cfplat- prefixed, free tier)
| Resource | Detail |
|---|---|
| R2 bucket `cfplat-assets` | binding `MEDIA` on cfplat-app; 12 objects `products/<id>.svg` (content-type `image/svg+xml`) |
| KV namespace `cfplat-cache` | id `22222222222222222222222222222222`, binding `CACHE`; key `catalog:v1`, TTL 60 s |
| D1 migration | `phase1/ai-spend.sql`: table `ai_calls`, columns `assistant_messages.persona` and `.call_id` |
| Var | `AI_DAILY_PAID_CAP_USD = "3"` (24 h paid-spend cap across all shoppers) |
| AI Gateway | **reused read-only**: `demo-lab-gateway` and route `AI_GW_Demo`; nothing modified |
| Versions | app `3251529a`, journey `12a883ac`, portal `cbebb61b`, studio `ca20ebd5`, zt `4a2c4a92`, api `791ab83d` |

### Deploy
```
cd phase1 && export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000
npx wrangler r2 bucket create cfplat-assets            # once
npx wrangler kv namespace create cfplat-cache          # once; id goes in wrangler.cfplat-app.jsonc
npx wrangler d1 execute cfplat-core --remote --file ai-spend.sql   # once (ALTER TABLE is not idempotent)
npx tsx scripts/gen-media.ts $TMPDIR/media
for f in $TMPDIR/media/*.svg; do npx wrangler r2 object put "cfplat-assets/products/$(basename $f)" --file "$f" --content-type "image/svg+xml; charset=utf-8" --remote; done
npx tsc --noEmit && npx vitest run
npx wrangler deploy -c wrangler.cfplat-journey.jsonc && npx wrangler deploy -c wrangler.cfplat-app.jsonc
for w in portal studio zt api; do npx wrangler deploy -c wrangler.cfplat-$w.jsonc; done
```

### Rollback (Phase 3.5)
```
npx wrangler rollback -c wrangler.cfplat-app.jsonc       # previous: 942953ab
npx wrangler rollback -c wrangler.cfplat-journey.jsonc   # previous: 27c9dd14
# Data and resources are additive. Remove only if abandoning the feature:
npx wrangler kv namespace delete --namespace-id 22222222222222222222222222222222
npx wrangler r2 object delete cfplat-assets/products/<id>.svg   # x12, then: npx wrangler r2 bucket delete cfplat-assets
npx wrangler d1 execute cfplat-core --remote --command "DROP TABLE ai_calls"   # extra columns are harmless to old code
# Code without the MEDIA/CACHE bindings degrades gracefully (code-rendered art, D1 catalog).
```

## Phase 3.6 + 3.7 — portal move, Shopping Assistant, journey v5 + multi-vendor view (deployed 2026-11-01)

No new resources, no D1 migration, no zone changes. Code changes plus one domain re-point.

| Item | Detail |
|---|---|
| `wrangler.cfplat-app.jsonc` | route `portal.md2labs.com` (custom domain) added; portal AUD `327138cb…` appended to `ACCESS_AUD` |
| `wrangler.cfplat-portal.jsonc` | route commented out, `workers_dev: false`. **Do not deploy it with the route restored** unless rolling back (it would take the domain back) |
| Versions | app `6f8d4823`, journey `b2e27ebf`, studio `fd0be8a1`, zt `ccd266bf`, api `cf9dfda2`; cfplat-portal `cbebb61b` (idle, no route) |

### Deploy (what was run)
```
cd phase1 && export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000
npx tsc --noEmit && npx vitest run                     # 27/27
npx wrangler deploy -c wrangler.cfplat-journey.jsonc
npx wrangler deploy -c wrangler.cfplat-app.jsonc        # first WITHOUT the portal route (code + AUD only)
# atomic re-point, same domain id + cert (no unbound window):
#   PUT /accounts/{acct}/workers/domains {hostname:"portal.md2labs.com", service:"cfplat-app",
#        environment:"production", zone_id:"96fd9d62…", override_existing_origin:true}
npx wrangler deploy -c wrangler.cfplat-app.jsonc        # again WITH the route, so config = reality
for w in studio zt api; do npx wrangler deploy -c wrangler.cfplat-$w.jsonc; done
for h in store bank portal studio zt api journey; do curl -s -o /dev/null -w "$h %{http_code}\n" https://$h.md2labs.com/; done   # all 302
```

### Rollback (Phase 3.6/3.7). Order matters.
```
# 1. Portal domain back to the stub FIRST. Old app versions lack the portal AUD and would 403 the portal.
#    PUT /accounts/{acct}/workers/domains {hostname:"portal.md2labs.com", service:"cfplat-portal",
#         environment:"production", zone_id:"96fd9d62…", override_existing_origin:true}
#    (or restore the route in wrangler.cfplat-portal.jsonc and deploy it)
# 2. Remove the portal route from wrangler.cfplat-app.jsonc so a later deploy does not steal it back.
# 3. Roll back code:
npx wrangler rollback 3251529a -c wrangler.cfplat-app.jsonc
npx wrangler rollback 12a883ac -c wrangler.cfplat-journey.jsonc
# Data: nothing to undo. Shopper calls are rows in ai_calls (persona='shopper', customer_id 'shop:<hash>');
# internal AI rows use 'emp:<hash>'. Older code ignores both.
```

## Phase 4A — Zero Trust lab + service-token m2m (deployed 2026-11-01)

| Item | Detail |
|---|---|
| New Access app | `cfplat-api-m2m` (`fcda2d34…`, AUD `f186ab74…`), path `api.md2labs.com/m2m`, deny-only until the token exists |
| `wrangler.cfplat-zt.jsonc` | main `src/zt.ts`; var `M2M_URL`; JOURNEY DO binding; secrets `CFPLAT_M2M_CLIENT_ID`, `CFPLAT_M2M_CLIENT_SECRET` |
| `wrangler.cfplat-api.jsonc` | main `src/api.ts`; var `M2M_AUD`; D1 `cfplat-core` (read-only use); JOURNEY DO binding |
| Versions | zt `dd70b043`, api `a8e14148` |

### Owner steps to finish 4A (secret never leaves your terminal)
1. Zero Trust → Access controls → Service credentials → **Create service token** named `cfplat-m2m` (suggested duration: 1 year).
2. From `phase1/`:
```
npx wrangler secret put CFPLAT_M2M_CLIENT_ID -c wrangler.cfplat-zt.jsonc
npx wrangler secret put CFPLAT_M2M_CLIENT_SECRET -c wrangler.cfplat-zt.jsonc
```
3. Tell the assistant. It reads the token **ID** (never the secret) and adds a Service Auth (`non_identity`) policy for `cfplat-m2m` to `cfplat-api-m2m`, ahead of the deny.

### Rollback (Phase 4A)
```
npx wrangler rollback ccd266bf -c wrangler.cfplat-zt.jsonc    # back to the Phase 3.6 stub
npx wrangler rollback cf9dfda2 -c wrangler.cfplat-api.jsonc
# Access: DELETE /accounts/{acct}/access/apps/fcda2d34-7cf4-48f9-ac18-ef247c579805 ; revoke cfplat-m2m in the dashboard
# Config backups of the pre-4A wrangler files: $TMPDIR/opencode/wrangler.cfplat-{zt,api}.jsonc.bak
```

## Journey response path + WAF response rules (deployed 2026-11-01)
| Item | Detail |
|---|---|
| Files | `src/journey/model.ts` (box `wafresp`, vendor `f5awaf`, `RESP_PATH`), `src/journey/ui.ts` (`walkResp`/`blockViaResponse`/`DIRRESP`, `ri>0` fix), `test/phase36.test.ts` |
| Version | cfplat-journey `8dcc7380` (rollback `b2e27ebf`) |

## Phase 4B — Gateway, DLP, WARP, device posture (deployed 2026-11-01)
| Item | Detail |
|---|---|
| API-created resources | DLP `cfplat-demo-confidential` `f3c12547…`; Gateway rules `cfplat-demo-dlp` `1f350956…` (7010) and `cfplat-demo-block-social` `a3ac913a…` (7020); Access app `cfplat-zt-device` `454c9f05…` (AUD `2e63f67a…`) |
| `wrangler.cfplat-zt.jsonc` | + var `DEVICE_AUD` |
| New code | `src/zt/device.ts` (constants, `inspectUpload`, `summarizeGateway`, `GATEWAY_QUERY`, `devicePage`), `/device` + `/device/upload` in `src/zt.ts`, Gateway lane in `src/journey.ts` / `ui.ts`, `test/phase4b.test.ts` |
| Versions | zt `465431c7`, journey `3e71d395` |

### Owner steps
1. **VM** (once): bridged networking → install the Cloudflare One Client → Preferences → Account → Login to Cloudflare Zero Trust → team `your-team` → OTP as `you@example.com`. Then download the Gateway cert (Zero Trust → Traffic policies → Traffic settings → Certificates → More actions → Download .crt) and install it to *Trusted Root Certification Authorities*.
2. **Optional DELAYED lane:** create an API token with **Account Analytics: Read** (add **Zone Analytics: Read** on md2labs.com for the zone lane), then:
```
npx wrangler secret put CF_API_TOKEN -c wrangler.cfplat-journey.jsonc
```

### Rollback (Phase 4B)
```
npx wrangler rollback dd70b043 -c wrangler.cfplat-zt.jsonc
npx wrangler rollback 8dcc7380 -c wrangler.cfplat-journey.jsonc
# API (in order): DELETE gateway/rules/1f350956… and a3ac913a… ; DELETE dlp/profiles/custom/f3c12547… ; DELETE access/apps/454c9f05…
# Fast kill switch without deleting: set enabled:false on both cfplat-demo-* Gateway rules.
```

## Phase 4C — CLI container + Tunnel container (deployed 2026-11-01)
| Item | Detail |
|---|---|
| New project | `flagship-demo-platform/phase4c/` (own `package.json`, **wrangler 4.156.0**, `wrangler.jsonc`, `src/{index,policy,wiki}.ts`, `test/policy.test.ts`). Deploy from there: `export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000; npx wrangler deploy` |
| cfplat-ztc | Version `34a037cc` · containers `cfplat-ztc-cfplatcli` (durable_object policy, managed image) and `cfplat-ztc-cfplattunnel` (`docker.io/cloudflare/cloudflared:2026.10.7`, lite, max 1) · service binding `ZT_BROKER` → `cfplat-zt#M2mBroker` · flags `nodejs_compat`, `enable_ctx_exports` |
| cfplat-zt | main → `src/zt-main.ts`; service binding `ZTC` → `cfplat-ztc#ZtcApi`; version `3243e14c` |
| Deploy order | cfplat-ztc first, then cfplat-zt (each binds to the other's named entrypoint) |
| No Docker needed | Managed image and Docker Hub image; no Dockerfile builds |

### Owner step (the secret never leaves your terminal)
1. Zero Trust → Networks → **Tunnels** → `cfplat-private` → Configure / install connector → copy the token from the install command (the long string after `--token`, or after `service install`).
2. From `phase4c/`:
```
npx wrangler secret put TUNNEL_TOKEN
```

### Rollback (Phase 4C)
```
# 1. cfplat-zt back to 4B (drops the ZTC binding + broker)
cd phase1 && npx wrangler rollback 4172dc1e -c wrangler.cfplat-zt.jsonc
npx wrangler rollback 3e71d395 -c wrangler.cfplat-journey.jsonc
# 2. remove the containers Worker + both container apps
cd ../phase4c && npx wrangler delete
# 3. API: DELETE access/apps/e4509fe6… ; DELETE zerotrust/routes/hostname/f4035259… ; DELETE cfd_tunnel/1d993130…
```

## Journey fixes + reference enterprise profile (deployed 2026-11-01)
| Worker | New | Rollback |
|---|---|---|
| cfplat-ztc (`phase4c/`) | `90530a45` | `npx wrangler rollback 34a037cc` |
| cfplat-zt | `ff53a1b6` | `npx wrangler rollback 3243e14c -c wrangler.cfplat-zt.jsonc` |
| cfplat-api | `babf9770` | `npx wrangler rollback a8e14148 -c wrangler.cfplat-api.jsonc` |
| cfplat-app | `ad434ce7` | `npx wrangler rollback 6f8d4823 -c wrangler.cfplat-app.jsonc` |
| cfplat-journey | `afe927d4` | `npx wrangler rollback 1deebfeb -c wrangler.cfplat-journey.jsonc` |
No Cloudflare configuration changed (no Gateway, Access, DNS or zone settings). $0. The RPC signatures are backward compatible (the extra `ray` argument is optional), so the Workers can roll back in any order.

## Phase 6 — Bank + Hyperdrive + Images (deployed 2026-11-01)

### Resources
| Resource | ID / name | Notes |
|---|---|---|
| Worker `cfplat-bank` | config `phase1/wrangler.cfplat-bank.jsonc`, entry `src/bank-main.ts` | route `bank.md2labs.com` (custom domain, moved from cfplat-app), no workers.dev/previews |
| D1 tables | `bank_*` (11) in `cfplat-core` | `phase1/bank-schema.sql` (additive, idempotent); rollback `phase1/bank-rollback.sql` |
| Workflow | `cfplat-bank-settlement` (`TransferSettlement`) | created with the Worker |
| Container app | `cfplat-ztc-cfplatledger` (`a030f59c-339e-4d9b-af73-fc5e39f94591`) | class `CfplatLedger` in cfplat-ztc, migration `v2`, basic, max 1 |
| Tunnel | `cfplat-ledger` `4d839462-078c-447e-9edb-723482ca4571` | remotely managed; no ingress rules, no DNS, no hostname route |
| Workers VPC service | `cfplat-ledger-pg` `01a1993a-6d90-7141-8804-136a4e22026a` | tcp 5432, `postgresql`, host 127.0.0.1 via the tunnel, cert verification `disabled` (self-signed; see TROUBLESHOOTING) |
| Hyperdrive | `cfplat-ledger` | **owner creates** (below) |

### Deploy (what was run)
```bash
cd phase1 && export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000
npx wrangler d1 execute cfplat-core --remote --file bank-schema.sql -y
(cd ../phase4c && npx wrangler deploy)                 # f99a481d
npx wrangler deploy -c wrangler.cfplat-bank.jsonc      # b258f4ca → d5d03367
# domain move (atomic; same record + cert):
#   PUT /accounts/{acct}/workers/domains {hostname:"bank.md2labs.com", service:"cfplat-bank",
#        environment:"production", zone_id:"96fd9d62…", override_existing_origin:true}
npx wrangler deploy -c wrangler.cfplat-journey.jsonc   # 2aeca82d
# tunnel + VPC service via API: POST /accounts/{acct}/cfd_tunnel {name:"cfplat-ledger", config_src:"cloudflare"}
#   POST /accounts/{acct}/connectivity/directory/services {type:"tcp", name:"cfplat-ledger-pg", tcp_port:5432,
#        app_protocol:"postgresql", host:{ipv4:"127.0.0.1", network:{tunnel_id:"4d839462…"}},
#        tls_settings:{cert_verification_mode:"disabled"}}
```

### Phase 6 owner steps (secrets never leave your terminal)
Order matters: Hyperdrive tests the connection when the config is created, so the ledger must be running first.
```bash
# 1. Tunnel token: Zero Trust → Networks → Tunnels → cfplat-ledger → install/run a connector → copy the token, then:
cd phase4c && npx wrangler secret put LEDGER_TUNNEL_TOKEN          # paste at the prompt
# 2. Database password (generated locally, used twice, never printed):
PW=$(openssl rand -hex 24)
printf %s "$PW" | npx wrangler secret put LEDGER_PG_PASSWORD
# 3. Start the ledger: https://bank.md2labs.com/admin → Core ledger → Start. Wait for stage "ready" (~1–2 min).
# 4. Create Hyperdrive through the VPC service (the 40-min hard stop applies, so do this right after step 3):
npx wrangler hyperdrive create cfplat-ledger --service-id 01a1993a-6d90-7141-8804-136a4e22026a \
  --database ledger --user cfplat_app --password "$PW" --scheme postgresql
unset PW
# 5. Send me the Hyperdrive ID (not secret). I add {"binding":"CORE","id":"<id>"} to wrangler.cfplat-bank.jsonc and redeploy.
```

### Rollback (Phase 6). Order matters.
```bash
# 1. Domain back to cfplat-app FIRST (its current version still has the bank AUD + bankStub):
#    PUT /accounts/{acct}/workers/domains {hostname:"bank.md2labs.com", service:"cfplat-app",
#         environment:"production", zone_id:"96fd9d62…", override_existing_origin:true}
#    then restore the bank route line in wrangler.cfplat-app.jsonc and remove it from wrangler.cfplat-bank.jsonc.
# 2. Remove the bank Worker (also removes its Workflow):  npx wrangler delete cfplat-bank
# 3. Journey:  npx wrangler rollback afe927d4 -c wrangler.cfplat-journey.jsonc
# 4. Ledger container:  npx wrangler rollback 90530a45 (phase4c), or remove CfplatLedger + LEDGER binding, add a
#    {"tag":"v3","deleted_classes":["CfplatLedger"]} migration and redeploy; secrets: wrangler secret delete LEDGER_*
# 5. API: DELETE hyperdrive/configs/<id> ; DELETE connectivity/directory/services/01a1993a… ; DELETE cfd_tunnel/4d839462…
# 6. Data (synthetic, irreversible):  npx wrangler d1 execute cfplat-core --remote --file bank-rollback.sql
#    R2: delete prefix cfplat-assets/bank/checks/
```

## Journey audit + Restaurant (deployed 2026-11-01)

### Resources
| Resource | ID / name | Notes |
|---|---|---|
| Worker `cfplat-restaurant` | `phase1/wrangler.cfplat-restaurant.jsonc`, entry `src/restaurant-main.ts`, version `4b3a13e9` | custom domain `restaurant.md2labs.com`; no workers.dev/previews |
| Access app | `0b4f7581-42b8-48dd-b074-ecdac7092f72` (AUD `2496e34c…`) | created via API **before** the route |
| Queue | `cfplat-restaurant-orders` (`3fd2810bca2f4a2eb02332a1858cd643`) | producer + consumer = cfplat-restaurant (batch 5, timeout 2 s, 3 retries) |
| Workflow | `cfplat-restaurant-order` (`FoodOrderFlow`) | created with the Worker |
| D1 | `rest_*` (6 tables, 3 indexes, 10 menu rows) in `cfplat-core` | `phase1/restaurant-schema.sql`; rollback `phase1/restaurant-rollback.sql` |
| R2 | `cfplat-assets/restaurant/menu/m-*.svg` (10) | generated from `src/restaurant/core.ts` `menuSvg()` |
| Journey | cfplat-journey `110a130a` | rollback target `2aeca82d` |

### Deploy (what was run)
```bash
cd phase1 && export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000
npx tsc --noEmit && npx vitest run                       # 127/127 (phase4c 14/14)
# Access app first (API): POST /accounts/{acct}/access/apps {type:self_hosted, domain:restaurant.md2labs.com, session 24h,
#   policies: allow email_domain cloudflare.com, then deny everyone}
npx wrangler queues create cfplat-restaurant-orders
npx wrangler d1 execute cfplat-core --remote --file restaurant-schema.sql
# art: generate SVGs with menuSvg(), then for each id:
npx wrangler r2 object put cfplat-assets/restaurant/menu/<id>.svg --file <id>.svg --content-type image/svg+xml --remote
npx wrangler deploy -c wrangler.cfplat-restaurant.jsonc  # 4b3a13e9
npx wrangler deploy -c wrangler.cfplat-journey.jsonc     # feb3ee8f → 110a130a
curl -sI https://restaurant.md2labs.com/ | head -3      # expect 302 → your-team.cloudflareaccess.com
```

### Rollback (Restaurant + journey audit). Order matters.
```bash
# 1. Journey (restores the Vertex box; removes the policy feed + device lane):
npx wrangler rollback 2aeca82d -c wrangler.cfplat-journey.jsonc
# 2. Remove the Worker (custom domain, queue consumer and Workflow binding go with it):
npx wrangler delete cfplat-restaurant
npx wrangler workflows delete cfplat-restaurant-order     # if it is still listed
npx wrangler queues delete cfplat-restaurant-orders
# 3. Only AFTER step 2: DELETE /accounts/{acct}/access/apps/0b4f7581-42b8-48dd-b074-ecdac7092f72
# 4. Data (synthetic, irreversible):
npx wrangler d1 execute cfplat-core --remote --file restaurant-rollback.sql
for id in burger pizza tacos bowl sushi salad fries cookie lemonade coffee; do
  npx wrangler r2 object delete cfplat-assets/restaurant/menu/m-$id.svg --remote; done
# KV key rest:menu:v1 expires on its own (60 s).
```

## Top-bar Restaurant link redeploy (#2, 2026-11-01)
Shared layout only (no logic change). Gate: phase1 127/127. All 8 hostnames 302 to Access afterwards.
| Worker | New | Rollback |
|---|---|---|
| cfplat-app | `a15322d6` | `npx wrangler rollback ad434ce7 -c wrangler.cfplat-app.jsonc` |
| cfplat-bank | `478e99c7` | `npx wrangler rollback d5d03367 -c wrangler.cfplat-bank.jsonc` |
| cfplat-zt | `27b8c75e` | `npx wrangler rollback ff53a1b6 -c wrangler.cfplat-zt.jsonc` |
| cfplat-api | `3d85389e` | `npx wrangler rollback babf9770 -c wrangler.cfplat-api.jsonc` |

## Phase 5 — AI Developer Studio (deployed 2026-11-01)

### Resources
| Resource | ID / name | Notes |
|---|---|---|
| Worker `cfplat-studio` | `phase1/wrangler.cfplat-studio.jsonc`, entry `src/studio-main.ts`, version `5c9c9467` (uploads `9e37e3b0`, `6b746150`); cron `*/15 * * * *` (auto-index when empty) | custom domain `studio.md2labs.com` (unchanged); `workers_dev:false`, `preview_urls:false` (verified via API) |
| Access app | `97d554d4-1e56-4999-bbd5-d71f40f45f50` (AUD `67f708ac…a526b`) | existing since Phase 1, unchanged |
| Vectorize | **`cfplat-studio-kb`** (768 dims, cosine) | binding `VECTORS`; created 2026-11-02 00:05 UTC |
| D1 | `studio_runs`, `studio_chunks`, `studio_index_runs` (+2 indexes) in `cfplat-core` | `phase1/studio-schema.sql`; rollback `phase1/studio-rollback.sql` |
| R2 | `cfplat-assets/studio/kb/*.md` (6) | generated from `src/studio/kb-docs.ts` (`KB_DOCS`) |
| Workers AI + AI Gateway | binding `AI`; gateway `demo-lab-gateway` (existing, unchanged) | metadata `app=studio, mode=…` |
| Journey | cfplat-journey `254a5050` | rollback target `110a130a` |

### Deploy (what was run)
```bash
cd phase1 && export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000
npx tsc --noEmit && npx vitest run                       # 147/147 (phase4c 14/14)
npx wrangler vectorize create cfplat-studio-kb --dimensions=768 --metric=cosine --description="cfplat Phase 5 Studio knowledge base (synthetic)"
npx wrangler d1 execute cfplat-core --remote --file studio-schema.sql
# KB sources: write each KB_DOCS entry to <slug>.md (e.g. with a tsx one-liner), then:
for f in *.md; do npx wrangler r2 object put "cfplat-assets/studio/kb/$f" --file "$f" --content-type "text/markdown; charset=utf-8" --remote; done
npx wrangler deploy -c wrangler.cfplat-studio.jsonc     # fd0be8a1 → 9e37e3b0 → 6b746150
npx wrangler deploy -c wrangler.cfplat-journey.jsonc    # 110a130a → 254a5050
curl -s -o /dev/null -w '%{http_code}\n' https://studio.md2labs.com/   # expect 302 → your-team.cloudflareaccess.com
```

### Owner / first-run steps
1. Nothing required: the cron builds the index within 15 minutes when it is empty. Manual option (Home, Knowledge base or Agent page): **Index the knowledge base now** / **Re-index from R2** (one run per 10 min). Check: `npx wrangler vectorize info cfplat-studio-kb` shows the vector count a few seconds later.
2. No secrets are needed for the Studio (the AI binding is used; no gateway token).

### Rollback (Studio). Order matters.
```bash
# 1. Worker back to the styled stub (keeps the route and Access app):
npx wrangler rollback fd0be8a1 -c wrangler.cfplat-studio.jsonc
# 2. Journey (Vectorize box back to CONFIG "not wired yet"):
npx wrangler rollback 110a130a -c wrangler.cfplat-journey.jsonc
# 3. Only AFTER step 1 (nothing else uses it):
npx wrangler vectorize delete cfplat-studio-kb
# 4. Data (synthetic, irreversible):
npx wrangler d1 execute cfplat-core --remote --file studio-rollback.sql
for s in store-returns restaurant-hours restaurant-allergens bank-fees security-faq ai-policy; do
  npx wrangler r2 object delete cfplat-assets/studio/kb/$s.md --remote; done
```
Note: `wrangler rollback` to `fd0be8a1` restores the stub's code but a later plain `wrangler deploy` uses the current config (Studio). To pin the stub, set `main` back to `src/internal-stub.ts` and remove the AI/DB/MEDIA/VECTORS bindings first.

## Gateway rule cfplat-demo-block-sports (owner-approved, 2026-11-02)
```bash
# Created via API: POST /accounts/{acct}/gateway/rules
#   name cfplat-demo-block-sports · filters [http] · precedence 7030 · action block
#   traffic  any(http.request.uri.content_category[*] in {25 152})
#   identity identity.email == "you@example.com" · rule_settings.block_reason set
# id 5df39bb5-564d-416e-a94f-74863464b8c7
# Code: src/zt/device.ts GATEWAY_RULES (+1); redeployed cfplat-zt 07bf48f3 (rollback 27b8c75e), cfplat-journey a4ed8398 (rollback 254a5050)
# Rollback: DELETE /accounts/{acct}/gateway/rules/5df39bb5-564d-416e-a94f-74863464b8c7  (or PUT enabled:false)
```

## Ledger boot diagnostics (2026-11-02)
`cd phase4c && npx wrangler deploy` → cfplat-ztc `cd8964bf` (rollback `npx wrangler rollback 4febef39`; keeps the owner's secrets). `npx wrangler deploy -c wrangler.cfplat-bank.jsonc` → cfplat-bank `6ec64b1f` (rollback `478e99c7`).
Then cfplat-ztc `bc654066` (creates `/var/run/postgresql` before `pg_ctl`; rollback `cd8964bf`).

## Hyperdrive go-live (2026-11-02)
- Owner steps done: `LEDGER_TUNNEL_TOKEN`, `LEDGER_PG_PASSWORD` on cfplat-ztc; Hyperdrive `cfplat-ledger` = `a2551a873ce54990973cdd643e4e3d8b`.
- `wrangler.cfplat-bank.jsonc`: `"hyperdrive": [{ "binding": "CORE", "id": "a2551a873ce54990973cdd643e4e3d8b" }]` → cfplat-bank `ac3c759d` (rollback `npx wrangler rollback 6ec64b1f -c wrangler.cfplat-bank.jsonc`, or remove the binding and redeploy). Hyperdrive rollback: `npx wrangler hyperdrive delete a2551a873ce54990973cdd643e4e3d8b` (after removing the binding).

## Journey board review deploy (2026-11-02)
| Worker | New | Rollback |
|---|---|---|
| cfplat-journey | `4e1020eb` | `npx wrangler rollback a4ed8398 -c wrangler.cfplat-journey.jsonc` |
| cfplat-app | `65914d8b` | `a15322d6` |
| cfplat-bank | `4a0d11a2` | `ac3c759d` |
| cfplat-restaurant | `770172c6` | `8e891336` |
| cfplat-studio | `dd808af8` | `5c9c9467` |
The app Workers only add `csp` to `response.sent` and `appDlp` to `ai.gateway.routing` (no prompt text). Rolling them back simply leaves those board indicators dark.
Note: `wrangler hyperdrive create` offers to write a binding into the current directory's wrangler config. Do not accept it in `phase4c` (it was removed; a test now guards this).

- 2026-11-02 DLP-marker fix: cfplat-journey `0bfe9d55` → rollback `npx wrangler rollback 4e1020eb -c wrangler.cfplat-journey.jsonc`.

## Build-out 7 (2026-11-02): restaurant K2 + Agents concierge, journey boxes
```bash
cd phase1 && export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000
npx tsc --noEmit && npx vitest run                     # gate (170/170)
npx wrangler d1 execute cfplat-core --remote --file restaurant-k2-schema.sql   # new table rest_stream_reads only
npx wrangler deploy -c wrangler.cfplat-restaurant.jsonc   # 29324d42 (needs local wrangler >= 4.156 for the k2 binding)
npx wrangler deploy -c wrangler.cfplat-journey.jsonc      # 2ad572d3
# Owner (optional, turns the K2 consumers on): API token with K2 Consume on this account, then
npx wrangler secret put CFPLAT_K2_TOKEN -c wrangler.cfplat-restaurant.jsonc
```
Resources created: K2 stream `cfplat_restaurant_events` (`ad6842e414ed44b38fba188c464536c1`); DO class `FoodConcierge` (migration tag v1); cron `* * * * *` on cfplat-restaurant. Wrangler 4.156.1 is pinned as a phase1 devDependency (Homebrew 4.59.2 does not know `k2`).

### Rollback (build-out 7)
1. Journey (live `62142732`, which also carries the cspc note fix): `npx wrangler rollback 0bfe9d55-fbff-4fde-b0df-428de863a5bc --name cfplat-journey`.
2. Restaurant: **`wrangler rollback` cannot cross a Durable Object migration**, so roll forward instead. Restore the previous `src/restaurant/*`, `src/restaurant-main.ts` and wrangler config, then add `{"tag":"v2","deleted_classes":["FoodConcierge"]}` to `migrations` (this deletes the concierge's per-guest state, which is synthetic). Drop the `ai`, `k2` and `triggers` blocks, and deploy. The previous code version is `770172c6`. If you only want the concierge off, remove the `CONCIERGE` binding (keep the class and migration) and deploy.
3. D1 (after step 2): `npx wrangler d1 execute cfplat-core --remote --file restaurant-k2-rollback.sql`.
4. K2 stream (after step 2): `DELETE /accounts/{acct}/k2/streams/ad6842e414ed44b38fba188c464536c1`. KV keys `rest:k2:sub:*` in cfplat-cache can be deleted.
5. Secret: `npx wrangler secret delete CFPLAT_K2_TOKEN -c wrangler.cfplat-restaurant.jsonc`, then revoke the token.

## MCP server portal cfplat-mcp (2026-11-02)
Created via API (no deploy): servers `POST /accounts/{acct}/access/ai-controls/mcp/servers` ×7, portal `POST .../mcp/portals` (`id cfplat-mcp`, hostname `mcp.md2labs.com`, code_mode opt_in, secure_web_gateway true), Access apps `mcp_portal` `b14be403-f581-4307-a1d2-4cdcef1090d9` and `mcp` `d8e803c2-b518-4ca7-b8ba-d6e7aab7d8e2`, CNAME `mcp.md2labs.com → gateway.agents.cloudflare.com` proxied (`f7592b97adb1558a97a3b188ff579342`).
Owner step: Zero Trust → Access controls → MCP Portals → MCP servers → **Authenticate server** for cfapi, cfbrowser, cfcontainers, cfdex and cfcasb (interactive OAuth; their tools sync after that).
Rollback (order): DELETE the two Access apps → DELETE the DNS record → `DELETE .../mcp/portals/cfplat-mcp` → DELETE servers `cfapi cfdocs agentsdocs cfbrowser cfcontainers cfdex cfcasb`.

## App Launcher bookmark (2026-11-02)
Reusable policy `1b6e213b-1c13-4254-953b-18cd32504129` + bookmark app `81848b3a-a0c3-4e4b-a129-6bfa9ba9e403`. Rollback: DELETE the app, then the policy.

## Cloudflare OS eject (PREPARED, NOT RUN)
See `~/projects/cfplat-os/CFPLAT_EJECT_PLAN.md`. Command, after owner approval: `cd ~/projects/cfplat-os && pnpm exec cf auth login && pnpm cf-os check && pnpm cf-os deploy`. Router/context/scheduler can be rolled back (`8a4959dd`, `295da223`, `2382dec1`). **The backend (`0c188656`) cannot be rolled back** (DO migration + one-way data upgrades).

## WAF: MCP portal host added to the cfplat skip rule (owner-approved 2026-11-02)
Zone md2labs.com, ruleset `11daf74f68f047bea2153eb8d1b22bec` (http_request_firewall_custom), rule `e817b9fdc7894dddaf5af9aae7376079` (action skip `ruleset: current`). The expression now ends `... "zt.md2labs.com" "mcp.md2labs.com"})`. Reason: server-side MCP clients (the Cloudflare OS gatekeeper Worker) score bot 1 and were blocked by rule `ce14a122…`.
Rollback: `PATCH /zones/11111111111111111111111111111111/rulesets/11daf74f68f047bea2153eb8d1b22bec/rules/e817b9fdc7894dddaf5af9aae7376079` with the same action/action_parameters/description and the previous expression `(http.host in {"store.md2labs.com" "bank.md2labs.com" "api.md2labs.com" "portal.md2labs.com" "studio.md2labs.com" "journey.md2labs.com" "zt.md2labs.com"})`.

## Cloudflare OS production upgrade (deployed 2026-11-02 20:06Z)
`cd ~/projects/cfplat-os && export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000 && CI=1 pnpm cf-os check && CI=1 pnpm cf-os deploy`. Future upgrades: `pnpm cf-os update` (bumps the pin), then the same two commands. Keep `deployment.jsonc` private.
Rollback: router `npx wrangler rollback 8a4959dd-da57-4d32-9051-d276a06c0317 --name demo-cloudflareos`, context `295da223-…`, scheduler `2382dec1-…`. **Backend: fix-forward only** (DO tag v3 + one-way workspace upgrades; old version `0c188656` cannot be restored). New Workers `demo-cloudflareos-{errors,gk-custom,gk-mcp-portal,gk-websearch}` can be deleted only after nothing binds them. Access app login methods: remove the OIDC id `91a3772c-…` from `allowed_idps` to restore PIN-only.

## Wave 1 (2026-11-02): Browser Run, Artifacts, Basin
Deployed: cfplat-bank `f568128e`, cfplat-studio `bedfde46` (Artifacts fix; previous `edb052ad`), cfplat-journey `4b0d6619`.
### Rollback (Wave 1)
1. `npx wrangler rollback 62142732 -c wrangler.cfplat-journey.jsonc` (board + lake), `npx wrangler rollback edb052ad -c wrangler.cfplat-studio.jsonc` (undo the Artifacts fix only) or `dd808af8` (remove Artifacts), `npx wrangler rollback 4a0d11a2 -c wrangler.cfplat-bank.jsonc`.
2. Data: `npx wrangler d1 execute cfplat-core --remote --file bank-pdf-rollback.sql` and `--file studio-artifacts-rollback.sql` (after the Worker rollbacks).
3. Basin (in order): `npx wrangler basin pipelines delete cfplat_journey_pipeline`, `... sinks delete cfplat_journey_lake`, `... streams delete cfplat_journey_events`; then `npx wrangler basin catalog disable cfplat-lake`, empty and delete R2 bucket `cfplat-lake`. Delete the owner's R2 tokens (sink token; `cfplat-journey-basin-sql-read`) and `npx wrangler secret delete CFPLAT_BASIN_SQL_TOKEN -c wrangler.cfplat-journey.jsonc`.
4. Artifacts: `DELETE /accounts/{a}/artifacts/namespaces/cfplat-studio/repos/cfplat-studio-outputs`, then the namespace.

## Wave 2 (2026-11-02): Sandboxes, AI Search
Deployed: cfplat-sandbox `2db2058a` (new), cfplat-studio `5c75181f` (previous `bedfde46`). cfplat-journey Wave 2 boxes **not deployed** (live `4b0d6619`).
Order used (each step gated by `npx tsc --noEmit && npx vitest run`):
1. D1: `npx wrangler d1 execute cfplat-core --remote --file studio-wave2-schema.sql` (additive).
2. AI Search instance (API): `POST /accounts/{a}/ai-search/instances` body `{"id":"cfplat-studio-handbook","rewrite_query":false,"reranking":false,"cache":false,"max_num_results":4}` (must exist before Studio deploys: the `ai_search` binding is checked at deploy time).
3. `npx wrangler deploy -c wrangler.cfplat-sandbox.jsonc` (must exist before Studio's service binding). Expect "No targets deployed": it has no hostname on purpose. No Docker needed (managed image).
4. `npx wrangler deploy -c wrangler.cfplat-studio.jsonc`. The 15-min cron uploads the handbook to AI Search (or press **Sync** on /rag).
5. Board (after owner approval): `npx wrangler deploy -c wrangler.cfplat-journey.jsonc`.
No secrets are involved.
### Rollback (Wave 2), in order
1. `npx wrangler rollback bedfde46 -c wrangler.cfplat-studio.jsonc` (removes the bindings and pages); board: `npx wrangler rollback 4b0d6619 -c wrangler.cfplat-journey.jsonc` if it was deployed.
2. `npx wrangler delete -c wrangler.cfplat-sandbox.jsonc` (only after step 1; deletes the DO + container app).
3. `DELETE /accounts/{a}/ai-search/instances/cfplat-studio-handbook` (deletes its built-in storage and index).
4. `npx wrangler d1 execute cfplat-core --remote --file studio-wave2-rollback.sql`.

## Demo Blog + Reference (2026-11-02 evening)
Deployed: cfplat-app `499dbdbc` (rollback `65914d8b`), cfplat-zt `b520be60` (rollback `07bf48f3`), cfplat-bank `d639aae9` (rollback `f568128e`), cfplat-studio `0bf31cf2` (rollback `5c75181f`; pre-Wave 2 stays `bedfde46`). No new resources, bindings, secrets or Zero Trust changes.
Rollback: `npx wrangler rollback 65914d8b -c wrangler.cfplat-app.jsonc`, `npx wrangler rollback 07bf48f3 -c wrangler.cfplat-zt.jsonc`, `npx wrangler rollback f568128e -c wrangler.cfplat-bank.jsonc`, `npx wrangler rollback 5c75181f -c wrangler.cfplat-studio.jsonc` (Studio's Wave 2 rollback target stays `bedfde46`).
Pending: cfplat-restaurant and cfplat-journey pick up the banner links on their next deploy (Journey's next deploy also ships the Wave 2 boxes, so it waits for the owner's board approval).
Live-bundle check used before deploying (no git here): download `/workers/scripts/<name>/content/v2`, build `wrangler deploy --dry-run --outdir`, split both at esbuild's `// src/...` markers, normalise bundler renames (`env2` → `env`), diff per module.

## Reference cheat sheet + Studio presets (2026-11-03)
Deployed: cfplat-app `69f80135` (rollback `499dbdbc`), cfplat-zt `97f23ad8` (rollback `b520be60`), cfplat-studio `8d5a4c51` (rollback `0bf31cf2`; pre-Wave 2 stays `bedfde46`). No new resources, bindings, secrets or Zero Trust changes.
Rollback: `npx wrangler rollback 499dbdbc -c wrangler.cfplat-app.jsonc`, `npx wrangler rollback b520be60 -c wrangler.cfplat-zt.jsonc`, `npx wrangler rollback 0bf31cf2 -c wrangler.cfplat-studio.jsonc`.
Pending: the Journey `?view=` / `?phases=1` presets go live with the next cfplat-journey deploy (waiting on the Wave 2 board approval; rollback `4b0d6619`).
Note: the API token for the live-bundle download is in `~/.wrangler/config/default.toml` (the `~/Library/Preferences/.wrangler` copy is stale since April).

## Wave 2 board + AI Gateway cache key (2026-11-03)
| Worker | New live | Rollback | Change |
|---|---|---|---|
| cfplat-journey | `a790ba81` | `a092b590` (Wave 2 board), then `623739b1` (pre-Wave 2; it is the secret version, NOT `4b0d6619`) | Wave 2 boxes + `?view=`/`?phases=1` presets (`a092b590`), then "MISS · follow-up" label |
| cfplat-restaurant | `1e58c747` | roll forward only (previous `9d6ad66d`, before that `8f8eb69b`) | banner links (`9d6ad66d`), then route cache key |
| cfplat-app | `a5bca439` | `b6e36210` (cache fix, old card), `69f80135` (pre-cache) | route cache key + Portal panel cache row (`b6e36210`), then Reference AI Gateway card |
| cfplat-bank | `ede1c75e` | `d639aae9` | route cache key |
Rollback commands: `npx wrangler rollback a092b590 -c wrangler.cfplat-journey.jsonc` (or `623739b1` to remove Wave 2; keeps the Basin and API secrets), `npx wrangler rollback 69f80135 -c wrangler.cfplat-app.jsonc`, `npx wrangler rollback d639aae9 -c wrangler.cfplat-bank.jsonc`. Restaurant: roll forward (revert `routeCacheKey` use in `runRoute`, redeploy).
Gateway configuration, the dynamic route and Guardrails were NOT changed.

## AI Gateway caching: universal path (2026-11-03, session 2)
| Worker | New live | Rollback | Change |
|---|---|---|---|
| cfplat-app | `793abea1` | `a5bca439` | `runRoute` → `env.AI.gateway().run({provider:'compat', endpoint:'chat/completions'})`; Portal panel wording |
| cfplat-bank | `cb117e0e` | `ede1c75e` | same `runRoute` |
| cfplat-restaurant | `45e27893` | roll forward only (previous `1e58c747`) | same `runRoute` |
- Rollback commands: `npx wrangler rollback a5bca439 -c wrangler.cfplat-app.jsonc`, `npx wrangler rollback ede1c75e -c wrangler.cfplat-bank.jsonc`. Restaurant: roll forward (delete the `runUniversal` call in `runRoute`, then redeploy).
- No new secrets, bindings or resources. The existing `ai` binding authenticates the call. Gateway settings, the dynamic route, Guardrails and DLP were NOT changed.
- Gate: `npx tsc --noEmit` clean, `npx vitest run` 241/241, live-vs-local diff showed only intended lines (live downloaded 16:44 local).
- Local probe note: `wrangler dev` (remote AI binding) can't start in a non-interactive shell, because its preview `*.workers.dev` host is behind Access and needs `CLOUDFLARE_ACCESS_CLIENT_ID/SECRET`. Verify after deploy via gateway logs instead.
- Verify: gateway logs show `request_type: universal`, `path: chat/completions`. A repeat question after Reset shows `cached: true`.


## Journey order + AI Gateway footer + identity (2026-11-03, session 3)
- Deployed: journey `5b660a94` (rollback `a790ba81`) · app `9c51d971` (rollback `793abea1`) · bank `76ac8a24` (rollback `cb117e0e`) · restaurant `4e0e51d2` (roll forward only; previous `45e27893`) · studio `76c696d7` (rollback `8d5a4c51`).
- Five Workers ship this change together; the footer module is shared (`src/store/aigfooter.ts`). Deploy order used: journey → app → bank → restaurant → studio.
- New route on each chat Worker: `GET /api/aig/log/:id` (UUID only; returns a summary only when the log's `metadata.app` matches that Worker: Portal, Store, Bank, Restaurant or Studio). No new bindings, secrets or resources.
- Rollback = `npx wrangler rollback <version> -c wrangler.cfplat-<name>.jsonc` with the versions above (restaurant: roll forward only).

## AI Gateway config + code follow-up (2026-11-03, session 4)
- Deployed: journey `0c2b695c` (rollback `5b660a94`) · app `8121b83c` (rollback `9c51d971`) · bank `b35c3a90` (rollback `76ac8a24`) · restaurant `9a2cb7d9` (rollback `4e0e51d2`) · studio `80734201` (rollback `76c696d7`). Rollback: `npx wrangler rollback <version> -c wrangler.cfplat-<name>.jsonc`.
- Gateway changes are not in wrangler; they were applied with the Cloudflare API (`PUT /accounts/{id}/ai-gateway/gateways/demo-lab-gateway` with ALL writable fields, otherwise unspecified fields may reset). The wrangler OAuth token gets 403 on AI Gateway endpoints; use an API token with AI Gateway Edit, or the dashboard.
- Gateway rollback: PUT the `gateway` block from `backups/demo-lab-gateway_2026-11-03_pre-config.json` (guardrails S1–S14 FLAG, DLP Policy 1 only, `spend_limits.rules: []`).
- Route rollback: `POST /accounts/{id}/ai-gateway/gateways/demo-lab-gateway/routes/381f05e7-a75d-4d2f-89d7-2546ca9c4ce0/deployments` `{"version_id":"d096da20-c894-4c34-bb23-ca0dbec48de2"}`. The code's `appBranch` only changes footer text, so the Workers keep working either way (the footer would then claim an app branch that no longer exists; redeploy the session-3 versions to match).
- Order if repeating from scratch: backup → gateway PUT → read back → route version POST → deployment POST → read back → code → gate → live diff → deploy.

## Journey path = used boxes only (2026-11-03, session 5)
- Deployed: journey `3861bb7d` (rollback `0c2b695c`: `npx wrangler rollback 0c2b695c -c wrangler.cfplat-journey.jsonc`). No other Worker changed.
- To put a feature on the path, set its box `st` to `on` in `journey/model.ts` once it is configured (CONFIG evidence), then redeploy journey; edges reroute automatically.

## 2026-11-04 (session 6): prompt screen deploy
- Deployed (owner approved): cfplat-app `fe9a4a09` (rollback `8121b83c`) · cfplat-bank `eb02dee5` (rollback `b35c3a90`) · cfplat-restaurant `9fe4dcfc` (rollback `9a2cb7d9`). Journey / Studio unchanged.
- Gate: `npx tsc --noEmit` clean, `npx vitest run` 274/274; live bundles == session-4 builds before deploy (note: for cfplat-app the multipart upload lists `index.js.map` first; compare the `filename="index.js"` part).
- Gateway settings, route and Guardrails NOT changed (owner keeps the 22:59 UTC dashboard config).
- Rollback: `npx wrangler rollback <version> -c wrangler.cfplat-<name>.jsonc` with the rollback ids above.

## API Shield: complete setup for every demo endpoint (2026-11-04, session 6) — CONFIG + journey DEPLOYED, schema rule in Log, owner pass pending
- **Deployed:**
  - cfplat-journey `3a275051` (rollback `3861bb7d`): box text only.
  - Earlier today: cfplat-app `b22ebfd8` (rollback `fe9a4a09`) and cfplat-bank `4b2b9757` (rollback `eb02dee5`) for the edge-block UI.
- **Re-applying API Shield from code:**
  1. Bundle `src/apishield/inventory.ts` with esbuild (see `$TMP/opencode/apishield/gen.ts`) to get `plan.json`.
  2. Create the user labels.
  3. Upload the schemas with `validation_enabled:false`.
  4. `POST /api_gateway/operations` (all 66).
  5. Attach labels per operation.
  6. Confirm `GET /schema_validation/schemas/{id}/operations?operation_status=new` is empty for every schema.
  7. PATCH `validation_enabled:true`.
  8. Add the schema WAF rule (Log, `position.after` = rule #0) and the 4 rate rules.
  - Every step is idempotent by name/ref.
- **Endpoint changes:** if you add or change an endpoint or body field, update `inventory.ts`, run the gate (`test/apishield.test.ts` fails on drift), then re-upload that host's schema (new schema → save ops → enable → delete the old one).
- **Switching enforcement to Block (after the owner pass):** `PATCH /zones/{zone}/rulesets/11daf74f…/rules/7b7f9339…` with the same expression and `action: "block"`.
- **Rollback:** see PROJECT_STATUS → API Shield → Rollback.

## AI chat speed + collapsed gateway footer (2026-11-04, session 6) — ✅ DEPLOYED, owner test pending
- **Owner report:** AI replies are severely delayed, and the AI Gateway footer fills the chat pane.
- **Measured (OBSERVED, gateway logs; Store turn 14:57:51–14:58:00 UTC):**
  - Prompt screen (1-token Llama 3.2 1B): 2.66 s total, of which the model took 0.27 s and Guardrails overhead the rest.
  - Chat call (Llama 4 Scout): 6.83 s, made up of Llama Guard on the prompt 0.54 s, Scout ~5.5 s (647 tokens in / 79 out), and Llama Guard on the reply 0.77 s.
  - End to end ≈ 9.5 s. The serial screen added 1.1–2.7 s per turn (outlier 11.7 s).
  - Scout over the last 400 logs: median 3.3 s, range 0.5–20.9 s. Generation time varies, not prompt size.
- **System prompts are NOT the cause:** Store input = 577–878 tokens including the 24-line catalog; Portal = ~100 tokens. Trimming would save well under 0.1 s and risks the `PRODUCTS:` line format, so the prompts were left unchanged.
- **Fix 1 (code):** `runRoute` starts the chat call and the prompt screen at the same time. The reply is used only after the screen passes; on a block it is discarded (never shown or saved), and the message now reads "…so no reply was shown."
  - Saves the whole screen time (≈1–2.7 s) per turn with no loss of security.
  - Trade-off: on a blocked turn the chat call may already have run. Its gateway cost isn't counted in the app's persona budget, but the gateway spend limits still count it.
  - In the rare binding fallback, a log id equal to the screen's is dropped (the two calls share `ai.aiGatewayLogId`).
- **Fix 2 (UI):** the AI Gateway footer (`AIGF`, shared by Portal, Store, Bank, Restaurant and Studio) is a `<details>` element, collapsed by default.
  - The summary is the chip line: cache + time, model, cost, verified, plus a red "Guardrails flagged" chip when the log flags, and "details ▸".
  - One click opens the Routing / Caching / Cost / Identity / Security rows. The open state survives the verify re-render.
- **Text:** footer prompt-screen row, Portal gateway card, and Journey gateway note + GUARD tooltip now say "in parallel".
- **Tests:** 285/285. New: the parallel test, the blocked-reply-discarded test, 2 footer collapse tests.
- **Deploy:** live == previous builds before deploy. cfplat-app `a599392d` (rollback `b22ebfd8`) · cfplat-bank `2bf599f9` (rollback `4b2b9757`) · cfplat-restaurant `cfaeb06a` (rollback `9fe4dcfc`) · cfplat-studio `408b9430` (rollback `80734201`; also ships the already-approved session-6 Guardrails text + edge-block client code) · cfplat-journey `2947b837` (rollback `3a275051`). All hosts return 302.
- **Not changed (owner decisions):**
  - Response Guardrails (≈0.4–0.8 s) stay as the owner set them.
  - The route's Workers AI model is still Llama 4 Scout; a faster model is an option, pending the owner.
  - Streaming replies would show the first words fastest, but they conflict with response Guardrails buffering and the Store's `PRODUCTS:` parsing (needs verification, larger change).
