# TTW-310 — Paginate the shipping zones list in admin

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** None

## Background

`/admin/shipping/zones` loads every zone at once through `GET /admin/shipping-zones`
(`ShippingAdminService.listZones`: zones with areas, rules and rates). The list has no pagination.
The same endpoint is used by the zone detail page (`zones/[id]/page.tsx`) to find which other zone
already holds a state or LGA, so it must keep returning every zone.

## Proposal

- New `GET /admin/shipping-zones/page?page=&limit=` returning `{ items, total, page, limit, totalPages }`
  (default limit 10, max 50, ordered by name then id). `GET /admin/shipping-zones` is unchanged.
- The admin list page uses the new route with Previous / Next and "Page X of Y".
- Rejected: paginating the existing route (breaks conflict detection on the detail page); screen-only
  pagination (rejected by the product owner).

## Invariants

- The unpaginated route and the detail page behave as before.
- Each item has the same shape as today (including `offeredAtCheckout` on rates).

## Implementation plan

1. Failing unit tests for `listZonesPage`.
2. Service + controller route + DTO; `pnpm openapi:generate`.
3. Admin client function and page.
4. Playwright test (more than 10 zones, page 2).
5. Gates.

## Test and observability plan

- Unit: page 1 / page 2, out-of-range page, limit cap, total.
- E2E: create 11 zones, see page 2 and navigate back.

## References

- `apps/api/src/shipping/shipping-admin.service.ts` — `listZones`.
- `apps/api/src/admin/admin-shipping.controller.ts` — `listZones`.
- `apps/admin/app/admin/shipping/zones/page.tsx` — list.

## Acceptance criteria

- [x] The zone list shows at most one page and lets the admin move between pages.
- [ ] The zone detail page still detects places held by other zones.
- [ ] Required quality gates pass with evidence recorded below.
- [x] OpenAPI artefacts regenerated.

## Out of scope

- Search or filters on the zone list.

## Verification evidence

- `pnpm --filter api test`: 212 suites, 3347 passed. The 5 new tests (`shipping-admin-zones-page.service.spec.ts`) failed before the service method existed.
- `pnpm --filter api typecheck`: OK. `pnpm --filter api lint`: 0 errors (warnings already there).
- `pnpm openapi:generate` then `pnpm openapi:check`: passed. `pnpm docs:validate`, `pnpm playwright:validate`: passed.
- `pnpm --filter admin typecheck` / `lint`: OK (0 errors).
- `pnpm format:check`: 2 files flagged, neither touched here (`apps/app/__tests__/lib/products.test.ts`, `docs/tickets/ROADMAP.md`).
- `pnpm coverage:diff`: reports 19.94% but compares against a stale `origin/main` with ~700 unrelated lines; not usable as evidence. Not resolved.
- `pnpm exec playwright test tests/e2e/admin/shipping-zones-pagination.comprehensive.spec.ts --project=setup --project=chromium-admin` (after `pnpm build`, dev servers stopped): 11 passed, including the new pagination test (11 zones created, page 1 of N with 10 cards, Next to page 2, Previous back; strict console guards clean).
- NOT done: manual browser walkthrough by the owner; no API e2e test of the 400 validation (covered by DTO decorators only).
- Detail page (`getAdminShippingZones`, unpaginated route) untouched.
