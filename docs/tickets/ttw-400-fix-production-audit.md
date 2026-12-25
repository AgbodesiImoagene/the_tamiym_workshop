# TTW-400 — Make the Production Audit job green again

**Epic:** 9 — CI health  
**Status:** In review  
**Risk:** High  
**Blocked by:** None  
**Blocks:** None

## Background

The CI job "Production Audit" (`pnpm audit:prod` = `pnpm audit --prod --audit-level=high`, `package.json`) fails on `main` at commit `6312faa`. It is the only red job. Reproduced on 2026-12-24 before any change: **48 advisories — 4 high, 39 moderate, 5 low**, 0 critical.

### High advisories (these fail the job)

| Advisory                                                              | Package          | Path                                              | Fixed in | Kind                                                                                                                                                                 |
| --------------------------------------------------------------------- | ---------------- | ------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GHSA-42h4-gpjh-8xhf (many nodes from deeply nested or wide documents) | `domutils@3.2.2` | `api > sanitize-html@2.17.2 > htmlparser2@10.1.0` | 4.1.0    | transitive of a direct dependency (`sanitize-html`)                                                                                                                  |
| GHSA-67qx-9g9r-35qr (nested feed items multiply media objects)        | `domutils@3.2.2` | same                                              | 4.1.0    | same                                                                                                                                                                 |
| GHSA-f763-mv98-7rv9 (SQL injection under `NO_BACKSLASH_ESCAPES`)      | `mysql2@3.24.6`  | `api > @prisma/client > prisma@7.3.0 > mysql2`    | 3.25.0   | transitive. The root override `mysql2: ^3.22.0` allowed the fix but the lockfile stayed on 3.24.6. The API uses `@prisma/adapter-pg`, so `mysql2` is never executed. |
| GHSA-wp8c-jm64-5g84 (DoS, incorrect low-surrogate handling)           | `parse5@7.3.0`   | `app > fabric@7.4.0 > jsdom@26.1.0`               | 8.1.1    | transitive. `jsdom` is an optional dependency of `fabric`; `fabric` is only imported in the browser (`WorkshopCanvas.tsx`).                                          |

### Moderate / low advisories (information; fixed here where the fix stayed in range)

- `sanitize-html` (8 moderate, fixed ≥ 2.18.2) and `domutils` (5 moderate): same chain as above.
- `hono` (≈17, low and moderate) and `@hono/node-server` (4): `api > prisma > @prisma/dev`. A Prisma development tool, not used at runtime.
- `qs` (5, via `express@5.2.1`), `protobufjs` 8.7.2 (3, via OpenTelemetry gRPC exporters), `semver` (2), `ajv`, `uuid`, `js-yaml` 5.3.0, `cron-parser`, `fast-copy`, `valibot`, `@babel/core`, `@opentelemetry/instrumentation-http`: one advisory each.

Full list: `pnpm audit --prod --json`.

## Proposal

1. **`sanitize-html` `^2.17.2` → `^2.19.0`** (direct dependency of `apps/api`). It requires `htmlparser2@12`, which pulls `domutils@4.1.2`. This closes both high `domutils` advisories, the 5 moderate `domutils` ones and the 8 `sanitize-html` ones. Only user: `AdminEmailBroadcastService` (`apps/api/src/admin/admin-email-broadcast.service.ts`, `sanitizeHtml(dto.htmlBody, …)`).
   - The new chain (`htmlparser2`, `domutils`, `domhandler`, `dom-serializer`, `domelementtype`, `entities`) is **ESM-only**. `sanitize-html` itself stays CommonJS and loads it with `require()`. Node ≥ 22.12 supports that natively and the repository requires Node `^24.0.0`, so runtime and `nest build` output work (checked: `node -e "require('sanitize-html')"`). Jest 30 cannot `require()` ESM, so `apps/api` unit tests got a `transformIgnorePatterns` that lets `ts-jest` transform just those six packages.
2. **`mysql2` override raised to `^3.25.0`** (root `package.json`), then re-resolved by pnpm (3.27.0).
3. **`"fabric>jsdom": "^28.1.0"` override** (root `package.json`): `jsdom@28` uses `parse5@8`. The override is scoped to `fabric`, so Jest's own `jsdom@26` (dev) is untouched.
4. **Moderate/low** (note: the existing open overrides `hono >=4.12.4` and `@hono/node-server >=1.19.10` let this re-resolution jump `hono` 4.13.3 → **5.0.5** (a major) and `@hono/node-server` 2.1.1 → 2.2.0; both are reachable only through `prisma > @prisma/dev`, the `prisma dev` development tool, never run in production; `hono` 5 needs Node ≥ 22.12, fine with Node ^24): `pnpm update -r --depth Infinity hono @hono/node-server qs protobufjs semver ajv uuid js-yaml cron-parser fast-copy valibot @babel/core @opentelemetry/instrumentation-http`. This only re-resolves inside the ranges already allowed (the existing open-ended overrides `hono >=4.12.4`, `@hono/node-server >=1.19.10`, …).

Rejected: lowering `--audit-level`, `ignoreGhsas` or any audit exception (nothing is masked); hand-editing `pnpm-lock.yaml` (every lockfile change comes from pnpm).

## Invariants

- The broadcast e-mail body is still sanitized with the same options: scripts, event handlers and `javascript:` links removed; layout tags and attributes kept; a body empty after sanitizing is refused (400).
- `--audit-level=high` unchanged; `pnpm audit:prod` exits 0.
- No application source change (only a test, test config and dependency manifests).

## Implementation plan

1. Characterization test of the sanitization on the old version (done, green before the bump).
2. Bump `sanitize-html`; make Jest able to load its ESM chain.
3. Raise the `mysql2` override; add the `fabric>jsdom` override.
4. Re-resolve moderate/low advisories inside their ranges.
5. Run all gates, then the independent reviews.

## Test and observability plan

- Unit: `admin-email-broadcast.service.spec.ts` — three new tests ("HTML sanitization (TTW-400 characterization)"), written and passing on `sanitize-html@2.17.2` before the bump.
- Integration/e2e: API e2e suites that boot the whole app (the admin module imports `sanitize-html`), `.env.test`, `REDIS_DB=15`. Playwright smoke, because `jsdom` (for `fabric`) and `@babel/core` changed for `apps/app` (`@babel/core` 7.28.6 → 7.29.21 also changes the peer keys of `next`, `styled-jsx` and `ts-jest` in the lockfile).
- Failure/retry/concurrency: not applicable (no runtime behaviour change).
- Observability: the CI job "Production Audit" is the control.

## References

- `package.json` — `audit:prod`, `pnpm.overrides`.
- `apps/api/src/admin/admin-email-broadcast.service.ts:93` — only use of `sanitize-html`.
- `apps/app/components/workshop/WorkshopCanvas.tsx:627` — dynamic `import('fabric')`.

## Acceptance criteria

- [x] `pnpm audit:prod` exits 0 (no high or critical advisory).
- [x] No audit exception; threshold unchanged.
- [x] `pnpm install --frozen-lockfile`, typecheck, lint, format:check, test, build, openapi:check green.
- [x] Related API e2e suites and Playwright green (API e2e: green except the known flaky suites, see the evidence).
- [x] Ticket updated, independent review PASS (review 1 FAIL on the ticket only, fixed; review 2 PASS).

## Out of scope

- The remaining moderate advisories that need a newer direct dependency (see the Completion summary) → a later ticket if the product owner wants them closed.

## Design review

- Reviewer: the implementing session (self), 2026-12-24, before applying the changes; the independent reviewer then re-checked it (see below).
- Blast radius: `sanitize-html` has one user (`AdminEmailBroadcastService`, line 93); `mysql2` is never executed (the API uses `adapter-pg`); `jsdom` under `fabric` is optional and `fabric` is imported only in `'use client'` code; the rest are transitive packages of dev tooling or already-ranged updates.
- Duplication: no other HTML sanitizer in `apps/` (grep).
- Interfaces/edge cases: the new `sanitize-html` chain is ESM-only; runtime is fine on Node ≥ 22.12 (repo: `^24.0.0`, `.nvmrc` 24, Dockerfile 24), Jest 30 is not (handled, see Implementation reviews).
- Risks: supply chain (many lockfile changes) → lockfile produced only by pnpm, diff reviewed for new packages and git/tarball URLs; behaviour of the sanitizer → characterization test written first.
- Test plan: as above. Verdict: PASS to implement.

## Implementation reviews

**Review 1 — independent reviewer (read-only), 2026-12-24.** Verdicts: security/supply chain PASS, sanitize-html regression PASS, tests PASS with a reservation (e2e stub), ticket accuracy FAIL, overall FAIL until the ticket was completed. No code or lockfile change requested. Findings and fixes:

- MAJOR, empty review/evidence/summary sections → filled in this version.
- MAJOR, the remaining moderate advisories not recorded → recorded in the Completion summary with a reason and a review date.
- MEDIUM, "48 advisories" not re-verifiable → the original `pnpm audit --prod --json` output was saved before any change (scratchpad `audit.json`: `{'info': 0, 'low': 5, 'moderate': 39, 'high': 4, 'critical': 0}`), and the four high advisories were listed with their paths in the Background.
- MEDIUM, `hono` 4 → 5 major not flagged → flagged in the Proposal.
- MINOR, Playwright wording → reworded.
- INFO/reservation, stub e2e: the only e2e on `/v1/admin/notifications/email/broadcast` are `admin-platform-permissions.e2e-spec.ts:85` (dry run, returns before sanitizing) and `:348` (403); none runs the real sanitizing, before or after this ticket. The stub throws loudly if called, so it cannot hide a result. A real non-dry-run broadcast e2e is a follow-up, not done here.

**Review 2 — independent reviewer (read-only), 2026-12-24: PASS.** Review 1 fixes confirmed; `pnpm audit --prod` re-run (6 moderate, 0 high); file list and diffs match the ticket. Three reservations, fixed in this version: (a) the `@opentelemetry/instrumentation-http` line claimed too much — it is active in production, now worded as such and made the first priority of the follow-up; (b) the `cron-parser` and `semver` reasons were imprecise, now exact; (c) the "e2e green" box and the ticket/README status are aligned. Not re-run by the reviewer (no database, Redis or ports): typecheck, lint, tests, build, Playwright; those are the implementer's recorded outputs above.

## Verification evidence

All run in the ticket worktree on 2026-12-24, Node v24.22.1.

- Before the change: `pnpm audit:prod` → `48 vulnerabilities found — 5 low | 39 moderate | 4 high`, exit 1.
- Characterization tests first: `npx jest src/admin/admin-email-broadcast.service.spec.ts` on `sanitize-html@2.17.2` → 6 passed (3 existing + 3 new). After the bump, with the Jest `transformIgnorePatterns`: 6 passed. Without it: `SyntaxError: Cannot use import statement outside a module` (htmlparser2@12), which is why the config was added.
- `pnpm install --frozen-lockfile` → exit 0.
- `pnpm audit:prod` → `6 vulnerabilities found — Severity: 6 moderate`, exit 0 (0 high, 0 critical). The threshold is unchanged and there is no exception or `ignoreGhsas`.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm openapi:check` → exit 0.
- `pnpm test` → api 264 suites / 4150 tests, app 94 / 1018, admin 35 / 339, web 25 / 217, all passed. One earlier run showed a single `openapi-contract.spec.ts` failure (`Connection is closed` from Redis while another job was running); it passed alone (twice) and in the next full run.
- API e2e (`.env.test`, `REDIS_DB=15`): `admin-platform-permissions` (92 tests) and `notification-dead-letter-replay` pass. Run as in CI (`--shard=1/2` and `2/2`): 64 of 65 suites passed in each half, with one different failing suite each (`admin-catalog-pricing-permissions`, `admin-queues-pagination`). **These suites are flaky in this environment and not because of this ticket**: the same 5-suite batch failed 3 times out of 6 on the untouched starting commit (a throw-away worktree of `HEAD`, without any change of this ticket), after passing 5 times earlier; with this change it passed or failed at random in the same way. Each suite passes when run alone. Failures are 403/404 mismatches on permission checks, not related to the changed dependencies. A single run of all 130 suites in one process ran out of memory (V8) after 111 suites; CI runs two shards for that reason. The flakiness is not fixed here (follow-up).
- Playwright smoke: `NEXT_PUBLIC_API_URL=http://localhost:3103/v1 pnpm build --force`, `pnpm --filter api seed:e2e`, then `PLAYWRIGHT_API_URL=http://localhost:3103 PORT=3103 REDIS_DB=15 pnpm test:e2e:smoke` → **48 passed (1.1m)**. The developer's API on 3001 was not touched; no server was left running.
- `git diff --name-only`: `apps/api/package.json`, `apps/api/src/admin/admin-email-broadcast.service.spec.ts`, `apps/api/test/jest-e2e.json`, `docs/tickets/README.md`, `package.json`, `pnpm-lock.yaml`; new: `apps/api/test/stubs/sanitize-html.ts` and this ticket. No application source file changed.

## Completion summary

Shipped (not committed yet): `sanitize-html` ^2.19.0, override `mysql2` ^3.25.0, override `fabric>jsdom` ^28.1.0, in-range lockfile re-resolution for the moderate/low advisories. `pnpm audit:prod` is green (0 high). Deviations from the plan: Jest unit config and the e2e config both needed work for the ESM-only chain (unit: `transformIgnorePatterns`; e2e: a loud stub, see Review 1); the moderate/low update also moved `hono` to 5.x (dev tool only).

**Remaining advisories (all moderate, not exploitable in production as far as read; review by 2027-01-15):**

| Advisory                                                                          | Package in the lockfile | Path                                                       | Why left                                                                                                                                                                                                                                                                                                                                                                                                       | Fix needs                                                               |
| --------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| GHSA-w5hq-g745-h8pq (`uuid` missing buffer bounds check in v3/v5/v6 with a `buf`) | `uuid` 11.1.0 and 9.0.1 | `bullmq`, `@nestjs/bullmq`, `google-auth-library > gaxios` | pinned by those packages; the app does not call `uuid` v3/v5/v6 with a buffer                                                                                                                                                                                                                                                                                                                                  | newer `bullmq` / `google-auth-library`                                  |
| GHSA-rfgr-cjwv-66j6 (`semver` ReDoS)                                              | `semver` 7.7.3          | `bullmq`, `@nestjs/bullmq`                                 | pinned; used only inside `bullmq`; no user input reaches `semver`                                                                                                                                                                                                                                                                                                                                              | newer `bullmq`                                                          |
| GHSA-r9w7-75q6-r884 (`cron-parser` field expansion)                               | `cron-parser` 4.9.0     | `bullmq`                                                   | pinned; the app uses no `bullmq` repeat/scheduler option: every cron is a literal `@Cron(...)` of `@nestjs/schedule` (14, none from a user or from config), so `cron-parser` 4.9.0 is probably never called                                                                                                                                                                                                    | newer `bullmq` (cron-parser 5)                                          |
| GHSA-3v2p-hm54-8qcq (`@opentelemetry/instrumentation-http`)                       | 0.221.0                 | `@opentelemetry/auto-instrumentations-node@0.79.0`         | pinned by the meta-package. **Active in production** (`apps/api/src/observability/otel.ts:7`). The advisory: the inbound (server) span exports the raw query string (`url.query`) without redaction, so credentials in inbound URLs (presigned signatures, SAS tokens) would reach the tracing backend; `redactedQueryParams` does not help. Risk is limited to what our inbound URLs carry; not audited here. | newer `auto-instrumentations-node`; **first priority of the follow-up** |
| GHSA-5qjj-4xww-7phc (`valibot` flatten)                                           | 1.2.0                   | `prisma > @prisma/dev`                                     | development tool, not run in production                                                                                                                                                                                                                                                                                                                                                                        | newer `prisma`                                                          |

pnpm counts these as 6 because `uuid` appears in two versions. A follow-up ticket should bump `bullmq`, `@nestjs/bullmq`, `@opentelemetry/auto-instrumentations-node` and `prisma`, which are direct dependencies and a bigger change than this ticket.

Follow-ups: (1) bump the four direct dependencies above, `auto-instrumentations-node` first (and check which query strings our inbound URLs carry); (2) a real non-dry-run e2e for the admin broadcast sanitizing (and removal of the stub); (3) the flaky API e2e suites (`admin-catalog-pricing-permissions`, `admin-queues-pagination`, `admin-change-history`, `design-content-validation`, `bulk-pricing-quantity-limits`) in this environment. Not pushed, not merged.
