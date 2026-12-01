# TTW-295 — Make the admin products page easier to use

**Epic:** 8 — Client review delivery\
**Status:** Complete\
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
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- A paginated API, sorting, bulk actions, deleting a product.
- Sidebar changes.

## Design review

Not required (low risk).

## Implementation reviews

1. Independent reviewer (fresh agent, static review of the diff), 2026-12-01: PASS, no blocking
   finding. Minor findings, all handled in a follow-up commit:
   - the Archived filter test asserted nothing (no archived product is seeded) and the category
     filter was untested: both now asserted (empty state, Active rows, Bulk Catalogue rows);
   - the page reset after a filter was not tested (the page number is clamped): the test now goes
     to the last page, checks Next is disabled, then filters and expects "Page 1";
   - `?new=1` did nothing: removed from the link, the test and this ticket;
   - an empty catalogue showed two "New product" links: the empty state no longer has one;
   - the thumbnail link is no longer a separate tab stop (`aria-hidden`, `tabIndex={-1}`);
   - tabs use theme tokens (`text-muted-foreground`, `hover:text-foreground`) and the label "Catalog".
     Not changed: the toolbar stays active while loading or on error (no effect, harmless).

## Verification evidence

Run on 2026-12-01 in the worktree, on spare ports (API 3011, admin 3013), with a throwaway database
`tamiym_workshop_test_ttw295` (dropped afterwards), `REDIS_DB=12` and a temporary Playwright config
(not committed).

- `pnpm --filter admin typecheck`: pass. `pnpm --filter admin lint`: 0 errors (existing warnings).
- Prettier on the touched files, `pnpm playwright:validate`, `pnpm docs:validate`: pass.
- `playwright test tests/e2e/admin --project=setup --project=chromium-admin`: 108 passed, first run
  and again after the review fixes (4 new tests: toolbar and tabs, filters, pagination, open a product).
- Checks added on 2026-12-01 (same stack, admin in `next dev`, throwaway database dropped afterwards):
  - Old code (`products/page.tsx` and `categories/page.tsx` from 5e3eaf6, no `catalog-tabs.tsx`):
    the 4 new tests failed (4 failed, setup passed); current code: 4 passed.
  - Mutation: removing `setPage(1)` from the search handler fails only the pagination test
    (1 failed, 13 passed); restored, 14 passed.
  - Mobile: the spec at a 393 x 851 viewport: 4 passed; no horizontal overflow on the page. The
    spec itself is still not part of the viewport matrix.
