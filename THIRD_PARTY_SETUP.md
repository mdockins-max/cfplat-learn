# THIRD_PARTY_SETUP.md

**Conclusion: zero new third-party accounts are required.** Everything needed is already present or covered by Cloudflare-native services.

## Existing external identities (reuse, nothing to create)

| Provider | Why needed | Where configured | Verify |
|---|---|---|---|
| **GitHub (`mdockins77`)** | Already connected (Pages project `social-media-landing` builds from it). Optional: host platform source for CI. | Pages source binding | deploy trigger works |
| **Corporate OIDC IdP (`MyIdentity (Federated)`)** | Corporate login for the Access boundary | Zero Trust → Settings → Authentication | SSO login during Phase 1 verify |

## Optional (only if you want them — not required)

| Option | Why it *would* help | Cost | If yes |
|---|---|---|---|
| A separate GitHub repo for this platform | Version control + Actions CI → `wrangler deploy` | $0 (private repo fine) | I provide repo setup + Actions workflow |
| Grafana Cloud | Already have `grafana.example-demo.win` CNAME; could export Workers logs | free tier | Phase 7 only |
| Stripe **test-mode** sandbox | More realistic checkout UX | $0 test mode | Only if you want real payment-form UX; synthetic bank rails otherwise suffice — **recommend NO for now** |
| External AI provider (OpenAI etc.) | Multi-provider comparison in AI Gateway | metered | **Recommend NO** — Workers AI + AI Gateway internal providers cover comparison; keeps data inside approved boundary |

## Explicitly NOT required (per your instructions)

- **Okta developer org** — not needed: corporate OIDC IdP already federates in Zero Trust.
- Synthetic-payment provider — simulated transfers avoid external rails.
- Grafana Cloud — optional only.

## Credential routing (for anything optional above)

All secrets via `wrangler secret put` / Secrets Store; never in code, docs, or chat. If a third-party key is ever adopted, it gets: scoped token, expiry, rotation note in this file.

## Phase 4B test device (owner-managed)
| Item | Detail |
|---|---|
| Windows VM | Runs on the SE laptop, **bridged networking**. Cloudflare One Client enrolled in `your-team` |
| Test identity | `you@example.com`, already allowed by the Warp Login App enroll policy; signs in by one-time PIN. No new IdP needed |
| Gateway certificate | Installed automatically by WARP (org setting already on); verify in `certlm.msc`. Manual download is a fallback |
| Optional analytics token | Account Analytics: Read (+ Zone Analytics: Read on md2labs.com), set by the owner as `CF_API_TOKEN` on cfplat-journey |

## Phase 6 (2026-11-01)
- **Still zero new third-party accounts.** The Hyperdrive origin is Postgres in a Cloudflare Container, reached through Workers VPC + Tunnel.
- Pulled public artifacts (no account): Docker Hub `library/postgres:17.11-trixie` (pinned tag) and the cloudflared 2026.10.7 GitHub release binary, verified at boot against its published SHA-256 (`1f99fb51…9f91872`).
- **Google Vertex (build-out 1): skipped by the owner, and its journey box removed (2026-11-01).** Any other AI Gateway provider would now light the generic *Other LLM* box.
- Owner-held secrets (never in git/chat/docs): `LEDGER_TUNNEL_TOKEN`, `LEDGER_PG_PASSWORD` (cfplat-ztc); the same password goes into the Hyperdrive config; optional `CFPLAT_TURNSTILE_SECRET` (cfplat-bank).

## Restaurant + policy feed (2026-11-01)
- **No third-party accounts.** Menu art is generated in code and stored in R2.
- Owner actions (nothing secret comes to me):
  1. Add **Access: Audit Logs Read** (account) to the token stored as `CF_API_TOKEN` on cfplat-journey (it already has Account Analytics read for Gateway). If you'd rather keep that token narrow, create a second read-only token and tell me; I'll wire it as a separate secret name.
  2. Optional: `npx wrangler secret put CFPLAT_TURNSTILE_SECRET -c wrangler.cfplat-restaurant.jsonc` (same widget secret as the store/bank).

## Phase 5 — AI Developer Studio (2026-11-01)
- **No third-party accounts or keys.** Only Workers AI models (`@cf/…`) via the AI binding through the existing AI Gateway `demo-lab-gateway`; no external provider, no BYOK, no Unified Billing.
- **No secrets** were added; nothing for the owner to `wrangler secret put`.
- Owner action: none. The index builds itself (cron, within 15 min); manual button on Home / Knowledge base / Agent.
- 2026-11-02: Phase 6 owner steps **done** (ledger secrets + Hyperdrive `a2551a87…`). `CFPLAT_TURNSTILE_SECRET` set on cfplat-restaurant and cfplat-bank too (verified). No owner actions remain.

## Owner actions (2026-11-02)
1. **K2 consumers:** create an API token on account `00000000000000000000000000000000` with **K2 Consume** (nothing else), then `cd phase1 && npx wrangler secret put CFPLAT_K2_TOKEN -c wrangler.cfplat-restaurant.jsonc`. The next cron run creates the three subscriptions (from the earliest retained record) and fills `/stream`.
2. **MCP portal OAuth servers:** Zero Trust → Access controls → MCP Portals → MCP servers → *Authenticate server* for `cfapi`, `cfbrowser`, `cfcontainers`, `cfdex`, `cfcasb`. Then connect any MCP client to `https://mcp.md2labs.com/mcp` (append `?codemode=search_and_execute` for Code Mode).
3. **Optional:** ask the account team for the AI Security for Apps add-on on md2labs.com.
4. **Decision:** approve or decline the Cloudflare OS eject (`~/projects/cfplat-os/CFPLAT_EJECT_PLAN.md`).

## Wave 1 owner actions (2026-11-02, done)
- Sink token: R2 → Manage API tokens → Account API token, **Admin Read & Write**, used once in `wrangler basin pipelines sinks create cfplat_journey_lake …` (read via `read -s`, never echoed).
- Worker SQL token: `phase1/basin/make-sql-token.sh` with a short-lived bootstrap token (Account API Tokens: Edit), which creates `cfplat-journey-basin-sql-read` (read-only, cfplat-lake only) and pipes it into secret `CFPLAT_BASIN_SQL_TOKEN`. Bootstrap token deleted afterwards.
- No third-party services involved in Wave 1.

## Wave 2 owner actions (2026-11-02)
- None required: no secrets, tokens or third-party services. The AI Search instance was created through the API with the existing session; the managed container image needs no registry credentials or local Docker.

## Demo Blog + Reference (2026-11-02)
- None required.

## Reference cheat sheet (2026-11-03)
- None required.

## AI Gateway caching (2026-11-03)
- None required.
