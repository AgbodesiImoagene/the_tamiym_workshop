# TTW-356 — Paginate the customer app lists (batch 1: orders, campaigns, designs; batch 2: catalogue, campaign orders)

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Standard\
**Blocked by:** TTW-354 (shared pagination; not yet committed, this work sits on top of it)\
**Blocks:** None

## Background

Admin audit follow-up (2026-12-19). In `apps/app`, "My orders", "My campaigns" and "My designs" load every row. Adresses and payout profiles are short, bounded lists that checkout and settings read whole: they stay as they are. Batch 2 (same ticket, 2026-12-19) covers the public catalogue and the organiser's campaign orders.

## Proposal

- `GET /orders`, `GET /campaigns` and `GET /designs` return `{ items, total, page, limit, totalPages }` (`PageQueryDto`, default 10, max 50). Stable order: `createdAt desc, id` (orders, campaigns), `updatedAt desc, id` (designs). Each user still sees only their own rows.
- Figures that used to be computed in the browser from the full list now come from the API, over every row: `GET /orders/summary` (placed, delivered, pending, latest placed order) for the Home page, `GET /campaigns/summary` (count, amount raised) for the fundraiser header.
- `GET /designs/options` (id, name, product, moderation status, thumbnail; up to 500) feeds the design picker of the campaign editor.
- Front: Orders (12 per page), Fundraiser (10) and Design (12) use `Pagination`. `useLocalPage` and `useClampPage` move to `packages/ui` (admin re-exports them).
- Batch 2, catalogue: `GET /products` (public) takes the shared `page`/`limit` (default 10, max 50) and returns the page shape. `offset` is removed; the 100 cap becomes 50. Front: `getDashboardProductsPage` feeds the product list (12 per page, `Pagination`); `getDashboardProducts` still returns a plain array of the first N products (related products, start-from cards); `getAllDashboardProducts` walks pages with `totalPages`.
- Batch 2, campaign orders: `GET /campaigns/:id/orders` takes `page`/`limit` (was `pageSize`, max 100) and returns `limit` and `totalPages`; the sales `summary` is unchanged. Front uses `Pagination`.
- Decision (user, 2026-12-19): split in two batches; addresses and payout profiles stay unpaged.

## Invariants

- A customer never sees another customer's order, campaign or design (e2e).
- Summary routes are declared before `:id`.
- Home and fundraiser figures do not depend on the page shown.

## Test and observability plan

- e2e `test/customer-lists-pagination.e2e-spec.ts` (12 orders with one `createdAt`, a second customer): walks, page shape, empty page, 400, summaries, options, no shadowing, 401.
- Unit: existing order, campaign and design controller/service specs adapted to the new contract; Jest on the Orders page (next page asks page 2).
- Logs, metrics, traces: none added.

## Acceptance criteria

- [x] Orders, campaigns and designs are paged on the server and in the three pages.
- [x] Home and the fundraiser header keep correct figures over all rows.
- [x] The campaign editor still lists every design (options route).
- [x] OpenAPI and shared types regenerated.
- [x] Batch 2: the catalogue and the campaign orders use the shared contract and `Pagination`.
- [ ] Independent implementation review.
- [ ] Playwright run of the app specs touching these pages.

## Out of scope

- Debounce and other search boxes; addresses and payout profiles.

## Design review

Self-review by the implementing session, 2026-12-19. Risk: the Home and fundraiser figures were computed from the full list, so they needed server summaries. A hook missing `'use client'` in `packages/ui` broke the Next page; found in the browser and fixed.

## Implementation reviews

Not done yet.

## Verification evidence

- `pnpm --filter api test -- src/orders src/designs src/fundraising src/admin`: 68 suites, 1038 tests pass.
- `pnpm --filter api test:e2e -- test/customer-lists-pagination.e2e-spec.ts test/admin-orders-pagination.e2e-spec.ts`: 17 tests pass (the new spec has 10).
- `pnpm --filter app test` on `__tests__/orders`, `design-page`, `components`: 79 tests pass.
- typecheck app, admin, api, ui; lint 0 errors; `pnpm openapi:check` passes.
- Browser (customer app, dev seed customer): Home "01 Pending", latest order 16 000 ₦; Orders "1–2 of 2 orders"; Design "1–1 of 1 design"; Fundraiser "1–2 of 2 campaigns", header "2" campaigns and 16 000 ₦ raised. A real page 2 was not seen (few rows in the dev DB); it is covered by the e2e and the Jest test.
- Batch 2: `pnpm --filter api test` (whole API): 248 suites, 3908 tests pass. e2e `products`, `product-badge-flags`, `product-colour-options`, `campaign-orders-organiser`, `customer-lists-pagination`, `admin-catalog-pagination`: 58 tests pass (new: catalogue walk without duplicate or gap, 400 on limit 51 and page 0). `pnpm --filter app test` on lib, products, orders, components, fundraiser: 506 tests pass. typecheck app, admin, ui; lint 0 errors; `openapi:check` passes.
- Batch 2 browser: catalogue "1–12 of 22 products · Page 1 of 2", Next gives "13–22 of 22 · Page 2 of 2" with Next disabled; campaign orders page shows its summary and an empty state (the dev campaign has no order).
- Review fix: `campaign-orders.comprehensive.spec.ts` now walks the pages of `/campaigns`; `GET /products` caps `page` at 1,000,000 (400 above); the product list keeps its pager on a single page ("has nowhere to go" test) instead of hiding it.
- Not run: Playwright specs (`products-cart.comprehensive.spec.ts` was updated to the new pager labels); `coverage:diff`.

## Completion summary

To record.
