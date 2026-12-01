# TTW-293 — Make cart lines open their product and links keep their own colours

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

Reported by the product owner on 2026-11-30 on `/dashboard/cart` of the customer app:

- The text of "Proceed to checkout" is black on blue. "Browse products" has the same fault.
- A product in the cart cannot be opened.
- Fake data should be removed. None was found: the page shows only the cart kept in the browser,
  filled from the real catalogue (`apps/app/lib/cart-store.ts`). Nothing was removed.

Cause of the contrast fault: in `apps/app/app/globals.css` the rule
`a { color: inherit; text-decoration: none; }` sat outside every cascade layer, so it beat the
Tailwind `text-*` and `underline` classes of every link in the app.

## Proposal

- Move the rule into `@layer base`, for the whole customer app (product owner's choice).
- In the cart, the picture and the name of a line link to its product page. A line with a design
  opens it with `?designId=`.

## Invariants

- A link with no colour or underline class looks as before, on hover too.
- Quantity, removal, totals and checkout in the cart do not change.

## Implementation plan

1. Branch `claude/ttw-293-cart-links-and-button-contrast` from `main`.
2. Tests first.
3. `globals.css`, then the cart page.
4. Browser journey, gates, independent review.

## Test and observability plan

- Unit/component: `apps/app/__tests__/cart/cart-page.test.tsx`.
- Integration/e2e: `tests/e2e/app/products-cart.comprehensive.spec.ts`, "cart line opens its
  product and the blue buttons read in white (TTW-293)". It checks the colours, which jsdom
  cannot compute.
- Failure, retry, and concurrency: line with no picture, line with a design.
- Logs, metrics, traces, and alerts: nothing new.

## References

- `apps/app/app/globals.css` — the link rule.
- `apps/app/app/dashboard/cart/page.tsx` — the cart lines.
- `apps/app/app/dashboard/products/[id]/page.tsx` — reads `designId`.

## Acceptance criteria

- [x] "Proceed to checkout" and "Browse products" read in white.
- [x] The picture and the name of a cart line open its product, with its design.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- The same link rule in `apps/web/app/globals.css` and `apps/admin/app/globals.css`: no ticket
  yet.

## Design review

Not required (low risk).

## Implementation reviews

1. Independent agent, 2026-11-30: **FAIL**. The new Playwright test expected
   `rgb(255, 255, 255)`; the theme white is `#fefefe`. It measured the compiled stylesheet in
   headless Chromium: both blue buttons now compute to `rgb(254, 254, 254)` on `rgb(0, 67, 133)`
   (before: `rgb(23, 23, 23)`), and a link with no class is unchanged, hover included. No fault
   in the production code. Fixed: the expected value in the test.
2. Same agent, after the fix: **PASS** on the implementation. `pnpm --filter app test` (843),
   `tsc`, lint and format passed again. The browser journey and the Playwright run are still
   owed.

Found by the review, not changed (the classes written on these links now apply):

- `text-primary` (`#1d99ff`) on white is about 2.95:1, under the 4.5:1 AA level: login,
  register, welcome page, checkout, product page, workshop save panel.
- "Start Designing" on the product page is white on `#1d99ff`, about 2.95:1.
- "Order Details" on the order list is `#0f62fe` on `#cfddf8`, 3.66:1.

## Verification evidence

- Before the fix, `pnpm --filter app test -- cart/cart-page`: 4 link tests failed, 4 tests of the
  existing controls passed.
- After the fix: `pnpm --filter app test` 78 suites, 843 tests passed; `pnpm --filter app
typecheck`, `pnpm --filter app lint` and `pnpm format:check` passed.
- Browser journey, 2026-11-30, `pnpm dev` of the developer, after the server was restarted:
  - empty cart: "Browse products" computes to `rgb(254, 254, 254)` on `rgb(0, 67, 133)`;
  - one plain line and one design line added from the product page; "Proceed to checkout" has the
    same colours and opens `/dashboard/checkout` (no order placed);
  - the name of the design line opens the product with its `designId` and "Ordering your design";
    the picture of the plain line opens the product without it;
  - "+" updates the count and the subtotal; "Remove" empties the cart;
  - at 375 px, no horizontal overflow and both pictures are 301x140 links;
  - order list: "Browse products" is white on blue; design list: "Edit" is readable; product
    page: "Back to products" and "Go to cart" are now blue, "Start Designing" white on blue.
  - Console: only 401 responses of the session renewal and hot-reload socket errors from the time
    the server was down.
- Playwright: not run (listed only). The branch CI (`ci.yml`) runs the `@smoke` tests only, so
  it will not run this one. `playwright-comprehensive.yml` does: on `main`, nightly, or started
  by hand on the branch.
- `pnpm docs:validate` fails on a link of the local `docs/tickets/ROADMAP.md` to
  `ttw-287-screen-every-printed-text.md`, absent from this branch; not touched here.

## Completion summary

The two blue buttons of the cart read in white, and a cart line opens its product page, with its
design. The link rule of the customer app moved into `@layer base`, so other links now show the
colours written on them. No fake data was found. No API or schema change. Owed: the Playwright
run (CI), commit and merge, on request.
