# TTW-401 — Deploy production on one low-cost Droplet with CI/CD

**Epic:** 06 — Production infrastructure as code  
**Status:** In review  
**Risk:** High  
**Blocked by:** None (go-live needs the owner's Paystack and SMTP values)  
**Blocks:** None

## Background

The infrastructure code (TTW-060 to TTW-068) was complete, but nothing had been applied: no Droplet,
database, buckets or DNS. CI built images without pushing them, and no workflow deployed. Gaps found
on the way:

- Production requires ClamAV (`apps/api/src/config/env-validation.ts` `requiredProductionEnvVars`),
  but `docker-compose.prod.yml` had no ClamAV service.
- `docker/Dockerfile.next` did not take `NEXT_PUBLIC_WEB_URL`, `NEXT_PUBLIC_CUSTOMER_APP_URL` or
  `NEXT_PUBLIC_ADMIN_APP_URL`, so built fronts linked to `localhost` (e.g. "Forgot password?").
- `infra/runtime/secrets/.env.example` missed `NOTIFICATION_UNSUBSCRIBE_SECRET`,
  `SIGNUP_CODE_HMAC_KEY` and `DESIGN_SHARE_PUBLIC_ORIGIN`, all required in production.
- The Cloud Firewall allowed no SMTP egress, so mail could never be sent.

The owner asked for production at minimum cost.

## Proposal

- **Single host, ~29 USD/month:** PostgreSQL 16 and ClamAV run in Compose on the 4 GiB Droplet
  (`infra/runtime/compose/docker-compose.single-host.yml`). `enable_managed_postgres` (default
  `true`, set `false` for production) makes Managed PostgreSQL optional; switching back later is a
  `DATABASE_URL` change. Rejected: Managed PostgreSQL (+15 USD/month) and an 8 GiB Droplet
  (+24 USD/month) until real load needs them.
- **Pull-based CD:** `Deploy Production` builds and pushes images to GHCR, waits for approval in the
  `production` environment, then records a GitHub deployment (environment `droplet`). The Droplet
  polls the public deployments API (ETag, so unchanged answers cost no quota) and runs the commit's
  own `infra/runtime/deploy/deploy.sh`. A branch was rejected: `GITHUB_TOKEN` may not move a ref
  across commits that change workflow files.
- **Test mode** (`TEST_MODE=1`): Mailpit catches all mail, Paystack gets a dummy key, until the
  owner has provider accounts.
- **API image fix:** `docker/Dockerfile.api` ran `dist/main.js` from `/app`, where pnpm's layout
  leaves the api dependencies unreachable, and omitted `prisma.config.ts`. It now runs from
  `/app/apps/api` and carries the Prisma config, scripts and shared tsconfig. Rejected: SSH from GitHub Actions, which would
  need port 22 open to GitHub's address ranges (forbidden by `assert-network-invariants`) or a
  DigitalOcean token in CI.
- **Backups:** pre-migration dump on the host (last 5) plus a nightly `pg_dump` to the private
  `ttw-prod-backups` bucket with 30-day expiry. Deviation from TTW-067's "encrypted off-provider"
  target: the dumps stay in DigitalOcean, in a private bucket under a dedicated key.
- **Least-privilege database roles:** `tamiym_migrator` (schema owner, migrations only) and
  `tamiym_app` (data read/write) per TTW-065.

## Invariants

- No secret value in git, images, OpenTofu state/outputs or CI logs. The DigitalOcean token and SSH
  keys never enter GitHub.
- SSH is never open to `0.0.0.0/0`; PostgreSQL, Valkey and ClamAV are never published.
- Migrations run once per release, before new app containers start, and never on container boot.
- A release that does not become healthy never stays live: the previous release is restarted.

## Implementation plan

1. OpenTofu: optional Managed PostgreSQL, backups bucket with lifecycle, SMTP egress (465/587/2525).
2. Compose overlay: PostgreSQL, ClamAV (`ConcurrentDatabaseReload no` to fit memory), proxy
   hostnames, `/__release.json` status route in the Caddyfile, `APP_VERSION` per release.
3. Host tooling in `infra/runtime/deploy/`: `bootstrap.sh`, `poll.sh`, `deploy.sh`, `backup.sh`,
   `db-roles.sql`, systemd units.
4. `.github/workflows/deploy-production.yml`; Dockerfile.next build args; secrets template.
5. Runbook `docs/runbooks/production-deploy.md`.
6. Live: `tofu apply`, bootstrap the Droplet, GitHub environment and variables, first deploy.

## Test and observability plan

- `bash infra/scripts/validate-all.sh` (format, policy, validate).
- `docker compose config` on prod + single-host overlay.
- Live: first deploy through the workflow, `/v1/health/ready`, the three fronts, a forced failed
  release to prove rollback, and one backup upload.
- Deploy state at `https://<api>/__release.json`; logs in `journalctl -u tamiym-deploy.service`.

## Acceptance criteria

- [x] Production infrastructure applied (Droplet, reserved IP, VPC, firewall, buckets).
- [x] Droplet bootstrapped; generated secrets on the host only.
- [x] `Deploy Production` deploys a green `main` commit after approval.
- [x] API, web, app and admin answer over HTTPS.
- [ ] Owner fills Paystack and SMTP values; DNS for `thetamiymworkshop.com` points at the reserved IP.

## Out of scope

- Managed PostgreSQL, off-provider encrypted backups, external monitoring/alerting (TTW-066 destination).
- Staging environment.

## Design review

Owner request 2026-12-26: "set up everything ... keep costs to a minimum". Blast radius: new files plus
additive changes to Dockerfile.next, Caddyfile, the firewall module and the production env root.
Nothing else in the repo was deployed before, so there is no existing deployment to break.

## Implementation reviews

1. Independent review (2026-12-26), blockers fixed: ClamAV `command` disabled clamd (now
   `CLAMD_CONF_ConcurrentDatabaseReload`); `/__release.json` 404 (rewrite added); api image could not
   resolve dependencies; S3 placeholders. High/medium fixed: workflow-level concurrency cancelled
   waiting runs; branch move vs workflow-file guard (deployments API); no ERR trap; `MAIL_SECURE=true`
   on 587; `pg_isready` over the socket; OTel exporting to a missing collector; Docker restart on
   every bootstrap. Verified sound: flock across exec, sparse fetch, Compose env-file/merge
   semantics, `db-roles.sql` against postgres:16 with the real migration shapes.

## Verification evidence

- `bash infra/scripts/validate-all.sh` → `all infra validations passed`.
- `tofu apply` (production) → 11 resources added, 0 changed, 0 destroyed.
- Rehearsal on the Droplet with the fixed api image: data services healthy in 46 s,
  `db-roles.sql` applied, `All migrations have been successfully applied.`, api/worker/scheduler
  healthy, `/v1/health/ready` → `{"status":"ok","database":"connected","redis":"connected"}` as
  `tamiym_app`.
- Branch CI run 51937170799 → success; main CI run 51938650726 → success.
- Deploy Production run 51939696170 → success: approval, deployment record for `82184bb7`, Droplet
  status `deployed` 2 min 15 s after pickup, smoke check green.
- External: `https://api.46-101-67-31.sslip.io/v1/health/ready` ok; www/app/admin 200; apex 301 to
  www; `/__mail/` 401 without login.
- Sign-up through the real flow (code email → Mailpit → `register/verify` 201), password reset
  (200) and customer login (200) verified; admin created with `create-admin-user.ts`.
- Memory after deploy: about 1.5 GiB used by containers (ClamAV 756 MiB, api/worker/scheduler about
  175 MiB each, fronts about 55 MiB each); 1.2 GiB host memory available.

## Completion summary

Pending.
