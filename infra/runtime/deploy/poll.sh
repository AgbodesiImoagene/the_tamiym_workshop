#!/usr/bin/env bash
# TTW-401 — pull-based deploy trigger, run every minute by tamiym-deploy.timer.
#
# GitHub Actions never connects to the Droplet. After approval the Deploy
# Production workflow records a GitHub deployment (environment `droplet`) for
# the commit; this script reads the newest one from the public API, fetches
# that commit's infra/runtime, and hands over to that commit's own deploy.sh.
# SSH therefore stays closed to everything but the operator allowlist (TTW-062).
# A deployment record is used instead of moving a branch because GITHUB_TOKEN
# may not move refs across commits that change workflow files.
set -euo pipefail

CONF=/etc/tamiym/deploy.conf
# shellcheck source=/dev/null
. "$CONF"
: "${REPO_URL:?REPO_URL missing in $CONF}"
: "${GITHUB_REPO:?GITHUB_REPO (owner/name) missing in $CONF}"
: "${DEPLOY_ENVIRONMENT:=droplet}"

STATE=/srv/tamiym/state
RELEASES=/opt/tamiym/releases
install -d -m 0750 "$STATE" "$RELEASES"

exec 9>/run/lock/tamiym-deploy.lock
flock -n 9 || exit 0

# Conditional request: an unchanged answer (304) does not use the hourly
# unauthenticated API quota.
etag_file="$STATE/deployments.etag"
body_file="$STATE/deployments.json"
code="$(curl -sS --max-time 20 -o "$body_file.new" -w '%{http_code}' \
  -H 'Accept: application/vnd.github+json' \
  -H "If-None-Match: $(cat "$etag_file" 2>/dev/null || true)" \
  -D "$STATE/deployments.headers" \
  "https://api.github.com/repos/${GITHUB_REPO}/deployments?environment=${DEPLOY_ENVIRONMENT}&per_page=1" || true)"
case "$code" in
  200)
    mv "$body_file.new" "$body_file"
    grep -i '^etag:' "$STATE/deployments.headers" | cut -d' ' -f2- | tr -d '\r' >"$etag_file" || true
    ;;
  304) rm -f "$body_file.new" ;;
  *)
    rm -f "$body_file.new"
    echo "GitHub API answered ${code}; retrying next minute"
    exit 0
    ;;
esac
target="$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(d[0]["sha"] if d else "")' "$body_file" 2>/dev/null || true)"
if [[ ! "$target" =~ ^[0-9a-f]{40}$ ]]; then
  echo "no ${DEPLOY_ENVIRONMENT} deployment yet"
  exit 0
fi

current="$(cat "$STATE/current-sha" 2>/dev/null || true)"
failed="$(cat "$STATE/failed-sha" 2>/dev/null || true)"
[[ "$target" == "$current" ]] && exit 0
# A commit that failed is not retried automatically: approve a new commit, or
# delete /srv/tamiym/state/failed-sha to retry the same one.
[[ "$target" == "$failed" ]] && exit 0

dir="$RELEASES/$target"
if [[ ! -x "$dir/infra/runtime/deploy/deploy.sh" ]]; then
  rm -rf "$dir" "$dir.tmp"
  git init -q "$dir.tmp"
  git -C "$dir.tmp" remote add origin "$REPO_URL"
  git -C "$dir.tmp" sparse-checkout set --no-cone /infra/runtime/
  git -C "$dir.tmp" fetch -q --depth 1 --filter=blob:none origin "$target"
  git -C "$dir.tmp" checkout -q --detach FETCH_HEAD
  mv "$dir.tmp" "$dir"
fi

# The lock (fd 9) is inherited by deploy.sh.
exec "$dir/infra/runtime/deploy/deploy.sh" "$target" "$dir"
