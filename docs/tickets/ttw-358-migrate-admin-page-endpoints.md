# TTW-358 — Move the existing admin `/page` endpoints onto the shared pagination

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Low\
**Blocked by:** TTW-354 (shared pagination; not yet committed, this work sits on top of it)\
**Blocks:** None

## Background

Five admin lists were paged before the shared contract existed, each with its own copy of the query DTO (`page`, `limit`, max 50, default 10) and of the clamp-and-count code in the service: `GET /admin/users/page`, `/admin/users/admins`, `/admin/discounts/page`, `/admin/shipping-zones/page` and `/admin/admin-invitations/page`. Four screens (Users, Deleted accounts, Discounts, Shipping zones) also had a hand-written pager. Their behaviour was already right: this ticket removes the duplication and nothing else.

## Proposal

- The five query DTOs extend `PageQueryDto`; their own filters (`q`, `role`, `status`) stay.
- The five services call `paginate()` instead of clamping `page`/`limit` and computing `totalPages` themselves.
- The Users, Deleted accounts, Discounts and Shipping zones screens use the shared `Pagination` and `useClampPage`. Their landmark names ("Users pagination", "Deleted accounts pagination", "Discount list pagination", "Zone list pagination") are unchanged.
- No change to routes, response shape, defaults, order or permissions. The `/page` route names stay (renaming them is not worth a contract change).

## Invariants

- Same default (10) and cap (50), same order (`createdAt desc, id` or `name, id`).
- ADMIN and DELETED accounts still never appear on the Users page.

## Test and observability plan

- Characterisation first: the existing unit specs of the five services and DTOs, and `admin-team-lists`, `admin-shipping-permissions`, `admin-user-details`, `admin-platform-permissions` e2e, all pass before and after.
- New e2e `test/admin-legacy-pages-pagination.e2e-spec.ts`: users walk without duplicate or gap, page shape of admins and invitations, walk of discounts and zones, 400 on limit 51 and page 0, default limit 10 on the five routes.
- Logs, metrics, traces: none.

## Acceptance criteria

- [x] The five DTOs extend `PageQueryDto`; the five services use `paginate()`.
- [x] Four screens use `Pagination`; no hand-written pager is left in `apps/admin`.
- [x] Responses are unchanged (same fields); OpenAPI regenerated and the drift check passes.
- [ ] Browser check of the four screens after the change (admin session expired).
- [ ] Independent implementation review.

## Out of scope

- Renaming the `/page` routes; the audit-log cursor feed and the other cursor lists.

## Design review

Self-review, 2026-12-19: pure refactor protected by existing tests; low risk.

## Implementation reviews

Not done yet.

## Verification evidence

- `pnpm --filter api test -- src/admin src/auth src/discounts src/shipping`: 85 suites, 1011 tests pass.
- e2e `admin-team-lists`, `admin-shipping-permissions`, `admin-user-details`, `admin-platform-permissions`: 173 tests pass; new `admin-legacy-pages-pagination`: 5 tests pass.
- typecheck api and admin; lint 0 errors; `pnpm openapi:check` passes.
- Not run: Playwright admin specs (their landmark names and "Previous"/"Next"/"Page X of Y" texts are unchanged); `coverage:diff`.

## Completion summary

To record.
