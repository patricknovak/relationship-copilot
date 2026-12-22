#!/usr/bin/env bash
# Start a throwaway local Supabase stack (Docker) with this repo's
# migrations, for the signed-in core-loop e2e (playwright.core.config.ts).
# Writes the stack's local demo keys to $1 (default ./e2e-core.env) as
# E2E_SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_URL and
# NEXT_PUBLIC_SUPABASE_ANON_KEY. Never points at production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-$PWD/e2e-core.env}"
DIR="$(mktemp -d)"
CLI="npx --yes supabase@2.121.0"

cd "$DIR"
$CLI init --force >/dev/null
rm -rf supabase/migrations
cp -r "$ROOT/supabase/migrations" supabase/migrations
# The CLI's default ports (54320-54329) sit inside Linux's range for outgoing
# connections (32768-60999), so any open connection on the runner can be
# holding one, and then no number of retries frees it ("failed to bind host
# port 0.0.0.0:54322: address already in use", PRs #165 and #218). Move the
# stack below that range; the URL written to $OUT follows.
sed -i -E 's/^((shadow_)?port = )543(2[0-9])$/\1243\3/' supabase/config.toml
if grep -qE '^[a-z_]*port = 543' supabase/config.toml; then
  echo "a default Supabase port was not moved" >&2; exit 1
fi
EXCLUDE=studio,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta,storage-api,mailpit
# A slow image pull or a container that is still going away can fail one
# start; clean up and try again.
for attempt in 1 2 3; do
  if $CLI start -x "$EXCLUDE"; then break; fi
  if [ "$attempt" = 3 ]; then echo "supabase start failed 3 times" >&2; exit 1; fi
  echo "supabase start failed (attempt $attempt); cleaning up and retrying" >&2
  $CLI stop --no-backup >/dev/null 2>&1 || true
  sleep $((attempt * 5))
done

eval "$($CLI status -o env 2>/dev/null | grep -E '^(API_URL|ANON_KEY|SERVICE_ROLE_KEY)=')"
{
  echo "E2E_SUPABASE_URL=$API_URL"
  echo "E2E_SUPABASE_SERVICE_ROLE_KEY=$SERVICE_ROLE_KEY"
  echo "NEXT_PUBLIC_SUPABASE_URL=$API_URL"
  echo "NEXT_PUBLIC_SUPABASE_ANON_KEY=$ANON_KEY"
} > "$OUT"
echo "local Supabase stack ready at $API_URL (env in $OUT)"
