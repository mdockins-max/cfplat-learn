# Flagship Cloudflare Demo Platform

A polished, multi-experience Cloudflare demonstration platform for SE use: retail storefront, synthetic bank, employee portal with app launcher, AI Developer Studio, live request-journey visualizer, and a hands-on Zero Trust lab — all behind corporate Cloudflare Access, all synthetic data.

**Account:** Demo Lab (work) · `00000000000000000000000000000000`
**Zero Trust org:** `your-team.cloudflareaccess.com` · **Primary zone (proposed):** `md2labs.com`
**Status:** Phase 0 complete — awaiting Phase 1 approvals. See `PROJECT_STATUS.md`.

## Documents

| File | Purpose |
|---|---|
| PROJECT_STATUS.md | Phase log + live verification checklist |
| EXISTING_RESOURCE_INVENTORY.md | What exists in the account, classified 1–5 |
| PRODUCT_COVERAGE_MATRIX.md | Full 2026 product catalog → planned integration |
| ARCHITECTURE.md | Target topology, hostnames, data spine, journey instrumentation |
| SECURITY_AND_PRIVACY.md | Threat model, Access boundary, PII/DLP design, secrets policy |
| ZERO_TRUST_CONFIGURATION.md | Current Zero Trust state + Phase 1/4 target designs |
| COST_AND_ENTITLEMENTS.md | Entitlements + zero-incremental-cost plan |
| THIRD_PARTY_SETUP.md | Third-party needs (none required) |
| ROADMAP.md | Phases 0–8 with exit criteria |
| DEPLOYMENT_GUIDE.md | Per-phase deploy + teardown (filled as built) |
| DEMO_SCENARIOS.md | Customer-facing demo scripts (filled per phase) |
| TROUBLESHOOTING.md | Known issues + fixes (grows over time) |
| docs/JOURNEY_INSTRUMENTATION.md | How the journey board gets its events, what is OBSERVED vs CONFIG, PQC and timing limits |

## Forking and iterating on this repo

This is a working SE demo platform, published so others can fork it and improve it. **Identifiers in this repo have been replaced with placeholders** so it is safe to share — nothing here points at a live account you can accidentally deploy over.

| Placeholder | Where | Replace with |
|---|---|---|
| `00000000000000000000000000000000` | `wrangler.*.jsonc`, docs | Your Cloudflare account ID |
| `11111111111111111111111111111111` | `wrangler.*.jsonc` | Your zone ID |
| `00000000-0000-0000-0000-000000000000` | `wrangler.cfplat-app.jsonc` | Your D1 database ID |
| `22222222222222222222222222222222` | `wrangler.cfplat-app.jsonc` | Your KV namespace ID |
| `33333333333333333333333333333333` | `wrangler.cfplat-journey.jsonc` | Your Pipeline stream ID |
| `000…000` (64 hex) | `wrangler.*.jsonc`, docs | Your Access application AUDs |
| `0x4AAAAAAA_PLACEHOLDER_SITEKEY` | `wrangler.cfplat-{app,bank,restaurant}.jsonc` | Your Turnstile site key |
| `your-team.cloudflareaccess.com` | configs, docs | Your Zero Trust team domain |
| `your-subdomain.workers.dev` | docs | Your workers.dev subdomain |

**Secrets are never in this repo.** All credentials are Worker secrets set with `wrangler secret put`, never committed. Before deploying a fork you must create your own: `CFPLAT_TURNSTILE_SECRET`, `CF_API_TOKEN`, `CFPLAT_BASIN_SQL_TOKEN`, `CFPLAT_K2_TOKEN`.

**Two things to know before you deploy:**

1. This is a monorepo — ten Workers share `phase1/`. Deploy a specific one with `npx wrangler deploy -c wrangler.cfplat-<name>.jsonc`. A bare `npx wrangler deploy` picks up `phase1/wrangler.jsonc`, which is `cfplat-app`.
2. The `routes` blocks claim real hostnames (`store.md2labs.com`, `journey.md2labs.com`, …). **Remove or change those before deploying**, or your deploy will fail on domain ownership.

Run the tests with `cd phase1 && npm test` (Vitest + miniflare, no network required).

## Ground rules

1. Corporate Access protects **every** externally reachable hostname — verified before public exposure.
2. Synthetic data only; application-level PII validators; no sensitive values in logs/prompts.
3. `cfplat-` namespace for all new resources; existing resources read-only without approval.
4. Nothing billable created without an explicit flag-and-approve step.
5. Honest demo labeling: OBSERVED vs DELAYED-ANALYTICS vs CONFIG vs SIM.
