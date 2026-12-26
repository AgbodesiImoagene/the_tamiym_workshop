#!/usr/bin/env bash
# TTW-401 — pull-based deploy trigger, run every minute by tamiym-deploy.timer.
#
# GitHub Actions never connects to the Droplet. The Deploy Production workflow
# moves the `deploy/production` branch to an approved commit; this script sees
# the new commit, fetches that commit's infra/runtime, and hands over to that
# commit's own deploy.sh. SSH therefore stays closed to everything but the
# operator allowlist (TTW-062).
set -euo pipefail

CONF=/etc/tamiym/deploy.conf
# shellcheck source=/dev/null
. "$CONF"
: "${REPO_URL:?REPO_URL missing in $CONF}"
: "${DEPLOY_REF:=deploy/production}"

STATE=/srv/tamiym/state
RELEASES=/opt/tamiym/releases
install -d -m 0750 "$STATE" "$RELEASES"

exec 9>/run/lock/tamiym-deploy.lock
flock -n 9 || exit 0

target="$(git ls-remote "$REPO_URL" "refs/heads/${DEPLOY_REF}" | cut -f1)"
if [[ ! "$target" =~ ^[0-9a-f]{40}$ ]]; then
  echo "no ${DEPLOY_REF} branch yet"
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
