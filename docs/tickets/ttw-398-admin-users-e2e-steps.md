# TTW-398 — Update two admin users e2e tests to the row actions menu

**Epic:** 9 — CI health  
**Status:** Complete  
**Risk:** Low  
**Blocked by:** None  
**Blocks:** None

## Background

Two tests of `tests/e2e/admin/admin-users.comprehensive.spec.ts` failed in CI runs `51659498251` and `51661762201`, both on a step that no longer matches the page (`apps/admin/app/admin/users/page.tsx`, TTW-349 actions menu):

- `opening a drawer does not re-enable a promotion still in progress` (line 229): after "Confirm", the row shows Confirm and Cancel in place of the actions menu, so `pickAction(..., 'View details')` cannot find the "Actions for ..." button. That replacement is the designed behaviour, and the drawer still opens from a click on the row.
- `an admin suspends an account from its row, then reinstates it` (line 327): the first click on the actions button opens the menu, and the test clicks the same button again before choosing "Suspend", which closes the menu.

## Proposal

Test only, same intent, no product change:

- Open the drawer with a click on the row's role cell while the promotion is pending, and check that the drawer is open before closing it. The assertions about the disabled Confirm button stay.
- Click the actions button again only when the menu is closed (after a reinstatement), then "Suspend".

## Invariants

- The two tests keep checking what their titles say.
- No assertion is removed or weakened.

## Implementation plan

1. Replace the two steps.
2. Run the whole spec.

## Test and observability plan

- Integration/e2e: `admin-users.comprehensive.spec.ts` (all tests).
- Logs, metrics, traces, and alerts: nothing.

## References

- `apps/admin/app/admin/users/page.tsx:324` — Confirm/Cancel replace the actions menu while promoting.

## Acceptance criteria

- [ ] The two tests pass on `main`.
- [ ] No other test of the spec changes.

## Out of scope

- `an organizer with open business cannot become a customer; Cancel changes nothing` (line 370) fails on a local test database whose organiser has no active campaign, but passed in CI: it depends on that database's data, not on this change.
- The sidebar layout failures (own ticket).

## Design review

Not required for a low-risk ticket.

## Implementation reviews

1. Independent reviewer (read-only, fresh context), 2026-12-24, commit `610a6dd`: **PASS**, no blocking or important finding. Intent of both tests preserved (drawer opened from the row while a promotion runs, with one added visibility assertion; the actions menu reopened only when closed). Minor: `isVisible()` does not wait, a menu closing animation could in theory skip the click; no flake seen. The reviewer ran the admin Jest tests of the counter only; the Playwright evidence below was not replayed by them.

## Verification evidence

- Before: both failed in CI and locally (`waiting for getByRole('button', { name: 'Actions for customer.e2e@tamiym.test' })`, then `waiting for getByRole('menuitem', { name: 'Suspend' })`).
- After: `pnpm exec playwright test tests/e2e/admin/admin-users.comprehensive.spec.ts --project=setup --project=chromium-admin --workers=1`: 27 passed, 1 failed (the line 370 test above, a local data difference).
- Not run: full CI on this branch.

## Completion summary

Two admin users tests follow the row actions menu. Merged into local `main` and pushed on 2026-12-24; `Playwright Comprehensive` passed on `6312faa`. No migration. Follow-up: none.
