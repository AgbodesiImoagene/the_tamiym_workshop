# TTW-383 — Align the admin print-area preview and editor on the customer workshop frame

**Epic:** Admin catalog
**Status:** Complete
**Risk:** Low
**Blocked by:** None
**Blocks:** None

## Background

On `/admin/catalog/products/[id]`, the print area drawn in "Live composite preview" overflows the product, while the "Print area" editor looks right.
Print area values are fractions of the whole canvas. The customer workshop canvas is square (`apps/app/components/workshop/WorkshopCanvas.tsx:171-176`, 600x600, layers stretched to fill). The admin preview frame is full width x 360 px and the editor frame is 4:3, both with `object-contain`, so the same fractions land on different spots.

## Proposal

Use a square frame (`aspect-square`) and `object-fill` in `LayerCompositePreview` and `PrintAreaEditor`, as in the customer workshop.

## Invariants

- Stored print area values and the API are unchanged.

## Test and observability plan

- Component test in `apps/admin/__tests__/components/layer-composite-preview.test.tsx`.

## Acceptance criteria

- [ ] The preview frame is square and the print area rectangle lies inside the product.
- [ ] The editor frame is square too, so both show the same rectangle.

## Out of scope

- Non-square template images are stretched, as in the customer workshop.

## Verification evidence

- `pnpm --filter admin test -- layer-composite-preview`: 3 tests failed before the fix, 3 pass after.
- `pnpm --filter admin typecheck`: pass. `pnpm --filter admin lint`: 0 errors (23 warnings, not from this change).
- Browser check: done by the product owner on the admin product page, print area stays inside the product.

## Completion summary

`LayerCompositePreview` and `PrintAreaEditor` now use a square frame with `object-fill`; the `height` prop of the preview is removed.
