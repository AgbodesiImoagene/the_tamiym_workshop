# TTW-336 — Show a product image in the product list when no thumbnail role is set

**Epic:** Catalogue
**Status:** In review
**Risk:** Standard
**Blocked by:** None
**Blocks:** None

## Background

`GET /products` (list) only reads `productImageRoles` with `role = THUMBNAIL` (`apps/api/src/products/products.service.ts`, `findAll`). A product with images but no THUMBNAIL role shows the placeholder in `/dashboard/products`, while its detail page and the design editor show the image (they read `images`).
Reproduction: product `cmxks8y4a00036dguuyntavyd` in `tamiym_workshop_dev` has 2 `product_images` (media READY) and 0 `product_image_roles`.

## Proposal

In the list, when a product has no THUMBNAIL role, fall back to its first product image (not tied to a variant, lowest `sortOrder`), returned in the same shape: `productImageRoles: [{ image }]`. No contract change; the THUMBNAIL role stays preferred.

## Invariants

- A THUMBNAIL role always wins over the fallback.
- Response shape and OpenAPI unchanged; `images` is not leaked in the list response.
- Products without any image still return an empty `productImageRoles`.

## Implementation plan

1. Tests in `products.service.spec.ts` (fallback, thumbnail priority, no image), failing first.
2. Add `images` (take 1) to the list query; map into `productImageRoles` when empty.

## Test and observability plan

- Unit: the three cases above.
- Integration/e2e: manual run of `/dashboard/products` in dev.

## Acceptance criteria

- [x] `GET /products` returns the image of `cmxks8y4a…` (browser check left to the user).
- [x] Quality gates pass, `pnpm openapi:check` shows no drift.

## Addendum (same ticket, asked by the product owner)

The admin catalog media card did not say that a Thumbnail role exists. Added a note in `apps/admin/components/admin-product-merchandising.tsx`, shown when the product has images but no THUMBNAIL role: "No thumbnail is set. The product list shows the first image until you assign the Thumbnail role…". Verified: admin typecheck OK, lint 0 errors. Not verified: rendering in the browser, no Playwright assertion added.

## Out of scope

- Admin UX to set the thumbnail role.

## Design review

Standard: small, API-only, shape-preserving change; no duplication (reuses `attachImageUrl`). Verdict: OK.

## Implementation reviews

Pending.

## Verification evidence

- Tests first: `pnpm test -- src/products/products.service.spec.ts -t findAll` → "falls back to the first product image…" failed before the change (2 other new tests already passed, as expected).
- After: `pnpm test -- src/products` → 14 suites, 315 tests passed.
- `pnpm typecheck` (api) no error; `pnpm lint` (api) 0 errors (14 pre-existing warnings); `pnpm openapi:check` → no drift.
- Real API (branch code, port 3011, dev DB): `GET /v1/products?limit=100` now returns the thumb URL for `cmxks8y4a00036dguuyntavyd` (`.../thumb.webp`), previously `productImageRoles: []`.
- Not verified: visual rendering in `/dashboard/products` in the browser (the running API on 3001 belongs to another session and still runs old code).

## Completion summary

List falls back to the first non-variant product image when no THUMBNAIL role exists. API only, contract unchanged. Not committed.
