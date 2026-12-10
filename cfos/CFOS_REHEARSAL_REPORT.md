# Rehearsal `cfplat-osr`: throwaway copy of `demo-cloudflareos`

Built 2026-11-02. Account `00000000000000000000000000000000` (Demo Lab).
**Production was not touched.** Its four Worker versions are still `8a4959dd` / `0c188656` / `295da223` / `2382dec1` (checked with a read-only GET after the rehearsal deploy). ~/projects/cfplat-os was only read.

- **Phase 1** (production release) is deployed.
- **Phase 2** (the upgrade) is prepared and dry-run only. It was **not deployed**.

## 1. Resources created

| Kind | Name | ID |
| --- | --- | --- |
| KV | `cfplat-osr-blueprints` | `35fe64f4f84c43ce84ea0609c26253e8` |
| KV | `cfplat-osr-context-collections` | `65b7da9dd5fa404a95b9ae6f9bc69057` |
| KV | `cfplat-osr-avatars` | `573bc8b685084f48bc127f37c0f46ed5` |
| R2 | `cfplat-osr-blueprint-content` | WNAM, Standard (same as prod) |
| AI Gateway | `cfplat-osr-ai` | see the settings note below |
| Access app | `cfplat-osr — Cloudflare OS rehearsal (throwaway)` | id `52e943d3-d030-421d-a740-c10ac0ba446d` |
| Access app AUD | | `0000000000000000000000000000000000000000000000000000000000000000` |
| Access policy | `cfplat-osr allow mdockins` (allow, precedence 1) | `f85e3daf-2186-41c2-b937-e91c6323fd40` |
| Access policy | `cfplat-osr deny everyone` (deny, precedence 2) | `fd62c67a-7e8c-4213-8788-51ab24363416` |
| Workers | 6 Workers, all starting `cfplat-osr…` | see §2 |

**AI Gateway settings** were copied from `demo-cloudflareos-ai`:
- authentication on, logs on
- log limit 10,000,000 with DELETE_OLDEST
- cache 0, cache_invalidate_on_update on
- rate limit 0, logpush off

The API defaulted these to the same values as prod: wholesale true, workers_ai_billing_mode postpaid, zdr false. Two differences remain:
- `rate_limiting_technique` is `fixed`; prod has `null`. With a limit of 0 this does nothing.
- `store_id` is empty; prod links Secrets Store `cc5a8fc7…`. That store holds BYOK keys, and prod uses providers `["cloudflare"]` only. I infer it isn't needed.

**Access app** copies `cbfd0593-…`:
- domain and destination `cfplat-osr.your-subdomain.workers.dev`
- IdP: one-time PIN `9382161a-…`
- session 24h, auto_redirect off, http_only on, binding cookie off, options_preflight_bypass off, launcher visible

Prod has a single reusable allow policy. The rehearsal uses inline allow and deny policies instead, as requested.

**Fail closed: verified.**
- `curl -sI https://cfplat-osr.your-subdomain.workers.dev/` returns `302` to `your-team.cloudflareaccess.com/cdn-cgi/access/login/…`, and its `kid` is the rehearsal AUD. `/api/` also returns 302.
- The other five Workers return 404 on workers.dev (route disabled), and previews are off on all six.

## 2. Phase 1: what was deployed and how it compares with prod

**Source:** `~/projects/cfplat-osr-v1`, starter `3d211477` (`node scripts/deploy.ts`), with the submodule detached at **`e4b5cc65c4681ec72ff95e67a6dcd087fd1c4e04`**. I ran `pnpm check` (exit 0) and then `pnpm run deploy` (exit 0).

**Deviation from a pure config change:** I edited 2 lines of the starter's `pnpm-workspace.yaml` and the regenerated `pnpm-lock.yaml`.
- **Why:** with `e4b5cc6`, the first `pnpm check` failed when type-checking the frontend ("Two different types with this name exist", capnweb stubs). The starter's catalog mirrored its own pin `6478a144` (`capnweb ^0.11.1`, `capnweb-validate 0.2.4`), but `e4b5cc6` uses `^0.12.0` / `0.3.0`. That left two capnweb copies in the tree. The starter's own comment says to keep the catalog byte-identical to the submodule's when bumping the gitlink, and warns of a runtime `Cannot serialize value: [object RpcStub]` otherwise.
- **The edit:** I synced the two entries to `capnweb ^0.12.0` / `capnweb-validate 0.3.0`.
- **What was not changed:** no upstream code, no scripts. I did not need to fall back to `6478a144`.

| Worker | Rehearsal version | Prod version | Migration tag (osr / prod) | Compat date (osr / prod) | Flags |
| --- | --- | --- | --- | --- | --- |
| router `cfplat-osr` / `demo-cloudflareos` | `6107da3b-e54a-4a56-9e39-176c487f8e8b` | `8a4959dd-da57-4d32-9051-d276a06c0317` | – / – | 2026-02-02 / 2026-02-02 | none / none |
| `-backend` | `19e338e9-22ce-4f4e-9e6c-9b2c762735f4` | `0c188656-a20e-41d5-9848-8b0979227144` | **v2 / v2** | **2026-02-02 / 2026-02-02** | identical: allow_irrevocable_stub_storage, enhanced_error_serialization, global_fetch_strictly_public, nodejs_compat |
| `-gk-context` | `ecc2dc96-f227-49ed-a175-1df190f1a51c` | `295da223-7ccc-4ba6-b875-0680d3a3426e` | v0 / v0 | 2026-02-02 / 2026-02-02 | identical |
| `-gk-scheduler` | `e5bd2c54-d75f-41d3-92e1-f534dec0793b` | `2382dec1-aaca-46ca-bd93-2e8a772f4efe` | v1 / v1 | 2026-02-02 / 2026-02-02 | identical |
| `cfplat-osr-gk-custom` (rehearsal only) | `8b73102e-487f-45be-aaef-fff7a770e3b6` | – | v0 | 2026-08-04 | |
| `cfplat-osr-errors` (rehearsal only) | `c3e396e9-c8ce-432e-a0f6-019f56e0592e` | – | – | 2026-08-04 | |

**Overseer storage schema v2 at `e4b5cc6`.** Code check: `overseer.ts` `#initializeNewWorkspace()` does `version.put(2)`, and `#migrateToGitStorage` stamps 2.

**Known differences from prod.** These are expected; they come from starter vs. hosted packaging.
- **Release annotation:** prod versions carry `workers/message: "Cloudflare OS … from release r001635-e4b5cc6"` and tag `gd:1635:5389534d`. The rehearsal versions have no annotation, because `wrangler deploy` was run without `--message`.
- **Bindings, backend:** hosted-only `DEPLOY_URL` is absent. `ERROR_REPORTER` and `GATEKEEPER_CUSTOM` are added. Everything else is identical.
- **Bindings, context and scheduler:** hosted-only `BASE_URL` is absent. Upstream code doesn't read it, according to the earlier plan.
- **Bindings, router:** adds `GATEKEEPER_CUSTOM`.
- **Bundle bytes:** built locally, not by the hosted CI. The code is the same commit, but the bytes are not guaranteed identical (inference).
- **Data:** the rehearsal Durable Objects and KV are empty; prod blueprints KV has 5 keys.

## 3. Phase 2: prepared, NOT deployed

**Source:** `~/projects/cfplat-osr-v2`, starter `cbbf13dbf1b1ecd2d888e6a2684412b4379b0edd` (`cf-os` CLI), submodule `a6794421279057cb8813d3e5d0710754f5d41618`.

**`deployment.jsonc`** is a copy of `~/projects/cfplat-os/deployment.jsonc` with names and IDs replaced. **The diff contains only names and IDs:**
- `publicBaseUrl`
- 8 Worker names, including `cfplat-osr-gk-websearch` and `cfplat-osr-gk-mcp-portal`
- the Access AUD
- the AI gateway name
- 3 KV IDs and the R2 bucket

Everything else is byte-identical to prod, including the `gatekeepers.mcpportal` vars (`MCP_PORTAL_URL=https://mcp.md2labs.com/mcp`, `MCP_PORTAL_NAME="Cloudflare MCP Portal (md2labs)"`, `MCP_PORTAL_AUTH=oauth`, `MCP_ALLOW_INSECURE="false"`) and the customGatekeeper text. The v2 tree has no other changes.

**Commands run:** `pnpm install` (ok), then `CI=1 pnpm cf-os check`, which **exited 0**:
- tests passed and every package built
- dry-run of all 8 Workers succeeded, in this order: errors, gk-context, gk-scheduler, gk-websearch, gk-custom, gk-mcp-portal, backend, router

What the dry-run showed:
- **Bindings:** they match the prod plan: `GATEKEEPER_MCPPORTAL → cfplat-osr-gk-mcp-portal#GatekeeperVendor` on the backend, `GATEKEEPER_WEBSEARCH`, and `AI` plus `CF_AI_GATEWAY=cfplat-osr-ai` on websearch.
- **Backend:** the v2 backend wrangler has compat date `2026-09-04` and migration tags v0–**v3**.
- **Cloudflare-side checks skipped:** `cf` CLI not signed in. This is the same caveat as the prod plan.

**MCP portal:** the Access app on `mcp.md2labs.com` allows @cloudflare.com. The rehearsal's dynamic client registration (DCR) redirect will be `https://cfplat-osr.your-subdomain.workers.dev/gatekeeper/mcpportal/oauth`.

**Command that WOULD be run (not run):**

```sh
cd ~/projects/cfplat-osr-v2 && export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000
pnpm exec cf auth login     # optional: so check runs its Cloudflare-side checks
pnpm cf-os check && pnpm cf-os deploy
```

## 4. Blockers and notes

1. **No blockers.** Nothing billable was added beyond Workers, DO, KV, R2 and AI Gateway at demo scale. Web Search (phase 2) needs AI Gateway credits or a Ceramic key; without them searches fail, but nothing is charged.
2. **The rehearsal has no data**, so a phase-2 deploy would not exercise the Overseer v2→v3/v4/v5 storage migrations or the Yjs→git blueprint conversion. **Before phase 2:**
   - sign in at the rehearsal URL as mdockins@cloudflare.com
   - create a gadget or workspace with some history, a schedule, and a published blueprint
   - only then deploy v2 and run the `docs/migrate-from-hosted.md` §8 checks
3. **The phase-1 starter tooling needed the capnweb catalog sync** (§2). The production plan uses `cbbf13d`, which has its own matching catalog, so this does not affect prod.
4. **The backend is roll-forward only after phase 2** (DO tag v3). That is fine for the rehearsal, and it is the behaviour to observe.

## 5. Teardown (safe order)

Set `export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000` first. **Check every name starts with `cfplat-osr`.** Never run this against `demo-cloudflareos*`.

1. **Workers:** router first, then the backend that binds the rest, then the gatekeepers. Deleting them deletes their DO data, which is intended.

   ```sh
   npx wrangler delete --name cfplat-osr
   npx wrangler delete --name cfplat-osr-backend
   npx wrangler delete --name cfplat-osr-gk-context
   npx wrangler delete --name cfplat-osr-gk-scheduler
   npx wrangler delete --name cfplat-osr-gk-custom
   npx wrangler delete --name cfplat-osr-gk-websearch     # only if phase 2 was deployed
   npx wrangler delete --name cfplat-osr-gk-mcp-portal    # only if phase 2 was deployed
   npx wrangler delete --name cfplat-osr-errors
   ```

2. **KV:**

   ```sh
   npx wrangler kv namespace delete --namespace-id 35fe64f4f84c43ce84ea0609c26253e8
   npx wrangler kv namespace delete --namespace-id 65b7da9dd5fa404a95b9ae6f9bc69057
   npx wrangler kv namespace delete --namespace-id 573bc8b685084f48bc127f37c0f46ed5
   ```

3. **R2:** empty the bucket first if blueprints were published, then run `npx wrangler r2 bucket delete cfplat-osr-blueprint-content`.
4. **AI Gateway:** `DELETE /accounts/27e3…719d/ai-gateway/gateways/cfplat-osr-ai`
5. **Access app, last:** `DELETE /accounts/27e3…719d/access/apps/52e943d3-d030-421d-a740-c10ac0ba446d`. Its two inline policies go with it.
6. **Local:** `rm -rf ~/projects/cfplat-osr-v1 ~/projects/cfplat-osr-v2`. This also removes this report, so copy it out first if you want to keep it.
7. **Optional:** the MCP portal may keep a DCR client registered for the rehearsal redirect URI. Remove it from the `mcp.md2labs.com` portal if it appears.
