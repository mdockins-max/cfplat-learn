# ZERO_TRUST_CONFIGURATION.md

Organization: **Demo Cloudflare Access** — `your-team.cloudflareaccess.com` (verified via API)
Account: Demo Lab (work) `00000000000000000000000000000000`

## Current state (verified 2026-11-01)

### Identity providers
| Name | Type | Role in platform |
|---|---|---|
| `MyIdentity (Federated)` | OIDC | **Primary corporate IdP** for the outer boundary |
| `Cloudflare account members` | cloudflare | Documented fallback |
| *(unnamed)* | onetimepin | Email OTP — MFA factor / fallback |

### Access applications (28 total — the ones that matter here)
| App | Domain | Policies (verified) | Notes |
|---|---|---|---|
| `md2labs.com` | `md2labs.com` (zone-wide) | allow + deny | **Primary coverage for all demo hostnames** — include-rule values to be re-read in Phase 1 |
| `example-appsec.com` | `example-appsec.com` (zone-wide) | allow + deny | Secondary zone coverage |
| `All Workers` | workers.dev catch-all | allow + non_identity | Covers `your-subdomain.workers.dev` previews |
| `App Launcher` | `your-team.cloudflareaccess.com` | allow | Existing launcher — we will link, not replace |
| `Warp Login App` | `/warp` (type warp) | allow | WARP enrollment already wired |
| Browser Isolation | `/browser` (biso) | allow | Isolation demo ready |
| SaaS SSO: Amazon AWS, Salesforce | SAML | 1 policy each | Leave untouched |
| 18 other per-app apps | existing demos | various | Untouched |

### Gateway
- 3 locations: `HQ`, `Test Site 1`, `test resolver`.
- Rules (7): enabled — `Isolate Social Networks` (isolate), an existing internal test resolver rule (resolve; name redacted). Disabled — Block ESPN / Streaming / Gambling-Gaming / Tenant Control / SEED.
- DLP: 12 predefined profiles + custom `connect-demo-pii` (5 entries). **No enforcement rules yet.**

### Devices & tunnels
- Device-posture rule: `Gateway` (type gateway).
- Tunnels: `GCP East/West (API_ECHO)`, `connect-demo-pi` — all **down**.
- Service tokens: `aegis-fleet-nodes`, `connect-demo-gpdwin4`, `api-demo-curl` (existing; leave untouched).

## Created in Phase 1 (2026-11-01)

Seven dedicated apps added (pattern mirrors the existing zone apps — allow `email_domain cloudflare.com`, trailing `deny everyone`):

| App ID | Domain | AUD |
|---|---|---|
| `8bd067ad-c614-4ed3-9c1f-083f453919c8` | store.md2labs.com | `0000000000000000000000000000000000000000000000000000000000000000` |
| `fd18217d-f56c-4cee-ab2f-c5ca2c8717a3` | bank.md2labs.com | `0000000000000000000000000000000000000000000000000000000000000000` |
| `efee63fe-6e57-410f-bbcf-17698eb11a43` | portal.md2labs.com | `0000000000000000000000000000000000000000000000000000000000000000` |
| `97d554d4-1e56-4999-bbd5-d71f40f45f50` | studio.md2labs.com | `0000000000000000000000000000000000000000000000000000000000000000` |
| `f1939511-e66c-45b9-b720-5a4e9af725ce` | journey.md2labs.com | `0000000000000000000000000000000000000000000000000000000000000000` |
| `4f7975a6-05ef-4374-866b-b3e5a924ff06` | zt.md2labs.com | `0000000000000000000000000000000000000000000000000000000000000000` |
| `35121ab6-6885-436f-9c7e-ef942701915b` | api.md2labs.com | `0000000000000000000000000000000000000000000000000000000000000000` |

Workers (`cfplat-*`) validate the minted JWT server-side against these AUDs — an Access token from any other app in the org is rejected with `aud_mismatch`.

## Created in Phase 4A (2026-11-01)

| Resource | Detail | Rollback |
|---|---|---|
| Access app `cfplat-api-m2m — service tokens only` | id `fcda2d34-7cf4-48f9-ac18-ef247c579805` · AUD `0000000000000000000000000000000000000000000000000000000000000000` · domain `api.md2labs.com/m2m` · session 15m · launcher hidden · `service_auth_401_redirect: true` · policies: **Default Deny All** (Service Auth `cfplat-m2m` to be added once the token exists) | `DELETE /access/apps/fcda2d34…`. `/m2m` then falls back to the host app, and cfplat-api still rejects non-service-token JWTs |
| Service token `cfplat-m2m` | **Owner creates it in the dashboard** (the secret is shown once and never pasted into chat). Its Client ID and Secret go into `wrangler secret put` on cfplat-zt | Revoke in the dashboard |

Update: `cfplat-m2m` was created by the owner (id `bf498299-4b59-4a59-bcd3-97b447184640`, client hint `15463b`, expires 2027-11-01). Policy "Service Auth — cfplat-m2m" (`non_identity`, include service_token `bf498299…`) was added at precedence 1, ahead of Default Deny All.

## Created in Phase 4B (2026-11-01)

All of these are new `cfplat-*` objects. No existing rule, profile, posture check or device profile was edited.

| Resource | Detail | Rollback |
|---|---|---|
| DLP custom profile `cfplat-demo-confidential` | id `f3c12547-5b87-4f49-8777-265cfdb76423` · 1 entry `cfplat demo secret marker`, regex `CFPLT-DEMO-SECRET-[A-Z0-9]{8}` · allowed_match_count 0 | `DELETE /accounts/{a}/dlp/profiles/custom/f3c12547…` (delete the rule first) |
| Gateway HTTP rule `cfplat-demo-dlp` | id `1f350956-727e-4000-82ae-a9264afc8f39` · precedence 7010 · block · `any(dlp.profiles[*] in {"f3c12547…"})` · identity `identity.email == "you@example.com"` · block_reason set | `PUT … enabled:false` or `DELETE /accounts/{a}/gateway/rules/1f350956…` |
| Gateway HTTP rule `cfplat-demo-block-social` | id `a3ac913a-dbab-4a3f-8d01-dce7914c7259` · precedence 7020 · block · `any(http.request.uri.content_category[*] in {149})` · same identity · block_reason set | `DELETE /accounts/{a}/gateway/rules/a3ac913a…` |
| Access app `cfplat-zt-device — posture gated` | id `454c9f05-24eb-405f-a68c-ac04885a8034` · AUD `0000000000000000000000000000000000000000000000000000000000000000` · path `zt.md2labs.com/device` · session 30m · launcher hidden · policy: include email_domain `cloudflare.com` OR email `you@example.com`, **require** device_posture `eb8cb34c…` (`Gateway`); then Default Deny All | `DELETE /accounts/{a}/access/apps/454c9f05…`. `/device` then falls back to the zt app, and the Worker rejects that AUD on `/device` (deny) |

**Resulting HTTP policy order:** 7010 `cfplat-demo-dlp` → 7020 `cfplat-demo-block-social` → 7030 `cfplat-demo-block-sports` (added 2026-11-02) → 8000 `Isolate Social Networks` (existing) → disabled rules.

**Reused, unchanged:**
- Posture check `Gateway`.
- Default device profile (Gateway with WARP; 16 excludes, all private or multicast ranges, so `*.md2labs.com` goes through the tunnel).
- Org-wide TLS decryption (on) and the active Gateway-managed certificate.
- The Warp Login App enroll policy, which already allows the test identity.
- The block page stays disabled.

**Test device:**
- Windows VM on the SE laptop, **bridged networking**. Per the docs, a VM in NAT/shared mode inherits the host's client settings. Inference: bridged traffic leaves the LAN outside corporate WARP, so check corporate IT policy.
- Gateway certificate: **Correction (2026-11-01, live check):** the org already has *Install CA to system certificate store* on (`root_certificate_installation_enabled: true`), so WARP installs the Gateway certificate on the VM itself ("Gateway CA - Cloudflare Managed G1"; check with `certlm.msc`). A manual install is a fallback only. No setting was changed.

## Created in Phase 4C (2026-11-01)
| Resource | Detail | Rollback |
|---|---|---|
| Tunnel `cfplat-private` | id `1d993130-2fa4-441e-866f-dcc9364d4308` · remotely managed · ingress catch-all `http_status:404` (no published apps) · connector = cloudflared 2026.10.7 inside container app `cfplat-ztc-cfplattunnel` (started on demand) | `DELETE /accounts/{a}/cfd_tunnel/1d993130…` (delete the route first) |
| Hostname route `wiki.private.md2labs.com` | id `f4035259-e79f-41d1-a8b5-9858ea08f865` → `cfplat-private`. No public DNS record (NXDOMAIN verified) | `DELETE /accounts/{a}/zerotrust/routes/hostname/f4035259…` |
| Access app `cfplat-private-wiki — WARP only` | id `e4509fe6-d016-4fd4-b788-93dc18cccf56` · AUD `0000000000000000000000000000000000000000000000000000000000000000` · self-hosted **private** destination `wiki.private.md2labs.com` tcp/80 · session 30m · launcher hidden · allow `@cloudflare.com` or `you@example.com`; then Default Deny All. On port 80, Access shows an in-browser login (docs) | `DELETE /accounts/{a}/access/apps/e4509fe6…` |

Prerequisites checked live, nothing changed:
- `gateway_proxy_enabled: true` (TCP). The UDP proxy is off; it's only needed for internal DNS resolvers.
- Initial resolved IPs: default `172.64.128.0/20` (`host_selector` off). Not in the device profile's excludes.
- Local Domain Fallback has no `md2labs.com` entry. The zone has no wildcard DNS record.

## Phase 6 (2026-11-01)
- **No Access, Gateway or DLP changes.** The existing `cfplat-bank` Access app (AUD `62df1b9a…`, allow SE + test identity, default deny) now fronts the `cfplat-bank` Worker, which re-verifies its JWT.
- New tunnel **`cfplat-ledger`** (`4d839462-078c-447e-9edb-723482ca4571`), remotely managed, connector = cloudflared inside the `CfplatLedger` container. **No hostname route, no private CIDR route, no public hostname**: the only consumer is the Workers VPC service `cfplat-ledger-pg`, used by Hyperdrive. Users and WARP devices cannot reach it.
- Rollback: delete the VPC service, then the tunnel (DEPLOYMENT_GUIDE Phase 6).

## Restaurant + policy feed (2026-11-01)
- New Access app **`cfplat-restaurant — Flagship Demo Restaurant`** (`0b4f7581-42b8-48dd-b074-ecdac7092f72`, AUD `2496e34c…`), cloned from the store app: self-hosted `restaurant.md2labs.com`, 24 h session, HttpOnly cookie, launcher visible; policies *Allow Cloudflare SE (cfplat demo)* (`email_domain cloudflare.com`) then *Default Deny All*. Created **before** the Worker route. The test identity is denied (same as the store), which is a useful live Access-deny demo.
- **No Gateway or DLP changes.** The journey only READS: Access audit log (REST, cfplat app IDs only) and Gateway HTTP analytics (test identity only). Replayed on the board as DELAYED-ANALYTICS.
- Rollback: delete the Worker (custom domain) first, then the Access app (never leave the hostname served without Access).

## Phase 5 — AI Developer Studio (2026-11-01)
- **No Zero Trust changes.** The existing Access app `97d554d4…` (studio.md2labs.com: allow `email_domain cloudflare.com`, then deny everyone) now fronts the real Studio instead of the stub.
- In-Worker: JWT re-verified (aud `67f708ac…`); model APIs additionally require an `email` claim, so Access service tokens (machine identities) cannot run models.
- The test identity (`you@example.com`) is denied by design (not `cloudflare.com`), like the store; that denial appears on the board via the policy feed.

## Gateway rule added 2026-11-02 (owner-approved)
| Resource | Detail | Rollback |
|---|---|---|
| Gateway HTTP rule `cfplat-demo-block-sports` | id `5df39bb5-564d-416e-a94f-74863464b8c7` · precedence 7030 · block · `any(http.request.uri.content_category[*] in {25 152})` (Sports parent + subcategory) · identity `identity.email == "you@example.com"` · block_reason set | `DELETE /accounts/{a}/gateway/rules/5df39bb5…` |
The pre-existing disabled DNS rule *Block ESPN* (7500) was not touched.

## Target state (Phases 1 & 4)

### Phase 1 — Access hardening for demo hostnames
1. Read full policy JSON for `md2labs.com`, `example-appsec.com`, `All Workers` apps (read-only) → confirm include rules cover `<app>.md2labs.com` subdomains and that `@cloudflare.com` email-domain allow is present.
2. If zone-wide coverage is partial: create dedicated apps per demo hostname (`cfplat-store`, `cfplat-bank`, `cfplat-portal`, `cfplat-studio`, `cfplat-journey`, `cfplat-zt`, `cfplat-api`) — allow `email_domain @cloudflare.com` + explicit `deny everyone` trailing policy.
3. Verify negative test BEFORE any public build: unauthenticated request to `https://store.md2labs.com` → 302 to Access login (or denied).
4. MFA: enable session-duration policy + OTP as required second factor for `portal`/`studio` apps.

### Phase 4 — Zero Trust Lab
| Demo | Design | Precondition |
|---|---|---|
| Corporate SSO + MFA | Login flow via MyIdentity; session policy shown | none |
| Access policy evaluation | `zt.md2labs.com` shows live JWT claims (email, groups, aud, iat) decoded | Phase 1 |
| Service tokens (m2m) | New token `cfplat-m2m` scoped to `api.md2labs.com` app w/ `non_identity` allow policy; demo: no-token → 401, token → 200, rotate → old 401, revoke → dead; secret never shown in UI | Phase 1 |
| Gateway social-media block | New **demo-scoped** rule `cfplat-demo-block-social` (block, category Social Network or explicit list) scoped to test email/device posture; coexists with existing `Isolate Social Networks` (order reviewed) | test device enrolled |
| Gateway DNS filtering | Use `Test Site 1` location resolver for a permitted vs blocked domain demo | location config |
| DLP | HTTP policy `cfplat-demo-dlp` (action dlp→block) using existing predefined profiles + new custom `cfplat-demo-confidential` marker; test on enrolled device w/ TLS decryption | TLS cert on device |
| WARP / Cloudflare One Client | Enrollment walkthrough (team `your-team`, Warp Login App already configured) → device posture + steering demo | user action |
| Tunnel | Revive `connect-demo-pi` (approval) OR create `cfplat-tunnel` → `cfplat-private.md2labs.com` private app (Access-gated, WARP-only reachable); prove direct origin unreachable | approval |
| Device posture | Posture-gated policy on `zt.md2labs.com` (require gateway-managed device) | WARP device |

### Rules to keep true
- No organization-wide Gateway/DLP changes — demo rules scoped by selector; removal plan documented.
- Existing enabled rules (`Isolate Social Networks`, the existing internal test resolver rule) are never edited; new rules are appended and clearly named `cfplat-*`.
- Every ZT demo records: policy ID, decision, timestamp, audit-evidence link — surfaced in the Zero Trust Operations Dashboard.

- 2026-11-02: `cfplat-demo-dlp` matches responses as well as uploads (no upload-only condition). It blocked journey.md2labs.com because the page contained a literal marker. The fix was made in code; the rule is unchanged.

## Added 2026-11-02: MCP server portal + App Launcher bookmark
| Resource | ID | Policy |
|---|---|---|
| MCP portal `cfplat-mcp` (`https://mcp.md2labs.com/mcp`) | portal id `cfplat-mcp` | code_mode opt_in · secure_web_gateway on (portal traffic is Gateway-logged) |
| Access app `cfplat-mcp — Cloudflare MCP Portal` (type `mcp_portal`) | `b14be403-f581-4307-a1d2-4cdcef1090d9` (aud `de12cdcc…6389`) | Allow `@cloudflare.com` · Default Deny All · 24 h session |
| Access app `cfplat-mcp servers — Cloudflare MCPs` (type `mcp`) | `d8e803c2-b518-4ca7-b8ba-d6e7aab7d8e2` | same two policies; destinations `via_mcp_server_portal` for the 7 servers |
| MCP servers | `cfapi` (mcp.cloudflare.com), `cfdocs`, `agentsdocs`, `cfbrowser`, `cfcontainers`, `cfdex`, `cfcasb` | OAuth servers are `on_behalf` (each user signs in with their own Cloudflare login; no shared admin credential); docs servers are public |
| Reusable policy `cfplat · Cloudflare SE only` | `1b6e213b-1c13-4254-953b-18cd32504129` | include email domain cloudflare.com |
| Bookmark `cfplat · Container CLI (Zero Trust lab)` | `81848b3a-a0c3-4e4b-a129-6bfa9ba9e403` | the reusable policy above; links to `https://zt.md2labs.com/cli` |

Notes: the MCP portal API does not create the Access app or DNS (they were created by hand). The portal fails closed: unauthenticated `POST /mcp` returns 401 with OAuth `resource_metadata`. The gmail test identity is NOT allowed on the portal. Use @cloudflare.com on the VM (App Launcher option A).

- 2026-11-02: `mcp.md2labs.com` added to the zone's cfplat custom-rule skip (rule `e817b9fd…`), like the other Access-protected cfplat hosts, so server-side MCP clients are not blocked by the legacy bot rules. Access OAuth remains the gate.

- 2026-11-02: Cloudflare OS Access app `cbfd0593-…` allowed login methods = MyIdentity (Federated) OIDC + one-time PIN (PIN emails to the work address did not arrive). Policy unchanged (mdockins@cloudflare.com). The CFOS MCP gatekeeper connects to `mcp.md2labs.com` with Access managed OAuth (DCR), redirect `https://demo-cloudflareos.your-subdomain.workers.dev/gatekeeper/mcpportal/oauth`.

## Wave 1 (2026-11-02): no Zero Trust changes
No Access apps, policies, Gateway rules or service tokens were added or changed. New pages (`bank /statements/pdf`, `studio /artifacts`, `journey /lake`) sit behind the existing Access apps for their hostnames and the Workers re-verify the Access JWT (unauthenticated requests return 302, checked after each deploy). Browser Run renders inline HTML only, so it never needs an Access bypass or service token.

## Wave 2 (2026-11-02): no Zero Trust changes
No Access apps, policies, Gateway rules or service tokens were added or changed. The new pages and APIs (`/api/sandbox/rerun`, `/api/aisearch/sync`, Agent/RAG options) are on studio.md2labs.com behind the existing Studio Access app; the Worker re-verifies the Access JWT and requires an identity e-mail (unauthenticated `/agent`, `/rag`, `/health` → 302, checked after deploy). The new Worker **cfplat-sandbox has no hostname** (no route, workers.dev and previews off; workers.dev → 404), so it needs no Access app: the only way in is Studio's service binding.

## 2026-11-02 evening: access check, no Zero Trust changes
- Owner reported "That account does not have access". Access request logs (3 days): 6 denials, all `zt.md2labs.com/device` for the owner's account, through both IdPs. That app requires posture check `Gateway` (WARP on the enrolled VM), so the denial is expected off the VM. No other app denied the owner. **No policy was changed**; the lab cards now say WARP ONLY.
- The new Demo Blog and Reference sit on portal.md2labs.com behind the existing portal Access app (no new hostname, no new app).

## 2026-11-03: no Zero Trust changes
Reference cheat sheet + Studio presets are code-only on existing Access-protected hostnames. The ZT lab service-token card gained an `#m2m` anchor.

## 2026-11-03: no Zero Trust changes (Wave 2 board, AI Gateway cache key are code-only).
