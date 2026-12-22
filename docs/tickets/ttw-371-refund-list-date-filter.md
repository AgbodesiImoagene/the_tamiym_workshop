# TTW-371 — Filter the refund list by date

**Epic:** Orders and payments
**Status:** In progress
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

- [ ] The list can be limited by a start date, an end date, or both.
- [ ] Invalid ranges are refused with a clear message.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] Swagger, shared types, Playwright manifest and docs are updated.

## Out of scope

- Time of day; presets such as "last 7 days".

## Design review

Low risk, no design review required. Choices made: days are `YYYY-MM-DD` Lagos days (UTC+1, no DST), reusing
`lagosDayStartUtc` of the analytics contract rather than a second converter; the 366-day cap of the
analytics window is not applied (not wanted for a list). The admin page drops a day the API would refuse
(unknown value or a day that does not exist) instead of sending it, and shows a message for a reversed
period without sending a request.

## Implementation reviews

None yet: planned after Playwright has run.

## Verification evidence

Branch `claude/ttw-371-refund-date-filter`, 2026-12-22.

- Tests first: 6 service unit tests failed, 9 of the 10 tests of `test/admin-refunds-date-filter.e2e-spec.ts`
  failed (400 on the unknown `from`; "no date" already passed), 2 admin tests failed (helpers missing).
- `pnpm --filter api test -- src/orders/admin-refunds-list src/admin`: 298 passed.
- `pnpm --filter api test:e2e -- test/admin-refunds-date-filter.e2e-spec.ts test/admin-refunds-list.e2e-spec.ts`:
  22 passed. Boundaries on real Postgres: 23:59:59.999 the day before out, 00:00 in, 23:30 on the last day in,
  00:00 the next day out; one bound alone; paging; with a status; 400 for from after to, a day that does not
  exist, text, and a date with a time.
- `pnpm --filter admin test`: 240 passed. `pnpm --filter api typecheck`, `pnpm --filter admin typecheck`:
  pass. `pnpm --filter admin lint`: 0 errors (existing warnings). `pnpm openapi:generate` then
  `pnpm openapi:check`, `pnpm playwright:validate`, `pnpm format:check`: pass.
- `pnpm --filter api test:coverage`: 254 suites, 3995 tests passed; `pnpm coverage:ratchet`: passed; `pnpm coverage:diff`: passed.

**Not verified yet:** the Playwright test of the period filter (written, not run: a dev API holds port 3001);
the independent review; the page played by hand.

## Completion summary

Not finished: see "Not verified yet".
