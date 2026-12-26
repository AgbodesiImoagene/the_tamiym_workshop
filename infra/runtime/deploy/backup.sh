#!/usr/bin/env bash
# TTW-401 — nightly PostgreSQL logical dump to the private Spaces backups bucket.
# Run by tamiym-backup.timer. Spaces deletes dumps after the bucket's lifecycle
# period (backups_retention_days, default 30). Credentials: /etc/tamiym/backup.env
# (a Spaces key limited to the backups bucket).
set -euo pipefail

# shellcheck source=/dev/null
. /etc/tamiym/backup.env
: "${BACKUP_BUCKET:?}" "${BACKUP_S3_ENDPOINT:?}" "${BACKUP_ACCESS_KEY:?}" "${BACKUP_SECRET_KEY:?}"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
tmp="$(mktemp -d /var/backups/tamiym/nightly.XXXXXX)"
trap 'rm -rf "$tmp"' EXIT
file="ttw-pg-${stamp}.dump"

docker exec tamiym-prod-postgres-1 pg_dump -U postgres -d tamiym --format=custom >"$tmp/$file"
bytes="$(stat -c %s "$tmp/$file")"
[[ "$bytes" -gt 0 ]] || { echo "empty dump" >&2; exit 1; }
sha256sum "$tmp/$file" | awk '{print $1}' >"$tmp/$file.sha256"

docker run --rm --network host \
  -v "$tmp:/data:ro" \
  -e RCLONE_CONFIG_SPACES_TYPE=s3 \
  -e RCLONE_CONFIG_SPACES_PROVIDER=DigitalOcean \
  -e RCLONE_CONFIG_SPACES_ENDPOINT="$BACKUP_S3_ENDPOINT" \
  -e RCLONE_CONFIG_SPACES_ACCESS_KEY_ID="$BACKUP_ACCESS_KEY" \
  -e RCLONE_CONFIG_SPACES_SECRET_ACCESS_KEY="$BACKUP_SECRET_KEY" \
  -e RCLONE_CONFIG_SPACES_ACL=private \
  rclone/rclone:1.68 copy /data "spaces:${BACKUP_BUCKET}/postgres/" --s3-no-check-bucket

echo "{\"file\":\"$file\",\"bytes\":$bytes,\"at\":\"$stamp\"}" >/srv/tamiym/state/last-backup.json
echo "uploaded $file ($bytes bytes)"
