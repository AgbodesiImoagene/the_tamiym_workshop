# TTW-354 — One shared pagination system (API, admin, customer app)

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** TTW-355 (admin queues), TTW-356 (customer app), TTW-357 (admin catalog, pricing, roles), TTW-358 (existing `/page` endpoints)

## Background

Lists are paginated in five different ways, and several are not paginated at all.

- API: `page`+`limit` (`admin-users`, discounts, shipping zones, invitations), `page`+`pageSize` (campaign orders), `limit`+`offset` (products), cursor (audit logs, dead letters, reconciliation). Every DTO re-declares `page`/`limit` and every service rebuilds `{ items, total, page, limit, totalPages }` by hand (`apps/api/src/admin/admin-users.service.ts`).
- Admin: `TeamPager` is specific to the team tables; Products and Roles slice the full list in memory; Orders, Campaigns, Moderation (campaigns, designs, media), Payouts runs, Bulk pricing, Categories load every row.
- Customer app: only `campaign-orders` is paginated; orders, campaigns, designs, products, addresses and payout profiles are not.
- `GET /admin/orders` returns every order with its items (`orders.service.ts` `findAllForAdmin`).

## Proposal

One contract, one helper, one component.

- API (`apps/api/src/common/pagination/`): `PageQueryDto` (`page` ≥ 1, `limit` 1–50, default 10), `paginate()` (count + page in one place, stable order, clamps), `PageResponse<T>` shape `{ items, total, page, limit, totalPages }`, and `@ApiPaginatedResponse(Dto)` for Swagger.
- Front: `Pagination` component and `useLocalPage`/`useClampPage` hooks in `packages/ui` (and `useUrlPage` in the admin app, page in the URL as `?page=`, reset to 1 when a filter changes, previous page kept while loading, clamp when the page is out of range). A `Page<T>` type and `buildPageQuery` helper in the app clients.
- First migrated screen: admin Orders. `GET /admin/orders` becomes paginated and takes `status`, `payment`, `intervention` and `q`, so the filters that ran in the browser run on the server. The admin overview calls it with `attention=true&limit=5` and reads `total`.
- `TeamPager` is replaced by `Pagination`.
- Cursor lists (audit log, dead letters, reconciliation) stay cursor-based: they are append-only feeds. They are not changed here.
- Rejected: keeping per-feature DTOs and only sharing the UI (the duplicated contract is the real cost); cursor everywhere (admin tables need "page 3 of 8").
- No production data yet, so the unpaginated `GET /admin/orders` response is replaced, not kept alongside.

## Invariants

- Pages never repeat or skip a row: order is `createdAt desc, id asc`.
- `limit` is capped at 50 server-side; invalid values give 400.
- Admin order access still needs `orders.view`; response DTO fields do not change.
- Order of the existing list payload (user, items without `designSnapshot`) is unchanged.

## Implementation plan

1. Ticket, then tests first: `paginate` unit tests, orders service/e2e tests, `Pagination` and page-hook tests.
2. API pagination module and Swagger decorator.
3. Migrate `GET /admin/orders` (+ filters); regenerate OpenAPI and shared types.
4. `Pagination` + `usePagination` in `packages/ui`.
5. Admin Orders page and overview; replace `TeamPager`.
6. Update the Playwright orders spec and the PRD test manifest if required.

## Test and observability plan

- Unit/component: `paginate` (bounds, clamp, empty, stable order), `Pagination` (labels, disabled at bounds, a11y), `usePagination` (URL sync, reset on filter change).
- Integration/e2e: `GET /admin/orders` on real Postgres with rows sharing one `createdAt`: no duplicate or gap across pages; filters and `total`; 400 on bad `limit`.
- Failure, retry, concurrency: page past the end returns an empty `items` with the right `total`.
- Logs, metrics, traces: none added.

## References

- `apps/api/src/orders/orders.service.ts:1146` — unpaginated `findAllForAdmin`.
- `apps/api/src/admin/admin-users.service.ts:120` — hand-built page shape.
- `apps/admin/components/team/team-pager.tsx` — pager to replace.
- `apps/admin/app/admin/orders/page.tsx`, `apps/admin/app/admin/page.tsx` — consumers.

## Acceptance criteria

- [ ] One `PageQueryDto`, `paginate()` and Swagger decorator are used by admin Orders.
- [ ] `Pagination` and the page hooks live in `packages/ui`; admin Orders uses `useUrlPage`, the team tables use the `Pagination` component.
- [ ] Admin Orders is paginated on the server; status, payment and search filters work across all pages and reset to page 1.
- [ ] Admin overview still shows the right "needs attention" count.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] OpenAPI and shared types regenerated.

## Out of scope

- Campaigns, moderation queues, payout runs → TTW-355.
- Customer app lists → TTW-356.
- Products, categories, bulk pricing, roles → TTW-357.
- Migrating existing `/page` endpoints to the shared DTO → TTW-358.

## Design review

Self-review by the implementing session (no separate reviewer yet), 2026-12-19. Blast radius: `GET /admin/orders` (consumers: admin Orders page and overview, nothing else; e2e callers only check 403/401) and the two team tables. Duplication check: existing `/page` endpoints (users, discounts, zones, invitations) keep their own DTOs until TTW-355. Edge cases: page past the end, rows with one `createdAt`, filter change while on page N. Verdict: go.

## Implementation reviews

Two independent reviews of the whole chantier (TTW-354 to TTW-358), 2026-12-19:

- 1st pass FAIL: four Playwright specs still read the old campaign array; fixed in 772127b together with the `page` cap (1,000,000), the web featured products call and the stale `PaginatedResponse` type.
- 2nd pass FAIL (one conditional point): `bulk-pricing.comprehensive.spec.ts` created its tier on page 2 of a shared database; the spec now filters on Classic Tee first. Also fixed: `maximum` on `page` in OpenAPI, cap in `parsePageParam`, new `page-query.dto.spec.ts`, dead `getAdminProducts()` removed.
- Follow-up fixes of the remaining review points: admin Orders, Campaigns and campaign-moderation searches are debounced (`useDebouncedValue`); the moderation tabs show no count while the previous tab's rows are shown; `GET /campaigns/summary` takes the currency of the organiser's first campaign instead of a fixed `NGN`; the five `options` routes log a warning when they hit the 500-row cap; the dead `order-summary` helper and its test are removed, its rules now covered by two `summaryForCustomer` unit tests; `products-cart` Playwright no longer depends on which products sit on page 2.
- Left open on purpose: `roles-pagination` assumes a C collation (it predates this work); customer designs still sort on `updatedAt`; `listPayoutRuns` still embeds every payout of each run; the `options` cap is only logged, not shown on screen.

## Verification evidence

- `pnpm --filter api test -- src/common/pagination src/orders src/admin`: 53 suites, 673 tests pass (includes the 9 `paginate` tests).
- `pnpm --filter api test:e2e -- test/admin-orders-pagination.e2e-spec.ts`: 7 tests pass on real Postgres (shared shape, 3 pages without duplicate or gap with one `createdAt`, page past the end, filters, overview predicate, 400 on bad input, 401).
- `pnpm --filter app test -- __tests__/components/pagination.test.tsx`: 9 tests pass (`Pagination`, `parsePageParam`, `clampPage`, `buildPageQuery`).
- `pnpm --filter api|admin|app|@tamiym/ui typecheck`: no error. `pnpm lint`: 0 errors (existing warnings only). `pnpm openapi:check`, `pnpm playwright:validate`, `pnpm docs:validate`: pass.
- `pnpm format:check`: only `docs/tickets/ROADMAP.md` (local file, not part of this change).
- Browser check (dev DB, 7 orders, API rebuilt and restarted on :3001): pager shows "1–7 of 7 orders · Page 1 of 1"; payment filter "Needs attention" gives 6 orders and removes `page`; `?page=9` is brought back to page 1; the overview card "Orders needing intervention" shows 6. A real page 2 was not seen in the browser (only 7 orders), it is covered by the e2e test.
- Review fixes: `pnpm --filter api test -- src/common/pagination` 11 tests pass; `pnpm --filter app test -- __tests__/lib` 285 pass; `pnpm --filter api test:e2e -- test/products.e2e-spec.ts` 5 pass; typecheck api/admin/ui 0 errors; `pnpm openapi:check` passes.
- Follow-up: `pnpm --filter api test -- src/orders src/common src/products src/designs src/fundraising` 1089 pass; e2e `customer-lists-pagination` + `admin-catalog-pagination` 18 pass; app Jest lib/orders 314 pass; typecheck admin/app 0 errors; api and admin lint 0 errors; `openapi:check` passes.
- Not run: Playwright (orders-workspace step and the specs fixed after the reviews), `coverage:diff`, a third review after the last fixes.

## Completion summary

Code complete and committed locally (81523a3, 772127b) with TTW-355 to TTW-358; not pushed. Remaining: Playwright run on a throwaway database, `coverage:diff`, visual check of the admin screens, push when asked.
