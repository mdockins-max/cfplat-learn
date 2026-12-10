# Eject plan: `demo-cloudflareos` (hosted) → cloudflare-os-starter + MCP Server Portals Gatekeeper

Prepared 2026-11-02. **Nothing was deployed.** No Cloudflare resources were created, modified or deleted.
All account reads were GET-only: the Cloudflare API via the cf-portal MCP, plus `wrangler whoami` and `wrangler kv key list`.

Account: `00000000000000000000000000000000` (Demo Lab). Instance N = `demo-cloudflareos`.

## 1. Commits and release comparison

| Item | Value |
| --- | --- |
| Starter (`~/projects/cfplat-os`) | `cbbf13dbf1b1ecd2d888e6a2684412b4379b0edd` (2026-10-20, "Bump cloudflare-os to a679442 (#22)") |
| `cloudflare-os` submodule pin | `a6794421279057cb8813d3e5d0710754f5d41618` (2026-10-20, "Read PDF's from Google Drive (#843)") |
| Hosted instance release | `r001635-e4b5cc6` (annotation on every hosted Worker version, 2026-08-25) |

**Finding: the pin is newer than r001635.**
- Release IDs have the form `r<CI pipeline IID>-<short commit SHA>` (`scripts/release/build-release.ts` `defaultReleaseId`, `promote-release.ts` `ciRunNumber`). So r001635 was built from commit `e4b5cc6`.
- `e4b5cc65c4681ec72ff95e67a6dcd087fd1c4e04` is in the submodule history (2026-08-24 19:11, "Hide native connectors from MCP portal (#322)"). That is one day before the hosted deploy.
- `git merge-base --is-ancestor e4b5cc6 a679442` returns true. The pin is **269 commits ahead** (full clone, not shallow).
- The repo has no tags or changelog that carry the `r00xxxx` number. The comparison is by commit ancestry, not by release number.
- **Confidence: high.** The only gap is that the hosted release could have been built from a GitLab-internal commit whose short SHA happens to match. That is unlikely, because the date and subject line up.

## 2. Files changed

Only **`deployment.jsonc`** changed (uncommitted). The submodule and all packages are untouched. `git status` is clean apart from that file.

Summary of the diff (every value was checked against the live account):

| Path | Old → New | Source |
| --- | --- | --- |
| `accountId` | placeholder → `00000000000000000000000000000000` | given |
| `publicBaseUrl` | `null` → `https://demo-cloudflareos.your-subdomain.workers.dev` | account workers.dev subdomain `your-subdomain` (API) |
| `workers.router` | → `demo-cloudflareos`, `route: { workersDev: true }` | existing Worker |
| `workers.workshop` | → `demo-cloudflareos-backend` | existing (DO migration tag v2) |
| `workers.context` | → `demo-cloudflareos-gk-context` | existing (tag v0) |
| `workers.scheduler` | → `demo-cloudflareos-gk-scheduler` | existing (tag v1) |
| `workers.websearch` | → `demo-cloudflareos-gk-websearch` | **new Worker**. The hosted instance has none; the starter requires one |
| `workers.customGatekeeper` | → `demo-cloudflareos-gk-custom` | new Worker |
| `workers.errorReporter` | → `demo-cloudflareos-errors` | new Worker |
| `gatekeepers.mcpportal` | added: name `demo-cloudflareos-gk-mcp-portal`, vars `MCP_PORTAL_URL=https://mcp.md2labs.com/mcp`, `MCP_PORTAL_NAME="Cloudflare MCP Portal (md2labs)"`, `MCP_PORTAL_AUTH=oauth`, `MCP_ALLOW_INSECURE="false"` | new Worker (see §3) |
| `access.issuer` | → `https://your-team.cloudflareaccess.com` | matches org `auth_domain` and the hosted `CF_ACCESS_ISS` |
| `access.audience` | → `0000000000000000000000000000000000000000000000000000000000000000` | AUD of Access app `cbfd0593-…` (covers `demo-cloudflareos.your-subdomain.workers.dev`). Same as the hosted `CF_ACCESS_AUD` |
| `access.admins` | → `["mdockins@cloudflare.com"]` | same as the hosted `ADMINS` json binding |
| `aiGateway.name` | `default` → `demo-cloudflareos-ai` (enabled, providers `["cloudflare"]`, accountId `null`) | gateway exists; matches the hosted `CF_AI_GATEWAY*` vars |
| `context.sharingDomain` | stays `null` (derived from the public origin) | as instructed |
| `context.kvNamespaceId` | → `46ae47c862d94cc28ad0295f7fe996db` | KV `demo-cloudflareos-context-collections` |
| `resources.blueprintsKvNamespaceId` | → `0e79b71ece1841029121f62226034142` | KV `demo-cloudflareos-blueprints` |
| `resources.avatarsKvNamespaceId` | → `809a1eb0ac7d42138f8f8c2537c5dd73` | KV `demo-cloudflareos-avatars` |
| `resources.blueprintContentBucket` | → `demo-cloudflareos-blueprint-content` | R2 bucket exists |
| `customGatekeeper.name/message` | placeholders → "Demo Lab" / short guidance text | my choice; change if wanted |

## 3. MCP Server Portals Gatekeeper: how it is wired

- **No code or port was needed.** The starter's `scripts/deploy.ts` has been replaced by the `cf-os` CLI (`packages/cf-os`). It deploys upstream Gatekeepers straight from the submodule through the `gatekeepers.<slug>` block. `packages/cf-os/src/gatekeeper-catalog.ts` builds the catalog from `cloudflare-os/packages/*` using upstream's release logic. `gatekeeper-mcp-portal` is offered: it is installable and a singleton, and it has no KV, R2 or service bindings. Upstream's `NO_DEFAULT_CRED_INPUTS` means it needs **no secrets**, because OAuth uses dynamic client registration.
- **Slug `mcpportal`, so the binding is `GATEKEEPER_MCPPORTAL`, not `GATEKEEPER_MCP_PORTAL`.**
  - The slug is fixed by upstream `releaseShortName()`: `gatekeeper-mcp-portal` → `mcpportal`, as in the golden manifest. The hosted deploy uses the same slug, so this is what a hosted install would have.
  - The starter's slug regex `^[a-z][a-z0-9]*$` does not allow `mcp_portal`.
  - `GATEKEEPER_MCP_PORTAL` exists only in upstream's local and preview naming (`scripts/preview/staging-config.ts`, package README).
  - Forcing it would mean patching `cf-os`. It would also change the backend vendor ID (`mcp_portal` instead of `mcpportal`, from `auth-vendors.ts`) and the router route (`/gatekeeper/mcp-portal`), which would then diverge from the `BASE_URL` the starter sets.
  - **I kept the idiomatic `mcpportal`.** The Worker name is `demo-cloudflareos-gk-mcp-portal`, as requested.
- **Bindings, confirmed by dry-run:**
  - Workshop: `GATEKEEPER_MCPPORTAL → demo-cloudflareos-gk-mcp-portal#GatekeeperVendor`
  - Router: `GATEKEEPER_MCPPORTAL → demo-cloudflareos-gk-mcp-portal`, with no entrypoint. The router derives `/gatekeeper/mcpportal` from the binding name.
  - The Worker gets `BASE_URL=https://demo-cloudflareos.your-subdomain.workers.dev/gatekeeper/mcpportal`.
  - The OAuth redirect registered through DCR is therefore `…/gatekeeper/mcpportal/oauth` (`mcp-shared/src/account.ts`).
- **Vars:** `MCP_PORTAL_*` live only in `deployment.jsonc`, not in the submodule. `MCP_ALLOW_INSECURE` is `"false"`, which is also the package default. The portal's `code_mode: opt_in` is supported (the README says Code Mode must be off or opt-in).

## 4. Validation

- `pnpm install` succeeded, including the submodule workspace through `cf-os install`. Node v26.5.0, pnpm 11.17.0.
- **`CI=1 pnpm cf-os check` exited 0.** It validated config, ran all test suites (passed), built every package, and ran `wrangler deploy --dry-run` for all 8 Workers. The log is at `$TMPDIR/opencode/check1.log`.
- **Caveat:** the CLI's own Cloudflare-side checks were **skipped** because the `cf` CLI is not signed in ("No authentication token found"). I ran the same checks by hand with read-only API GETs, and they all match:
  - Access app AUD and domain
  - team `auth_domain`
  - the 3 KV IDs and the R2 bucket
  - gateway `demo-cloudflareos-ai`
  - workers.dev subdomain
- No config errors needed fixing.

## 5. Deploy command (would be run; NOT run)

```sh
cd ~/projects/cfplat-os
export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000
pnpm exec cf auth login        # so `check` runs its Cloudflare-side checks instead of skipping them
pnpm cf-os check               # must pass with "Cloudflare-side checks passed"
pnpm cf-os deploy              # deploys for real, NO confirmation prompt
```

Use `pnpm cf-os deploy` (or `pnpm run deploy`), not bare `pnpm deploy`. I believe (inference) that bare `pnpm deploy` resolves to pnpm's built-in `deploy` command rather than the script. After deploying, run nothing for secrets: the MCP portal Gatekeeper declares none.

## 6. Expected effects

Deploy order (`deployWaves`): **wave 1** Gatekeepers + Error Reporter → **wave 2** Workshop → **wave 3** router. A failure holds back the later waves.

| Worker | Effect |
| --- | --- |
| `demo-cloudflareos-errors` | **New**. Private, no bindings |
| `demo-cloudflareos-gk-websearch` | **New**. Gets `AI` binding and `CF_AI_GATEWAY=demo-cloudflareos-ai`; DO migration v1 on a fresh script |
| `demo-cloudflareos-gk-custom` | **New**. Example Gatekeeper |
| `demo-cloudflareos-gk-mcp-portal` | **New**. DO migration v0 (`McpAccount`, `McpGatekeeperImpl`) on a fresh script |
| `demo-cloudflareos-gk-context` | New version. Same KV; migration tag stays v0; compat date 2026-02-02 → 2026-09-04; the unused `BASE_URL` var is dropped (context `src` never reads it) |
| `demo-cloudflareos-gk-scheduler` | New version. Tag stays v1; compat date → 2026-09-04; unused `BASE_URL` dropped |
| `demo-cloudflareos-backend` | New version. **DO migration v2 → v3** (`new_sqlite_classes: UserDirectoryDurableObject`, upstream #474, additive). Compat date → 2026-09-04; the explicit `enhanced_error_serialization` flag goes (removed upstream in #448's date bump; inferred to be implied by the new date). `DEPLOY_URL` removed, so the "manage deployment" link disappears (expected). New bindings: `ERROR_REPORTER`, `GATEKEEPER_WEBSEARCH`, `GATEKEEPER_CUSTOM`, `GATEKEEPER_MCPPORTAL`. All other vars and bindings are identical to hosted. |
| `demo-cloudflareos` (router) | New version and new frontend assets. Adds `GATEKEEPER_WEBSEARCH`, `GATEKEEPER_CUSTOM` and `GATEKEEPER_MCPPORTAL`. workers.dev stays on, previews stay off |

**In-DO storage migrations between r001635 and the pin.** These come from code, not wrangler tags. The Overseer storage schema was v2 at `e4b5cc6`. On each workspace's first wake, the new backend runs these one-way steps:
- **v3** action-index backfill (#298, `d56a004b`)
- **v4** workpiece `type` stamp (#384, `59a7428e`)
- **v5** blueprint-upstream backfill (#659, `dcedc16a`)

They live in `workshop-backend/src/storage-schema/overseer-migrations.ts`. The blueprint format also changes from Yjs to git packs (#659). Old blueprints remain readable and are converted on read; new publishes are written in the git form.

I found no storage-migration commits in context, scheduler or router `src` between the two commits. This is inferred from commit subjects and the wrangler tag diff.

Current data footprint (read-only):
- blueprints KV: 5 keys (`.adminConfig`, `.featured`, 3 bundled formats)
- avatars KV: 0 keys
- context-collections KV: 0 keys

## 7. Rollback

Current production versions (read-only, `GET …/deployments`). Run every command with `export CLOUDFLARE_ACCOUNT_ID=00000000000000000000000000000000`.

| Worker | Current version | Rollback |
| --- | --- | --- |
| `demo-cloudflareos` (router) | `8a4959dd-da57-4d32-9051-d276a06c0317` | `npx wrangler rollback 8a4959dd-da57-4d32-9051-d276a06c0317 --name demo-cloudflareos` |
| `demo-cloudflareos-backend` | `0c188656-a20e-41d5-9848-8b0979227144` | **Not possible after a successful deploy.** The v3 DO migration blocks rollback to any earlier version (Cloudflare docs: "Once a lifecycle change is deployed, rollbacks cannot take place to any version prior to the one that included the change"). The Overseer schema v3–v5 rewrites are one-way as well. The only fix is forward: a fixed pin, or a config fix and redeploy. |
| `demo-cloudflareos-gk-context` | `295da223-7ccc-4ba6-b875-0680d3a3426e` | `npx wrangler rollback 295da223-7ccc-4ba6-b875-0680d3a3426e --name demo-cloudflareos-gk-context` |
| `demo-cloudflareos-gk-scheduler` | `2382dec1-aaca-46ca-bd93-2e8a772f4efe` | `npx wrangler rollback 2382dec1-aaca-46ca-bd93-2e8a772f4efe --name demo-cloudflareos-gk-scheduler` |
| New Workers (`-errors`, `-gk-websearch`, `-gk-custom`, `-gk-mcp-portal`) | none | Leave them while the new backend binds them. Delete (`npx wrangler delete --name <w>`) only after the bindings are gone. |

What to do depends on where a deploy fails:
- **Wave 1 fails:** the backend and router are untouched. Optionally roll back context and scheduler.
- **Wave 2 (backend) fails:** the upload is atomic, so the backend stays at `0c188656`. Roll back context and scheduler if needed.
- **Wave 3 (router) fails:** the old router and frontend keep serving against the new backend. Fix forward by re-running deploy. Rolling the router back is possible, but old-frontend-on-new-backend compatibility is unverified (inference).

## 8. Blockers, unknowns, recommendations

1. **Backend is roll-forward only once deployed** (DO v3 and Overseer schema v5). This is the main risk. Consider rehearsing first with a throwaway copy: a different N and fresh resources, which `cf-os` can deploy. Optionally take a read-only export of the 5 blueprint KV keys and the R2 bucket listing.
2. **`cf` CLI is not authenticated,** so the CLI's own account checks have not run. Run `pnpm exec cf auth login` and re-run `pnpm cf-os check` before deploying. My manual API checks all matched.
3. **The hosted `sharingDomain` prop cannot be read** through the API (service-binding props are not returned). Per the docs, hosted uses the public origin, which is exactly what `null` derives. The context KV is empty, so the exposure is low. Verify in the Context library after deploy.
4. **Binding name is `GATEKEEPER_MCPPORTAL`, not the `GATEKEEPER_MCP_PORTAL` that was asked for.** See §3 for why this deviation is deliberate.
5. **Web Search is a new Worker.** Searches need AI Gateway credits, or a Ceramic key stored on `demo-cloudflareos-ai` under the alias `default`. Otherwise every search fails. The hosted users never had it; set it in `/admin`.
6. **MCP portal OAuth.** The Gatekeeper registers through DCR with redirect `https://demo-cloudflareos.your-subdomain.workers.dev/gatekeeper/mcpportal/oauth`. That callback passes through the router's Access app. Whether the Access managed-OAuth portal accepts DCR from this client is assumed, not tested. After deploy, enable the connector in `/admin` and test one connect.
7. **The hosted wizard link is lost** (`DEPLOY_URL`). This is expected: the wizard will refuse to redeploy over taken-over Workers.
8. **`deployment.jsonc` is uncommitted.** Commit it to a private repo before deploying (a fork of the public starter would have to stay public).
9. **Post-deploy verification:** follow `docs/migrate-from-hosted.md` §9:
   - the existing identity is recognised
   - the model picker is non-empty
   - pre-existing gadgets still have their history
   - schedules are still listed
   - one inference call succeeds
   - Web Search returns results
   - an MCP portal connect works
