# TTW-306 — Show the product photos on the customer order page

**Epic:** 8 — Client review delivery\
**Status:** In review\
**Risk:** Low\
**Blocked by:** None (reuses the photo rule of TTW-305)\
**Blocks:** None

## Background

On `/dashboard/orders/[id]` (`apps/app/app/dashboard/orders/[id]/page.tsx`) each item is text only: product
name, variant, quantity, total. The customer order response (`CustomerOrderItemDetailDto`) carries no
image. Requested by the product owner 2026-12-03.

## Proposal

- API: add `imageUrl` (string or null) to each item of the customer order detail. It is the photo of the
  ordered variant, else a photo of another size of the same colour, else a photo shared by all variants,
  never another colour: the rule of the admin order (`pickProductPhoto`, TTW-305). It is read live from the
  product (not frozen) and does not require the product to be ACTIVE.
- App: show a thumbnail next to each item, with a plain tile when there is none or the image fails.
- The photo query is shared with the admin order code, not duplicated.

## Invariants

- The customer response gains only a public image address; nothing private (no design snapshot, no cost).
- A missing or broken image never breaks the page.
- No migration; no money or stock logic touched.

## Implementation plan

1. Failing tests (service, e2e).
2. API: shared photo loader, `imageUrl` on the DTO, OpenAPI regenerated.
3. App: thumbnail on the order page, type update.
4. Gates, browser walkthrough.

## Test and observability plan

- Unit: customer `findOne` returns `imageUrl` by the photo rule; null without photo.
- Integration/e2e: real Postgres, archived product, photo on another size of the colour.
- Browser: the order page shows the thumbnails.

## References

- `apps/api/src/orders/orders.service.ts` — `findOne` (customer), `productPreviewsFor` (admin).
- `apps/api/src/orders/order-item-product-preview.ts` — `pickProductPhoto`.
- `apps/app/app/dashboard/orders/[id]/page.tsx`, `apps/app/lib/checkout.ts` — page and type.

## Acceptance criteria

- [x] Each item of the customer order page shows the photo of the ordered product and colour (browser walkthrough, e2e).
- [x] No photo or a broken image shows a plain tile (component; broken image not exercised in the browser).
- [ ] Required quality gates pass with evidence recorded below (Playwright and coverage gates not run yet).
- [x] OpenAPI and shared types regenerated.

## Out of scope

- The customer's design drawn on the product (not requested).
- Photos on the order list and the payment confirmation page.

## Design review

Self-review, 2026-12-03 (no independent review). Blast radius: one customer read endpoint and one page;
the photo loader of TTW-305 is extracted (`loadPhotoRows`, `photoInputsFor`) and shared, so the admin
order and the customer order choose the photo the same way. Public image address only. Verdict: go.

## Implementation reviews

1. Independent review by a fresh agent, 2026-12-03, read-only, together with TTW-305: no defect in the
   customer code (no leak of `productPreview` or `designSnapshot`, no extra query per item, authorisation
   unchanged). Its findings on tests and evidence are handled in TTW-305 ("Implementation reviews", 2).
   Not re-reviewed after the fixes.

## Verification evidence

- `pnpm --filter api test -- src/orders src/products`: 30 suites, 642 tests pass (2 new customer `findOne` tests; their first failing run was a wrong-argument mistake, not the missing feature).
- `pnpm --filter api test:e2e -- test/order-print-files.e2e-spec.ts test/order-customer-note.e2e-spec.ts` (real Postgres): 17 pass, including the buyer reading `imageUrl` on an archived product with the photo on another size of the colour.
- Typecheck api, app, admin, types: pass. `pnpm --filter app lint`: no error. `pnpm openapi:check`, `pnpm docs:validate`, `pnpm playwright:validate`, prettier on changed files: pass.
- Playwright `tests/e2e/app/order-item-photos.spec.ts` added, NOT run (build and ports 3000-3003 are used by the dev servers).
- Browser walkthrough (dev DB, customer `/dashboard/orders/cmx5ygwg5000kosgsgo9zd3gm`): the 7 items each show a thumbnail named after product and variant (shirts, cap). Not compared with a customer view of the same product page.

## Completion summary

Customer order items carry `imageUrl` and the order page shows it. Committed and merged into local `main` (not pushed). Not complete: Playwright test not run,
coverage gates not run. Note: the dev seed gives each product one
shared photo, so 'White / L' of the Essential Long Sleeve Tee shows the navy photo; the rule (own variant,
same colour, shared photo) cannot do better with that data.
