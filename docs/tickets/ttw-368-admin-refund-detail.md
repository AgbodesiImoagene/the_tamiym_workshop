# TTW-368 — Show the details of a refund when an admin opens it

**Epic:** Orders and payments
**Status:** Complete
**Risk:** High
**Blocked by:** None (builds on TTW-367)
**Blocks:** None

## Background

The refund list added by TTW-367 (`apps/admin/app/admin/refunds/page.tsx`) shows one line per refund: status, amount, note, customer, order link. To understand a refund (why it was made, what the provider said, what else was refunded on the order, whether it is settled) an admin has to open the order page and read its refund table. A row cannot be opened.

The reason is stored on the refund as `CODE: free note` in `Refund.reason`: `refunds.service.ts` passes `persistedReason` to `reserveRefundRow`, which saves it as `reason`. The TTW-367 ticket and its response DTO wrongly say the code is not stored.

## Proposal

1. **API:** read-only `GET /admin/refunds/:id` (`orders.view`, mapped in `admin-route-permissions.ts`), explicit response DTO: refund (id, status, amount, currency, created, updated and settled dates, provider reference, reason code and note), order summary (id, status, payment status, total, currency, created date), customer (id, email, names), the captured payment it targets (provider reference, amount, status; null when none), and the other refunds of the same order (id, status, amount, created). 404 for an unknown id.
2. The reason is split into `reasonCode` (one of `REFUND_REASON_CODES`, else null) and `note` by one helper next to `resolution-policy.ts`. Rows written before the code existed, or seeded text without a code, give `reasonCode` null and the whole text as the note. The list rows (TTW-367) keep returning `reason` unchanged and gain the same two fields.
3. **Admin:** a row of the list links to `/admin/refunds/[id]` (a page, as for orders). It shows the sections above with the shared status badge, the reason code through `refundReasonLabel`, links to the order and to the other refunds, loading/error/not-found/no-access/retry states, and a "Back to refunds" link that keeps the list filters.
4. Fix the wrong statement about the reason code in TTW-367 and in `AdminRefundListItemDto`.

Rejected: a side drawer (the order page is the model); a schema change to store the code in its own column (TTW-369).

## Invariants

- Read-only: nothing is created, changed or retried from this page.
- Same permission as the list: `orders.view`. Nothing new is shown to that role beyond what the order detail already returns, except the provider refund reference, which the list already shows.
- Never returned: `transactionReference`, `idempotencyKey`, settlement claim business key, raw provider payloads.
- Amounts are decimal strings in the contract.

## Implementation plan

1. Design review. 2. API tests first (e2e on real Postgres, unit for the reason splitter). 3. Splitter, service method, DTOs, controller route, Swagger, `pnpm openapi:generate`. 4. Admin tests, then the page, the row link and `getAdminRefund` in `lib/dashboard.ts`. 5. Playwright and manifest. 6. Independent review, then evidence.

## Test and observability plan

- Unit/component: reason splitter (code and note, code alone, no code, unknown prefix, blank); admin client call.
- Integration/e2e: detail of a settled, an in-flight and a failed refund; two refunds on one order show each other; 404; 403 without `orders.view`, 403 for a customer, 401; no secret field; no write.
- Failure, retry, and concurrency: read-only, none beyond 404 and invalid id.
- Logs, metrics, traces, and alerts: none; no customer data in logs.

## References

- `apps/api/src/orders/refunds.service.ts:268` — `persistedReason`.
- `apps/api/src/orders/resolution-policy.ts:58` — `RefundReasonCode`.
- `apps/admin/lib/refunds.ts:18` — `refundReasonLabel`.
- `apps/admin/app/admin/orders/[id]/page.tsx` — model for a detail page.

## Acceptance criteria

- [x] Clicking a refund row opens its detail page with every section above.
- [x] The reason code is shown with its label, and the note separately.
- [x] The other refunds of the order are listed and linked.
- [x] 404, 403 and 401 behave as in the test plan; no secret field is returned.
- [x] TTW-367 and the list DTO no longer say the code is not stored.
- [x] Required quality gates pass with evidence recorded below.
- [x] Swagger, `openapi.json`, shared types, Playwright manifest and docs are updated.

## Out of scope

- Any action on a refund (retry, cancel, mark as checked).
- Storing the code in its own column → TTW-369.
- The "stuck" badge → TTW-370.

## Design review

Reviewer: the session that wrote the ticket (self-review; an independent implementation review follows).
Date: 2026-12-22. Verdict: **go**, with the decisions below.

**Blast radius.** One new read-only route, one new page, a link on the list rows, two new fields on the
list rows. No change to refund initiation or settlement, no migration, no new permission.

**Duplication check.** `OrdersService.findOneForAdmin` already returns an order with its refunds
(`orders.service.ts:1169`): it is the order view, not a refund view (no payment reference, no settlement
date, no reason split). The list service of TTW-367 owns the refund `select`; the detail lives in the same
service file so the two cannot drift. Shared pieces: `refundReasonLabel` (`apps/admin/lib/refunds.ts`),
`AdminStatusBadge`, `formatAdminCurrency`/`formatAdminDate`, `orderAccess`.

**Decisions.**

1. _Reason split:_ one pure helper `splitRefundReason(text)` in `apps/api/src/orders/refund-reason-text.ts`
   using `REFUND_REASON_CODES`. `CODE` alone, `CODE: note`, or a text with no known code (seed data, older
   rows) all work; an unknown prefix is never guessed. It is replaced by the column in TTW-369.
2. _Provider reference:_ while Paystack has not answered, `providerRef` holds the API's own placeholder
   `driving:<id>` (`apps/admin/lib/refunds.ts`, `heldByProvider`). The TTW-367 list returns it and shows it
   as "Paystack ref". Both the list and the detail now return `providerRef: null` for a placeholder, and the
   detail adds `sentToProvider: boolean`. Small fix to TTW-367 behaviour, covered by tests.
3. _Other refunds of the order:_ at most 20, newest first, id and status and amount and date only.
4. _Payment:_ the captured payment the refund targets (`paymentId`): provider reference, amount, status.
   Not returned: `rawEvent`, `authorizationUrl`, `accessCode`, `idempotencyKey`.
5. _Not found:_ 404 `Refund not found`; the page shows a not-found card with a link back.
6. _Back link:_ the list passes its own query string in `?from=`; the detail rebuilds
   `/admin/refunds?<from>`. The path is fixed, so no open redirect; the value is only a query string.
7. _Row click:_ the whole row opens the detail (a real link in the row for keyboard and screen readers;
   clicks on the order link keep going to the order).

**Risks.** Data exposure only: handled by the explicit DTO and a test that scans the JSON for the secret
values. No money path touched.

**Edge cases for the tests.** Refund without payment; without note; with code only; with a text that merely
contains a code word; placeholder provider reference; order with one refund (no siblings) and with several;
unknown id; an id with odd characters.

## Implementation reviews

**Review 1, 2026-12-22, independent fresh agent (read-only), one full pass.** Verdict: PASS, no blocker.
Confirmed: `orders.view` applied and mapped, explicit `select` and DTO with no secret field, hostile id
refused before Postgres, `from` rewritten as a query string on a fixed path (no open redirect), reason
split matches what `refunds.service.ts:268` writes, decimals as strings, read-only, generated OpenAPI in
step with the DTOs. Findings and what was done:

1. _Important, the `driving:` marker was duplicated._ Fixed in part: one helper
   `orders/refund-provider-ref.ts` is used by the list and the detail, with a test that fails if
   `refunds.service.ts` stops writing that prefix. `refunds.service.ts` (money path) keeps its own copy
   and is not edited here: it moves to the helper with TTW-369, which changes that file anyway.
2. _Important, search matched the hidden placeholder._ Fixed: the search never matches a `driving:`
   reference (unit and e2e tests).
3. _Important, "never returned `transactionReference`" vs the payment's `providerRef`._ Clarified: the
   detail returns the payment's Paystack transaction reference (`Payment.providerRef`), which
   `GET /admin/orders/:id` already returns to `orders.view`; it never returns the refund's own
   `transactionReference` field. The e2e uses two different values and checks the second never appears.
4. _Important, ticket follow-up._ Done here (reviews, evidence, criteria, summary, coverage). The e2e
   file has 9 tests: the "6" of the first evidence counted the first run.
5. _Minor, a FAILED refund looked pending._ Fixed: the page says "None: the refund failed before Paystack
   gave it a reference".
6. _Minor, limit of 20 and order of the other refunds untested on a real database._ Fixed: an e2e with
   21 other refunds checks 20 are returned, newest first, never the refund itself. The page states
   (loading, list error with "Try again", no access) still have no automated test: accepted, as for the
   list (TTW-367).
7. _Minor, redundant fields in `AdminRefundDetail`._ Fixed.
8. _Minor, a click after selecting text navigated._ Fixed: a row click is ignored while text is selected.
9. _Minor, hard-coded colours copied from the Orders page._ Existing debt, not fixed here.

A second review is not run: the fixes are small and covered by tests.

## Verification evidence

Branch `claude/ttw-368-admin-refund-detail`, 2026-12-22. Tests first: the 6 splitter tests and 6 service
tests failed (module and method missing), the detail e2e tests failed with 404, and the 7 admin tests
failed (helpers missing), before the code.

- A defect found by the tests: an id containing a NUL byte (`%00`) made Postgres fail and the route answer 500. The service now answers 404 for any id that is not a possible cuid, without asking the database.
  Checked afterwards with a throwaway probe on the real API: `GET /admin/orders/%00`,
  `GET /admin/orders/%00/invoice` and `GET /admin/shipments/%00` also answer 500 (an unknown id answers 404).
  To fix in its own ticket; the probe was deleted, not committed.
- After the review fixes: `pnpm --filter api test:e2e -- test/admin-refund-detail.e2e-spec.ts test/admin-refunds-list.e2e-spec.ts`:
  2 suites, 21 tests passed (two runs). One earlier run, made while the coverage job ran in the
  background, failed once in the list suite on "refuses a bad page, limit or status with 400"; it
  passed alone and in two further runs and was not reproduced.
- `pnpm --filter api test:coverage`: 253 suites, 3980 tests passed. `pnpm coverage:ratchet`: passed (lines
  88.03% vs floor 56.00%, branches 73.98% vs 48.73%, functions 78.57% vs 54.64%, statements 87.65% vs
  55.64%). `pnpm coverage:diff`: passed (1284/1456 changed lines, 88.19%, floor 80%; the base
  `origin/main` also counts other unpushed commits). New files: service 100% lines, splitter 100%,
  provider-ref helper 100%, controller 83.3%, DTOs 100%.
- `pnpm --filter admin test`: 25 suites, 237 tests passed. Typecheck (api, admin), lint (0 errors,
  existing warnings only), `pnpm openapi:check`, `pnpm format:check`, `pnpm playwright:validate`,
  `pnpm build`: pass.
- Playwright on a throwaway database (`tamiym_workshop_test_ttw368`, dropped afterwards), after the fixes:
  `refunds-list.comprehensive.spec.ts` and `orders-workspace.comprehensive.spec.ts`: 26 passed (list and
  menu, filters and search, row click to the detail and back with the filters, the Details link, an
  unknown refund, a hostile `from`). The expected 404 of the unknown-refund test is allowed explicitly
  in that one test.
- `pnpm docs:validate` fails only on the README line of TTW-259, state "Done" (existing).

**Not verified:** played by hand in the developer's dev servers; automated tests of the page states
(loading, list error with "Try again", no access).

## Completion summary

Shipped: `GET /admin/refunds/:id` (read-only, `orders.view`), the page `/admin/refunds/[id]` (refund,
order and customer, payment refunded, other refunds of the order), a clickable row plus a "Details" link
on the list, "Back to refunds" that keeps the list filters, the reason split into code and note in the
list and the detail, and the hiding of the in-flight `driving:` placeholder in the list and the detail.
No migration. Refund initiation and settlement code is untouched.

Known gaps, accepted: page states without automated tests; the `driving:` rule is still duplicated in
`refunds.service.ts` until TTW-369; colours copied from the Orders page (existing debt);
`GET /admin/orders/:id`, its invoice and `GET /admin/shipments/:id` answer 500 on an id with a NUL byte (checked, not fixed). Next: TTW-369 to TTW-372.
