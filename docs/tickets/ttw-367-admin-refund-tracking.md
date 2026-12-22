# TTW-367 — Let admins follow customer refunds in one place

**Epic:** Orders and payments
**Status:** Complete
**Risk:** High
**Blocked by:** None
**Blocks:** None

## Background

An admin can create a refund and read the refunds of one order, but only from the order detail page
(`apps/admin/app/admin/orders/[id]/page.tsx`). There is no list of refunds across orders, and the order
list (`apps/admin/app/admin/orders/page.tsx`) has no refund filter. To follow a refund that is still
in flight or has failed, an admin has to open orders one by one.

The API has one list of refunds, `GET /analytics/drilldowns/refunds`
(`apps/api/src/analytics/analytics.controller.ts`, `drilldownRefunds` in `analytics.service.ts`). It is
built for the analytics screens, not for follow-up:

- it follows the analytics filters (`resolved.refundWhere`) and, per its own summary, lists succeeded
  refunds only; the statuses an admin must watch (`INITIATED`, `PROCESSING`, `NEEDS_ATTENTION`,
  `FAILED`) are not what it is for;
- it returns no reason and no creation date;
- the admin app does not call it.

The `Refund` model already holds what is needed: status, amount, currency, reason, provider reference,
order, dates (`apps/api/prisma/schema.prisma`, model `Refund`, enum `RefundStatus`).

## Proposal

1. **API:** a read-only `GET /admin/refunds` in its own controller, newest first (`createdAt desc, id
asc`), on the shared pagination (TTW-354, `PageQueryDto`, `paginate()`, `@ApiPaginatedResponse`).
   Filters: `status` (a `RefundStatus`, or `open` for every refund still in flight:
   `INITIATED`, `PROCESSING`, `NEEDS_ATTENTION`) and `q` (order id, provider reference or customer
   email, substring). Rows return an explicit response DTO: id, order id, customer (id, email, names),
   amount, currency, status, note, provider reference, created, updated and settled dates. No raw
   Prisma record.
2. **Admin:** a dedicated "Refunds" page at `/admin/refunds` (decided at design review) with a status
   filter, search, the shared pagination (`useUrlPage`), loading/empty/error/unauthorized/retry states,
   and a link to the order. Menu entry "Refunds" right after Orders.
3. Permission: `orders.view` for the route and the menu entry (decided at design review).

Rejected: reusing the analytics drill-down. Its filters and success-only scope would have to change
and would alter the analytics screens.

## Invariants

- Read-only: no refund is created, changed or retried from this screen.
- Only admins with the permission see the menu entry and get data; the API refuses the call otherwise.
- Amounts come from the stored decimal values, never floats; no card or bank data in the response.
- The response contains no tokens or provider secrets.
- Analytics drill-down behaviour is unchanged.

## Implementation plan

1. Design review (permission, page vs filter, response shape, indexes: `Refund.status` is indexed).
2. API tests first, then: query DTO, response DTO, a read-only list service in the orders module
   (a new file: `refunds.service.ts`, which moves money, is not touched), `AdminRefundsController`,
   the `GET /admin/refunds` line in `admin-route-permissions.ts`, full Swagger; then
   `pnpm openapi:generate`.
3. Admin: `listAdminRefunds` in `lib/dashboard.ts`, page `app/admin/refunds/page.tsx`, menu entry
   (`AdminNavKey` `refunds`) in `components/admin-shell.tsx` with `orders.view`.
4. Playwright acceptance and PRD manifest update (`pnpm playwright:validate`).
5. Update this plan if reality differs.

## Test and observability plan

- Unit/component: service filters (`status`, `open`, `q`) and ordering; admin page states; menu entry
  hidden without `orders.view`.
- Integration/e2e: real Postgres, one refund per status and several sharing one `createdAt`, paginated
  with no repeat or gap; an admin without `orders.view` gets 403; a customer gets 403; the route is
  listed in `admin-route-permissions.ts` (the existing spec enforces it); the admin page journey from
  menu to the order.
- Failure, retry, and concurrency: invalid status returns 400; a cursor past the end
  returns an empty page.
- Logs, metrics, traces, and alerts: no new metric; no PII in logs.

## References

- `apps/admin/app/admin/orders/[id]/page.tsx` — refunds only per order.
- `apps/api/src/analytics/analytics.controller.ts` — `drilldowns/refunds`.
- `apps/api/prisma/schema.prisma` — `Refund`, `RefundStatus`.
- `docs/orders/ttw-041-interim-policy.md` — order and refund policy; update it if the screen exposes a
  rule.

## Acceptance criteria

- [x] An admin can list refunds of all orders, filter by status, and page through them.
- [x] A refund in `PROCESSING`, `NEEDS_ATTENTION` or `FAILED` is visible, with its note when it has one.
- [x] The `open` filter shows only refunds still in flight.
- [x] Each row links to its order.
- [x] A user without the permission sees no menu entry and the API returns 403.
- [x] Required quality gates pass with evidence recorded below .
- [x] Swagger, `openapi.json`, shared types, Playwright manifest and docs are updated.

## Out of scope

- Creating, retrying or cancelling refunds from the list.
- CSV export of refunds.
- Customer-facing refund tracking.
- Payout tracking (campaigns are on hold, TTW-360).
- A date-range filter, a "stuck refund" alert, and showing the reason code (TTW-368 splits it from the text, TTW-369 gives it a column).

## Design review

Reviewer: the session that wrote the ticket (self-review, as for TTW-354; no separate reviewer yet).
Date: 2026-12-22. Verdict: **go**, with the changes already folded into the Proposal above.

**Blast radius.** New read-only route and page. No existing route, DTO, table or money path changes.
`refunds.service.ts` (initiation, settlement) is not edited. The analytics drill-down is untouched.
No migration: `Refund.status` is already indexed; the table is small, so the `createdAt` sort and the
count need no new index (re-check if volume grows).

**Duplication check.**

- `GET /analytics/drilldowns/refunds` (`analytics.service.ts:754`) is not reusable: it is bound to the
  analytics filters (`refundWhere`), lists succeeded refunds for KPI reconciliation, and uses a
  cursor. Rejected, as written in the Proposal.
- Order detail already returns an order's refunds (`orders.service.ts:1169`). The list does not replace
  it; it links to it.
- Shared pieces reused: `PageQueryDto`/`paginate`/`ApiPaginatedResponse`
  (`apps/api/src/common/pagination`), `useUrlPage`/`useClampPage` and `Pagination` (admin Orders page),
  `AdminStatusBadge` (already handles refund statuses).

**Decisions.**

1. _Page vs filter on Orders:_ a dedicated page. Orders filters on order status and payment; a refund
   has its own status and several refunds can exist for one order, so a refund filter on Orders would
   mix one row per order with one row per refund.
2. _Route placement:_ a separate `admin/refunds` controller, not `GET /admin/orders/refunds`, which
   would have to be declared before `GET /admin/orders/:id` and could be shadowed by it.
3. _Permission:_ `orders.view`. Order detail, which already shows each refund with its status, amount,
   note and provider reference, needs only `orders.view` (`admin-route-permissions.ts:97`), so the
   list exposes nothing new. `orders.refund` stays the right to create one. No new permission code,
   so no role migration.
4. _Status `open`:_ one value covering `INITIATED`, `PROCESSING` and `NEEDS_ATTENTION`, because
   "what is still not settled" is the question an admin asks, as with `payment=attention` on orders.
5. _Dates:_ no date-range filter in this ticket (the Proposal no longer lists it). Newest first plus
   status and search is enough to follow refunds; add a range if the client asks.
6. _Identifier:_ orders have no human order number: the order id (cuid) is shown and searched, as on
   the Orders page.

**Findings to handle in implementation.**

- **Correction (2026-12-22, found while scoping TTW-368):** `Refund.reason` holds `CODE: note` when the
  refund was started from the admin (`refunds.service.ts:268`), so the code is stored, glued to the note.
  The list shows that text as it is. Splitting it is TTW-368; a column of its own is TTW-369. The
  acceptance criterion "with its reason" now reads "with its note".
- The customer email is personal data. It is shown to the same admins who already see it on the Orders
  list; it must not appear in logs.
- Do not return `transactionReference`, `idempotencyKey`, `paymentId` or the settlement claim.
- `q` is capped at 100 characters like the Orders `q`; the page past the end returns an empty `items`
  with the right `total`.

**Risks.** Low: data exposure is the only real one, handled by the permission and the explicit DTO. A
"stuck refund" alert (for example `INITIATED` for hours) is useful but is a separate ticket.

**Edge cases covered by the test plan.** One `createdAt` for several rows; page past the end; unknown
status (400); empty result; refund without payment or without note; admin without `orders.view`;
customer session.

## Implementation reviews

**Review 1, 2026-12-22, independent fresh agent (read-only), one full pass.** Verdict: PASS with
conditions, no blocker. It confirmed: permission `orders.view` applied and mapped
(`admin-route-permissions.ts`), explicit `select` and DTO with no `transactionReference`,
`idempotencyKey`, `paymentId` or claim key, stable order, decimals as strings, no write, no log.
Findings and what was done:

1. _Important, no end-to-end test of the permission._ Fixed: the e2e now signs in an admin with only
   `catalog.manage` (403), one with only `orders.refund` (403) and one with only `orders.view` (200).
2. _Important, page states not tested_ (loading, no access, permission error, list error with "Try
   again"). Not fixed here: the admin app has no component tests and the first-party API must not be
   mocked in Playwright. Left as a known gap (see Verification evidence), the same as the Orders page.
3. _Important, ticket inconsistent._ Fixed: criteria, status, evidence and the test plan wording
   ("date range" removed).
4. _Minor, bad `status` or a long search in the address gives a dead-end 400._ Fixed: an unknown
   status falls back to "ALL" and the search input has `maxLength={100}`.
5. _Minor, `ILIKE` search without trigram index; a full name finds nothing; `%` and `_`may act as
wildcards._ Accepted: read-only, admin only,`q` capped at 100 characters, small table. Revisit if
   the volume grows.
6. _Minor, display uses `Number(amount)`._ Accepted, same as the Orders page; the contract stays a
   decimal string.
7. _Minor, colours and sizes hard-coded in the page._ Existing debt copied from the Orders page, to
   be fixed with it, not here.
8. _Minor, weak tests._ Partly fixed: a unit test now covers `status` plus `q` together. The
   "does not write anything" e2e is kept as a cheap guard. Playwright does not exercise `open` and the
   seed has no FAILED refund: the filters are proven by the API e2e.
9. _Naming_ (`reason` holds the note): documented in the DTO; keep in mind for the schema ticket.

Second review: not run; the fixes are small and covered by tests. To repeat if the user wants a
second pass.

## Verification evidence

Branch `claude/ttw-367-admin-refund-tracking`, 2026-12-22. Tests were written first: the 11 API e2e
tests failed with 404 before the route existed, and the 2 admin tests failed before
`getAdminRefundsPage` existed.

- `pnpm --filter api test:e2e -- test/admin-refunds-list.e2e-spec.ts test/admin-orders-pagination.e2e-spec.ts`:
  2 suites, 18 tests passed (real Postgres; includes no-repeat/no-gap paging with one `createdAt`,
  every status listed, `open`, search by order id / provider ref / email, no secret fields, 400s,
  401 without session, 403 for a customer, no write).
- `pnpm --filter api test -- src/admin src/orders`: 53 suites, 681 tests passed (includes
  `admin-refunds-list.service.spec.ts` and `admin-route-permissions.spec.ts`).
- `pnpm --filter admin test`: 24 suites, 230 tests passed (includes `admin-refunds-list.test.ts`).
- `pnpm --filter api typecheck`, `pnpm --filter admin typecheck`: pass. `pnpm --filter api lint`,
  `pnpm --filter admin lint`: 0 errors, no warning in the new files (existing warnings elsewhere).
- `pnpm openapi:generate` then `pnpm openapi:check`: contract drift check passed.
- `pnpm format:check`, `pnpm playwright:validate`: pass.
- `pnpm docs:validate`: fails only on `README.md` line for TTW-259, state "Done" (existing, not from
  this ticket).

- Playwright, on a throwaway database `tamiym_workshop_test_ttw367` (migrate deploy, `seed:e2e`,
  `pnpm build`, then `playwright test ... --project=setup --project=chromium-admin`, dropped
  afterwards): `refunds-list.comprehensive.spec.ts` 2 passed (menu entry to the page, seeded refund
  with its note and order link, status filter and search on the server, page reset, empty state);
  with `orders-workspace` and `platform-permissions` 25 passed before one locator fix in the new
  spec (the sidebar is not a `navigation` and the Orders entry also says "Refunds").

**Not verified yet:**

- Not played by hand in the developer's dev servers: they were stopped and could not be restarted
  from the session (macOS refused the launcher access to the folder).
- The independent implementation review is still to do.
- Design deviation: `amount` is a decimal string (like `GET /admin/orders`), not a number.

- Coverage, run from `main` after the merge, 2026-12-22: `pnpm --filter api test:coverage` 251 suites,
  3965 tests passed; `pnpm coverage:ratchet` passed (lines 87.99% vs floor 56.00%, branches 73.94%
  vs 48.73%, functions 78.57% vs 54.64%, statements 87.62% vs 55.64%); `pnpm coverage:diff` passed
  (1270/1441 changed lines, 88.13%, floor 80%; the base `origin/main` also counts other unpushed
  commits). New files: service 100% lines, controller 86.7%, both DTOs 100%.

## Completion summary

Shipped: read-only `GET /admin/refunds` (`orders.view`), the admin "Refunds" page `/admin/refunds`
and its menu entry after Orders. Filters: status, `open` (still in flight), search on order id,
Paystack reference and customer. Shared pagination. No migration; the refund initiation and
settlement code is untouched. Merged into local `main` (commits `1257055`, `ebddd80`); not pushed.

Known gaps, accepted: the page states (loading, list error with "Try again", no access) have no
automated test (no component tests in the admin app; the first-party API is not mocked); the
hand-check in the developer's dev servers was not done by the session; colours and sizes copy the
Orders page (existing debt). Follow-ups ticketed: TTW-368 (detail page), TTW-369 (reason code column), TTW-370 (stuck alert),
TTW-371 (date filter), TTW-372 (search index).
