# TTW-346 — Paginate the discounts list in admin

**Epic:** 8 — Client review delivery\
**Status:** In review\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** None

## Background

`/admin/pricing/discounts` loads every discount at once through `GET /admin/discounts`
(`DiscountsService.findAll`: discounts with their campaign, product and variant links). There is no
pagination. The page also looks the discount being edited up in that loaded list
(`discountsQuery.data.find(...)`), so a paginated list would lose the selection on page change.

## Proposal

- New `GET /admin/discounts/page?page=&limit=` returning `{ items, total, page, limit, totalPages }`
  (default limit 10, max 50, ordered by `createdAt desc` then `id`). Same item shape as `GET /admin/discounts`.
  Declared before `GET /admin/discounts/:id`. Same permission as the list (`ANY_ADMIN`).
- `GET /admin/discounts` is unchanged (nothing else in the repo calls it besides this page, but it
  stays as the full-list contract).
- The admin page uses the new route with Previous / Next and "Page X of Y".
- The edited discount is fetched by id (`GET /admin/discounts/:id`, existing route) so it survives page
  changes and is refreshed after a save (the `admin-discounts` query key prefix is invalidated).
- Rejected: screen-only pagination (rejected by the product owner); paginating the existing route.

## Invariants

- The unpaginated route, create and update behave as before.
- Pricing code under `apps/api/src/pricing/` is untouched (another batch works there).

## Implementation plan

1. Failing unit tests for `DiscountsService.findPage` and the query DTO.
2. Service + controller route + DTO + permission map entry; `pnpm openapi:generate`.
3. Admin client functions and page (selection by id).
4. Playwright test (more than 10 discounts, page 2, edit from page 2).
5. Gates.

## Test and observability plan

- Unit: page 1 / page 2, limit cap, total, empty; DTO validation; route permission map.
- E2E: create 11 discounts, see page 2, edit one there, navigate back.

## References

- `apps/api/src/discounts/discounts.service.ts` — `findAll`.
- `apps/api/src/admin/admin-discounts.controller.ts` — list.
- `apps/admin/app/admin/pricing/discounts/page.tsx` — list and editor.
- TTW-310 — same pattern for shipping zones.

## Acceptance criteria

- [x] The discount list shows at most one page and lets the admin move between pages.
- [x] A discount selected for editing stays selected across page changes and shows saved values after an edit.
- [x] Required quality gates pass with evidence recorded below.
- [x] OpenAPI artefacts regenerated.

## Out of scope

- Search or filters on the discount list.

## Verification evidence

- Tests first: `discounts-page.service.spec.ts` (5), `list-discounts-query.dto.spec.ts` (2) and 2 new tests in `admin-discounts.controller.spec.ts` failed before the code existed (7 failed, 7 passed on the run; module/method missing), then passed.
- `pnpm --filter api test`: 245 suites, 3804 passed. `pnpm --filter api typecheck`: OK. `pnpm --filter api lint`: 0 errors.
- `pnpm openapi:generate` then `pnpm openapi:check`: passed. `pnpm docs:validate`, `pnpm playwright:validate`: passed. `pnpm format:check`: passed.
- `pnpm --filter admin typecheck`: OK. `pnpm --filter admin lint`: 0 errors (22 warnings already there, none in the changed page).
- Playwright, `--project=setup --project=chromium-admin`, after `pnpm build`: `discounts-pagination.comprehensive.spec.ts` passed (11 INACTIVE discounts created through the API; page 1 of N with 10 rows and Previous disabled; Next to page 2; Edit a discount found only there; Previous back to page 1 and the editor still shows it; rename and "Discount updated."; the new code shows in the editor and on page 2; strict console guards clean). `admin-roles.comprehensive.spec.ts` (touches this page for read-only/edit controls): 26 passed with it.
  The first run of the new test failed because the admin build pointed at an older API on port 3001 without the new route; the passing run used my own API on port 3101 (`PORT=3101 PLAYWRIGHT_API_URL=http://localhost:3101`) and an admin rebuilt with `NEXT_PUBLIC_API_URL=http://localhost:3101/v1`.
- Item shape and `GET /admin/discounts`: unchanged (only this page called it).

## Deviations and notes

- Route permission `GET /admin/discounts/page: ANY_ADMIN` added to `admin-route-permissions.ts` (required by `admin-route-permissions.spec.ts`).
- The editor loads the discount through `GET /admin/discounts/:id` (existing route), with the row from the list as placeholder. After creating a discount the page goes back to page 1.
- The Playwright test leaves its 11 INACTIVE discounts (codes `TTW346-<timestamp>-NN`) in the test database: no discount delete route exists.
- NOT done: manual browser walkthrough by the owner. Nothing committed or pushed.
