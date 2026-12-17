# TTW-339 — Show an account's details from the admin Users page

**Epic:** 8 — Client review delivery  
**Status:** In review  
**Risk:** High (new read of personal data by an admin)  
**Blocked by:** None  
**Blocks:** TTW-111, the account deletion ticket (not numbered yet)

## Background

`/admin/users` lists customers and organisers (`apps/admin/app/admin/users/page.tsx`, TTW-313)
but an admin cannot open an account: the row only shows email, name, role, status and join date,
and the only action is **Make organizer**. The API has no `GET /admin/users/:id`
(`apps/api/src/admin/admin-users.controller.ts`).

The product owner asked (2026-12-17): clicking a row opens a drawer from the right with the
account's information, and the table has an actions column. The work is split in three tickets;
this one is the drawer and the column only.

## Proposal

- `GET /v1/admin/users/:id`, permission `users.view`, for customers and organisers only. ADMIN and
  DELETED accounts answer 404, like an unknown id.
- The response is built field by field (never the Prisma record): first and last name, email,
  email confirmation date, phone, role, status, join date, last sign-in; numbers of orders,
  campaigns, designs and payouts; latest organizer application (status, organisation, intended
  use, submission and review dates, the customer-visible reason); postal addresses.
- Excluded: password hash, tokens, sessions, OAuth accounts, `avatarKey`, payout profiles and any
  bank data, the application's admin-only `internalNotes` and reviewer, address geolocation.
- Admin UI: a row click or **View** opens a right drawer (`TeamDetailDrawer`, TTW-319) with
  loading, error and retry states. **Make organizer** (customers, `users.manage`, reason required)
  stays in the row and is also offered in the drawer.
- No Delete or Suspend control: a button without an action is not allowed; they come with TTW-111
  and the account deletion ticket (planned as TTW-340, a number since given to the roles sidebar).

Rejected: returning the details in the list (sends everyone's phone and addresses for a page view);
a separate detail page (the owner asked for a drawer).

## Invariants

- The endpoint never returns an ADMIN or DELETED account.
- No secret, credential, storage key or bank data is ever in the response.
- `GET /admin/users/page` and `GET /admin/users/admins` keep their behaviour and their permission.
- Using a control in a row never opens the drawer by accident.

## Implementation plan

1. Failing API e2e and Playwright tests.
2. Response DTO, service method, controller route (declared after the static routes), permission map.
3. `pnpm openapi:generate`.
4. Drawer component, actions column, row click.

## Test and observability plan

- Unit: `admin-users.service.spec.ts` (mapping, not found).
- Integration: `apps/api/test/admin-user-details.e2e-spec.ts` on real PostgreSQL (401, 403 non-admin,
  403 without `users.view`, 404 admin / deleted / unknown, exact response shape, static routes).
- E2E: new cases in `tests/e2e/admin/admin-users.comprehensive.spec.ts`; existing cases unchanged.
- Logs, metrics, alerts: none new (read only).

## References

- `apps/api/src/admin/admin-users.controller.ts`, `admin-users.service.ts`, `admin-route-permissions.ts`
- `apps/admin/components/team/team-detail-drawer.tsx` — drawer and definition list to reuse.

## Acceptance criteria

- [x] An admin with `users.view` opens any customer or organiser from the Users page and sees the listed information.
- [x] ADMIN, DELETED and unknown ids answer 404; a caller without the permission answers 403.
- [x] The response contains no secret, storage key or bank data.
- [x] **View** and **Make organizer** are in the Actions column; **Make organizer** is also in the drawer.
- [x] Required quality gates pass with evidence recorded below.
- [x] Contracts (Swagger, OpenAPI types) are updated.

## Out of scope

- Suspend and reinstate with data freeze → TTW-111.
- Restorable deletion (90 days), then anonymisation → its own ticket, not numbered yet.
- Writing an audit entry each time an admin views an account: not requested; to decide with the owner.

## Design review

Author's own review (Claude), 2026-12-17, plan approved by the product owner before this session.

- **Blast radius:** one new read-only route; the Users page. No schema or migration.
- **Duplication:** reuses `TeamDetailDrawer`, `DetailList`, `DetailItem`, `AdminStatusBadge` and the existing promotion mutation.
- **Interfaces:** new `AdminUserDetailsDto`; no existing contract changes.
- **Edge cases:** account without phone, address or application; never signed in; account deleted
  or turned admin between the list and the click (404 shown with retry); `:id` must not capture
  `page` or `admins`.
- **Security:** the existing guards (JWT, ADMIN role, `users.view`) apply; explicit field selection,
  so a new column on `User` is never exposed by default. Note: `users.view` now gives access to
  phone numbers and postal addresses, not only names and emails.
- **Verdict:** proceed.

## Implementation reviews

Independent reviewer: a fresh read-only agent (code and security charter), 2026-12-17, static review.

**Iteration 1 — CHANGES REQUIRED.** No authorization or data-exposure defect. Found: greyed-out row
buttons opened the drawer; opening a drawer reset a pending promotion and re-enabled its buttons; a
failed re-read kept showing cached details, and the drawer form stayed after a successful promotion;
a drawer promotion wiped another row's draft; minor focus and accessibility points; test gaps.

**Fixes.** New cases in `admin-users.comprehensive.spec.ts`, seen failing first, then: the Actions
cell is excluded from the row click; no reset while a promotion is pending; a failed read shows the
error instead of cached data; the form is hidden once promoted; another row's draft is kept; the
drawer's reason field takes the focus.

**Iteration 2 — PASS.** Remaining, all low and left as they are:

- cached details show briefly while a re-read of a now deleted account fails (this admin had already seen them);
- focus is lost when a promoted row leaves a filtered list, after the drawer's **Cancel**, and while **Retry** is disabled;
- the success message is mounted already filled, so a screen reader may not announce it;
- drag-selecting text in a row can open the drawer;
- no test for a refused promotion shown in the drawer, nor for the drawer without `users.manage`.

## Verification evidence

Run on 2026-12-17 in the ticket worktree.

- Tests first: `admin-user-details.e2e-spec.ts` failed before the route existed (3 of 5; the 404 and
  static-route cases already held); 4 of the 5 first Playwright cases failed before the drawer existed.
- `pnpm lint`, `typecheck`, `test`, `openapi:check`, `format:check`, `docs:validate`, `playwright:validate`: exit 0.
- `pnpm test`: api 235 suites / 3700, app 80 / 885, admin 19 / 197, web 15 / 108, all passed.
- `pnpm --filter api test:coverage`, `coverage:ratchet`, `coverage:diff` (6/7 changed lines, floor 80%): exit 0.
- API e2e `admin-user-details`, `admin-team-lists`, `admin-roles`, `admin-delete-admin`: 4 suites, 49 passed
  (throwaway database `tamiym_workshop_test_ttw339`). The full API e2e suite was not run.
- Playwright `chromium-admin`, `tests/e2e/admin/admin-users` with setup: 24 passed. No existing case changed.
  The other Playwright specs were not run.
- Browser walkthrough (headless Chromium, built apps, own ports): table, row click, drawer, reason,
  a real promotion confirmed from the drawer, role updated, narrow 390 px width. Screenshots were
  given to the product owner, not committed.

## Completion summary

`GET /v1/admin/users/:id` and, on `/admin/users`, a right-hand account drawer plus a visible Actions
column (**View**, **Make organizer**). Deviations: the status column now uses `AdminStatusBadge`; the
reason field moved to `components/users/organizer-reason.tsx` to serve the row and the drawer. No
migration. Committed and merged into the local `main`, not pushed, so CI has not run. Follow-ups: TTW-111 and the deletion ticket; decide
whether admin views of an account are audited.
