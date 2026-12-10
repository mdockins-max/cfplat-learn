# TROUBLESHOOTING.md

> Living doc. Known quirks discovered during discovery:

| Issue | Detail | Workaround/fix |
|---|---|---|
| Pages list API intermittent 400 | `GET /accounts/{id}/pages/projects?per_page=25` returned HTTP 400 once; plain GET succeeded | Retry without params |
| DO namespaces endpoint 404 | `GET /accounts/{id}/durable_objects/namespaces` returns 404 on this account | Inspect per-worker bindings instead |
| AutoRAG list 404 | `GET /accounts/{id}/autorag` 404 | Not needed: Phase 5 uses Vectorize directly (AI Search billing starts 2026-12-01) |
| API Shield config 403 | OAuth token lacks scope / entitlement gap | Probe with dashboard in Phase 7; else SIM |
| Subscriptions 403 | Billing scope not granted to session OAuth | Confirm Workers Paid in dashboard manually |
| Zone settings shape | `GET /zones/{z}/settings` returns array of {id,value} — parse accordingly | — |
| cf-portal executor | Code must be a bare `async () => {}` arrow (no trailing `()`); call via Code Mode wrapper | — |
| Two accounts, similar names | "Demo Lab (work)" vs "Demo Lab 2 (work)" — ALWAYS use account ID `00000000000000000000000000000000` | Confirmed 2026-11-01 |
| cf-portal Cloudflare-API auth drop | Write operations (PATCH) triggered "Server requires re-authentication"; untoggle/toggle forced OAuth re-link | Re-authorize at portal.mcp.cfdata.org/authorize?elicitationId=… ; server then reappears in catalog |
| cf-portal token expiry (root cause) | `mcp-auth.json` cf-portal expiresAt showed expired; manifests as "Server requires re-authentication" on API calls | `opencode mcp logout cf-portal && opencode mcp auth cf-portal` (skip pkill to protect live session); keep one OpenCode session open (MCP-79 race) |
| Zone challenge eats POST responses | md2labs.com security_level=medium challenges automated/POST traffic; the 303+Set-Cookie response is consumed by the challenge cycle (server-side work still completes) | Auth-code continuation pattern (implemented in Phase 2: POST → `/auth/continue?code=` GET → cookie). One-time human challenge on first POST is expected behavior |
| Wrangler non-interactive account ambiguity | 3 accounts on OAuth (incl. `Cloudflare Demo (TME)` `d6850012…` — NOT used by this project) | Pin `account_id` in configs or `CLOUDFLARE_ACCOUNT_ID` env |
| Turnstile widget PATCH 405 | OAuth scheme cannot manage Turnstile widgets ("Method not allowed for this authentication scheme") | Dashboard edit required for domain changes |
| Chrome DevTools disconnect | DevToolsActivePort missing mid-session | Re-enable remote debugging / reconnect chrome-devtools MCP |
| **Redirect helper dropped Set-Cookie** | `{ location, ...[cookie] }` spread an array into the headers object — cookie never set (sessions existed in D1 but browser never signed in) | Helper takes `setCookie?: string` and sets it explicitly; caught by the new `tsc --noEmit` gate |
| **`newToken is not defined` at runtime** | esbuild does not type-check; missing import shipped as a bare identifier → 1101 on every register/login POST post-deploy | Import fixed; `tsc --noEmit` (strict) + 7 unit tests now run before every deploy |
| **Friendly error page crashed** | `catch (e)` shadowed the imported `e` escape function; calling `e(ray)` threw inside the catch → raw 1101 again | Catch var renamed; stack now logged to Workers Logs (visible via `wrangler tail` or observability API) |


## Journey / design system (2026-11-01)
| Symptom | Cause | Fix |
|---|---|---|
| Turnstile box never renders at checkout | `api.js` was not loaded | Fixed: cartPage injects `challenges.cloudflare.com/turnstile/v0/api.js` when the secret is configured |
| Header icons vanish | Flex shrink collapses inline SVGs in a crowded header | `.iconbtn svg{flex:0 0 auto}`; search hides below 1440px |
| Journey looks "stuck" in headless screenshots | Chrome `--virtual-time-budget` doesn't advance rAF animation reliably | Use the Playwright harness (`$TMPDIR/opencode/pw/run.mjs`) with real time |
| Board lags behind clicks | Each request plays its full path (~8s at Normal) | Adaptive speed kicks in above 8 queued events; switch to Fast (`3`) or Timeline view |
| Product icons render as black blobs | Sprite `<symbol>` lost `fill="none"` | `src/brand/cf-icons.ts` keeps `fill="none"` on sprite symbols and `currentColor` on decoded inline icons |
| Need to rehearse without traffic | — | In the browser console: `__journeyInject({id:'x1',ts:Date.now(),hop:'worker',name:'demo',verity:'SIM',ray:'r1'})` (affects only that tab) |


## Phase 3.5 (R2 / KV / AI Gateway assistant / journey v4)
| Symptom | Cause | Fix |
|---|---|---|
| `wrangler dev` → "Could not create remote preview session on your account" / "Failed to create a preview token" | The AI binding always runs remotely and remote preview creation fails on this account (wrangler 4.59.2; also with the project-pinned version) | Test behind Access after deploy and watch `npx wrangler tail cfplat-app -c wrangler.cfplat-app.jsonc`. Do **not** expose a public workers.dev probe. Optionally try a newer wrangler. |
| Assistant details stay "estimate · verifying…" | `getLog` not yet written (logs are async), or `aiGatewayLogId` empty on the dynamic-route binding path | The Worker polls ~4.5 s in `waitUntil`; the journey shows `ai.gateway.log.unavailable`. Check the AI Gateway logs in the dashboard for metadata `app=cfplat-store`. |
| Bob's reply came from OpenAI or Workers AI, not Claude | Anthropic step failed (no BYOK `default` key and no Unified Billing credits, or provider error); the route fell back by design | Route tree strikes through the failed step. To serve Claude: add a BYOK key under the `default` alias or load Unified Billing credits. |
| `budget_exceeded` (402) | Session limit (Bob $5, Sarah $0.50) or the $3/24 h all-shopper cap reached | Reset the persona (session only), use Alex, or raise `AI_DAILY_PAID_CAP_USD` deliberately |
| Store shows old stock right after a change | KV eventual consistency (up to ~60 s in other locations) | Expected. PDP and Admin read D1 directly. |
| Product art shows `data-src="code"` in the DOM | R2 object missing; per-object code fallback | Re-run `scripts/gen-media.ts` and upload (DEPLOYMENT_GUIDE Phase 3.5) |
| Journey dot skips a phase I configured | The board uses the 2026-11-01 CONFIG snapshot in `src/journey/model.ts` (v5) | Update the box `st` / row states in `EDGE_SPECS` / `RESP_SPECS` (or wire `CF_API_TOKEN` for a live read, a later phase) |

## Phase 3.6 / 3.7 (portal move, Shopping Assistant, journey v5)
| Symptom | Cause | Fix |
|---|---|---|
| portal.md2labs.com returns **403 Access validation failed** | cfplat-app is running a version without the portal AUD (e.g. after `wrangler rollback`) | Re-point the domain to cfplat-portal first (DEPLOYMENT_GUIDE 3.6 rollback), or redeploy the current app config |
| Portal home shows the old "Phase 2.5" stub | Someone deployed `wrangler.cfplat-portal.jsonc` with the route restored, so it took the domain back | Re-point with `PUT /workers/domains … service:"cfplat-app", override_existing_origin:true` and keep that route commented out |
| `store/assistant` redirects to the portal | By design (3.6). Shoppers use the on-page Shopping Assistant | — |
| Shopping Assistant: "sending messages quickly" (429 `slow_down`) | 8 questions per minute per visitor (protects the gateway's shared 50/60 s limit) | Wait a minute. Change `SHOP_RATE_PER_MIN` in `src/store/assistant.ts` only deliberately |
| Shopping Assistant: "AI Gateway rate limit reached" | `demo-lab-gateway` 50 req / 60 s is shared with cloudflare.md2labs.com | Wait, or space out live demos of both |
| Product card "Add" goes to /login | Cart needs the inner synthetic login (two identity layers) | Sign in as `riley.chen@example-synth.test` |
| No product cards under a reply | The model omitted the `PRODUCTS:` line and named no catalog product; only real ids render | Expected. Rephrase ("recommend 2 items") |
| Multi-vendor log line says "(generic fields)" | No public log schema was found for that vendor, so the fields are generic | Expected. Labelled SIM either way |
| Journey timeline floods with `phase.check` rows | "All checks" shows one CONFIG row per phase per request | Use **Observed only** |

## Phase 4A (Zero Trust lab / service tokens)
| Symptom | Cause | Fix |
|---|---|---|
| "Valid service token" row says **skipped** | `CFPLAT_M2M_CLIENT_ID` / `_SECRET` not set on cfplat-zt | `npx wrangler secret put …` (DEPLOYMENT_GUIDE 4A) |
| Valid token denied by **Access (edge)** | Service Auth policy not added yet (the app is deny-only), token revoked/expired, or the secret is stale after rotation | Add the policy (assistant), or update the secret |
| Every row says **Worker JWT check** | The Worker → same-zone custom-domain subrequest reached cfplat-api without Access minting a JWT | Expected-but-unverified behaviour. cfplat-api still denies by default. Then demo m2m with curl from a laptop instead |
| Bogus service-token headers get 302, not 401 | `service_auth_401_redirect` only applies once a Service Auth policy exists | Re-test after the policy is added |
| Identity panel: "endpoint unavailable" | `/cdn-cgi/access/get-identity` blocked or the session is stale | Reload; the token panel is still authoritative |

## Phase 4B (VM / Gateway / DLP / posture)
| Symptom | Cause | Fix |
|---|---|---|
| VM WARP won't connect, or inherits the host's org | VM networking is NAT/shared, so its traffic rides the host's corporate WARP | Switch the VM adapter to **Bridged** (docs). Check corporate IT policy for bridged VMs |
| `/device` denied on the VM | Posture `Gateway` failing (WARP disconnected or in DNS-only mode), or the browser identity isn't allowed | The client should show *Connected* in Gateway with WARP mode. Sign in with `@cloudflare.com` or the test identity. Inference to verify: Access may need the browser identity to match the WARP identity; if so, sign in to Access as the test identity via OTP |
| `/device` loads but the marked upload **reached the Worker** | TLS inspection isn't applied (cert not trusted, so it errors, or the host is excluded), or WARP is enrolled as a different identity | Install the Gateway cert in *Trusted Root Certification Authorities*. Confirm the device shows as `you@example.com` under Team & Resources → Devices |
| Certificate errors on every HTTPS site in the VM | Gateway cert not installed (TLS decrypt is on org-wide) | Install the cert (DEPLOYMENT_GUIDE 4B) |
| Social site isolated instead of blocked | Identity on the device isn't the test identity, so the 8000 isolate rule matched | Re-enroll as the test identity |
| Journey Gateway lane: `analytics_token_not_configured` | `CF_API_TOKEN` not set on cfplat-journey | `wrangler secret put CF_API_TOKEN` with Account Analytics read |
| Gateway lane shows "no hits yet" right after a test | Analytics are delayed by minutes | Wait and press **Delayed analytics** again |

## Phase 4C (CLI container / Tunnel container)
| Symptom | Cause | Fix |
|---|---|---|
| `/cli` says "cfplat-ztc is not reachable" | Service binding missing or cfplat-ztc not deployed | Deploy `phase4c/` first, then cfplat-zt |
| First CLI command slow | Cold start of the container | Expected (seconds). It sleeps 5 min after the last command |
| `whoami` returns `HTTP 503 token_not_configured` | cfplat-zt is missing `CFPLAT_M2M_*` | Set them on cfplat-zt (the broker), **not** on cfplat-ztc |
| `whoami` returns `ERR …` / `ENOTFOUND` | `interceptOutboundHttp` not active (container started before the intercept was registered) | Stop by waiting 5 min, or redeploy cfplat-ztc; the intercept is registered before every start and in the DO constructor |
| Tunnel badge "token not set" | `TUNNEL_TOKEN` missing on cfplat-ztc | `cd phase4c && npx wrangler secret put TUNNEL_TOKEN` |
| Tunnel stuck "starting" | Container egress to port 7844 blocked (unverified spike) | Check the container logs in the dashboard. cloudflared retries QUIC then falls back to HTTP/2; if both fail, egress is blocked |
| VM: `wiki.private.md2labs.com` doesn't resolve | WARP not connected, or the client is too old (min 2025.4.929.0 for private hostnames) | Reconnect and update the client; `nslookup` on the VM should return a `172.64.128.x` address |
| VM: resolves, but times out / 502 | Connector stopped, or the intercepted origin isn't reached from cloudflared (spike c) | Start the connector; check the Tunnel status in the dashboard. Fallback plan in PROJECT_STATUS 4C |

## Journey + Gateway (2026-11-01)
| Symptom | Cause | Fix |
|---|---|---|
| A store load replays the journey several times | Old build: each image subrequest animated a walk | Fixed in app `ad434ce7` / journey `afe927d4`; hard-refresh the journey |
| A site visited in the VM "doesn't hit DLP" | Expected: DLP only matches the synthetic marker. The site is inspected and allowed (no matching policy) | Journey → Delayed analytics → "inspected" lane shows it. For a visible block, add a scoped `cfplat-` category rule (needs approval) |
| VM: browser / Windows update downloads fail | Gateway blocks with no rule ID; consistent with antivirus `fail_closed: true` (account setting, not ours) | Don't change org settings; use another network for updates, or ask the owner |
| Containers box never lights | CLI was run before the journey was open, or old zt/ztc | Open the journey first; zt `ff53a1b6` + ztc `90530a45` carry the Ray ID |

## Phase 6 (Bank / Hyperdrive / Images)
| Symptom | Cause | Fix |
|---|---|---|
| Transfer shows `core: not_connected` | No `CORE` Hyperdrive binding yet | Expected until the owner steps are done (DEPLOYMENT_GUIDE). D1 is still the system of record |
| `core: queued` | Ledger container stopped | Start it from `/admin` or `/statements`; the next statement re-syncs from D1 |
| Ledger stage `failed:<stage>` | Boot script failed at that stage (apt, cloudflared SHA, initdb, seed) | Stop, then Start. `failed:cloudflared` = download or checksum mismatch: check the pinned version/hash in `phase4c/src/ledger.ts` |
| Ledger stuck at `tunnel` | Wrong/missing `LEDGER_TUNNEL_TOKEN`, or egress to port 7844 blocked | Re-set the secret from the `cfplat-ledger` tunnel page; check the tunnel shows a connector |
| `hyperdrive create` fails to connect | Ledger not running/ready, or password mismatch | Start the ledger first and wait for `ready`; use the same `$PW` for the secret and the config |
| TLS handshake failure through Workers VPC | VPC services default to `verify_full`; the ledger cert is self-signed | `cfplat-ledger-pg` is set to `disabled` (Hyperdrive itself does not verify by default — Hyperdrive VPC docs) |
| Reconciliation shows a mismatch right after a transfer | Statement list may come from Hyperdrive's cache (60 s); the balance check does not | Reload; the reconciliation (with `now()`) is always live |
| Deposit "Rejected (bad_format / bad_dimensions)" | `IMAGES.info()` rejected the upload | PNG/JPEG/WebP, 400–4000 px wide, ≤ 2 MB. SVG is never accepted |
| Deposit "Daily deposit cap reached" | 5/customer/day or 40/day account-wide | Intentional Images cost guard (`DEPOSITS_DAILY_CAP`) |
| Admin "event_failed" | Workflow instance already timed out (30 min) | Decision is recorded; the Workflow auto-declined and released the hold |
| POST returns 403 "Request blocked" | Missing/foreign `Origin` header | Use the bank pages; scripted clients must send `Origin: https://bank.md2labs.com` |

## Restaurant + policy feed (2026-11-01)
| Symptom | Cause | Fix |
|---|---|---|
| Board legend says `Access: token needs Access: Audit Logs Read` | the journey `CF_API_TOKEN` lacks that permission | add it (THIRD_PARTY_SETUP); the Gateway half keeps working |
| Policy feed shows nothing after a VM test | Access/Gateway logs arrive 1–5 min late; on first load only the last 6 min are replayed | wait one or two 30 s polls; check the toggle is on |
| Gateway blocks of OS update hosts never appear | deliberate: blocks with no rule ID (account setting) and Cloudflare system rules are not replayed | they still show in *Delayed analytics → inspected* |
| AI call lights **Other LLM** with "provider not reported" | the provider response did not name a provider and the model is not `@cf/…` | check AI Gateway logs; nothing is guessed |
| Restaurant tracker stuck on *Being prepared* > 2 min | Workflow instance not started (queue consumer error) or paused | `npx wrangler workflows instances list cfplat-restaurant-order`; `npx wrangler queues info cfplat-restaurant-orders`; Workers Logs for `cfplat-restaurant` |
| Checkout 429 "Demo order limit reached" | 8 orders/guest/hour or 300/day cap | wait, or start a new browser session |
| Test identity gets an Access deny on the restaurant | by design: the app allows `cloudflare.com` only (same as the store) | use the SE identity; the deny is Scenario 11 step 1 |
| Turnstile widget missing at checkout | `CFPLAT_TURNSTILE_SECRET` not set on cfplat-restaurant | set since 2026-11-02; if missing again, check `npx wrangler secret list -c wrangler.cfplat-restaurant.jsonc` |

## AI Developer Studio (Phase 5, 2026-11-01)
| Symptom | Cause | Fix |
|---|---|---|
| RAG says "The knowledge base is empty" (409) / agent search finds nothing | first index not run yet | wait for the 15-min cron, or Home / Agent → **Index the knowledge base now**; Vectorize applies the upsert within seconds (`npx wrangler vectorize info cfplat-studio-kb`). Cron result: Workers Logs line `cfplat-studio auto-index` |
| Re-index button disabled / 429 | one run per 10 min, failed runs count too | wait; check `SELECT * FROM studio_index_runs ORDER BY id DESC LIMIT 3` |
| 429 "Studio per-user limit" or "daily Studio budget" | 15 calls/min/user or 600/day Studio-wide (an agent run reserves 8, RAG up to 4) | wait a minute, or for the daily cap until the 24 h window rolls |
| Error "rate_limited (AI Gateway allows 50 requests per 60 s across all demos)" | shared gateway limit on `demo-lab-gateway` | wait; the limit is a gateway setting shared with other demos (not changed by this project) |
| Error "daily Workers AI allocation used up" | the account's free 10,000 neurons/day are gone (shared by all demos; error 4006) | resets 00:00 UTC; see COST_AND_ENTITLEMENTS |
| Error "model out of capacity" (3040) | temporary Workers AI capacity | pick another model |
| Error "this model needs the Workers Paid plan" (5035) | plan-gated model | none of the curated models is gated today; pick another |
| Every prompt blocked by Llama Guard with "guard output not understood" / "guard unavailable" | guard failed or returned an unexpected format; the Studio **fails closed** | retry; check Workers Logs for cfplat-studio; untick the guard only to demonstrate the difference |
| Prompt blocked "App DLP … card_number / ssn" | the text looked like real sensitive data | by design; use clearly synthetic text |
| Playground shows the whole answer at once | the reply came back as one JSON body (e.g. served from the AI Gateway cache) | expected; the Worker forwards it as one chunk and still reports usage |
| Usage "Cache" column empty for Compare calls | parallel calls share one binding, so their gateway log IDs are not trusted | by design; use the Playground or RAG to show cache hits |
| API returns 403 `identity_required` | the request came with a service token (no e-mail claim) | Studio model calls are for people; use a browser session |
| API returns 415 | request not sent as `application/json` | the pages always send JSON; scripted clients must too (plus `Origin`) |

## Core ledger / Hyperdrive (2026-11-02)
| Symptom | Cause | Fix |
|---|---|---|
| `hyperdrive create` → `destination_unavailable [code: 2015]` | the ledger was not *ready* (tunnel `cfplat-ledger` had no connections) | Start the ledger, reload `/admin` until **ready · N edge connections**, then create |
| Admin panel: stage **failed at &lt;stage&gt;** | a boot step failed; the panel shows the redacted boot log | send the log lines (they are already redacted); Stop, fix, Start |
| Stage stays **tunnel**, never ready | cloudflared cannot connect: usually the tunnel token was pasted with the `cloudflared service install` prefix | re-enter only the `eyJ…` string: `npx wrangler secret put LEDGER_TUNNEL_TOKEN` (phase4c), then Stop/Start |
| Hyperdrive auth error after the tunnel is ready | `$PW` no longer matches `LEDGER_PG_PASSWORD` (e.g. `unset PW` ran, or a new terminal) | generate a new PW, `secret put` it, Stop/Start the ledger, create Hyperdrive in the same terminal |

## Journey board (2026-11-02)
| Symptom | Cause | Fix |
|---|---|---|
| Client-side security box never lights | response is not HTML (API/stream), or the Worker predates `cspDetail` | open an HTML page on Bank/Restaurant/Studio; check `response.sent.detail.csp` in the timeline |
| APP DLP chip dark on an AI call | the routing event has no `appDlp` (Studio indexing, or an older Worker version) | expected for KB indexing (no user text) |
| ROUTE chip dark on Studio calls | the Studio calls @cf models directly (no dynamic route) | expected; ROUTE lights for portal/store/bank calls through `AI_GW_Demo` |
| Text shows "…" in a box | text exceeded the box even at the minimum size; the full text is in the hover tooltip/timeline | shorten the label in `src/journey/model.ts` |
| Phase-4C ledger test fails on wrangler.jsonc | `wrangler hyperdrive create` rewrote/added a binding | remove the `hyperdrive` block from `phase4c/wrangler.jsonc` |
| VM gets a Gateway block page on a cfplat site | a served page literally contains the DLP marker (`CFPLT-DEMO-SECRET-` + 8 of A-Z/0-9); Gateway DLP scans downloads too | remove the literal; `test/dlp-marker.test.ts` guards it (journey fixed 2026-11-02) |

## Build-out 7 (2026-11-02)
- **Concierge says "Disconnected" right away:** the WebSocket needs a guest session (click *Start my concierge*), same-origin, and a live Access session. A 403 `no_guest_session` or `bad_origin` shows in Workers Logs as `app.csrf.blocked` / JSON error. CSP `connect-src 'self'` allows same-host `wss:` in current browsers.
- **Agent closes with 1008:** the guest header did not hash to the instance name (mis-route). Expected only if something strips the Worker-set header.
- **/stream shows "awaiting token":** `CFPLAT_K2_TOKEN` is not set. Reader errors are logged as `cfplat-restaurant k2 reader error {subscriber, error: k2_http_<status>_<code>}`.
- **`wrangler deploy` errors on `k2`:** use the project's wrangler (`npx wrangler`, 4.156.1), not Homebrew 4.59.
- **K2 subscription API returns 404 on api.cloudflare.com:** subscriptions live on the stream endpoint (`https://<stream>.k2.cloudflarestorage.com/subscriptions`) with a token. The Worker creates them itself.
- **New cron not visible in Workers Logs / analytics:** after the build-out 7 deploy, neither showed the restaurant cron for 20+ minutes, while `npx wrangler tail cfplat-restaurant` showed `"* * * * *" - Ok` every minute. Check with tail first.
- **MCP portal servers stuck "waiting":** OAuth servers need *Authenticate server* once in the dashboard. Public servers sync on their own.
- **`mcp.md2labs.com` returns 1014 / 403:** the CNAME to `gateway.agents.cloudflare.com` must exist AND an Access app of type `mcp_portal` must cover the hostname (the portal API creates neither).

- **"Never got the one-time PIN" on a Cloudflare OS Access app:** the CFOS Access apps (production `cbfd0593-…`, and the rehearsal before its fix) allow only the one-time PIN login method. PIN emails to the work address did not arrive. Add the **MyIdentity (Federated)** OIDC login method to the app (the cfplat apps allow all methods). Keep the email policy as is.

- **Cloudflare OS "Could not connect — The MCP server refused this request":** the gatekeeper got HTTP 403 from the portal. Check zone security events for `mcp.md2labs.com`. On 2026-11-02 it was the legacy bot rule "Mitigate definite bot traffic [Score 1]" blocking the Worker's server-side `POST /mcp` (bot score 1, ASN 13335). Fixed by adding the host to the cfplat skip rule. A 401 would mean the token instead.

## Wave 1 (2026-11-02)
- **Artifacts save says "conflict" on every second save:** fixed in cfplat-studio `bedfde46`. Cause: the repo reports `last_push_at: null` even after git pushes; the code used it to choose init over clone, creating a new root commit that was rejected. Init vs clone now comes from the binding's `log()`. A genuine conflict (two saves at once) still returns 409; pressing Save again is safe.
- **Artifacts "Authentication error" in wrangler:** wrangler's OAuth token lacks `artifacts:write`; use the dashboard or API (or the Worker binding). Not a runtime issue.
- **PDF "Daily PDF limit reached":** 5 per customer / 30 per day (rolling 24 h, attempts counted). Raise `PDF_DAILY_CAP` in wrangler.cfplat-bank.jsonc only with owner approval.
- **Browser Run box shows wall time, not browser time:** the binding result carried no `X-Browser-Ms-Used` header (observed 2026-11-02). Cosmetic.
- **/lake says "table does not exist yet":** the sink creates `journey.events` on its first flush (3–7 min after the first event). **/lake authorization error:** the read-only token was rejected; recreate it with Catalog Write + Storage Write (still bucket-scoped). Confirmed working read-only on 2026-11-02.
- **Rows missing from the lake:** structured streams silently drop rows that don't match the schema. Optional fields must be omitted, not null (`lakeRecord`). Check `/api/lake` → `stream.sent/failed`.
- **`wrangler r2 bucket info cfplat-lake` shows 0 objects:** that count lags; list objects through the API instead.

## Wave 2 (2026-11-02)
- **Linux run takes several seconds:** first run after 2 min idle is a cold start of the microVM. Expected; the chip says "cold start".
- **"this sandbox is not configured on the Worker":** the `LOADER` or `SANDBOX` binding is missing (e.g. after a Studio rollback). Redeploy cfplat-studio; cfplat-sandbox must exist first.
- **"daily limit reached" / "the Studio reached its daily … sandbox limit":** 20 per person (both types together) or 20 per type Studio-wide, rolling 24 h; attempts count. Raise `SANDBOX_DAILY_CAP` only with owner approval.
- **"output withheld … (app DLP)":** the result or logs contained something that looks like a card number, SSN or the confidential marker. By design.
- **Linux runtime shows `user ?` or root:** the exec `user` option was not applied; check the cfplat-sandbox logs and the `exec` options before more demos.
- **"Run the same code…" returns not_found:** the run belongs to someone else or is over 1 hour old. Run the task again.
- **AI Search items stay queued/running:** indexing takes a few seconds to minutes; the /rag page refreshes statuses on load. Status `error` is retried by the next sync.
- **AI Search 503 "binding is not attached" / deploy error "instance not found":** the instance `cfplat-studio-handbook` must exist in the default namespace before Studio deploys.
- **AI Search 429:** 10 questions per person or 20 per Studio per 24 h.
- **`max_instances` deploy error on cfplat-sandbox:** not supported for Durable Object-managed containers; remove it (VM count is bounded by one VM per person plus the caps).

## Access denials (2026-11-02)
- **"That account does not have access" on zt.md2labs.com/device (or the Gateway / DLP / posture cards):** by design. `/device` is its own Access app that requires the Gateway posture check, so only the enrolled VM with WARP connected gets in. Check: Zero Trust → Logs → Access (app `cfplat-zt-device — posture gated`). Every other Zero Trust lab page opens normally.
- **Any other app denies you:** check the same Access log for the app name and the identity used. All `cfplat-*` apps allow `@cloudflare.com` (portal: employees only; the gmail test identity is allowed only where the docs say so).
- **Banner has no Demo Blog / Reference links on the Restaurant or Journey:** those two Workers were not redeployed on 2026-11-02 evening; the links appear on their next deploy.

## Reference start links (2026-11-03)
- **Journey "vs AWS / Phase IDs" links open the plain board:** the Journey presets ship with the pending cfplat-journey deploy. Press **V** (then pick the cloud) or **P** meanwhile.
- **Studio link opened but nothing ran:** by design. The banner says which button to press.
- **Studio preset banner missing:** the key is unknown for that page (e.g. `/rag?demo=stream`); see `src/studio/presets.ts`.
- **Live-bundle download returns 401:** use the token in `~/.wrangler/config/default.toml`; run `npx wrangler whoami` to refresh it.

## AI Gateway cache MISS (2026-11-03)
- **Same question, still MISS:** in the Portal the chat history is part of the request; press **Reset <persona>** first. Store: reload the page (history is in the browser), and any purchase changes the catalog text in the prompt. Over 5 minutes = expired.
- **Two quick identical requests both MISS:** the docs say the cache is volatile; a request sent before the first one finished caching can miss.
- **Check the truth:** AI Gateway → `demo-lab-gateway` → Logs → `cached`. The Portal panel row "cache" shows the gateway log value, not a guess.
- **Every request MISSes, and the panel's "call shape" row says `env.AI.run (fallback…)`:** the universal path was rejected before inference (401/403/404/405, or a 400 with no log id), and `runRoute` fell back to the binding path. That path never caches on dynamic routes (OBSERVED 0/45). Look in Workers Logs for `aig universal path rejected before inference` and its status. A likely cause is that `AiGateway.run()` was changed or removed (it's no longer in the docs). Options: an AI Gateway REST call (`/ai/v1/chat/completions` + `cf-aig-gateway-id`, needs an API token secret) or direct-model calls for the free personas.
- **Gateway logs show `request_type: run`, `path: /run` for the Portal:** that's the old binding shape. Check that the deployed version is `793abea1` or later.
- **Gateway log `cost` is $0 for Workers AI calls:** on the binding `/run` path the gateway log doesn't fill in cost. Neurons are still metered (Workers AI analytics / GraphQL `aiInferenceAdaptiveGroups`). The compat path shows the cost. The two cost the same.
- **422 "Guardrails blocked prompt":** prompt-injection guardrail (P1 = BLOCK). Expected.


## AI Gateway footer (2026-11-03, session 3)
- **Footer stays on "reply-time values · verifying…"**: `GET /api/aig/log/:id` returned 404 four times. Causes: the log isn't written yet (it polls ~4.5 s per try); the log's `metadata.app` isn't that Worker's app (by design); or the binding's `getLog` doesn't return `metadata`. The last one is NOT verified yet; check the first live reply after the 2026-11-03 deploy.
- **Guardrails / Gateway DLP show "checking the log" forever**: the binding's `getLog` may not include `guardrails` / `dlp_action` (the workers-types `AiGatewayLog` type doesn't declare them). The reply-time values stay correct; the gateway dashboard log is authoritative.
- **A HIT without "N× faster"**: the speed-up compares against the MISS latency that this browser stored (localStorage, keyed by the request fingerprint hash). A HIT in a different browser, or after clearing storage, shows "no first-answer timing in this browser to compare".
- **First call after the deploy is a MISS even for a repeated question**: expected. The metadata changed, so treat earlier cache entries as cold (whether metadata is part of the gateway's default cache key is not verified).
- **Studio compare / agent show no cache status**: there is no single log id (parallel calls share the binding's log-id slot; the agent makes several calls). Filter the gateway logs by `app=Studio`, `mode=compare|agent`.

## AI Gateway spend limits / Guardrails / DLP blocks (2026-11-03, session 4)
- **"AI Gateway spend limit reached"** (HTTP 429, kind `budget`): a gateway spend rule matched (`portal-bob-daily` $5, `portal-sarah-daily` $0.50, `portal-daily-cap` $3, `portal-claude-fallback` $0.10; 24 h sliding). Check Dashboard → AI → AI Gateway → demo-lab-gateway → Spend limits. Raise or disable the rule there; it resets on the rolling window. Only `app=Portal` traffic is in scope.
- **A 429 that says "rate limit"** is the gateway's 50 req / 60 s limit (all demos share it), or a spend-limit body that did not contain "spend"/"budget" (body text NOT yet observed; if so, extend `BUDGET` in `assistant.ts`).
- **"AI Gateway DLP blocked this request"**: DLP Policy 2 BLOCKs requests matching Credentials and Secrets, SSN/Tax/ID or Financial Information. Expected for pasted keys or ID numbers; if a normal Bank question trips it, check that the bank context still sends only `••tail` numbers, then consider moving Financial Information back to FLAG.
- **"AI Gateway Guardrails blocked this request"**: live config (owner-set 2026-11-03 22:59 UTC) S3, S4, S11, S12 and P1 BLOCK on prompt + response; S1, S9, S10 FLAG. Security-research questions (S2) and advice (S6) still only FLAG.
- **Bob answered by GPT-4o-mini unexpectedly**: likely `portal-claude-fallback` ($0.10/24 h on Claude) is used up and the route fell back (documented behavior). Check the log's step / model.
- **Footer says `metadata.app == "Store" → Workers AI` but the dashboard shows the else branch**: route rolled back to `d096da20`; redeploy `0db7e34e` or the session-3 Worker versions.

## Journey packet skips a box (2026-11-03, session 5)
- By design: the packet only travels boxes with st `on` / `always` / `def` (minus `PASS_THROUGH`, currently API Shield mitigate). Off and n/a boxes stay visible with their order badge but are not travelled, so badge numbers on the lit path can jump (e.g. 4 → 6).
- A newly configured feature does not light: update its `st` in `journey/model.ts` (with CONFIG evidence) and redeploy journey.
- Multi-vendor vendor / console / hop counts dropped on 2026-11-03: they now count only the functions on the travelled path.

## Prompt injection not blocked / blocked unexpectedly (2026-11-04, session 6)
- **An injection got an answer:** check the gateway log for the turn. If there is no `llama-3.2-1b-instruct` screen entry, the Worker is older than `fe9a4a09` / `eb02dee5` / `9fe4dcfc`. If the screen entry exists with no P1, Prompt Guard scored the message under its threshold (probabilistic, typos lower it). S1/S9/S10 are FLAG by owner choice, so an S1 verdict alone does not block.
- **Footer says "Prompt screen: skipped"**: the screening call failed for a non-security reason (Workers AI or gateway error, rate limit). The chat call still ran with Guardrails. Worker log line: `aig prompt screen unavailable`.
- **A normal follow-up in a long chat is blocked P1:** Guardrails on the main call score the whole conversation (OBSERVED false positive 2026-11-03 22:56). Reset the persona to clear history.
- **Journey red block at AI Gateway with `stage: prompt screen`**: the screen blocked it; the chat model was never called.

## API Shield: complete setup for every demo endpoint (2026-11-04, session 6) — CONFIG + journey DEPLOYED, schema rule in Log, owner pass pending
| Symptom | Likely cause | Check / fix |
|---|---|---|
| JSON 429 `edge_rate_limited` | API Shield per-session rate limit | Security Events, filter by rule id (`01899b38`, `cbeffae6`, `0ca695a4`, `06e61be9`). Wait 60 s. If it happened during a normal demo, raise the limit in `inventory.ts` and re-apply |
| HTML 403 "Sorry, you have been blocked" on an API call after Block mode | schema violation (`7b7f9339…`) or AI Security #0 | Security Events: the rule tells which. For schema, check the field against `apishield/openapi-<host>.json`; fix the client or the schema in `inventory.ts`, then re-upload |
| App shows "Blocked at the edge… cf-ray …" | edge rule (WAF/API Shield/AI Security), not the app | look up the ray in Security Events |
| New endpoint not in Web assets / no violations logged | operation not saved, or schema not re-uploaded | `GET /schema_validation/schemas/{id}/operations?operation_status=new` must be empty |
| Restaurant blocked after a few 404s | legacy `/miked 404 5req_1min` doesn't exclude restaurant (non-cfplat rule) | ask the owner to add the host to its exclusion list |
| Rate limit never triggers | request lacks the `CF_Authorization` cookie (e.g. curl with a service token) | the browser rules require the cookie; M2M uses `cf-access-client-id` |

## AI reply feels slow (2026-11-04, session 6)
- Read the gateway logs for the turn. Each turn creates: the screen (1B, ~0.3 s model plus Guardrails), Llama Guard prompt and reply entries, and the chat model entry. `timings.latency` is the model's own time.
- The screen now runs in parallel, so the turn time ≈ the chat call (Guardrails + model).
- Llama 4 Scout varies (median 3.3 s, spikes to 20 s). A cache HIT replays in ~30 ms.
- The footer is collapsed by design. Click "details ▸" to see the rows.
