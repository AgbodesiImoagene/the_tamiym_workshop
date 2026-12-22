# Development Environment Setup

This document defines the required local development environment for the monorepo.

## Prerequisites

- Node.js 24 (Active LTS). Install with `nvm` (or equivalent); the repo pins this line in `.nvmrc`.
- pnpm 9, activated through Corepack so it matches `packageManager` in the root `package.json`:

  ```bash
  nvm install
  nvm use
  corepack enable
  ```

  `pnpm install` fails on any other Node or pnpm major because `.npmrc` sets `engine-strict=true`.

- Docker + Docker Compose
- PostgreSQL client tools (optional but helpful)

## Monorepo tooling

- Package manager: pnpm 9 (Corepack)
- Task runner/build cache: turborepo
- Formatting: prettier (read-only check via `pnpm format:check`; mutate with `pnpm format`)
- Linting: eslint via `pnpm lint` (read-only). Intentional autofixes use `pnpm lint:fix`.
- Type checking: TypeScript strict mode
- Coverage: API coverage floors live in `apps/api/coverage-ratchet.json` and are enforced by `pnpm coverage:ratchet`. Changed executable lines under `apps/api/src` must meet `pnpm coverage:diff` (default 80% vs `origin/main`).

### Generated / excluded artefacts

Do not hand-format or lint generated output. Root `.prettierignore` and package ESLint ignores exclude:

- `apps/api/src/generated/**` (Prisma Client)
- `packages/types/src/enums.generated.ts`
- `**/next-env.d.ts`, `dist`, `.next`, `coverage`, `.turbo`, lockfiles

Regenerate Prisma Client with `pnpm db:generate` and enums via `pnpm --filter @tamiym/types generate:enums` rather than editing generated files. CI fails when the committed enums drift from `apps/api/prisma/schema.prisma` (`pnpm enums:check`).

## Local services (Docker Compose)

Required:

- PostgreSQL (primary DB)
  Optional but recommended:
- Redis (jobs / rate-limiting / event workers)
- OpenTelemetry Collector (local traces/metrics routing)

### Suggested docker-compose services

- `postgres`
- `redis`
- `otel-collector`

## Environment variables

- Store env vars per app in `.env.local` files (never commit secrets).
- Provide `.env.example` templates for:
  - `apps/api`
  - `apps/web`
  - `apps/app`
  - `apps/admin`

The customer app needs `NEXT_PUBLIC_S3_PUBLIC_URL` (the API's `S3_PUBLIC_URL`) to show
photos from the file storage: see `apps/app/README.md` (TTW-281).

Minimum API env vars (example names):

- `DATABASE_URL`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `PAYSTACK_SECRET_KEY` (required in production: the API refuses to start without a real value)
- `PAYSTACK_WEBHOOK_SECRET` (or signature verification secret mechanism)
- `S3_ENDPOINT` / `S3_BUCKET` / `S3_ACCESS_KEY` / `S3_SECRET_KEY` (if using S3-compatible storage)
- `OTEL_EXPORTER_OTLP_ENDPOINT` (if using OTel collector)
- `LOG_LEVEL`

## Email in development (Resend, TTW-365)

The sign-up code and other emails are sent by SMTP. By default `apps/api/.env.example` points at a
local catcher (Mailpit on `localhost:1025`). To send real emails with Resend, put these in
`apps/api/.env.local` (never commit it; never paste the key in a ticket, a doc or a chat):

```bash
MAIL_HOST="smtp.resend.com"
MAIL_PORT=465
MAIL_SECURE="true"
MAIL_USER="resend"
MAIL_PASSWORD="<a Resend API key made for development>"
MAIL_FROM='"Tamiym" <onboarding@resend.dev>'
```

Restart the API afterwards (it reads the file at start). Facts to know:

- Without a verified domain, Resend only delivers to the email address of the Resend account, from
  `onboarding@resend.dev`. Sign up with that address to receive the code.
- The free plan allows 100 emails a day.
- Port 465 goes with `MAIL_SECURE="true"`. On 587 the connection starts in clear and upgrades
  (STARTTLS), so `MAIL_SECURE` must be `"false"`. The committed
  `infra/runtime/secrets/.env.example` has 587 with `true`: do not copy that pair.
- A key that was shown in a chat or a log must be deleted in Resend and replaced.

Before production (TTW-147 owns the deployment):

1. Verify the sending domain in Resend (DNS records) and set `MAIL_FROM` to an address on it.
2. Create a separate production API key and store it only in the host's secrets.
3. In production the API refuses to start without `MAIL_HOST`, `MAIL_USER`, `MAIL_PASSWORD` and
   `MAIL_FROM` (TTW-085).

Provider choice and cost: `07-notifications.md`.

## Database & Prisma workflow

- `prisma migrate dev` for local migrations
- `prisma db seed` for sample data (products, categories, admin user)
- Prisma schema changes must include:
  - migration
  - updated seed if relevant
  - tests updated

## Development database and catalogue (TTW-276)

Keep development and tests on two databases: tests leave thousands of rows behind, and the
catalogue becomes unreadable. `.env` and `.env.local` point at a `_dev` database,
`.env.test` keeps its test database.

1. Create the database once. Without Docker (EDB installer on macOS):

   ```bash
   /Library/PostgreSQL/17/bin/createdb -h localhost -U postgres tamiym_workshop_dev
   ```

   With the Compose services:

   ```bash
   docker exec tamiym-postgres psql -U postgres -c "CREATE DATABASE tamiym_workshop_dev;"
   ```

2. In both `apps/api/.env` (Prisma CLI) and `apps/api/.env.local` (the API), set the
   database name of `DATABASE_URL` to `tamiym_workshop_dev`. Do not change `.env.test`.
3. Apply the schema, load the Nigerian states and LGAs, then the catalogue:

   ```bash
   pnpm --filter api exec prisma migrate deploy
   ```

   ```bash
   pnpm --filter api exec prisma db seed
   ```

   ```bash
   pnpm --filter api seed:dev
   ```

4. Restart the API so that it reads the new database.

`seed:dev` writes six categories and 24 active products with colours, sizes, variants, stock,
naira prices, bulk tiers, a front design view and a back one (none for a cap) with their drawn
pictures, plus the account `customer@dev.tamiym.test` (password: `DEV_PASSWORD` in
`apps/api/scripts/dev-seed/seed-catalogue.ts`).

A product that exists is never changed: a database filled before TTW-288 keeps its front-only
products and their smaller print areas. To get the new ones, point `seed:dev` at a new, empty
development database.

The admin account `admin@dev.tamiym.test` is created only when `DEV_SEED_ADMIN_PASSWORD` is
set. It follows the registration rules (at least eight characters with an upper case letter, a
lower case letter, a digit and a symbol) and must not contain the word "password". Give it for
one run only, typed at a prompt that shows nothing, so that it stays out of files and of the
shell history. The parentheses make sure it is gone afterwards, even after Ctrl-C:

```bash
(IFS= read -rs P && DEV_SEED_ADMIN_PASSWORD="$P" pnpm --filter api seed:dev)
```

Do not write it in an environment file: a `#` in an unquoted value cuts it, and the file keeps
it. Sign in at once and enrol TOTP: until then, the first person to sign in with the password
does. The command never changes an account that exists; it warns when the holder of one of
these emails is not the account it creates, or when an admin has the committed password.

To change the password of an admin that exists:

```bash
(IFS= read -rs P && ADMIN_PASSWORD="$P" pnpm --filter api admin:create -- --email admin@dev.tamiym.test)
```

`admin:create` applies no password rule, reads `apps/api/.env`, and keeps the open sessions and
the TOTP enrolment. If someone else may have signed in, delete the account instead and run the
seed again:

```bash
/Library/PostgreSQL/17/bin/psql -h localhost -U postgres -d tamiym_workshop_dev -c "delete from users where email = 'admin@dev.tamiym.test'"
```

- It can be run again: it only creates what is missing. A category, product or account that
  exists is never changed, even if you edited, renamed or erased it. To get a seeded product
  back as new, delete it in the admin and run the command again (the admin refuses to delete
  a product that has orders or designs).
- Each product is written in one transaction. If one fails (for example a variant made by
  hand already uses its SKU), the command stops, that product is not written, and a new run
  carries on once the cause is removed.
- It refuses any database that is not local or whose name does not end in `_dev`, and any
  `DATABASE_URL` with a query parameter other than `schema`. "Local" is what the URL says: do
  not point it at a tunnel to another machine.
- It creates no shipping zone or rate, so a checkout cannot be completed until an admin adds
  them. It creates no order, campaign or design.
- After pulling new migrations, run `prisma migrate deploy` again.
- Stop the development servers before a local Playwright run: Playwright reuses a running
  API, which would read the development database while the fixtures are in the test one.

## Standard dev commands (expected)

The repo should provide these root-level scripts:

- `pnpm dev` — run all apps/services in dev mode
- `pnpm lint` — read-only ESLint across workspaces
- `pnpm lint:fix` — intentional ESLint autofix (not a CI verify command)
- `pnpm test:e2e:smoke` — Chromium Playwright smoke across `web` / `app` / `admin` (requires build + test DB seed; see `tests/e2e/README.md`)
- `pnpm test:e2e:matrix` — Playwright full matrix: Chromium (web, app, admin, journeys), Firefox, WebKit, mobile Chromium (Pixel 5) and mobile WebKit (iPhone 13) web projects, accessibility and visual baselines. CI runs it nightly and on manual dispatch (`.github/workflows/playwright-matrix.yml`)
- `pnpm format:check` / `pnpm format`
- `pnpm typecheck`
- `pnpm test` — unit tests
- `pnpm test:integration` — API integration/e2e (`pnpm --filter api test:e2e`); requires Postgres test DB + Redis and `apps/api/.env.test` (see `.env.test.example`)
- `pnpm test:coverage` — full coverage run
- `pnpm coverage:ratchet` — fail if API aggregate coverage drops below committed floors
- `pnpm coverage:diff` — fail if changed API executable lines are under the diff-coverage floor
- `pnpm migrations:check` — fail if `schema.prisma` and the migrations disagree; needs PostgreSQL and a dedicated shadow database (see `database-only-objects.md`)
- `pnpm verify` — local composite of the release-facing unit/format/coverage/build gates; needs PostgreSQL for `pnpm migrations:check` (integration runs in CI’s API Integration job)
- `pnpm db:migrate`
- `pnpm db:seed`
- `pnpm db:generate` — required before `pnpm typecheck` and `pnpm build` (Prisma Client is gitignored)

### API integration harness (TTW-003)

1. Copy `apps/api/.env.test.example` → `apps/api/.env.test` and point `DATABASE_URL` at a dedicated DB whose name matches `/test|e2e/i` (e.g. `tamiym_workshop_test`).
2. Set `REDIS_DB=15` (or another unused logical DB) so teardown can `FLUSHDB` safely.
3. Apply schema: `pnpm --filter api exec prisma migrate deploy` (globalSetup also does this).
4. Existing non-empty developer DBs that predate the baseline migration need a one-time `prisma migrate resolve --applied 20260819100000_baseline` before `migrate deploy`.
5. Run `pnpm --filter api test:e2e` (sets `NODE_OPTIONS=--experimental-vm-modules` for Prisma 7). Open-handle proof: `node scripts/quality/prove-e2e-open-handles.mjs`. It stops after 120 s by default, so on a slow machine raise `E2E_OPEN_HANDLE_TIMEOUT_MS`.

## Running apps locally

- `apps/api` runs on `http://localhost:3001` (example)
- Swagger UI: `http://localhost:3001/docs`
- `apps/web`: `http://localhost:3000`
- `apps/app`: `http://localhost:3002`
- `apps/admin`: `http://localhost:3003`

(Exact ports can differ; they must be documented and consistent.)

## Development standards (must follow)

- Every backend module must include tests (unit + integration where applicable).
- All payment/webhook handlers must be idempotent and tested.
- Any admin mutation endpoint must be authorization-tested.
- Keep fixtures and factories for tests to avoid repetitive setup.

## Seed data expectations

Seed data must enable E2E sanity checks:

- At least 10 products across 2–3 categories
- Variants with size/color combinations
- 1 admin user (credentials documented in `.env.example` notes)
- A sample fundraiser campaign
- A sample design object (structured layers)
