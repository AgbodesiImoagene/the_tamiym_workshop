# Production deploy (single-host, TTW-401)

How code reaches production, what lives where, and what to do when a deploy fails.

## Topology and cost

One DigitalOcean Droplet `ttw-prod-app` (`s-2vcpu-4gb`, `lon1`, reserved IP) runs everything in
Docker Compose: Caddy, web, app, admin, api, worker, scheduler, Valkey, PostgreSQL 16 and ClamAV (plus Mailpit in test mode).
Media lives in Spaces (`ams3`): `ttw-prod-derived` (public), `ttw-prod-originals` and
`ttw-prod-quarantine` (private). Nightly database dumps go to `ttw-prod-backups` (private, deleted
after 30 days).

| Item                         | Monthly (USD) |
| ---------------------------- | ------------- |
| Droplet `s-2vcpu-4gb`        | 24            |
| Spaces subscription (250 GB) | 5             |
| Reserved IP (assigned)       | 0             |
| VPC, Cloud Firewall, project | 0             |
| GHCR images, GitHub Actions  | 0             |
| **Total**                    | **~29**       |

Managed PostgreSQL (`enable_managed_postgres = true`, about 15 USD more a month, with point-in-time
recovery) can be switched on later; the app only needs a new `DATABASE_URL`.

## How a deploy happens

1. A commit lands on `main`; `CI` runs.
2. When CI is green, `Deploy Production` (`.github/workflows/deploy-production.yml`) builds the api,
   web, app and admin images and pushes them to GHCR as `ghcr.io/agbodesiimoagene/tamiym-<name>:sha-<commit>`.
3. The `release` job waits for approval in the `production` environment (reviewers: the owner and
   Rokib). A newer commit replaces an older run still waiting.
4. On approval it records a GitHub deployment (environment `droplet`) for the commit, then waits for
   the Droplet.
5. The Droplet reads the newest `droplet` deployment from the public GitHub API every minute (`tamiym-deploy.timer` → `/opt/tamiym/bin/tamiym-poll`).
   For a new commit it fetches that commit's `infra/runtime/` and runs its `deploy/deploy.sh`:
   pull and pin image digests → start PostgreSQL/Valkey/ClamAV → set database roles → dump the
   database locally → `prisma migrate deploy` → start everything and wait for health checks.
6. It publishes the result at `https://<api host>/__release.json`, which the workflow reads. A
   release that is not healthy within 10 minutes is replaced by the previous release and reported
   as `rolled_back`.

GitHub holds no DigitalOcean token and no SSH key; SSH stays limited to the operator allowlist.

To deploy an older commit (roll back on purpose): run `Deploy Production` from the Actions tab with
`ref` set to that commit, and approve it. Migrations are forward-only: a commit older than the last
migration must still work with the newer schema.

## Files on the Droplet

| Path                          | What                                                                | Mode |
| ----------------------------- | ------------------------------------------------------------------- | ---- |
| `/etc/tamiym/deploy.conf`     | Hostnames, repository, image prefix (no secrets)                    | 0640 |
| `/etc/tamiym/secrets.env`     | App runtime secrets (template `infra/runtime/secrets/.env.example`) | 0600 |
| `/etc/tamiym/postgres.env`    | PostgreSQL superuser, app and migrator passwords                    | 0600 |
| `/etc/tamiym/migrate.env`     | `MIGRATION_DATABASE_URL` (migrator role), migrate service only      | 0600 |
| `/etc/tamiym/backup.env`      | Spaces key limited to `ttw-prod-backups`                            | 0600 |
| `/opt/tamiym/releases/<sha>/` | Last 5 releases' `infra/runtime` + pinned `release.env`             |      |
| `/srv/tamiym/state/`          | `current-sha`, `previous-sha`, `failed-sha`, `last-backup.json`     |      |
| `/var/backups/tamiym/`        | Pre-migration dumps (last 5)                                        | 0700 |

Database roles (`infra/runtime/deploy/db-roles.sql`): `tamiym_migrator` owns the schema and runs
migrations; `tamiym_app` (used by api/worker/scheduler) can only read and write data.

## Common tasks

```bash
ssh root@<reserved ip>
journalctl -u tamiym-deploy.service -n 200 --no-pager      # last deploy log
cat /srv/tamiym/public/release.json                           # current state
cd /opt/tamiym/releases/$(cat /srv/tamiym/state/current-sha)/infra/runtime/compose
alias dc='docker compose -p tamiym-prod -f docker-compose.prod.yml -f docker-compose.single-host.yml --env-file /etc/tamiym/secrets.env --env-file ../../../release.env'
dc ps; dc logs --tail 100 api
```

- **Retry a failed commit:** fix the cause (often a secret), then `rm /srv/tamiym/state/failed-sha`.
  The next minute's check deploys it again.
- **Change a secret:** edit `/etc/tamiym/secrets.env`, then `dc up -d --force-recreate api worker scheduler`.
- **Change hostnames (move to the real domain):** point the DNS A records (`@`, `www`, `app`, `admin`,
  `api`) at the reserved IP, edit the hostnames in `/etc/tamiym/deploy.conf` and the URLs in
  `secrets.env`, update the `PUBLIC_*_URL` repository variables (the fronts bake them in at build
  time), then run `Deploy Production`.
- **Backup now:** `systemctl start tamiym-backup.service`; restore with
  `pg_restore --clean --no-owner -d tamiym` inside the postgres container (see
  `infra/runtime/backup/runbooks/postgres-restore.md`).

## First-time host setup

`infra/runtime/deploy/bootstrap.sh` (run once as root after `tofu apply`) adds swap, installs Docker,
creates the files above with generated passwords and keys, and enables the timers. Provider values
(Paystack, SMTP) stay `PLACEHOLDER_*` until the owner fills them in; the API refuses to start until then.

DigitalOcean may block outbound SMTP on new accounts. The firewall allows 465, 587 and 2525; use your
mail provider's 2525 port if the others time out.

## Test mode (no provider accounts yet)

Bootstrapped with `TEST_MODE=1` (`COMPOSE_PROFILES=testmode` in `/etc/tamiym/deploy.conf`):

- Every email the API sends (sign-up codes, password resets, order mail) lands in a Mailpit inbox at
  `https://<admin host>/__mail/`. The login is `MP_UI_AUTH` in `/etc/tamiym/mailpit.env`. Nothing is
  delivered to real mailboxes.
- `PAYSTACK_SECRET_KEY` is a dummy value so the API starts; checkout cannot complete.

Leaving test mode, once the accounts exist:

1. In `/etc/tamiym/secrets.env` set the real `MAIL_*` values (`MAIL_SECURE=false` for port 587 or
   2525, `true` for 465) and the Paystack keys (`sk_test_`/`pk_test_` first, `sk_live_`/`pk_live_`
   at launch).
2. Clear `COMPOSE_PROFILES` in `/etc/tamiym/deploy.conf`, then `dc stop mailpit && dc rm -f mailpit`.
3. `dc up -d --force-recreate api worker scheduler`.
4. In the Paystack dashboard set the webhook URL to `https://<api host>/v1/webhooks/paystack`.

## Test accounts

Customers sign up normally; their code shows up in the Mailpit inbox. Admins are created with the
script in the api image (the admin enrolls TOTP at first login):

```bash
cd /opt/tamiym/releases/$(cat /srv/tamiym/state/current-sha)
docker run --rm --network tamiym-prod_tamiym_internal --env-file /etc/tamiym/secrets.env \
  -e ADMIN_EMAIL=someone@example.com -e ADMIN_PASSWORD='…' \
  $(grep ^API_IMAGE= release.env | cut -d= -f2) \
  node_modules/.bin/ts-node -r tsconfig-paths/register scripts/create-admin-user.ts
```

## SSH access

SSH is open to every address (`ssh_allow_all = true`, TTW-402) and accepts keys only, with fail2ban
banning repeated failures. To give someone access, append their public key to
`/root/.ssh/authorized_keys` on the Droplet; to remove it, delete that line. Keep the default
`ssh_allow_all = false` for any environment without the cloud-init hardening.
