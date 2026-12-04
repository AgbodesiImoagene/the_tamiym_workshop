# TTW-308 — Show the product photo on the customer order list

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Low\
**Blocked by:** None (reuses the photo rule of TTW-305 and TTW-306)\
**Blocks:** None

## Background

On `/dashboard/orders` every card says "Image not available". The page hard-codes
`ProductImagePlaceholder` (`apps/app/app/dashboard/orders/page.tsx`) and `GET /orders`
(`OrdersService.findAll`) returns no image. TTW-306 added the photo on the order detail page only and
listed the order list as out of scope. Reported by the product owner 2026-12-04.

## Proposal

- API: add `imageUrl` (string or null) to each item of `GET /orders`, with the same rule as the order
  detail (`productPhotosFor`: ordered variant, else another size of the same colour, else a shared
  photo, never another colour). Loaded for all orders of the list in one pass.
- App: the card shows the photo of the first item; plain "Image not available" tile when there is none
  or the picture fails to load.

## Invariants

- The list answer gains only a public image address (no product or variant ids).
- A missing or broken image never breaks the list.
- No migration; no money or stock logic touched.

## Implementation plan

1. Failing tests (service, e2e, page).
2. API: `findAll` uses `productPhotosFor`; OpenAPI/types regenerated if affected.
3. App: type + card image with fallback.
4. Gates, browser walkthrough.

## Test and observability plan

- Unit: `findAll` returns `imageUrl` by the photo rule; null without photo.
- Component: the card shows the image; tile when null or on load error.
- Browser: `/dashboard/orders` with one order that has a photo and one that has none.

## References

- `apps/api/src/orders/orders.service.ts` — `findAll`, `productPhotosFor`.
- `apps/app/app/dashboard/orders/page.tsx`, `apps/app/lib/dashboard.ts`.

## Acceptance criteria

- [x] Each order card shows the photo of its first item when the product has one (component + service tests; browser walkthrough pending).
- [x] No photo or a broken image shows the "Image not available" tile.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- Several thumbnails per order; the payment confirmation page.

## Verification evidence

- `pnpm --filter api test -- src/orders/orders.service.spec.ts`: 94 passed (new: `findAll` ... photo of the ordered product and colour (TTW-308)); it failed before the change (`imageUrl` undefined).
- `pnpm --filter app test -- order-list-page`: 3 passed (new: photo shown, tile on null, tile on load error); 2 failed before the change.
- api typecheck, api lint (0 errors), app typecheck, app lint, `pnpm openapi:check`, prettier: pass.
- Not done: browser walkthrough of `/dashboard/orders` (dev servers run from `main`), e2e on real Postgres, independent review.
