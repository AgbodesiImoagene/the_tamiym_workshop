# TTW-371 — Filter the refund list by date

**Epic:** Orders and payments
**Status:** Complete
**Risk:** Low
**Blocked by:** None
**Blocks:** None

## Background

The refund list (TTW-367) can be filtered by status and searched, but not limited to a period, so an admin cannot answer "which refunds were started last week".

## Proposal

Optional `from` and `to` (dates) on `GET /admin/refunds`, applied to `createdAt` in the Africa/Lagos day, `to` inclusive; 400 when `from` is after `to` or a value is not a date. Two date inputs on the page, kept in the address and resetting the page.

## Invariants

- Same permission, same order, same pagination; no filter means no change.
- The day boundary follows Africa/Lagos, like the other admin date filters.

## Implementation plan

Tests first (API e2e on boundaries, admin client), DTO and service, Swagger and `openapi:generate`, page inputs, Playwright.

## Test and observability plan

- Unit/component: date to range conversion; client query.
- Integration/e2e: a refund at 23:30 Lagos time on the last day is included; `from` after `to` gives 400; one bound alone.
- Failure, retry, and concurrency: none.
- Logs, metrics, traces, and alerts: none.

## References

- `apps/api/src/admin/dto/list-admin-refunds-query.dto.ts`; `apps/admin/app/admin/refunds/page.tsx`.

## Acceptance criteria

- [x] The list can be limited by a start date, an end date, or both.
- [x] Invalid ranges are refused with a clear message.
- [x] Required quality gates pass with evidence recorded below.
- [x] Swagger, shared types, Playwright manifest and docs are updated.

## Out of scope

- Time of day; presets such as "last 7 days".

## Design review

Low risk, no design review required. Choices made: days are `YYYY-MM-DD` Lagos days (UTC+1, no DST), reusing
`lagosDayStartUtc` of the analytics contract rather than a second converter; the 366-day cap of the
analytics window is not applied (not wanted for a list). The admin page drops a day the API would refuse
(unknown value or a day that does not exist) instead of sending it, and shows a message for a reversed
period without sending a request.

## Implementation reviews

**Review 1, 2026-12-22, independent fresh agent (read-only).** Verdict: PASS with reservations, no blocker.
Confirmed: day boundaries, Lagos UTC+1 without DST, `from > to` compared as text, impossible days refused,
no change without a filter, no confusion between this `from` and the `from` of the detail link (the list
query is re-parsed onto a fixed path). Findings and what was done:

1. _Important, very far years untested (`to=9999-12-31` could reach Postgres as year 10000)._ Fixed: years
   2000 to 2100 only, a clear 400 ("between 2000 and 2100"); e2e for 9999, 0001, 0050, 0000 and for the
   edges 2000-01-01 and 2100-12-31; unit test; DTO description updated.
2. _Important, page and API disagreed on years 0000 to 0099._ Fixed: `refundDayParam` uses the same years,
   with tests on both edges.
3. _Minor, left as is:_ the detail link calls the list query `from`, which is ambiguous next to a period
   (works, covered by the re-parse; a rename to `back` can come later); no `aria-describedby` between the
   reversed-period message and the fields (the message has `role="alert"`); three independent checks of a
   day (DTO pattern, converter, page) now share the same years; the message of the "day that does not
   exist" cases is not asserted in the service spec (asserted in the e2e); the back link with a period in the
   list address is not covered by Playwright.

## Verification evidence

Branch `claude/ttw-371-refund-date-filter`, 2026-12-22.

- Tests first: 6 service unit tests failed, 9 of the 10 tests of `test/admin-refunds-date-filter.e2e-spec.ts`
  failed (400 on the unknown `from`; "no date" already passed), 2 admin tests failed (helpers missing). After
  the review, the 4 far-year e2e tests failed before the year bound.
- `pnpm --filter api test -- src/orders/admin-refunds-list`: 21 passed.
  `pnpm --filter api test:e2e -- test/admin-refunds-date-filter.e2e-spec.ts test/admin-refunds-list.e2e-spec.ts`:
  27 passed. Boundaries on real Postgres: 23:59:59.999 the day before out, 00:00 in, 23:30 on the last day in,
  00:00 the next day out; one bound alone; paging; with a status; 400 for from after to, a day that does not
  exist, text, a date with a time, and years outside 2000 to 2100.
- `pnpm --filter admin test`: 240 passed before the review fix; the 5 tests of `admin-refunds-list.test.ts`
  pass after it. `pnpm --filter api typecheck`, `pnpm --filter admin typecheck`: pass. `pnpm --filter api lint`
  and `pnpm --filter admin lint`: 0 errors (existing warnings). `pnpm openapi:generate` then
  `pnpm openapi:check`, `pnpm playwright:validate`, `pnpm format:check`, `pnpm build`: pass.
- `pnpm --filter api test:coverage`: 254 suites, 3995 tests passed; `pnpm coverage:ratchet`: passed;
  `pnpm coverage:diff`: passed (88.49% of the changed lines, floor 80%). Measured before the review fix.
- Playwright on a throwaway database (`tamiym_workshop_test_ttw371`, dropped afterwards), project
  `chromium-admin`: `refunds-list`, `orders-workspace` and `platform-permissions` specs, 31 passed, including
  the period filter (future period, past period, clearing both, reversed-period message, bad day ignored).
  After the review fix, `refunds-list` alone: 18 passed on the second run; the first run had one failure of an
  older test (status filter and search, a 20 s timeout), not reproduced.

**Not verified:** the page played by hand in the dev servers; the full coverage gates after the review fix
(the changes are small and covered by the tests above).

## Completion summary

Shipped: optional `from` and `to` (Lagos days, 2000 to 2100, `to` included) on `GET /admin/refunds`, two date
fields on the Refunds page kept in the address and resetting the page, a clear 400 for a reversed range, an
impossible day or a far year, and a message without a request for a reversed period on the page. No migration.
Known gaps: see review finding 3. Next: TTW-369, TTW-370, TTW-372.
