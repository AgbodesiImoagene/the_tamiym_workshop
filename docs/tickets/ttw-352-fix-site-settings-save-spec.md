# TTW-352 — Fix the real site-settings save spec after the invoice seller fields

**Epic:** 8 — Client review delivery\
**Status:** In review\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

`tests/e2e/admin-settings-writes/site-settings-save.comprehensive.spec.ts` (project
`chromium-admin-settings-writes`) fails on its three viewport runs. Reproduction, on the e2e
database with an unset seller identity: `pnpm exec playwright test tests/e2e/setup tests/e2e/admin-settings-writes --project=setup --project=chromium-admin-settings-writes --no-deps`.

The assertion `expect(first.saved).toMatchObject(first.body)` compares the `PATCH` answer with the
request body. Since TTW-108 the form sends an empty seller field (`invoiceSellerLegalName`,
`invoiceSellerAddress`, `invoiceSellerTaxNumber`) as `""` to clear it, and the API answers `null`
for a field that is not set. The result: expected `""`, received `null` (three fields).
The page itself saves correctly (a manual save in the browser on 2026-12-18 worked; this is an observation, not recorded evidence).

## Proposal

Fix the spec only. The expected answer of a seller field sent as `""` is `null`; every other field
is still compared as before. The fixture `readSiteSettings` already maps `null` back to `""`, so
the fresh-read assertion (`toEqual(first.body)`) is unchanged. Rejected: changing the API or the
form (the `""` → `null` contract is the TTW-108 behaviour), and loosening the assertion to
`expect.anything()`.

## Invariants

- No assertion is removed or weakened: every field of the answer is still checked.
- The spec still restores the settings row it found (`afterEach`).

## Implementation plan

1. In the spec, map a seller field sent as `""` to `null` before `toMatchObject` on the answer.

## Test and observability plan

- Unit/component: none.
- Integration/e2e: the spec itself, three viewports.
- Failure, retry, and concurrency: unchanged; the settings row is restored after each test.
- Logs, metrics, traces, and alerts: none.

## References

- `tests/e2e/admin-settings-writes/site-settings-save.comprehensive.spec.ts` — the fixed assertion.
- `tests/e2e/fixtures/admin-api.ts` — `readSiteSettings` maps a `null` seller field to `""`.
- `apps/admin/app/admin/settings/site/page.tsx` — the form that sends the seller fields.

## Acceptance criteria

- [x] The spec passes on the three viewports.
- [x] Prettier passes on the spec. ESLint does not apply: the root config ignores `tests/e2e` (warning "File ignored").
- [x] Independent implementation review: PASS (see below).

## Out of scope

- The `categories workspace form controls` test (`tests/e2e/admin/catalog-settings.comprehensive.spec.ts`)
  times out because the shared e2e database holds hundreds of categories; it needs its own ticket.
- The other failures of the full e2e run of 2026-12-18 (not investigated).

## Design review

Low risk: implementation review only.

## Implementation reviews

2026-12-19, one independent reviewer (read-only, fresh context), low-risk charter: **PASS**, no blocking finding.

- The fix is minimal and weakens nothing: the answer is still checked with `toMatchObject`, the request body and the fresh read (`toEqual`) are unchanged.
- The API stores `""` as `null` (`trim() || null`) and returns a filled value as is, so the mapping holds whether the row already has a seller identity or not.
- Minor findings, handled here: the manual-check claim is now worded as an observation, and the ESLint criterion states that ESLint does not apply to this file.
- Known limit, not exercised by this test: the API trims, the form does not, so a seller value surrounded by spaces would differ between the request and the answer. The spec only re-sends values read from the database.
- The reviewer did not re-run the tests; the evidence below comes from the author's run.

## Verification evidence

2026-12-18, e2e database `tamiym_workshop_test`, after a fresh `setup` project:

- `pnpm exec playwright test tests/e2e/setup tests/e2e/admin-settings-writes --project=setup --project=chromium-admin-settings-writes --no-deps` → 14 passed, including the three `Admin site settings save (real API)` runs (before the fix: 3 failed).
- `pnpm exec eslint` on the spec: not applicable, the file is ignored by the root config (0 errors, 1 warning).
- `pnpm exec prettier --check` on the spec: passes.

## Completion summary

Not complete: the change is not committed. `docs/tickets/README.md` does not list tickets after TTW-347, so it is not updated.
