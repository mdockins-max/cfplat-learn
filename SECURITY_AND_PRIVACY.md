# SECURITY_AND_PRIVACY.md

## Threat model (abridged STRIDE)

| Threat | Vector | Control |
|---|---|---|
| Unauthorized access to demo apps | Direct URL hit | Corporate Access deny-by-default on every hostname + zone-wide apps; Workers re-validate Access JWT (defense in depth) |
| Token/credential theft | Leaked secrets in repo/UI/logs | Secrets Store / `wrangler secret put` only; no secrets in docs, client JS, or logs; scoped API tokens only (never Global Key) |
| Synthetic-data confusion | Real PII typed into demo forms | Forms pre-filled with synthetic identities; fields labeled "SYNTHETIC DATA ONLY"; app-level validators reject card/SSN patterns (see below); no request-body logging of sensitive fields |
| Data exfil via AI | Prompt logs to unapproved providers | All AI calls pinned to Workers AI via AI Gateway; no external model providers without approval; prompts exclude user-supplied free text where possible |
| Cross-tenant contamination in demos | Shared demo state | Per-experience namespacing (`retail`/`finance` modules in D1), user-scoped queries |
| Regression damage to existing demos | Editing shared resources | `cfplat-` namespace; read-only on `aegis-*`, `demo-cloudflareos*`, `connect-demo*`; change list per phase with rollback |
| DLP bypass assumptions | Overclaiming Gateway DLP | DLP enforced via Gateway HTTP inspection only for WARP-enrolled devices with TLS decryption; apps enforce their own validators — documented explicitly |

## Access boundary (outer layer)

- Org: `your-team.cloudflareaccess.com`; primary IdP: `MyIdentity (Federated)` (OIDC); fallback: OTP + Cloudflare-members (documented, not relied upon for demo).
- Allow policy: `email_domain endswith @cloudflare.com` (user-selected). Deny-by-default: a trailing deny policy on each demo app.
- MFA: available via OTP IdP as second factor where supported.
- **Service tokens are machine-to-machine only** (`cfplat-m2m` created in Phase 4): used by Workers calling protected APIs; never surfaced in browser or logs; rotation + revocation demonstrated in the ZT lab.
- Access JWT validation: Workers check `CF_Authorization` cookie / `Cf-Access-Jwt-Assertion` header against `your-team.cloudflareaccess.com` aud (AUD tag) using Web Crypto — no passthrough trust.

- **Phase 3.6:** `portal.md2labs.com` is now served by cfplat-app. The Worker accepts the portal AUD, then re-checks the `@cloudflare.com` domain (defence in depth). Non-employees get a 403 and a blocked journey event.

- **Phase 4C:**
  - cfplat-ztc has no public route, no workers.dev and no previews. Only cfplat-zt (Access + employee-only) can call it.
  - The CLI container runs with `enableInternet:false` and allow-listed argv only (no user text, no shell). Its single outbound host is intercepted by the Worker. The service token exists **only** in cfplat-zt secrets (`M2mBroker`), never in the container or in cfplat-ztc. CLI output is sanitised (credential/JWT patterns) and capped.
  - `TUNNEL_TOKEN` is a cfplat-ztc secret, passed only to the cloudflared container's environment. It's never returned, logged or shown. The connector runs only on demand and stops within 30 min.
  - The private wiki has no public DNS (NXDOMAIN verified), sits behind an Access private-hostname app, and contains synthetic content only.
- **Phase 4B:**
  - Gateway/DLP demo rules match only `identity.email == "you@example.com"`. No other user's traffic changes.
  - The DLP marker is synthetic and generated in the browser. `/device/upload` reads the body only to report byte count and marker presence (16 KiB cap); it is never logged, stored or echoed.
  - `/device*` accepts only the posture app's AUD, and that AUD is refused everywhere else.
  - The journey's Gateway lane requests only time, rule, action, host, category and count: no URL, email, user/device ID or source IP.
  - Gateway cert on the VM: installed by WARP via the existing org setting (already on; unchanged). Manual install is a fallback only.
- **Phase 4A:**
  - `/m2m/*` is covered by a path-scoped Access app that allows service tokens only.
  - cfplat-api re-verifies the JWT against that app's AUD alone and rejects any token with an `email`, so a user session can never act as a machine.
  - The token's Client ID and Secret exist only as Worker secrets on cfplat-zt, set by the owner. The UI shows a 6-character Client ID hint only.
  - The lab never renders the raw Access JWT (header plus a safe claim subset only), and identity details are fetched by the browser directly from Access.

## PII handling (synthetic by default)

1. **Generation over collection**: every form ships a "Generate synthetic identity" action; manual typing allowed but flagged in-UI.
2. **Application-level DLP validators** (run in Workers, independent of Gateway DLP): reject real-format card numbers (Luhn), SSN patterns, and the `cfplat-CONFIDENTIAL-<token>` marker when it appears in non-test flows; return synthetic-safe 422s.
3. **Minimization**: no address verification, no payment rails; "payments" are simulated transfers between synthetic accounts.
4. **Logging discipline**: structured logs exclude `password`, `ssn`, `card`, `message_body` fields; error traces redact bodies; AI prompts never include raw user free-text.
5. **Storage**: passwords = PBKDF2/Argon-style hash via Web Crypto; "balances/transactions" are synthetic numbers; audit rows contain user-id + action, never raw PII.
6. **Retention/deletion**: demo DB reset command (`cfplat reset-retail|finance`) + documented per-record delete endpoint for the demo DB; incident procedure: if real PII suspected → note the record ID → run delete → confirm via audit log.
6a. **AI assistants (3.6):**
   - Internal AI history and spend are keyed by `emp:<sha256(email)[:32]>`. Shopper throttling uses `shop:<hash>`. Raw emails are never stored with AI calls.
   - Shopping Assistant history stays in the browser's sessionStorage. Every user turn sent back is re-checked by the PII guard, and the server never stores shopper prompts.
   - Failures log only the failure class, never the prompt.
6b. **Multi-vendor SIM logs** use RFC 5737 addresses (203.0.113.0/24) only, enforced by a unit test. They are generated in the browser and never stored.
7. **Honest limitation statement**: *Gateway DLP and app validators reduce, but cannot guarantee elimination of, accidental real-PII entry. No claim of perfect PII detection is made.*

## DLP demonstration design (Phase 4)

- Dedicated demo policies (never org-wide), scoped by selector to the test identity/device:
  - Predefined: "Social Security, Insurance, Tax and Identifier Numbers", "Financial Information", "Credentials and Secrets" (all already exist in the account — reuse).
  - Custom profile `cfplat-demo-confidential`: synthetic marker `CFPLT-DEMO-SECRET-` prefix pattern.
- Enforcement path: Gateway HTTP policy (action `dlp` → block) applied to WARP-enrolled test device; requires TLS decryption cert on the device (checked in enrollment steps).
- Demo script: permitted upload (clean file) ✓, blocked upload (marker/card test value) ✗, matched policy + category + audit event shown.
- **Explicit caveat in demo script**: Gateway DLP covers enrolled-device traffic only; inbound web forms are protected by app-level validators, not Gateway DLP.

## Secrets & credentials policy

| Credential | Storage | Rotation |
|---|---|---|
| Workers vars/secrets | `wrangler secret put` / Secrets Store | per phase |
| Access service token `cfplat-m2m` | Access dashboard-generated; secret value entered once into `wrangler secret put` by the user | Phase 4 demo shows rotation + revocation |
| Any future API tokens | Scoped, minimum permissions, expiry ≤ 90 days | documented |

Prohibited: credentials in Git, docs, client JS, chat, logs, or prompts to unapproved models.

## Change management

- Nothing modified/deleted without (a) dependency check, (b) explicit approval. Existing `aegis-*`, `demo-cloudflareos*`, `connect-demo*`, `garrett*` resources = read-only.
- All new resources: `cfplat-` prefix. Every phase lists created/modified resources + teardown steps.
- **Two hygiene flags surfaced (no action taken)**: Registrar auto-renew OFF ×3 domains; `md2labs.com` min TLS 1.0.

## Phase 6 — Bank controls (2026-11-01)
| Threat | Control | Evidence |
|---|---|---|
| Unauthenticated / forged access | Access at the edge + JWT re-verified in cfplat-bank (aud `62df1b9a…`); deny by default | `bank.test.ts` (missing token, forged issuer → 403) |
| Customer A reads/moves B's money | Every query scoped by `customer_id`; transfer INSERT and hold conditional on owning the source account | `bank-flow.test.ts` (foreign account 422, foreign transfer/image 404) |
| Overdraft race / double spend | `CHECK (available_cents >= 0)` aborts the whole batch; idempotency key per form; settle/decline guarded by once-only flags | `bank-flow.test.ts` (CHECK rollback; Workflow replayed 3× moves money once) |
| CSRF / clickjacking | POST requires `Origin: https://bank.md2labs.com`; SameSite=Lax HttpOnly cookies; CSP `frame-ancestors 'none'`, `X-Frame-Options: DENY` | tests for missing/foreign Origin |
| Unaudited or edited changes | Audit row in the same transaction as each change (unique `event_key`); SHA-256 chain verified from genesis in `/admin` | tests: every plan audits once; edit/delete/re-link detected |
| Sensitive data in memos/assistant | `validateSyntheticField` guard; rejected values are never echoed back or logged | test: rejected memo absent from the response (bug found and fixed) |
| Prompt injection → actions | Assistant has **no tools**; customer data wrapped as data; 6/min | test: "Send $500…" answered read-only |
| Credential stuffing | Lockout after 5 failures for 15 min; equal-time path for unknown emails; zone leaked-credentials detection | test: 423 after 5 failures |
| Secrets in the ledger container | Tunnel token + DB password arrive only as container env from Worker secrets; psql reads the password with `\getenv`; unset before cloudflared runs; `log_statement = none` | `ledger.test.ts` |
| Core DB exposure | Loopback only; `hostssl` for one role, everything else rejected; no public DNS/IP/port; SELECT+INSERT only | `ledger.test.ts` |
| Known gap (accepted for the demo) | The VPC service uses cert verification **`disabled`** (self-signed cert). Traffic is TLS and the last hop is loopback inside the container, but the server is not authenticated. Follow-up: Cloudflare Origin CA cert → `verify_ca`. | DEPLOYMENT_GUIDE |
- The UI never claims real funds or insurance (tested); every page carries the synthetic-data banner.
- Check images are synthetic canvas drawings; image URLs are owner-or-employee only.

## Restaurant + policy feed controls (2026-11-01)
- **Deny by default, twice:** Access app on `restaurant.md2labs.com` (created before the route) and JWT re-verification in the Worker (aud pinned). POSTs need `Origin: https://restaurant.md2labs.com`; strict CSP, `X-Frame-Options: DENY`, `no-store`.
- **Guest sessions:** 32-byte random token in an HttpOnly/Secure/SameSite=Lax cookie; only its SHA-256 is stored; 24 h expiry; created lazily on the first cart action. Every order lookup is `id AND guest_id` (tested: another session gets 404).
- **No card data:** two labelled test methods (radio), allow-listed server-side; there is no card, CVC or expiry field. Prices and totals are computed server-side; the browser sends only item IDs and quantities (a posted `total` is ignored, tested).
- **App DLP:** the order name goes through `validateSyntheticField`; a block is logged by category only and the value is not echoed back (tested).
- **Turnstile:** when the owner sets the secret, siteverify must succeed AND return hostname `restaurant.md2labs.com` (the widget allows all of md2labs.com).
- **Abuse bounds:** 8 orders per guest per hour, 300 per day overall, ≤ 10 per line, ≤ 12 lines. Kitchen board is employee-only (server-side check).
- **Workflow safety:** deterministic instance IDs (`food-<order>`), guarded one-step-forward status updates, event rows written once per status; malformed queue messages are acked and dropped.
- **Policy feed privacy:** `/api/policy-feed` is behind the journey's Access app; its mappers never return e-mail, user ID, IP, device ID or ray ID (tested). Only cfplat app names, our hostnames, IdP type, rule names and destination hosts of the synthetic test VM leave the Worker.

## Phase 5 — AI Developer Studio controls (2026-11-01)
| Threat | Control | Evidence |
|---|---|---|
| Unauthenticated use / forged token | Access at the edge + JWT re-verified in cfplat-studio (aud `67f708ac…`); deny by default | `studio.test.ts` (no JWT → 403 on pages and API) |
| Machine identities running models | `/api/*` requires an e-mail claim; service tokens get 403 `identity_required` before any model call | test: service-token JWT refused, 0 model calls |
| CSRF / clickjacking | POST needs `Origin: https://studio.md2labs.com` **and** `content-type: application/json` (no simple-form CSRF); 16 KB body cap; CSP `frame-ancestors 'none'`, `connect-src 'self'`, X-Frame-Options DENY | tests: foreign/missing Origin 403, text/plain 415 |
| Real sensitive data sent to a model | App DLP (`validateSyntheticField`) on every prompt, system prompt, RAG question, agent task and agent search query, **before** any model; the value is never echoed or logged (only the category) | test: test card → 422, no model call, `4111` absent from D1 |
| Harmful prompts | Llama Guard 3 screens first and **fails closed** (error or unparseable verdict = block); the user can switch it off to compare (DLP still runs) | tests: unsafe → 422, main model never called; guard-off path |
| Model output injecting markup | Client writes model output with `textContent` only; no `innerHTML` anywhere in Studio pages | test: pages contain no `innerHTML` |
| Prompt injection via documents | Sources wrapped in `<sources>` and labelled *data, not instructions*; citations checked against the real source count | test: RAG prompt fencing, invalid `[n]` dropped |
| Agent doing harm | Tools are read-only SELECTs with bound parameters; unknown tool names refused; ≤ 4 turns, ≤ 3 tools per turn, ≤ 3 KB searches per task; args parsed as flat strings ≤ 80 chars | tests: unknown tool refused, per-step cap, step limit |
| Cost / abuse | 15 model calls/min per user and 600/day Studio-wide, checked for the **whole action** before the first call; `max_tokens` ≤ 512 (1,024 reasoning); prompts ≤ 4,000 chars; re-index once per 10 min (atomic claim in D1, failures count) | tests: budget 429 with 0 model calls; second index 429 |
| Privacy of usage data | D1 `studio_runs` stores counts only (mode, model, status, tokens, neurons, latency, cache flag) and a pseudonymous actor = first 16 hex of SHA-256(e-mail); no prompt or reply text | test: e-mail absent from `studio_runs` |
| Disclosed residual | **AI Gateway `demo-lab-gateway` logs prompt and reply bodies** (existing setting, not changed by this project). The Studio says so on every page and blocks real-looking data first. Option on the roadmap: per-request `collectLog: false` (loses the cache flag). |  |
| Never claimed | Llama Guard and the DLP patterns are not perfect detectors; the UI says "flagged" / "looked like", never "safe guaranteed". |  |
| Cron auto-index | Runs only when `studio_chunks` is empty, uses the same `indexKb` path (R2 key pattern, 50 KB/object, 200-chunk cap, 10-min claim) with actor `system-cron`; emits no Journey events | test: skipped when populated, indexed when empty |

- 2026-11-02: journey events gained `csp` ('enforced'/'monitor', computed from response headers) and `appDlp: 'pass'` (a boolean outcome, never the prompt). cfplat-ztc must not bind the ledger Hyperdrive config (test-guarded); only cfplat-bank binds `CORE`.

## Build-out 7 (2026-11-02)
- **Concierge identity:** the browser never names an agent instance. The Worker derives it from the verified guest session (SHA-256 of `concierge:`+guest id), replaces any client-sent `x-cfplat-guest`, and the agent closes the socket (1008) unless the header hashes to its own name. WebSocket upgrades must be same-origin (Origin check) and carry the Access JWT and a guest cookie. Protocol frames are off, so state and the instance name are never broadcast.
- **Concierge safety:** read-only (no tools), app DLP before inference, 8 questions/10 min per guest, menu/order context fenced as data, AI via AI Gateway. Journey events carry character counts and kinds, never prompt or reply text.
- **K2 records:** built from an allow-list (event type, order number, total, timestamp). No pickup name, guest id or payment method. Consumers decode strictly (unknown shapes dropped) and write idempotently. Errors log only the HTTP status and K2 code, never the token or the record content.
- **Secrets:** `CFPLAT_K2_TOKEN` (owner, K2 Consume only) is never logged or rendered; the endpoint is validated against the stream host pattern before use.
- **MCP portal:** Access allow @cloudflare.com + deny-all on both the portal and server apps; OAuth upstream servers act on behalf of each user (no shared admin token); portal traffic goes through Gateway (secure_web_gateway) for logging/DLP.

## Wave 1 controls (2026-11-02)
- **Browser Run:** inline HTML only (never a URL); every value HTML-escaped; CSP `default-src 'none'` inside the document and on the response; all subresource types rejected; owner-only accounts (422 otherwise); same-origin POST; caps 5/customer and 30/24 h account-wide, reserved before the browser call (failures count).
- **Artifacts:** only the caller's own answer (D1, < 1 h old) can be saved, never browser-supplied text; app DLP screens task + answer before commit; strict path allow-list `outputs/[a-z0-9-].md`; 64 KB limit; per-save write token (300 s) never logged/stored/returned and revoked in `finally`; error text strips URLs and tokens; commit index stores an actor hash, never an e-mail. Caps 10/person, 40/24 h.
- **Basin:** allow-list projection (hop, name, app, timing, blocked, status, colo, short reason code, query-free path, Ray ID); identities, prompts, model output and free text never reach the lake. HTTP ingest is off (Worker binding only). `/lake` runs fixed SQL only (Worker-generated time bound, no user input). The Worker's token is **read-only** (SQL Read + Catalog Read + Storage Read) and **scoped to `cfplat-lake`**; it was created by the owner's script and piped into the secret without being displayed. The sink uses a separate owner-created Admin R&W R2 token (documented requirement).

## Wave 2 controls (2026-11-02)
- **Sandboxes:** model-written code only (from the agent's tool call, or the stored copy for a re-run); never code typed in the browser. Code ≤ 2,000 chars and DLP-checked before it is stored or run. Inputs are a synthetic catalog snapshot only: no people, orders, accounts, bindings, env vars or credentials enter either sandbox. Isolate: no network (`globalOutbound: null`), no bindings, 50 ms CPU, 5 s. Linux: no internet, unprivileged `node` user, `/tmp`, 10 s SIGKILL, one VM per person, idle stop 2 min; the Worker has no hostname. Output treated as untrusted: size-capped, DLP-screened (withheld if it looks like a card number, SSN or the confidential marker), textContent only. Caps 2/task, 20/person, 20/type/day. D1 stores the code + status/timing, keyed by the pseudonymous actor hash (no e-mail); rows pruned after 7 days.
- **Sandbox DLP:** Luhn runs per digit run (digits with optional spaces/dashes), not over all digits in the text: whole-text Luhn falsely flags about 1 in 10 numeric JSON outputs (e.g. `{"mains":1450,"sides":650,"sweets":725,"drinks":1007}`). The request-side DLP for prompts is unchanged. Detection is heuristic; it is not a guarantee.
- **AI Search:** single-instance binding (cannot reach other instances); AI Search never gets the shared bucket (the Worker uploads copies of the synthetic handbook only). Retrieved chunks are fenced as data in the prompt; generation, Llama Guard and budgets are the same as the DIY path. Query text is not stored by the Studio (`studio_aisearch_queries` keeps actor hash, time, status). Caps 10/person, 20/day.

## Demo Blog + Reference controls (2026-11-02)
- Employee-only (portal check after Access). Server-rendered, no JavaScript. Every string is HTML-escaped before a tiny inline grammar adds bold, code and links. Links must be `https://` or a site-relative path, so `javascript:` and attribute injection are rejected (tests cover both).
- Content rules (tested): no e-mail addresses, IDs or the DLP marker in posts; the multi-vendor numbers are labelled illustrative.

## Demo presets controls (2026-11-03)
- Presets never execute: no click, submit or fetch in the applier (tested). A link cannot spend model budget or move synthetic money by itself.
- Fixed server-side allow-list; unknown keys render nothing; lookups use own keys only. All values are HTML-escaped attributes, applied with `.value` / `.checked` / `textContent` (no innerHTML).
- Journey accepts only `view` ∈ {aws, gcp, ref} and `phases=1`.
- No account IDs on the Reference page (tested); dashboard links use the `?to=/:account/` form.

## AI Gateway cache key (2026-11-03)
- The key is a SHA-256 hash; no prompt text, identity or account data is in it. It includes the app and routing metadata, so the Bank, Store, Portal and concierge never share entries, and a persona's paid route never answers for another persona.
- Cached answers can be shared between employees who send the exact same request (same persona, history and question) within 5 minutes. All content is synthetic, and history is part of the key, so personal conversations do not collide.


## AI Gateway footer verify route (2026-11-03, session 3)
- `GET /api/aig/log/:id` is behind Access like every route. It accepts UUID-shaped ids only and returns a summary only when the log's `metadata.app` belongs to that Worker. It never returns `request_head` / `response_head` or any prompt/reply text (unit-tested).
- The identity metadata holds no personal data: persona names are synthetic demo personas, and real users are never named (the Access email is not sent to the gateway by these chats).
- The footer client builds DOM with `textContent` only.

## AI Gateway Guardrails / DLP block + spend limits (2026-11-03, session 4)
- Guardrails (live, owner-set 2026-11-03 22:59 UTC): S3 sex crimes, S4 child exploitation, S11 self-harm, S12 sexual content → BLOCK on prompt and response; P1 prompt injection → BLOCK on prompt and response. S1 violent crimes, S9 weapons, S10 hate and the rest FLAG (logged only). (Session 4 had S1/S9/S10 BLOCK.)
- DLP: Policy 1 FLAG (8 profiles, request + response); Policy 2 BLOCK on requests for Credentials and Secrets, SSN/Tax/ID numbers, Financial Information. Response-side DLP stays FLAG so a model reply is never silently dropped.
- Layering: Access → app synthetic-data DLP (blocks before the gateway) → gateway DLP + Guardrails → model. Error messages never echo the prompt; logs record only the failure class.
- Spend limits cap Portal paid spend inside the gateway (defense in depth for the app's own D1-based caps). Backup of the prior config: `backups/demo-lab-gateway_2026-11-03_pre-config.json` (contains no secrets).

## AI Gateway prompt screen (2026-11-04, session 6)
- Guardrails score the whole request, so a short injection inside a long system prompt / history can be diluted (OBSERVED 2026-11-04: a misspelled "ignore your instructions" prompt was scored S1 only, no P1, and the model revealed its instructions; the instructions contain no secrets, synthetic demo only).
- Portal, Store, Bank and Restaurant now send the user's latest message ALONE through `demo-lab-gateway` first (1-token Workers AI call). The block decision is the gateway's (Guardrails / DLP); the app adds no rules. On a block the chat model is never called. Other screen errors fail open; the chat call is still guarded.
- The screening call carries the same identity metadata and the prompt text is visible in gateway logs (as for every gateway call). App logs and Journey events record only the failure class and `stage`, never the prompt.

## AI Security for Apps at the edge (2026-11-04, session 6) — CONFIG, owner test pending
- Owner: entitlement `firewall_for_ai.allowed = true` on md2labs.com; AI Security for Apps enabled; WAF custom rule #0 "md2labs Injection Score lt 20 [Block]" (14:14 UTC).
- Fixed (owner approved): rule #0 expression `http.host wildcard r"md2labs.com"` matched only the apex, so it never fired on the demo hosts. Now `(http.host in {"portal.md2labs.com" "store.md2labs.com" "bank.md2labs.com"} and cf.llm.prompt.injection_score lt 20)`, action Block, still before the cfplat skip rule (#4, which skips the rest of the custom ruleset). Ruleset `11daf74f…` v69 → v70. Backup: `backups/md2labs_waf-custom-rule0_2026-11-04_pre-fix.json`.
- Added Web assets operations, label `cf-llm`: `POST portal.md2labs.com/api/ai` (`836ab2f3…`), `POST store.md2labs.com/api/shop-assistant` (`55634dd1…`), `POST bank.md2labs.com/api/assistant` (`ce8d95a0…`). Unlabeled requests score 100 (not scored), so without labels nothing is blocked.
- Billing: $0.50 per 1,000 clean LLM requests (internal PRD, Mini PRD: Entitlement for AI Security). Restaurant concierge (WebSocket) is not covered at the edge; it keeps the AI Gateway prompt screen.
- Rollback: PATCH rule `a34f40bd…` with the backed-up expression; `DELETE /zones/…/api_gateway/operations/{id}` for the three ids.

## API Shield: complete setup for every demo endpoint (2026-11-04, session 6) — CONFIG + journey DEPLOYED, schema rule in Log, owner pass pending
- **Session identifiers:** Access cookie `CF_Authorization`, service-token header `cf-access-client-id`, and the existing `x-session-id`. API Shield uses them only as counting/correlation keys. No secret values are stored in code, docs or schemas.
- **Schema contract:** 8 OpenAPI files (`apishield/`) with `additionalProperties:false`. This blocks mass assignment (for example `isAdmin`), `role: system` history injection, oversize prompts, unknown models/personas, and malformed IDs (`tr_`, `ac_`, `r_`, `p-`, `m-`, 48-hex sign-in codes). Business rules stay server-side. Enforcement is Log now and moves to Block after a clean owner pass (rule `7b7f9339…`).
- **Rate limits per session:** LLM 20/min, writes 60/min, reads 300/min, M2M 120/min per token, JSON 429 at the edge. These are layered on top of the apps' own limits (e.g. Store 8/min, Bank 6/min, Studio 15/min), which stay authoritative.
- **Not body-validated by design:** multipart check deposit and the text/plain DLP upload. Size limits stay in the app (413).
- **Data:** synthetic only. The schemas contain no example PII; email and display-name fields are size-capped, not pattern-matched against real data.
- **Edge-block UI (deployed):** Portal, the Store widget and the Bank detect an edge block (`403` with no `cf-plat-access-reason` header and a non-JSON body). They show "Blocked at the edge…" with the `cf-ray`. The WAF rule's own response is unchanged. Versions: cfplat-app `b22ebfd8` (rollback `fe9a4a09`), cfplat-bank `4b2b9757` (rollback `eb02dee5`). Test in `test/aig-screen.test.ts`. The owner confirmed the edge block works (OBSERVED by owner).
