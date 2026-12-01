# TTW-295 — Make the admin products page easier to use

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

Reported by the product owner on 2026-12-01 on `/admin/catalog/products` (`apps/admin`).

- No button creates a category. The page `/admin/catalog/categories` exists, but nothing links to
  it: the sidebar has one "Catalog" entry that opens the products list.
- "New product" sits in the page header next to the "Signed in as" block, small and easy to miss.
- The list has no search, no filter, no count, and no pagination: every product is rendered at once.
- The only way into a product is a button named "Workshop setup".

## Proposal

- Put a toolbar above the list: search (name or slug), status filter, category filter, then the
  "New category" and "New product" buttons.
- Add "Products | Categories" tabs on both catalogue pages, so Categories can be found.
- Make the picture and the name of a row open the product; rename the button "Edit product".
- Show "Showing X–Y of N" and paginate by 10 (Previous / Next, page number); filters reset the page.
- Distinguish "no product yet" from "no result for these filters" (with "Clear filters").
- `/admin/catalog/categories?new=1` opens ready to create.

Pagination is done in the browser: `GET /admin/products` already returns the whole list, and the
page already loaded it. Rejected: a paginated API (contract change, not needed at this size).
Follow-up if the catalogue grows past a few hundred products.

## Invariants

- No API or contract change. "New product" stays a link to `/admin/catalog/products/new`.
- Every product stays reachable through the pages; the page number never exceeds the last page.

## Implementation plan

1. Branch `claude/ttw-295-catalog-products-toolbar` from `main`, in a worktree (TTW-293 is
   uncommitted in the main checkout).
2. Playwright spec first, failing.
3. `catalog-tabs.tsx`, products page, categories page.
4. Browser journey, gates, independent review.

## Test and observability plan

- Unit/component: none (`apps/admin` has no unit tests).
- Integration/e2e: `tests/e2e/admin/catalog-products-list.comprehensive.spec.ts`.
- Logs, metrics, traces, and alerts: none.

## References

- `apps/admin/app/admin/catalog/products/page.tsx`
- `apps/admin/app/admin/catalog/categories/page.tsx`

## Acceptance criteria

- [x] "New category" and "New product" are in a toolbar above the list.
- [x] Categories are reachable from the products page (tabs and button).
- [x] The list can be searched and filtered by status and category.
- [x] The list is paginated, with a count, and filters reset the page.
- [x] Picture and name open the product.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- A paginated API, sorting, bulk actions, deleting a product.
- Sidebar changes.

## Design review

Not required (low risk).

## Implementation reviews

Not done yet: independent review pending.

## Verification evidence

Run on 2026-12-01 in the worktree, on spare ports (API 3011, admin 3013), with a throwaway database
`tamiym_workshop_test_ttw295` (dropped afterwards), `REDIS_DB=12` and a temporary Playwright config
(not committed).

- `pnpm --filter admin typecheck`: pass. `pnpm --filter admin lint`: 0 errors (22 existing warnings).
- Prettier on the touched files, `pnpm playwright:validate`, `pnpm docs:validate`: pass.
- `playwright test tests/e2e/admin --project=setup --project=chromium-admin`: 108 passed, including
  the 4 new tests (toolbar and tabs, search/filter/clear, pagination, open a product).
- One new test first failed on a wrong locator of mine (heading instead of button); fixed in the test.
- Not done: the new spec was not run failing before the implementation; mobile viewports are not
  covered by the new spec (it is not in the viewport matrix).

Deviations: `?new=1` changes nothing on the categories page, whose create form is already open by
default; the link keeps it so the intent is explicit.
