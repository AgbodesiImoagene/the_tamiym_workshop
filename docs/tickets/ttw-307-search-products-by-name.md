# TTW-307 — Search the product list by name

**Epic:** 8 — Client review delivery  
**Status:** In review  
**Risk:** Low  
**Blocked by:** None  
**Blocks:** None

## Background

`/dashboard/products` (`apps/app/app/dashboard/products/page.tsx`) lists products by category tab and page,
with no way to look for a product by name. Requested by the product owner 2026-12-04.

## Proposal

- App only. Add a search field above the category tabs. It sends the existing `search` query parameter of
  `GET /products` (`ProductsQueryDto.search`, full-text on name and description), together with the active
  category. Typing is debounced; any new search or category goes back to page 1.
- A search with no result shows a dedicated message and a "Clear search" button, never the placeholder
  "Preview" cards.
- **Changed 2026-12-04:** the owner wants partial search ("Class" finds "Classic"). The existing `search` (full text, whole words) is left untouched; the API gains `nameContains` (case-insensitive substring of the product name, max 100) and the page uses it instead.

## Invariants

- `search` keeps its behaviour and tests; only the optional `nameContains` parameter is added (OpenAPI regenerated). No migration.
- Without a search, the list, tabs and pagination behave exactly as before.

## Implementation plan

1. Failing tests (Jest for the request, Playwright for the journey).
2. `getDashboardProducts` gains `search`.
3. Search field, debounce, empty state on the page.
4. Gates, browser walkthrough.

## Test and observability plan

- Unit: `nameContains` is sent when given, omitted when empty or blank.
- E2E: type a name → filtered cards; clear → full list; unknown name → message.

## Acceptance criteria

- [x] Typing a part of a product name filters the list, any case.
- [x] Search and category combine; page resets to 1.
- [x] No result shows "No products match" with a working "Clear search".
- [~] Required quality gates pass with evidence below.

## Out of scope

- Searching the description.

## Verification evidence

Run from `apps/app`:

- `pnpm test -- __tests__/products __tests__/lib/products.test.ts` → 14 suites, 156 tests passed, including the
  new `__tests__/products/products-page-search.test.tsx` (debounce then search from page 1; no-result message,
  no preview cards, "Clear search") and `getDashboardProducts search (TTW-307)` in `__tests__/lib/products.test.ts`.
  The existing `product-list-page.test.tsx` is unchanged and passes (`search` is sent only when not empty).
- `pnpm typecheck`, `pnpm lint`, `prettier --check` on touched files → clean.
- `pnpm build` (all 5 packages) → successful.

Partial search (deviation from the first plan, see Proposal):

- `pnpm test -- src/products` in `apps/api` → 13 suites, 286 tests passed; new: "should filter by a part of the name,
  ignoring case (TTW-307)", "should not filter by name when nameContains is blank (TTW-307)".
- `pnpm typecheck` (api, app) clean; `pnpm lint` (app) clean; api lint result not seen.
- `pnpm openapi:generate` then `pnpm openapi:check` → "OpenAPI contract drift check passed."
- App: `pnpm test -- __tests__/products __tests__/lib/products.test.ts` → 156 tests passed.
- Tests were written together with the code, not seen failing first.
- The developer's running API (no watch mode) must be restarted: before that it answers 400 "property nameContains should not exist".

**Not verified:** the Playwright journey `the list can be searched by product name (TTW-307)` in
`tests/e2e/app/products-cart.comprehensive.spec.ts` is written but was **not run**: the shared test database is not
migrated, and the developer's own API (port 3001) was running, so a Playwright run would have hit it. The page was
not walked through in the browser either (sign-in needed).

## Completion summary

Search field on `/dashboard/products` using the existing `search` parameter (whole words). No backend change. Deviation from plan: added a component test because the Playwright run was not possible. Partial search added later through `nameContains`. Remaining: restart the dev API, run the Playwright test (now typing "hood") on a throwaway database, independent review, commit/merge (not yet approved).
