#!/usr/bin/env bash
# TTW-401 — one-time host setup for the single-host production Droplet.
# Run as root on a fresh Ubuntu 24.04 Droplet created by OpenTofu
# (cloud-init from infra/runtime/cloud-init/droplet.yaml has already run):
#
#   REPO_URL=https://github.com/AgbodesiImoagene/the_tamiym_workshop.git \
#   IMAGE_PREFIX=ghcr.io/agbodesiimoagene/tamiym \
#   ROOT_DOMAIN=thetamiymworkshop.com CADDY_ACME_EMAIL=ops@thetamiymworkshop.com \
#   bash bootstrap.sh
#
# Idempotent: existing secret files are never overwritten.
set -euo pipefail

: "${REPO_URL:?}" "${IMAGE_PREFIX:?}" "${ROOT_DOMAIN:?}" "${CADDY_ACME_EMAIL:?}"
here="$(cd "$(dirname "$0")" && pwd)"

log() { printf '[bootstrap] %s\n' "$*"; }
rand() { openssl rand -hex "${1:-32}"; }

# Swap as a safety margin only (budget in docs/infrastructure/ttw-060-resource-budget.md).
if ! swapon --show | grep -q /swapfile; then
  log "2 GiB swap"
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
  echo 'vm.swappiness=10' >/etc/sysctl.d/90-tamiym-swap.conf && sysctl -q -p /etc/sysctl.d/90-tamiym-swap.conf
fi

if ! command -v docker >/dev/null; then
  log "Docker Engine + Compose (Ubuntu packages)"
  apt-get update -q
  DEBIAN_FRONTEND=noninteractive apt-get install -yq docker.io docker-compose-v2 git
  systemctl enable --now docker
fi
cat >/etc/docker/daemon.json <<'EOF'
{ "log-driver": "local", "log-opts": { "max-size": "20m", "max-file": "5" } }
EOF
systemctl restart docker

install -d -m 0750 /etc/tamiym /opt/tamiym /opt/tamiym/bin /opt/tamiym/releases /srv/tamiym /srv/tamiym/state
install -d -m 0755 /srv/tamiym/public
install -d -m 0700 /var/backups/tamiym

if [[ ! -f /etc/tamiym/deploy.conf ]]; then
  cat >/etc/tamiym/deploy.conf <<EOF
# Non-secret deploy settings (TTW-401). Change hostnames here, then redeploy.
REPO_URL=${REPO_URL}
DEPLOY_REF=deploy/production
IMAGE_PREFIX=${IMAGE_PREFIX}
APEX_HOSTNAME=${ROOT_DOMAIN}
WEB_HOSTNAME=www.${ROOT_DOMAIN}
APP_HOSTNAME=app.${ROOT_DOMAIN}
ADMIN_HOSTNAME=admin.${ROOT_DOMAIN}
API_HOSTNAME=api.${ROOT_DOMAIN}
CADDY_ACME_EMAIL=${CADDY_ACME_EMAIL}
EOF
  chmod 0640 /etc/tamiym/deploy.conf
fi
# shellcheck source=/dev/null
. /etc/tamiym/deploy.conf

umask 077
if [[ ! -f /etc/tamiym/postgres.env ]]; then
  log "generate database passwords"
  cat >/etc/tamiym/postgres.env <<EOF
POSTGRES_PASSWORD=$(rand)
TAMIYM_APP_DB_PASSWORD=$(rand)
TAMIYM_MIGRATOR_DB_PASSWORD=$(rand)
EOF
fi
# shellcheck source=/dev/null
. /etc/tamiym/postgres.env

if [[ ! -f /etc/tamiym/migrate.env ]]; then
  echo "MIGRATION_DATABASE_URL=postgresql://tamiym_migrator:${TAMIYM_MIGRATOR_DB_PASSWORD}@postgres:5432/tamiym?schema=public" \
    >/etc/tamiym/migrate.env
fi

if [[ ! -f /etc/tamiym/secrets.env ]]; then
  log "generate secrets.env (provider values stay PLACEHOLDER_* until filled in)"
  valkey="$(rand)"
  sed \
    -e "s|^DATABASE_URL=.*|DATABASE_URL=postgresql://tamiym_app:${TAMIYM_APP_DB_PASSWORD}@postgres:5432/tamiym?schema=public\&connection_limit=10|" \
    -e "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=$(rand 48)|" \
    -e "s|^JWT_REFRESH_SECRET=.*|JWT_REFRESH_SECRET=$(rand 48)|" \
    -e "s|^MFA_TOTP_ENCRYPTION_KEY=.*|MFA_TOTP_ENCRYPTION_KEY=$(openssl rand -base64 32)|" \
    -e "s|^REDIS_PASSWORD=.*|REDIS_PASSWORD=${valkey}|" \
    -e "s|^VALKEY_PASSWORD=.*|VALKEY_PASSWORD=${valkey}|" \
    -e "s|^NOTIFICATION_UNSUBSCRIBE_SECRET=.*|NOTIFICATION_UNSUBSCRIBE_SECRET=$(rand)|" \
    -e "s|^SIGNUP_CODE_HMAC_KEY=.*|SIGNUP_CODE_HMAC_KEY=$(rand)|" \
    -e "s|^CLAMAV_HOST=.*|CLAMAV_HOST=clamav|" \
    -e "s|^CORS_ORIGIN=.*|CORS_ORIGIN=https://${WEB_HOSTNAME},https://${APP_HOSTNAME},https://${ADMIN_HOSTNAME}|" \
    -e "s|^AUTH_ADMIN_ORIGINS=.*|AUTH_ADMIN_ORIGINS=https://${ADMIN_HOSTNAME}|" \
    -e "s|^AUTH_CUSTOMER_ORIGINS=.*|AUTH_CUSTOMER_ORIGINS=https://${WEB_HOSTNAME},https://${APP_HOSTNAME}|" \
    -e "s|^FRONTEND_URL=.*|FRONTEND_URL=https://${APP_HOSTNAME}|" \
    -e "s|^WEB_APP_URL=.*|WEB_APP_URL=https://${WEB_HOSTNAME}|" \
    -e "s|^CUSTOMER_APP_URL=.*|CUSTOMER_APP_URL=https://${APP_HOSTNAME}|" \
    -e "s|^ADMIN_APP_URL=.*|ADMIN_APP_URL=https://${ADMIN_HOSTNAME}|" \
    -e "s|^API_PUBLIC_URL=.*|API_PUBLIC_URL=https://${API_HOSTNAME}/v1|" \
    -e "s|^DESIGN_SHARE_PUBLIC_ORIGIN=.*|DESIGN_SHARE_PUBLIC_ORIGIN=https://${APP_HOSTNAME}|" \
    -e "s|^\(OTEL_EXPORTER_OTLP_[A-Z_]*=PLACEHOLDER\)|# \1|" \
    "$here/../secrets/.env.example" >/etc/tamiym/secrets.env
fi
chmod 0600 /etc/tamiym/*.env

log "install deploy tooling"
install -m 0755 "$here/poll.sh" /opt/tamiym/bin/tamiym-poll
install -m 0755 "$here/backup.sh" /opt/tamiym/bin/tamiym-backup
install -m 0644 "$here"/systemd/* /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now tamiym-deploy.timer
if [[ -f /etc/tamiym/backup.env ]]; then
  systemctl enable --now tamiym-backup.timer
fi

log "done. Fill every PLACEHOLDER_* in /etc/tamiym/secrets.env:"
grep -n 'PLACEHOLDER_' /etc/tamiym/secrets.env | grep -v '^[0-9]*:#' | cut -d= -f1 || true
