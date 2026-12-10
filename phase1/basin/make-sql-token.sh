#!/usr/bin/env bash
# Wave 1 (Basin): creates the READ-ONLY Basin SQL token for cfplat-journey, limited to the R2 bucket cfplat-lake,
# and stores it straight into the Worker secret CFPLAT_BASIN_SQL_TOKEN. The token value is never printed or saved.
#
# Needs a short-lived "bootstrap" Account API token with the permission "Account API Tokens: Edit"
# (create it in the dashboard, use it once here, then delete it).
#
# Permission groups (IDs read from GET /accounts/{a}/tokens/permission_groups on 2026-11-02):
#   f45430d92e2b4a6cb9f94f2594c141b8  Workers R2 SQL Read
#   45db74139a62490b9b60eb7c4f34994b  Workers R2 Data Catalog Read
#   b4992e1108244f5d8bfbd5744320c2e1  Workers R2 Storage Read
# Resource: com.cloudflare.edge.r2.bucket.<account>_default_cfplat-lake (bucket-scoped, per developers.cloudflare.com/r2/api/tokens/)
#
# Rollback: delete the token "cfplat-journey-basin-sql-read" under Manage Account → Account API Tokens, then
#   npx wrangler secret delete CFPLAT_BASIN_SQL_TOKEN -c wrangler.cfplat-journey.jsonc
set -euo pipefail
cd "$(dirname "$0")/.."
ACCOUNT=00000000000000000000000000000000

printf 'Paste the bootstrap token (input hidden): '
read -rs BOOT
echo

BODY='{"name":"cfplat-journey-basin-sql-read","policies":[{"effect":"allow","resources":{"com.cloudflare.edge.r2.bucket.'"$ACCOUNT"'_default_cfplat-lake":"*"},"permission_groups":[{"id":"f45430d92e2b4a6cb9f94f2594c141b8"},{"id":"45db74139a62490b9b60eb7c4f34994b"},{"id":"b4992e1108244f5d8bfbd5744320c2e1"}]}]}'

RESP=$(curl -sS -X POST "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT/tokens" \
	-H "Authorization: Bearer $BOOT" -H 'content-type: application/json' --data "$BODY")
unset BOOT

# Prints only the token id/name (stderr) and passes the value on stdin; errors show the API message, never a token.
VALUE=$(printf '%s' "$RESP" | python3 -c '
import json, sys
d = json.load(sys.stdin)
if not d.get("success"):
    sys.stderr.write("Token was NOT created: %s\n" % "; ".join(str(e.get("message")) for e in d.get("errors", [])))
    sys.exit(1)
r = d["result"]
sys.stderr.write("Created token %s (%s)\n" % (r["name"], r["id"]))
print(r["value"])
')
unset RESP

printf '%s' "$VALUE" | npx wrangler secret put CFPLAT_BASIN_SQL_TOKEN -c wrangler.cfplat-journey.jsonc
unset VALUE
echo
echo "Done. The Basin SQL token is stored on cfplat-journey. Now delete the bootstrap token in the dashboard."
