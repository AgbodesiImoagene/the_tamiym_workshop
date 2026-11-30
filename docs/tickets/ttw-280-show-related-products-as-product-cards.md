# TTW-280 — Show the related products as product cards

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

Owner report, 2026-11-30: on `/dashboard/products/[id]` the "Related products" section shows no picture.
No picture was ever built: the section renders only the product name in a bordered link
(`apps/app/app/dashboard/products/[id]/page.tsx:578-596` before this ticket). TTW-268 listed
"related-product cards with photos, swatches and prices" as out of scope, to be ticketed if wanted.
The Figma "Dashboard/Products/Product Info" frames show each related product as the card of the product
list: photo, colour swatches, name, size range, price line, "No Minimum", "Best Seller" and express tags.
`GET /products` already returns what the card needs.

## Proposal

Front only, `apps/app`. Move the card of the product list into a shared component,
`components/product-card.tsx`, and use it for the list and for "Related products". The only new
parameter is the image `sizes` hint, because the two grids differ.

The black and white classes hard-coded in the moved block become theme tokens.

Unchanged: which products are suggested (same category, newest first, current product excluded, at most
four, hidden when there is none), the section heading and its grid.

Rejected: a second, smaller card for the related products (two cards to keep aligned, and Figma draws
one).

## Invariants

- The product list shows the same content and keeps the whole card as one link.
- A product without a photo shows "Image not available", never a stand-in picture.
- No invented data: a card shows only what the API returns.

## Implementation plan

1. Tests first, seen failing: new `__tests__/products/product-detail-related.test.tsx`. Existing tests
   are not edited.
2. `components/product-card.tsx`, moved from `app/dashboard/products/page.tsx`.
3. Use it in the list page and in the product page.
4. Extend `tests/e2e/app/products-cart.comprehensive.spec.ts`.
5. App typecheck, lint, tests, validators, Playwright on a throwaway database, browser walk.

Plan approved by the product owner on 2026-11-30. The approval covered the plan only: no commit, push or
merge.

## Test and observability plan

- Unit/component: related card with photo and alternative text, without photo, price line (base price,
  bulk tier, quote on request), colours, size range, "Best Seller" and express tags, link to the product.
- Integration/e2e: a related card shows its photo or "Image not available" and opens that product.
- Failure, retry, and concurrency: a failed related-products read hides the section (unchanged).
- Logs, metrics, traces, and alerts: none (display only).

## References

- `apps/app/app/dashboard/products/[id]/page.tsx` — related-products query and section.
- `apps/app/app/dashboard/products/page.tsx` — the list card before this ticket.
- `revue-client/screenshots/` (main checkout only), capture of 2026-11-21 at 22.15.31.

## Acceptance criteria

- [x] Each related product shows its photo, or "Image not available" when it has none.
- [x] Each related card shows the same data as the card of the product list and opens that product.
- [x] The product list is unchanged for the customer, and its tests pass without edits.
- [x] Required quality gates pass with evidence recorded below, and Playwright coverage is updated.

## Out of scope

- Which products count as related → product decision, no ticket.
- Three cards per row as in Figma (the page keeps at most four).
- Reviews → TTW-270 (deferred by the client).
- `apps/app/next.config.ts` has no `images.remotePatterns` entry for the storage host (`apps/web` has
  one). `next/image` would refuse a photo served from it: in development the loader throws
  "hostname is not configured", so the whole page fails; in production a broken picture is expected.
  The list and product pages already had this; since this ticket a related product's photo can also
  trigger it on a product page that has no photo. Read from the configuration and the Next loader, not
  reproduced → to be ticketed.
- A product with gallery photos but no `THUMBNAIL` image role shows "Image not available" on its cards
  (the list read returns only that role), as on the product list before this ticket.

## Design review

Not required for a low-risk ticket.

## Implementation reviews

1. 2026-11-30, `/code-review medium` run by the implementing session (not independent). One finding fixed:
   the failed-read test could assert before the read had failed. Left as they are:
   - storage host missing in `apps/app/next.config.ts` (existed before, see "Out of scope");
   - on 213 px cards the size range wraps under the name with its separator bar (the list does the same
     with long names), and the express tag takes two lines. Both stay readable.
2. 2026-11-30, independent review by a fresh subagent: **PASS**, no blocker. It ran app tests, typecheck,
   lint and the validators, and read the other product-page specs for ambiguous selectors (none found).
   - Medium, the storage host: recorded more precisely under "Out of scope".
   - Low, `border-black/10` had become the opaque `border-border` on the colour squares, a visible
     change on the list: fixed with `border-foreground/10`.
   - Low, the "invents nothing" test did not check the missing size range: assertion added.
   - Left: the e2e scenario covers only "Image not available" (the e2e seed has no `THUMBNAIL` role);
     the express tag takes two lines on narrow cards.

## Verification evidence

Run from the worktree on 2026-11-30 (Node 24, `pnpm install --frozen-lockfile`, `pnpm db:generate`).

- Tests first: `product-detail-related.test.tsx` — 5 failed (no card or "View product" link in the
  related section), 1 passed (the failed-read case freezes existing behaviour).
- After the change and the review fix: `pnpm --filter app test` — 67 suites, 672 tests passed, no existing
  test edited. `pnpm --filter app typecheck` and `pnpm --filter app lint` — no errors.
- `pnpm playwright:validate` and `pnpm docs:validate` passed; `prettier --check` on the touched files
  clean.
- Playwright on a throwaway database `tamiym_workshop_test_ttw280` (`migrate deploy`, `db seed`,
  `seed:e2e`, build; Redis db 13), dropped afterwards. API on 3011 and app on 3012 through a temporary,
  uncommitted config, because the developer's servers held 3001 and 3002.
  `products-cart.comprehensive.spec.ts`, projects `setup` and `chromium-app` — 34 passed, including the
  new scenario on desktop-1440, tablet-834 and mobile-393.
- Browser walk (temporary Playwright script, development catalogue): list, product, related card, next
  product at 1280, 1600, 834 and 393 px. Three related photos loaded at each width, no horizontal
  overflow, no console error; screenshots read at 1280, 1600 and 393 px. Badges checked on one screenshot
  with the flags added to the list answer in the browser.

- After the independent review's two fixes: `pnpm --filter app test` 67 suites, 672 tests passed; app
  typecheck and lint clean. Playwright and the browser walk ran before the colour-square border class
  changed and were not repeated.

**Not verified.** A photo served by the file storage (development photos are data URLs). The other
Playwright specs, Firefox and WebKit were not run.

## Completion summary

Done: the related products of the product page are the cards of the product list, in the new shared
`components/product-card.tsx`; hard-coded black and white classes of the card became theme tokens.

Deviation from the plan: none.

Committed and merged into the local `main` on the product owner's request, then pushed on request
(2026-11-30). CI run 46385018772 on `main` at `b3ba7a3`: Playwright Comprehensive passed (run 46385018763), as did
unit tests, lint, type check, format, the builds and Playwright Smoke. The CI run itself failed on
Documentation (a TTW-281 ticket state, fixed) and API Integration (the 5-minute step limit, after all
tests had passed; no API file changed). Left to do: a green CI run on `main`.

Follow-ups, not ticketed yet: storage host for `next/image` in `apps/app`; three related cards per row as
in Figma (an existing test fixes the read at five products).
