#!/usr/bin/env bash
# TTW-401 — deploy one commit on the single-host Droplet.
#
# Called by poll.sh as: deploy.sh <commit-sha> <release-dir>
# Steps: pull images by commit tag and pin their digests -> start data services
# -> dump PostgreSQL -> run migrations once -> start every service and wait for
# health -> publish status. If the new release does not become healthy, the
# previous release is started again (migrations are forward-only and must stay
# backward-compatible with the previous release, see docs/runbooks/release-migration.md).
set -euo pipefail

sha="${1:?commit sha required}"
dir="${2:?release dir required}"
short="${sha:0:7}"

CONF=/etc/tamiym/deploy.conf
# shellcheck source=/dev/null
. "$CONF"
: "${IMAGE_PREFIX:?IMAGE_PREFIX missing in $CONF}"

STATE=/srv/tamiym/state
PUBLIC=/srv/tamiym/public
RELEASES=/opt/tamiym/releases
BACKUPS=/var/backups/tamiym
SECRETS=/etc/tamiym/secrets.env
MIGRATE_ENV=/etc/tamiym/migrate.env
install -d -m 0755 "$PUBLIC"
install -d -m 0700 "$BACKUPS"

log() { printf '[deploy %s] %s\n' "$short" "$*"; }

status() {
  # Public file: commit, state and time only. Never write secrets here.
  local state="$1" message="${2:-}"
  printf '{"sha":"%s","status":"%s","message":"%s","updated_at":"%s"}\n' \
    "$sha" "$state" "${message//\"/\'}" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    >"$PUBLIC/release.json.tmp"
  mv "$PUBLIC/release.json.tmp" "$PUBLIC/release.json"
}

dc() {
  # dc <release-dir> <compose args...>
  local rdir="$1"
  shift
  local env_files=(--env-file "$SECRETS" --env-file "$rdir/release.env")
  [[ -f "$MIGRATE_ENV" ]] && env_files+=(--env-file "$MIGRATE_ENV")
  docker compose -p tamiym-prod \
    --project-directory "$rdir/infra/runtime/compose" \
    -f "$rdir/infra/runtime/compose/docker-compose.prod.yml" \
    -f "$rdir/infra/runtime/compose/docker-compose.single-host.yml" \
    "${env_files[@]}" "$@"
}

fail() {
  trap - ERR
  log "FAILED: $*"
  echo "$sha" >"$STATE/failed-sha"
  status failed "$*"
  exit 1
}

trap 'fail "unexpected error at line $LINENO"' ERR

# Optional Compose profiles from deploy.conf, e.g. COMPOSE_PROFILES=testmode.
export COMPOSE_PROFILES="${COMPOSE_PROFILES:-}"

status deploying "pulling images"

# 1. Pull images built by the Deploy Production workflow and pin digests.
declare -A digests
for name in api web app admin; do
  ref="${IMAGE_PREFIX}-${name}:sha-${sha}"
  log "pull $ref"
  docker pull -q "$ref" >/dev/null || fail "could not pull $ref"
  digests[$name]="$(docker image inspect -f '{{index .RepoDigests 0}}' "$ref")"
done

cat >"$dir/release.env.tmp" <<EOF
RELEASE_SHA=${sha}
API_IMAGE=${digests[api]}
WEB_IMAGE=${digests[web]}
APP_IMAGE=${digests[app]}
ADMIN_IMAGE=${digests[admin]}
WEB_HOSTNAME=${WEB_HOSTNAME}
APP_HOSTNAME=${APP_HOSTNAME}
ADMIN_HOSTNAME=${ADMIN_HOSTNAME}
API_HOSTNAME=${API_HOSTNAME}
APEX_HOSTNAME=${APEX_HOSTNAME}
CADDY_ACME_EMAIL=${CADDY_ACME_EMAIL}
EOF
mv "$dir/release.env.tmp" "$dir/release.env"

# 2. Data services first (no-op when already running the same image/config).
status deploying "starting data services"
data_services=(postgres valkey clamav)
[[ ",${COMPOSE_PROFILES}," == *",testmode,"* ]] && data_services+=(mailpit)
dc "$dir" up -d --wait --wait-timeout 600 "${data_services[@]}" \
  || fail "data services did not become healthy"

# 2b. Database roles (idempotent; passwords stay inside the postgres container env).
dc "$dir" exec -T postgres sh -c \
  'psql -q -U postgres -d tamiym -v app_pw="$TAMIYM_APP_DB_PASSWORD" -v mig_pw="$TAMIYM_MIGRATOR_DB_PASSWORD"' \
  <"$dir/infra/runtime/deploy/db-roles.sql" >/dev/null || fail "database role setup failed"

# 3. Dump before migrating, kept locally (last 5). Nightly dumps go to Spaces.
log "pre-migration dump"
dc "$dir" exec -T postgres pg_dump -U postgres -d tamiym --format=custom \
  >"$BACKUPS/pre-${short}.dump.tmp" || fail "pre-migration dump failed"
mv "$BACKUPS/pre-${short}.dump.tmp" "$BACKUPS/pre-${short}.dump"
ls -1t "$BACKUPS"/pre-*.dump 2>/dev/null | tail -n +6 | xargs -r rm -f

# 4. Migrations: once, before any new app container starts.
status deploying "running migrations"
dc "$dir" --profile migrate run --rm migrate || fail "migrations failed; the running release was left untouched"

# 5. Start everything and wait for health checks.
status deploying "starting services"
trap - ERR
if ! dc "$dir" up -d --wait --wait-timeout 600 --remove-orphans; then
  prev="$(cat "$STATE/current-sha" 2>/dev/null || true)"
  if [[ -n "$prev" && -f "$RELEASES/$prev/release.env" ]]; then
    log "new release unhealthy; restarting previous release ${prev:0:7}"
    dc "$RELEASES/$prev" up -d --wait --wait-timeout 600 --remove-orphans || true
    echo "$sha" >"$STATE/failed-sha"
    status rolled_back "services unhealthy; ${prev:0:7} restored"
    exit 1
  fi
  fail "services unhealthy and no previous release to restore"
fi

trap 'fail "unexpected error at line $LINENO"' ERR

# 6. Success bookkeeping.
cp -f "$STATE/current-sha" "$STATE/previous-sha" 2>/dev/null || true
echo "$sha" >"$STATE/current-sha"
rm -f "$STATE/failed-sha"
status deployed "ok"
log "deployed"

# Keep host tooling in step with the deployed commit.
src="$dir/infra/runtime/deploy"
install -m 0755 "$src/poll.sh" /opt/tamiym/bin/tamiym-poll
install -m 0755 "$src/backup.sh" /opt/tamiym/bin/tamiym-backup
units_changed=0
for unit in "$src"/systemd/*; do
  target="/etc/systemd/system/$(basename "$unit")"
  if ! cmp -s "$unit" "$target"; then
    install -m 0644 "$unit" "$target"
    units_changed=1
  fi
done
if [[ "$units_changed" == 1 ]]; then
  systemctl daemon-reload
  systemctl enable --now tamiym-deploy.timer tamiym-backup.timer >/dev/null 2>&1 || true
fi

trap - ERR
# Prune: keep the last 5 release directories and images younger than 14 days.
ls -1dt "$RELEASES"/*/ 2>/dev/null | tail -n +6 | while read -r old; do
  [[ "$old" == "$dir/" ]] || rm -rf "$old"
done
docker image prune -af --filter "until=336h" >/dev/null 2>&1 || true
