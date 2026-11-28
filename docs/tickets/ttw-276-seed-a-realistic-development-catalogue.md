# TTW-276 — Seed a realistic development catalogue

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** High (creates an admin account; database writes)\
**Blocked by:** None\
**Blocks:** None

> Renumbered from TTW-268 on 2026-11-28 (product owner's decision): `main` already held
> another TTW-268, `ttw-268-show-missing-product-page-data.md`. Branch and database names
> with `268` in the history below are the ones used at the time.

## Background

On the developer's Mac, `apps/api/.env`, `.env.local` and `.env.test` all point at
`tamiym_workshop_test`, so development and the API e2e tests share one database. Measured on
2026-11-25: 539 active products, of which 18 have a size option, 1 a colour with a hex and 8 a
`colour` option without a hex; 514 categories, mostly left by tests. The customer product list
therefore shows almost no colour square and no size range. `seed:e2e` cannot run twice
(TTW-210) and does not create a catalogue that looks like a shop.

## Proposal

1. A dedicated development database, `tamiym_workshop_dev`, created and migrated with the
   Prisma CLI. `.env` and `.env.local` point at it; `.env.test` does not change.
2. A new command, `pnpm --filter api seed:dev`, separate from `seed:e2e`, safe to run again.
   It writes six categories (T-Shirts, Long Sleeve T-Shirts, Polos, Hoodies, Sweatshirts,
   Caps), four products each, with colour options (`metadata.hex`), size options, variants,
   stock, NGN base prices, bulk tiers, a front design view with a print area, a generated
   picture, and a customer account. The admin account is created only when
   `DEV_SEED_ADMIN_PASSWORD` is set.
3. Pictures are flat garment drawings made by the script with `sharp` and stored as `data:`
   URLs: no object store, no download, no front-end change. The list thumbnail is 4:3; the
   workshop picture is square, because the workshop stretches it over a square canvas.

Deliberate decisions:

- Prices are in naira: `CurrencyCode` only has `NGN`.
- Caps have one size, "One Size".
- The command refuses a database whose name does not end in `_dev` or whose host is not local.
  There is no override variable.
- The command only creates what is missing. A category, product or account that exists is
  never changed. Each product is written in one transaction, with fixed identifiers prefixed
  `seed-dev-` (changed after the independent review: it first updated existing rows).
- Rejected: `placehold.co` (text rectangles), product photographs (none supplied).

## Invariants

- The command writes nothing to a database that is not a local `_dev` database.
- A second run on a complete catalogue writes nothing; after a deletion it creates only what
  is missing. Rows a developer edited stay as they are.
- A product is written entirely or not at all.
- Nothing is deleted, and `tamiym_workshop_test` is not written to.

## Implementation plan

1. Tests first (guard, catalogue, pictures, writer), failing for the right reason.
2. `apps/api/scripts/dev-seed/`, `scripts/seed-dev-catalogue.ts`, `seed:dev`, Jest roots.
3. Create, migrate and seed `tamiym_workshop_dev`; run the seed twice and count.
4. Point `.env` and `.env.local` at it, restart the development API.
5. Check `GET /v1/products` and the customer product list; document in `docs/11`.

Deviations (2026-11-25):

- Branch `claude/ttw-268-dev-seed-data`, from `main` at `ecdbd71`, renamed
  `claude/ttw-276-dev-seed-data` on 2026-11-28.
- The print area is chosen per garment (`printAreaOf`); a polo prints below its buttons.
- In my own tests, after their first run: `seed-catalogue.spec.ts` now replaces the picture
  renderer (real rendering exceeded the 5 s timeout) and its fake client is no longer
  `async` (lint). No assertion was removed or relaxed.
- The API was checked in process (`createApiApplication` and `supertest`): the preview tool
  could not start a server from the worktree (`EPERM` on `process.cwd`).
- The developer asked for the development API to be restarted: the old process was stopped
  and `npm start` runs in a terminal tab of the application, from the main checkout.

## Test and observability plan

- Unit (API Jest, `scripts/dev-seed` added to `roots`): guard (accepted and refused URLs), catalogue
  (six categories, unique identifiers, slugs and SKUs, valid hex, tiers that do not overlap),
  card summary computed by the production `summarizeProductCard`, pictures (PNG, size),
  writer, on an in-memory database with the unique keys (refusal before any write, links,
  prices and stock, second run, edited rows, deleted product, failure rollback).
- Integration: `apps/api/test/dev-seed.e2e-spec.ts` runs the real command on PostgreSQL in a
  database it creates and drops, so nothing is added to the shared test database. Also the
  real run on `tamiym_workshop_dev`, with SQL counts.
- Logs, metrics: the command prints what it wrote.

## References

- `apps/api/src/products/product-card-summary.ts` — colours, size range and bulk tier.
- `apps/api/scripts/_prisma-script-client.ts` — script database client.
- `apps/api/scripts/seed-e2e-dummy-data.ts` — the e2e seed, unchanged.

## Acceptance criteria

- [x] No admin account gets a password written in the repository: it is created only with
      `DEV_SEED_ADMIN_PASSWORD`.
- [x] The guard refuses `[::1]`.
- [x] An automated integration test runs the real command on PostgreSQL, in a database it
      creates and drops.
- [x] `tamiym_workshop_dev` exists and is migrated; `tamiym_workshop_test` is not written to.
- [x] The seed run twice leaves identical row counts.
- [x] `GET /v1/products` returns `colors` (with hex), `sizeRange`, `bulkTier` and a picture for
      every seeded product.
- [x] The customer product list shows the pictures, colour squares and size ranges.
- [x] Required quality gates pass with evidence recorded below.
- [x] The commands are documented in `docs/11-development-setup.md`.

## Out of scope

- `isBestSeller` and `expressProduction` on seeded products: after TTW-267 reaches `main`.
- A shared colour palette: TTW-266 adds one; reuse it once merged.
- Shipping zones and rates, orders, campaigns, designs.
- Pictures served from object storage are not allowed by `apps/app/next.config.ts`.

## Design review

Reviewer: implementing session (Claude), 2026-11-25. Plan approved by the product owner the
same day (ticket number, new database, env files, generated pictures, naira prices).

- Blast radius: new scripts and tests, one `package.json`, one document, two local gitignored
  env files. No schema, API or front-end change.
- Duplication: reuses the script Prisma client; the e2e seed is test fixtures tied to specs.
- Edge cases: second run; a category already created by hand with the same slug; stock changed
  by orders; production-looking URL.
- Risks: a local Playwright run reuses a running development API, now on another database, so
  development servers must be stopped first (documented). The development password is a
  committed test value, usable only where the guard allows.
- Verdict: ready to implement.

2026-11-28, risk raised to High after review finding 8 (AGENTS.md: admin privileges).
Owner decisions: the admin password comes from an environment variable; `[::1]` is refused,
which removes that accepted case from `guard.spec.ts`. Given in the coordinating session and
relayed to the implementing one. Security points: no committed admin password; at least 8
characters; the value is never printed; refused before any write. Still due for this level:
a security review and integration coverage.

## Implementation reviews

1. 2026-11-25, `/code-review medium`, run inline by the implementing session: **not an
   independent review**. Four findings:
   - Workshop picture stretched (4:3 on a square canvas) — fixed.
   - A second run could add a second thumbnail — fixed.
   - Hand-made rows colliding with a seeded name, slug or tier stop the command — not
     changed, documented in `docs/11-development-setup.md`.
   - The guard accepts `[::1]`, which `pg` cannot connect to (nothing is written) — not
     changed: an existing test expects it to be accepted; decide whether to drop that case.

2. 2026-11-25, independent review by a separate agent that had not written the code
   (read-only). Verdict: **FAIL** (1 blocking, 5 should fix, 5 minor).

| #   | Finding                                                                                  | Disposition (2026-11-28)                                                        |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1   | A re-run after admin edits created duplicate or stale variants and a second default view | Fixed: create only what is missing, one transaction per product                 |
| 2   | `%00` in the database name passed the guard and reached the test database                | Fixed: plain path only, no query parameter but `schema`, no whitespace          |
| 3   | A re-run crashed on edited seeded rows, leaving a partial run                            | Fixed with 1                                                                    |
| 4   | A re-run silently reverted developer edits                                               | Fixed with 1; documented                                                        |
| 5   | The password-leak test could not fail                                                    | Fixed: asserts on the message                                                   |
| 6   | Writer tests accepted wrong data                                                         | Fixed: spec rewritten on a stateful fake that checks links, values and rollback |
| 7   | Variant names reversed compared with the API                                             | Fixed; the 1,237 names of the existing development database updated by SQL      |
| 8   | Committed admin password; risk level (AGENTS.md: admin privileges are high risk)         | Fixed 2026-11-28: password from the environment; risk High                      |
| 9   | `[::1]` accepted but unusable; a tunnel counts as local                                  | Tunnel documented. `[::1]` refused since 2026-11-28 (owner decision)            |
| 10  | `pnpm lint` ignored the new code                                                         | Fixed: added to `lint` and `lint:fix`                                           |
| 11  | A cart stores one inline picture per line and could fill the browser storage             | Not changed (inferred, not measured): follow-up on `apps/app/lib/cart-store.ts` |

3. 2026-11-28, the same independent reviewer on the fixes. Verdict: **PASS**, no blocking
   finding. Then applied, without a further review: R1 the test database now refuses product
   rows written outside the transaction; R2 this ticket updated; R3 accounts are written
   before products, and the refused deletion is documented; R4 `maxWait` raised to 10 s;
   R5 a category is looked up by slug, then name, then identifier. Findings 8, 9 (`[::1]`)
   and 11 stay open; the reviewer holds that 8 blocks completion and merge.

4. 2026-11-28, security review by a separate agent that had not written the code
   (read-only). Verdict: **FAIL** (2 blocking, 4 should fix, 2 minor). Dispositions below; a new security review follows the fixes.

| #   | Finding                                                                                       | Severity   | State                                                     |
| --- | --------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------- |
| S1  | An admin from an earlier version of the command still has a committed password                | Blocking   | Fixed 2026-11-28: account removed                         |
| S2  | No integration coverage of the writer (required for High risk)                                | Blocking   | Fixed: `apps/api/test/dev-seed.e2e-spec.ts`               |
| S3  | The admin password rule is weaker than the application's (`isStrongPassword`)                 | Should fix | Fixed: the rules of `RegisterDto`, and never "password"   |
| S4  | A password written unquoted in `.env.local` can be cut at `#`; the file keeps it              | Should fix | Fixed: typed at a prompt for one run; no environment file |
| S5  | The output says the admin was created when it already existed, and does not flag unsafe cases | Should fix | Fixed: one line per account, warnings, nothing changed    |
| S6  | Some security properties can break with the tests green; the entry script is untested         | Should fix | Fixed: missing tests added; the entry script runs in S2   |
| S7  | The guard accepts database names longer than 63 bytes, which PostgreSQL truncates             | Minor      | Fixed: 63 characters at most                              |
| S8  | A control character plus a malformed `%` makes the guard and `pg` read different hosts        | Minor      | Fixed: printable ASCII only                               |

Proposed integration test: `apps/api/test/dev-seed.e2e-spec.ts` creates its own temporary
`_dev` database, runs the real command against it as a child process, and drops it.

5. 2026-11-28, the same security reviewer on the fixes. Verdict: **PASS** (0 blocking, 0
   should fix, 6 minor). The High-risk integration coverage is judged met, subject to the
   first CI run.

| #   | Minor point                                                                              | State                                                           |
| --- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| M1  | The documented commands could leave the password exported and trimmed it                 | Fixed in `docs/11`: one subshell, tried with a stand-in command |
| M2  | `admin:create` was offered without its limits                                            | Fixed in `docs/11`: limits stated, delete and re-seed otherwise |
| M3  | A code comment overstated what refusing "password" covers                                | Fixed: comment corrected                                        |
| M4  | Two rows are not both inspected when email and identifier differ; three mutants survive  | Open                                                            |
| M5  | Integration test: `afterAll` runs after a refused host; no assertion on the database URL | Open                                                            |
| M6  | The 5-minute CI limit per e2e pass may be exceeded with this spec (inferred)             | Open: read the durations on the first branch run                |

M1 to M3 changed documentation and one comment, after the PASS.

The reviewer also noted one successful sign-in of the removed development admin in the audit
log (2026-11-26, customer surface, loopback), which current code would refuse. On
2026-11-28 the product owner confirmed that sign-in was theirs. How that surface accepted
it was not established.

## Verification evidence

2026-11-25, in the worktree, Node 24.

Tests first:

- `jest scripts/dev-seed` before the code: 4 suites failed (modules absent).
- Before the review fixes: 8 failed, 42 passed (new tests). After them: one polo case still
  failed (print area over a button); fixed, then 4 suites, 50 tests passed.

Gates:

- `pnpm --filter api typecheck` — pass.
- `pnpm --filter api lint` — 0 errors, 14 warnings (it does not cover `scripts/`);
  `eslint scripts/dev-seed scripts/seed-dev-catalogue.ts` — clean.
- `pnpm --filter api test` — 193 suites, 2466 tests passed.
- `pnpm --filter api build` — pass. `prettier --check` on the changed files — pass.
- Coverage: `scripts/` is not part of the coverage report (checked on a `--coverage` run).
- Not run: API e2e and Playwright (no change under `src/`, `test/` or the front ends).

Database:

- `createdb tamiym_workshop_dev`, `prisma migrate deploy` (all applied), `prisma db seed`
  (37 states, 774 LGAs).
- `seed:dev` run five times (the last three through `.env.local`, the last two with the
  review fixes). Row counts identical to the first run: categories 6, active products 24,
  options 48, option values 344, variants 1237, variant links 2474, inventory 1237, prices
  24, bulk tiers 48, media 24, derivatives 48, images 24, image roles 24, views 24, print
  areas 24, template layers 24, users 2. No duplicate slug, SKU or thumbnail.
- With the test database URL the command refuses. `tamiym_workshop_test` holds 0 seeded
  product, category, user or media row.
- `.env` and `.env.local` (main checkout) now name `tamiym_workshop_dev`; `.env.test` is
  unchanged.

API, in process on the development database (repeated after the review fixes):

- `GET /v1/products?limit=100` — 200, 24 items, none missing hex colours, `sizeRange`
  (20 `S-5XL`, 4 `One Size`), 30-item `bulkTier`, picture or price; about 273 kB.
- `GET /v1/categories` — the six categories. `?categorySlug=caps` — 4 items.
- `GET /v1/products/:id` and `/workshop` — 200, 64 variants in stock, view, print area,
  template picture.
- `POST /v1/auth/login` with the development customer — 200.

Pictures: the 24 thumbnails and the six square pictures with their print areas were
looked at.

Browser, 2026-11-25, after the API restart (`GET /v1/health` 200; the list returns the 24
seeded products), `apps/app` on port 3002 from the main checkout, development customer:

- Product list at 1440 px: pictures (none broken), colour squares, size ranges, 30-item
  price; page 2 shows the 12 other products; the Caps tab shows 4 with "One Size". At
  375 px the first card was looked at.
- Product page (Campus Pullover Hoodie): picture, eight colours, S to 5XL. The picture does
  not change with the colour (one picture per product).
- 30 hoodies in the cart: subtotal ₦555,000, the base price. The tier is applied by the
  server price (`pricing.service.ts`), which was not reached: no shipping zone. The item was
  then removed.
- Design Workshop (same product): picture not distorted, visible inside the print area only,
  as decided in TTW-105. Nothing was added or saved.
- Console: two 401 responses, from the session check on the sign-in page before sign-in.

Not verified: a checkout, and a design saved on a seeded product.

2026-11-28, after the independent review:

- New and rewritten tests against the previous code: 13 failed, 45 passed. After the fixes:
  4 suites, 58 tests passed.
- Changes to my own tests: `seed-catalogue.spec.ts` rewritten for the new behaviour; the
  password assertion in `guard.spec.ts` replaced; the writer suite timeout raised to 30 s
  (it exceeded 5 s on a heavily loaded machine).
- `pnpm --filter api typecheck` pass; `pnpm --filter api lint` 0 errors, 14 warnings that
  are not in the new files; `prettier --check` pass.
- `pnpm --filter api test` on a very loaded machine (load average above 100): 2,473 tests
  passed, 1 failed, in `src/users/avatar-image.spec.ts` (decompression bomb case, a file
  this ticket does not touch); that file alone then passed, 8 of 8. An earlier run the same
  day failed 5 writer tests on the 5 s timeout, before it was raised.
- Throwaway database `tamiym_workshop_ttw268_dev` (real PostgreSQL, dropped afterwards):
  run 1 created 6 categories, 24 products, 1,237 variants, 2 accounts; run 2 left every row
  identical; after archiving and renaming a product, deleting and re-coding colours,
  deleting a view, tiers and a thumbnail, renaming a category and changing an email, a run
  left every row identical; a deleted product came back; with a hand-made variant holding
  one of its SKUs the command failed and no row was written; the `%00` URL was refused.
- Development database: names updated, then `seed:dev` kept all 24 products and created
  nothing.

After review 3:

- The two new assertions failed first (category priority, accounts), then 4 suites, 59 tests
  passed. A mutant writing a product with the outer client makes 13 writer tests fail.
- `typecheck` pass; `lint` 0 errors, 14 warnings outside the new files; `prettier --check`
  and `build` pass. The full unit suite was not repeated (only the seed changed).
- Throwaway database (dropped): two runs, every row identical, same counts as before; with a
  failing product the two accounts were written and that product was not.

2026-11-28, owner decisions on findings 8 and 9:

- Tests first: 7 failed, 58 passed. After the change: 4 suites, 65 tests passed.
- Changes to my own tests: `[::1]` moved from the accepted to the refused cases; the writer
  tests about both accounts now pass an admin password.
- `typecheck` pass; `lint` 0 errors, 14 warnings outside the new files; `prettier --check`
  and `build` pass. The full unit suite was not repeated (only the seed changed).
- Throwaway database (dropped): a short password stops the command with nothing written;
  without a password only the customer is created; a later run with a random password adds
  the admin; a `[::1]` URL is refused.
- The admin created by an earlier version of the command in `tamiym_workshop_dev` was
  removed on 2026-11-28, with the product owner's agreement (finding S1).

2026-11-28, after the renumbering: `jest scripts/dev-seed` 4 suites, 65 tests passed;
`typecheck` pass; `lint` 0 errors, 14 warnings outside the new files; `prettier --check`
pass.

2026-11-28, security fixes (S2 to S8):

- `main` (`701ea57`) brought into the branch by fast-forward before the fixes; the branch had
  no commit of its own. The ticket index row was re-added by hand.
- Tests first: unit 19 failed, 70 passed; integration 4 failed, 1 passed. After the fixes:
  unit 4 suites, 89 tests passed; integration 5 of 5, twice.
- A mutant printing the admin password from the entry script makes the integration test fail.
- `pnpm --filter api test` 200 suites, 3,134 tests passed; `typecheck` pass; `lint` 0 errors,
  14 warnings outside the new files; `build`, `prettier --check`, `pnpm docs:validate` pass.
- Integration run: `jest --config ./test/jest-e2e.json --runInBand
--testPathPatterns=dev-seed` with the `.env.test` database URL. Afterwards the test
  database held 0 seeded product and 0 development account, and no temporary database
  remained. The other API e2e suites and Playwright were not run.
- Changes to my own tests: the admin password of the writer spec is made up at each run; the
  summary expectations include the account report; the single bad-colour case became five.

After review 5: `jest scripts/dev-seed` 4 suites, 89 tests passed; `typecheck`, `lint`
(0 errors), `prettier --check` and `pnpm docs:validate` pass. The reviewer ran the
integration test (5 of 5); it was not repeated for the comment change.

2026-11-28, CI on the integration branch (run 46169436129): "API Open Handles" timed out at
360 s with 81 of 82 e2e spec files passed and `app.e2e-spec.ts` left; "API Integration" passed
and `dev-seed.e2e-spec.ts` took 26 s. Deviation approved by the product owner: the budget in
`.github/workflows/ci.yml` is raised to 480 s.

2026-11-28: merged into `main` and pushed (`377f55c`). On that commit, CI (run 46175322967) and
Playwright Comprehensive (run 46175323016) passed.
Statements above saying that push or CI are left are out of date.

## Completion summary

Implemented, reviewed and committed. Left: green CI, then merge and push of `main`. The
development database has no admin: create one with `DEV_SEED_ADMIN_PASSWORD`. Follow-ups:
best seller and express production flags on a few seeded products (TTW-267 is in `main`; the
command does not update existing products), shared palette of TTW-266, cart picture storage
(finding 11), points M4 and M5.
