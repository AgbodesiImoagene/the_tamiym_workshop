# TTW-305 — Show the product photo and the design on it in the admin order page

**Epic:** 8 — Client review delivery\
**Status:** In review\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** None

## Background

On `/admin/orders/[id]` (`apps/admin/app/admin/orders/[id]/page.tsx`) an item shows text only: product,
variant, SKU, design name and quantity. The design preview (`apps/admin/components/order-print-files.tsx`,
`SidePreview`) is an SVG on a white background: a dashed print-area rectangle and the layers, with no
product photo or mockup, and layers are not clipped to the print area. The customer's workshop
(`apps/app/components/workshop/WorkshopCanvas.tsx`) draws the design on the product's template layers
(photo/mockup, tint or replacement image per colour) and clips each layer to the print area. So the
admin does not see the order as the customer saw it. Reported by the product owner 2026-12-03.

The API (`OrdersService.findOneForAdmin`) selects no `ProductImage` and no template layer or colour effect.

## Proposal

- API: for each order item, add to the admin order response the product/variant photo (colour-aware) and,
  for each view of the frozen design snapshot, the template layers and the effects of the colour that was
  ordered. Reuse the workshop context logic instead of duplicating it, and do not require the product to
  be ACTIVE (orders on archived products must still render).
- Admin: show a product thumbnail in the item row, and draw each side as template layers, then the frozen
  design layers clipped to the print area, in the same 600×600 frame as `WorkshopCanvas`.
- The design shown stays the frozen `designSnapshot`, never the live design.
- Rejected: reusing the Fabric `WorkshopCanvas` in the admin (heavy dependency, needs Fabric JSON, which the
  admin snapshot is not); rendering the live design (can change after the order).

## Invariants

- Customer routes still never receive `designSnapshot`.
- The admin response still carries no raw Fabric JSON.
- A missing image, template or colour effect degrades to the current preview and never breaks the page.
- No migration; no money or stock logic touched.

## Implementation plan

1. Ticket, design review.
2. Failing tests (API, admin geometry).
3. API: extend `findOneForAdmin` (+ extracted shared helper), DTO/Swagger, `pnpm openapi:generate`.
4. Admin: types, item thumbnail, `SidePreview` with template layers and clipping.
5. Gates, browser walkthrough, implementation review.

## Test and observability plan

- Unit/component: admin geometry/clip helper; API helper picking colour images and effects.
- Integration/e2e: admin order detail returns template layers/effects for an archived product and a variant
  without photos.
- Failure, retry, and concurrency: none (read-only endpoint).
- Logs, metrics, traces, and alerts: none new.

## References

- `apps/api/src/orders/orders.service.ts` — `findOneForAdmin`, `withPrintFiles`.
- `apps/api/src/orders/order-item-design-snapshot.ts` — snapshot and `toAdminPrintFiles`.
- `apps/api/src/products/products.service.ts` — workshop context.
- `apps/admin/components/order-print-files.tsx` — `SidePreview`.
- `apps/app/components/workshop/WorkshopCanvas.tsx` — reference rendering.

## Acceptance criteria

- [x] Each item of an admin order shows the product photo of the ordered colour (browser walkthrough, e2e).
- [x] Each design side shows the design on the product's template, clipped to the print area, matching the customer's workshop (browser walkthrough; not compared pixel by pixel).
- [x] Archived product, product without template, broken image: the page still renders with a clear fallback (API e2e; the fallback note reads what is really drawn).
- [ ] Required quality gates pass with evidence recorded below (Playwright and coverage gates not run yet).
- [x] OpenAPI and shared types regenerated.

## Review follow-ups (2026-12-03)

- Photo: the ordered variant's photo, else a photo of another size of the same colour, else a shared
  photo; never another colour (same rule as the customer's `imagesForColor`).
- Payload: `productPreview.views` holds only the sides of the frozen design, and no template is read
  for an item without a design.
- OpenAPI: `GET /admin/orders/:id` has no response DTO (as for `printFiles`, TTW-101); `productPreview`
  is described in the Swagger text and typed by hand in `apps/admin/lib/print-files.ts`. Typing the
  whole admin order response is deliberately left out of this ticket.

## Out of scope

- Images on the customer order page (not requested).
- Skew, stroke, crop and filters in the preview.

## Design review

Self-review by the implementing session, 2026-12-03 (no independent review yet). Blast radius: one read
endpoint (`GET /admin/orders/:id`) and one admin page; no write path, no migration. Duplication: the image
URL choice moves to `products/derivative-url.ts`, shared with `ProductsService`; the workshop context
itself is not reused (it requires an ACTIVE product), the template read is a separate grouped query.
Edge cases: archived product, no template, variant without photo, other colour's photo never shown, broken
image, `data:` pictures (dev seed). Verdict: go.

## Implementation reviews

1. `/code-review` (medium), 2026-12-03, same model as the implementer (not a different reviewer). 4 findings:
   photo missing for another size of the ordered colour (important), no acceptance test (nit), repeated
   templates in the payload (nit), `productPreview` not typed in OpenAPI (nit). All four handled, see
   "Review follow-ups". Not re-reviewed after the fixes.
2. Independent review by a fresh agent (no shared context), 2026-12-03, read-only, over TTW-305 and TTW-306.
   Verdict FAIL conditional: no production bug; the Playwright assertion on the template was too weak
   (`svg image` also matched the design layer), the tickets claimed evidence not obtained, tint spellings
   with 4 or 8 digits were ignored, the fallback note ignored layers refused or failing to load, no API e2e
   for REPLACE_IMAGE or for a photo of another colour only. Fixed on `claude/ttw-305-review-fixes`: the
   assertion now targets the PNG data-URL template image, `safeTintHex` takes `#rgba` and `#rrggbbaa`, the
   note is computed from the layers really drawn, a real-Postgres e2e covers REPLACE_IMAGE and the
   other-colour tint and photo. Left open: Playwright and coverage gates not run; the TINT filter keeps a
   slightly lighter edge on semi-transparent pixels than Fabric's (cosmetic); `loadPhotoRows` does not
   filter images by scan or moderation status, like the product pages. A picture tied to no variant (a
   template image included) can be the shared photo, as on the customer's product page. Not re-reviewed
   after these fixes.

## Verification evidence

- `pnpm --filter api test -- src/orders src/products`: 30 suites, 634 tests pass (new: `order-item-product-preview.spec.ts` 9 tests, 2 `findOneForAdmin` tests tagged TTW-305). Both groups seen failing before the code existed.
- `pnpm --filter api typecheck`, `pnpm --filter admin typecheck`, `pnpm --filter types typecheck`: pass.
- `pnpm --filter api lint`, `pnpm --filter admin lint`: 0 errors (existing warnings only).
- `pnpm openapi:check`, `pnpm docs:validate`: pass.
- Browser walkthrough (dev DB, order `cmx5ygwg5000kosgsgo9zd3gm`): item thumbnails show the ordered colour; the Classic Cotton Tee Blue / S front and back sides show the design on the blue shirt, clipped to the dashed print area. Not compared pixel by pixel with the customer workshop. A TINT/REPLACE_IMAGE effect was not exercised in the browser (the dev data has none): covered by unit tests only.
- After the review fixes: `pnpm --filter api test -- src/orders src/products`: 30 suites, 640 tests pass (the 4 new unit tests and the 2 changed service tests were seen failing first).
- `pnpm --filter api test:e2e -- test/order-print-files.e2e-spec.ts` (real Postgres): 11 tests pass, including the new archived-product case with a sibling-size photo and a TINT effect (written after the code, so not seen failing).
- Playwright: test added in `tests/e2e/admin/order-print-files.comprehensive.spec.ts` and `pnpm playwright:validate` passes, but it was NOT run (it needs the build and ports 3000-3003, used by the dev servers).
- Not run: the rest of the API e2e suite, coverage gates (`coverage:ratchet`, `coverage:diff`).

## Completion summary

Not complete: Playwright test not run, coverage gates not run, no review by a different reviewer.
Side finding: the API on :3001 had been started without `--watch`, so it served old code until restarted.
