# TTW-357 — Paginate the admin products, categories, bulk pricing and roles lists

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Standard\
**Blocked by:** TTW-354 (shared pagination; not yet committed, this work sits on top of it)\
**Blocks:** None

## Background

Admin audit (2026-12-19). Products and Roles cut the pages in the browser after loading every row; Categories and Bulk pricing loaded every row. The same lists also feed dropdowns (product pickers of discounts and bulk pricing, category pickers of the product forms) and, for roles, the team screens that judge who may give which role.

## Proposal

Same contract as TTW-354 and TTW-355.

- `GET /admin/products` (`status`, `categoryId`, `q`), `GET /admin/categories` (`q`), `GET /admin/bulk-pricing` (`productId`) and `GET /admin/roles` (`q`) are paged. Filters run on the server.
- Light routes for dropdowns, capped at 500 and without relations: `GET /admin/products/options`, `GET /admin/categories/options`. `GET /admin/roles/options` returns every role with its permissions (the old `GET /admin/roles` payload), because the team screens need all of them.
- Screens: Products, Categories, Bulk pricing and Roles use `Pagination`; the product category filter reads the category options instead of deriving them from loaded products; the Categories and Bulk pricing forms keep the edited row as an object, since its row may be on another page.
- The Products search waits 300 ms (`useDebouncedValue`) before calling the API.
- `Pagination` gets an optional `nounPlural` ("categories").
- Decision (user, 2026-12-19): dropdowns use light `/options` routes.
- Existing Playwright specs that read the old product footer (`product-count`, "Next page") were updated to the shared pager; the roles spec still passes unchanged in intent (same landmark name "Role list pagination").

## Invariants

- Stable order with a unique column last (`updatedAt desc, id`; `name, id`; tier order plus `id`; `isSystem desc, name, id`).
- Dropdown routes keep every row up to 500 (see risk below).
- Permissions unchanged: the new routes are `ANY_ADMIN` like the lists they replace, recorded in `admin-route-permissions.ts`.

## Known limit

The options routes stop at 500 rows and do not say so. A catalogue with more than 500 products or categories would show a truncated dropdown. A searchable picker would remove the limit; the user chose the light route for now. The shared test database already holds more than 500 products, so the e2e test names its rows to sort first.

## Implementation plan

1. Ticket, tests first (e2e).
2. API: products, categories, bulk pricing, roles.
3. Front: helpers, pages, pickers.
4. OpenAPI, gates, browser check.

## Test and observability plan

- e2e `test/admin-catalog-pagination.e2e-spec.ts`: products walk with one `updatedAt`, filters (status, category, search), options, 400; categories walk and options; bulk pricing walk and product filter; roles walk and options with permissions; `roles/permissions` and `me/permissions` not shadowed; 401.
- Unit: `admin-route-permissions.spec.ts` covers the new routes; `Pagination` plural test.
- Logs, metrics, traces: none added.

## Acceptance criteria

- [x] Products, Categories, Bulk pricing and Roles are paged on the server with `Pagination`.
- [x] Search and filters work across all pages and return to page 1.
- [x] Dropdowns still list every product and category (up to 500); team screens still get every role.
- [x] The row being edited survives a page change (categories, tiers).
- [ ] Independent implementation review.
- [ ] Playwright run of the admin catalog, pricing and roles specs.

## Out of scope

- Searchable pickers that lift the 500-row limit → follow-up if the catalogue grows.
- Debounce on the other search boxes (orders, campaigns, moderation).
- Existing `/page` endpoints → TTW-358. Customer app → TTW-356.

## Design review

Self-review by the implementing session, 2026-12-19. Blast radius: five admin pages, four pickers, the team screens (they read `/roles/options`). Edge cases: route order (`options` before `:id`), page past the end, edited row on another page. Verdict: go.

## Implementation reviews

Not done yet: an independent review is still required before this ticket is complete.

## Verification evidence

- `pnpm --filter api test -- src/admin src/products src/common src/bulk-pricing`: 51 suites, 611 tests pass.
- `pnpm --filter api test:e2e` on `admin-catalog-pagination`, `admin-queues-pagination`, `admin-orders-pagination`: 3 suites, 26 tests pass (run twice). One earlier run right after the unit tests showed 2 failures that did not reproduce; the cause was not found.
- `pnpm --filter app test -- __tests__/components/pagination.test.tsx`: 10 tests pass.
- typecheck api, admin, ui; lint api and admin (0 errors, existing warnings); `pnpm openapi:check`, `playwright:validate`: pass.
- Browser (dev DB, API rebuilt and restarted): Products "1–10 of 23 products · Page 1 of 3", Next gives "11–20" then "21–23 · Page 3 of 3" with Next disabled; search by a real name returns 1 product from the server; Categories "1–6 of 6 categories" (plural fixed after the first look showed "categorys"); Bulk pricing "1–10 of 44 tiers · Page 1 of 5"; Roles "1–3 of 3 roles"; Team page loads with roles from `/roles/options`.
- Not run: Playwright specs (including the edited products list spec).

## Completion summary

To record.
