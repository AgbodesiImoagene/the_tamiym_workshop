# TTW-397 — Make the My account e2e tests match one field each

**Epic:** 9 — CI health  
**Status:** Complete  
**Risk:** Low  
**Blocked by:** None  
**Blocks:** None

## Background

`tests/e2e/admin/admin-my-account.comprehensive.spec.ts` (TTW-350) was written before the sign-in email section reached the My account page (`apps/admin/app/admin/account/page.tsx`). That section adds a "New email address" field and a second "Current password" field, so in CI run `51661762201`:

- `getByLabel('Email')` matched two inputs (`account-email` and `account-new-email`): strict mode violation.
- `getByLabel('Current password')` matched two inputs (`account-email-password` and `account-current-password`): strict mode violation.

Once the labels are unambiguous, the third test reaches its real step: the wrong current password makes the API answer 400, which the shared page guard counts as an unexpected console error. The test provokes that answer on purpose.

## Proposal

Test only, no product change, assertions unchanged:

- `getByLabel('Email', { exact: true })`, as `admin-email-change.comprehensive.spec.ts` already does.
- Scope "Current password" to the form that holds the "Change password" button.
- The password test uses its own page with `attachStrictPageGuards` and an `allowConsoleError` limited to `/v1/auth/change-password`; every other console error still fails it (same pattern as `moderation-appeals.comprehensive.spec.ts`).

## Invariants

- The three tests keep checking the same behaviour.
- Only the one expected 400 is tolerated.

## Implementation plan

1. Disambiguate the two labels.
2. Move the password test to a page whose guard tolerates the expected 400.

## Test and observability plan

- Integration/e2e: `admin-my-account.comprehensive.spec.ts` and `admin-email-change.comprehensive.spec.ts`.
- Logs, metrics, traces, and alerts: nothing.

## References

- `tests/e2e/fixtures/test.ts` — `attachStrictPageGuards`, `allowConsoleError`.
- `apps/admin/app/admin/account/page.tsx` — the profile, sign-in email and password sections.

## Acceptance criteria

- [ ] The three My account tests pass on `main`.
- [ ] The email change spec still passes.

## Out of scope

- The other failures of the same CI run: admin users, sidebar (own tickets).

## Design review

Not required for a low-risk ticket.

## Implementation reviews

1. Independent reviewer (read-only, fresh context), 2026-12-24, commit `0f5425c`: **PASS with minor remarks**, no blocking or important finding. No assertion removed; the password form is isolated by its Change password button; the context is closed in a `finally`. Minor: the tolerated console error covers any status from `/v1/auth/change-password` (same compromise as `moderation-appeals.comprehensive.spec.ts`), and `endsWith` would not match a query string. The reviewer ran the admin Jest tests of the counter only; the Playwright evidence below was not replayed by them.

## Verification evidence

- Before (CI): two strict mode violations, then a 400 console error once the labels were fixed locally.
- After: `pnpm exec playwright test tests/e2e/admin/admin-my-account.comprehensive.spec.ts --project=setup --project=chromium-admin` passed (3 tests, 14 with setup); together with `admin-email-change.comprehensive.spec.ts` earlier the label tests passed and the 400 test was the only failure fixed here.
- Not run: full CI on this branch.

## Completion summary

The three My account tests match one field each and tolerate only the expected 400. Merged into local `main` and pushed on 2026-12-24; `Playwright Comprehensive` passed on `6312faa`. No migration. Follow-up: none.
