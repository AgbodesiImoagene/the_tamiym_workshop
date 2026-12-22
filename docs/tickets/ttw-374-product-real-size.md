# TTW-374 — Add an optional real-life height and width to a product

**Epic:** Catalogue
**Status:** In review
**Risk:** Standard
**Blocked by:** None
**Blocks:** None

## Background

When an admin creates a product (`/admin/catalog/products/new`), nothing tells them how big the real
object is. The only sizes on `Product` are the package dimensions (`packageLengthMm`, `packageWidthMm`,
`packageHeightMm`), which feed shipping rates and are not the size of the item itself. Admins want a
real-life reference (for example a T-shirt of 70 × 50 cm) next to the product.

## Proposal

Two optional columns on `Product`: `heightMm` and `widthMm` (`Int?`, millimetres, like the package
fields). Admins type centimetres (decimals allowed, for example 27.5); the admin app converts to whole
millimetres. They are written by `POST /admin/products` and `PATCH /admin/products/:id` and returned by
the admin detail. A `null` on PATCH clears the value. Reference only: they change no price, shipping
rate, editor behaviour or customer page.

Rejected: reusing `packageHeightMm` / `packageWidthMm` (different meaning, they drive shipping); a free
text "size" field (not comparable, not validated).

## Invariants

- Both fields are optional; a product without them behaves exactly as before.
- Package dimensions and shipping rates are untouched.
- Values are whole millimetres, at least 1.

## Implementation plan

1. Tests first (unit, e2e, admin conversion helper), seen failing.
2. Prisma schema + CLI-generated migration; DTOs; service create/update.
3. Admin: helper, creation form, product settings panel.
4. `pnpm openapi:generate`; gates; browser walkthrough.

## Test and observability plan

- Unit: `products.service.spec.ts`, DTO validation, admin cm→mm helper.
- Integration/e2e: `apps/api/test/product-real-size.e2e-spec.ts` (create, read, update, clear, refuse 0/negative/decimal).
- Logs, metrics, traces, and alerts: none (no new behaviour worth alerting on).

## References

- `apps/api/prisma/schema.prisma` — `model Product`.
- `apps/api/src/products/products.service.ts` — `create`, `update`.
- `apps/admin/app/admin/catalog/products/new/page.tsx`, `apps/admin/components/admin-product-settings-panels.tsx`.

## Acceptance criteria

- [x] An admin can create a product with or without height and width (cm); both are optional.
- [ ] The values show on the product page in admin, can be changed and cleared.
- [ ] 0, negative or non-integer millimetres are refused by the API with 400.
- [ ] Gates pass with evidence below; OpenAPI and shared types regenerated.

## Out of scope

- Showing the size to customers; per-variant sizes; unit choice per admin.

## Design review

Standard risk: nullable columns, no money/stock/auth path. Blast radius limited to catalogue create/update
and the admin forms. Duplicate check: package fields kept separate on purpose. Verdict: go.

## Implementation reviews

Not done yet (independent review still to run).

## Verification evidence

- `prisma migrate dev --name ttw374_product_real_size` → `20261222203508_ttw374_product_real_size` (two nullable INTEGER columns); also applied to `tamiym_workshop_test` with `migrate deploy`.
- Unit: `products.service.spec.ts` + `product-real-size.dto.spec.ts` + all `src/products` → 15 suites, 329 tests pass. Admin `pnpm --filter admin test` → 26 suites, 255 tests pass (includes `product-real-size.test.ts`).
- e2e (real Postgres): `product-real-size.e2e-spec.ts`, `product-badge-flags.e2e-spec.ts`, `products.e2e-spec.ts` → 3 suites, 24 tests pass.
- `pnpm openapi:generate` then `pnpm openapi:check` passes; typecheck api / admin / types clean; api lint 0 errors; `pnpm format:check` clean.
- Tests were seen failing before the code (fields did not exist), then passing.
- Browser walkthrough (api :3001 + admin :3003, signed-in admin, dev DB): created "Size test tee" with 27,5 and 50 → stored 275 / 500 mm, shown as 27.5 / 50 cm on the product page; changed height to 30 and emptied width → 300 mm / NULL; typing `abc` → form error, nothing sent. Test product deleted afterwards. The Create-without-size path is covered by the e2e only.
- Not verified: full `pnpm verify`, coverage diff and the web/app test suites were not run.

## Completion summary

Optional `heightMm` / `widthMm` on `Product`, written by create and update (`null` clears), shown and edited in cm on the admin creation form and the product settings panel. Deviation: a numeric string such as `"70"` is accepted (the global ValidationPipe converts it, as for every other numeric field), so the e2e does not test that case.
