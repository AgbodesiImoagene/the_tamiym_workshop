# TTW-371 — Filter the refund list by date

**Epic:** Orders and payments
**Status:** Scoped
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

To do before implementation.

## Implementation reviews

None yet.

## Verification evidence

None yet.

## Completion summary

Not started.
