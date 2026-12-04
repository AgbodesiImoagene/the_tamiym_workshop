# TTW-309 — Show the product photo on a product that has no variant

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

On `/dashboard/products/seed-dev-product-mesh-trucker-cap` the photo is missing ("Image not available")
while the list shows it. The API returns the photo (`images[0].url`, no `variantId`, plus a THUMBNAIL
role), but the product has no variant. `page.tsx` builds the gallery with
`product && activeGroup ? imagesForColor(...) : []`, and without variant there is no colour group, so
the gallery is empty. Reported by the product owner 2026-12-04.

## Proposal

- `imagesForColor` accepts no colour group: it then returns the photos tied to no variant, then the
  product's main images (same rule as today, never another colour's photo).
- The page calls it even when `activeGroup` is missing.

## Invariants

- A product with variants shows exactly what it showed before.
- No API, schema or seed change.

## Implementation plan

1. Failing unit tests (`product-variants.test.ts`).
2. `imagesForColor(detail, group | undefined)`; `page.tsx` uses it without the `activeGroup` guard.
3. Gates, browser walkthrough.

## Test and observability plan

- Unit: no group → shared photo; no group and no shared photo → main image.
- Browser: the Mesh trucker cap page shows the photo; a product with variants unchanged.

## References

- `apps/app/lib/product-variants.ts` — `imagesForColor`.
- `apps/app/app/dashboard/products/[id]/page.tsx` — gallery.

## Acceptance criteria

- [x] A product without variant shows its photo on its detail page (unit tests; browser walkthrough pending, needs the owner's login).
- [x] Products with variants unchanged (14 product suites pass).
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- Why `seed:dev` creates this product without variant (the product cannot be ordered from this page).

## Verification evidence

- `pnpm --filter app test -- __tests__/lib/product-variants.test.ts __tests__/products`: 14 suites, 195 passed. The two new tests (TTW-309) failed before the change (`group` undefined).
- `pnpm --filter app typecheck`: OK. `pnpm --filter app lint`: OK.
- Browser walkthrough not done: the page needs a signed-in session.
