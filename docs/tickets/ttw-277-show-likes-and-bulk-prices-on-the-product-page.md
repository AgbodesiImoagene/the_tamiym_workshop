# TTW-277 — Show likes and bulk prices on the customer product page

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Standard\
**Blocked by:** None (API shipped by TTW-269, page completed by TTW-268)\
**Blocks:** None

## Background

TTW-269 added likes and bulk pricing tiers to the product API. The customer product page
(`apps/app/app/dashboard/products/[id]/page.tsx`) shows neither: it has no heart and no volume price,
and the front types declare none of the new fields (`apps/app/lib/products.ts:3-69`).

The Figma "Dashboard/Products/Product Info" frames show a red heart and a count ("50") at the top right
of the product panel. No capture in `revue-client/screenshots/` shows a bulk price table; the product
list cards show one line, "$12.27 each for 30 items".

The quote applies a bulk tier to one order line, so to the quantity of **one size in one colour**, not to
the total of the selection (`apps/api/src/pricing/pricing.service.ts:524`,
`docs/pricing-strategy.md`, "Which tier a standard quote applies"). Size upcharges and design view
surcharges are added on top of the tier price.

## Proposal

Front only, `apps/app`.

### Like button

- Place: top right of the information panel, on the category line, as in Figma.
- Heart (inline SVG, `text-destructive` token) and the count. Filled when liked, outline when not.
- `<button>` with the constant name "Like this product", `aria-pressed` for the state and the count as
  its description.
- Count: `likeCount` of the product detail, then the answer of the like calls.
- State: `GET /products/:id/like`. While it loads, the button cannot be used and shows the detail count.
- If no state could be read: "We could not load your like." (`role="alert"`) and "Try again". The button
  stays unusable: the page never guesses whether the product is liked. A state already received stays
  usable when a later re-read fails.
- A press sends `PUT` (not liked) or `DELETE` (liked) and shows the **server answer**; no optimistic
  update. While the call runs the button ignores further presses (`aria-disabled`, so keyboard focus
  stays on it), also after leaving the page and coming back. Offline, the call fails and says so.
- "Try again" keeps the keyboard focus while it loads, then the heart takes it.
- If the write fails: the former state stays, "We could not save your like." (`role="alert"`) and
  "Try again", which repeats the same call (both are idempotent).
- A detail answer without `likeCount` shows no button and makes no like call.
- Session renewal and the CSRF header come from the existing `apiClient`.

### Bulk prices

- Place: under the headline price. Heading "Bulk prices".
- For the selected colour, each size uses its own tiers when it has some, else the product tiers (the
  rule of the quote). Sizes with the same list share one table. When all sizes share it, no size names;
  otherwise each table names its sizes (by variant name when two variants share a size label).
- Sizes considered: the purchasable ones, all when none is (as for the headline price). A product without
  variants shows the product tiers.
- Rows: "10–24" or "25 or more", and the price each, in the tier currency.
- Note under the tables: "Quantities count separately for each colour, size and design. Extra charges
  may apply; the final price is calculated at checkout."
- Nothing is shown without tiers. Display only: the headline price, the per-size price, the cart and the
  quote do not change.

### Rejected

- Highlighting the tier reached or computing a total from the tiers: the server quote is the price.
- An optimistic heart: it needs a rollback for little gain.
- A new icon dependency: the app draws its icons inline.
- A tier chosen from the total quantity: the quote does not do that.

## Invariants

- The heart never shows a state that the server did not return.
- One user action sends at most one write.
- No bulk price changes a cart line, a quote or an order.
- A variant with its own tiers never shows the product tiers.
- No count or price is shown that the API did not return.

## Implementation plan

1. Tests first, seen failing: new cases in `__tests__/lib/product-variants.test.ts` and
   `__tests__/lib/products.test.ts`; new `__tests__/products/product-detail-likes.test.tsx` and
   `product-detail-bulk-prices.test.tsx`. Existing tests are not edited.
2. `lib/products.ts`: optional types (`likeCount`, `bulkPricingTiers`, per variant too) and the three
   like calls.
3. `lib/product-variants.ts`: helper that returns the tier tables of a colour.
4. New `components/product-like-button.tsx`; place it and the tables in the page.
5. App typecheck, lint, tests, `pnpm playwright:validate`.
6. Browser walk at desktop and mobile width; independent review; update this ticket.

Risks:

- Existing e2e and unit selectors of the page ("Try again", single `status`, colour buttons by name):
  new names must not collide.
- Merge conflicts: no unmerged branch touches `apps/app` today (checked on 2026-11-28); only
  `docs/tickets/README.md` is likely to conflict with other open tickets.
- The browser walk needs the dev database to have the TTW-269 migration and tiers.

Deviations:

- Branch is `claude/ttw-277-product-likes-and-bulk-tiers-ui-51438e` (created with the session from `main`
  at `701ea57`), not `codex/…`: it matches the ticket hook and CI.
- Plan approved by the product owner on 2026-11-28 ("J'approuve le plan"). The approval covered the plan
  only: no commit, push or merge.
- `__tests__/lib/products.test.ts`: the module mock gained `put` and `delete`; no assertion changed.
- Added after review 1, test first: the behaviours on coming back during a write, focus on "Try again",
  announced load error, offline, shared size labels. The read-in-flight test passed even without the
  cancel; it now waits for React Query's notification and fails without it.
- Wording changed on 2026-11-28 with the product owner's approval ("Oui, préciser"): the note said
  "Quantities count per size". The expected text of one new test changed with it.
- One new test read `getCart()?.items`, a field that does not exist. Corrected to `lines` after the first
  green run; the expected values did not change.

## Test and observability plan

- Unit/component: tier choice (product, variant override, mixed, none, sold-out sizes, no variants),
  range labels, change of colour; like load, count, pressed state, like and unlike, double press, load
  error and retry, write error and retry, no button without `likeCount`; the three calls (path, method).
- Integration/e2e: browser walk against the local API (like, reload, unlike, CSRF accepted, tiers per
  colour). No new Playwright spec.
- Failure, retry, and concurrency: double press; a state read in flight does not overwrite a write answer.
- Logs, metrics, traces, and alerts: none.

## References

- `apps/app/app/dashboard/products/[id]/page.tsx:271-310` — top of the information panel.
- `apps/app/lib/product-variants.ts` — colour groups and headline price.
- `apps/app/lib/api.ts` — CSRF header and session renewal.
- `docs/tickets/ttw-269-product-likes-and-bulk-tiers-api.md` — API contract.
- Figma captures (main checkout only) of 2026-11-21 at 22.15.31 and 22.16.10.

## Acceptance criteria

- [x] The product page shows a heart with the like count, and the pressed state of the signed-in user.
- [x] Pressing it likes or removes the like, with the server count, and survives a reload.
- [x] Loading, error and retry states exist; a double press sends one write.
- [x] The bulk prices of the selected colour and its sizes are shown, variant tiers replacing product
      tiers; nothing is shown without tiers.
- [x] Bulk prices change no cart line or quote.
- [x] App typecheck, lint, tests and `pnpm playwright:validate` pass, and the journey was walked in the
      browser, with evidence below.

## Out of scope

- Reviews → TTW-270.
- Likes on the product list, a "liked products" page.
- Any change in `apps/api`, `apps/web`, `apps/admin`, `packages/*`.
- Other differences with the Figma panel listed by TTW-268.

## Design review

2026-11-28, self-review by the implementing session (not independent).

- Blast radius: the customer product page, two helper files and one new component of `apps/app`.
- Duplication: no like button or tier table exists; the list card keeps its one-line `bulkTier`.
- Interfaces: consumes the TTW-269 contract; no API or schema change.
- Edge cases: see the proposal and the test plan.
- Verdict: ready to implement once the product owner approves the plan.

## Implementation reviews

Independent reviewer: a separate read-only agent with a fresh context, 2026-11-28.

### Review 1: FAIL (no blocking finding)

| Finding                                                                           | Severity   | Outcome                                     |
| --------------------------------------------------------------------------------- | ---------- | ------------------------------------------- |
| The read-in-flight test passed without the behaviour it names                     | Should fix | Test strengthened; fails without the cancel |
| Back on the page during a write: second write possible, late read reverts answer  | Should fix | Fixed, test first                           |
| Both "Try again" buttons dropped the keyboard focus                               | Should fix | Fixed, test first                           |
| A failed re-read leaves a known state usable, against the ticket wording          | Minor      | Kept; ticket wording corrected              |
| Two variants with one size label: duplicate captions and React key                | Minor      | Fixed, test first                           |
| Load error not announced                                                          | Minor      | Fixed, test first                           |
| Offline: calls paused without any message                                         | Minor      | Fixed, test first for the write             |
| "Quantities count per size" omits that colours and designs are also counted apart | Minor      | Fixed after the product owner's approval    |

### Review 2: PASS

Same reviewer, whole change. Ran the targeted suites (149 tests) and app typecheck; removing each fix in a
scratch copy makes a test fail. It did not rerun the full suite, lint or `playwright:validate`. New minor
findings, accepted, not fixed (`components/product-like-button.tsx`):

- After a failed load, coming back shows the error while the new read is still running.
- When "Try again" fails too, the unchanged message is probably not announced again (inferred).
- A write that fails after the customer left and came back leaves the former state without a message.

## Verification evidence

2026-11-28, Node 24.22.1, in the worktree.

- New tests seen failing first (`pnpm test -- __tests__/products __tests__/lib/products.test.ts
__tests__/lib/product-variants.test.ts`): 29 failed, 114 passed. The failures: missing functions,
  missing heart, missing "Bulk prices" region. The new "shows nothing" cases already passed.
- After the implementation, before review: `pnpm --filter app test` 63 suites, 632 tests passed;
  `pnpm --filter app typecheck` and `lint` clean; `pnpm playwright:validate` passed;
  `pnpm docs:validate` passed (after the ticket state in the index was corrected); Prettier clean on the
  changed files; `git diff --check` clean.
- Browser walk, built-in browser: this branch's app on `ttw277.localhost:3012` and this branch's API on
  `:3011` with a throwaway database `tamiym_workshop_test_ttw277` (`seed:e2e`, Redis DB 11), signed in as
  the seeded test customer. Three bulk tiers added to that database by SQL (Classic Tee: product 10–24
  ₦6,000 and 25+ ₦5,500; White Large 5+ ₦6,800). The dev database and servers were not touched.
  - Heart: 0 outline, press → filled, 1; reload keeps it; double click → one `DELETE`, 0; Space on the
    focused button works and keeps the focus. Network: `GET`, `PUT`, `DELETE` all 200 (CSRF accepted).
  - Write failure (response faked in the browser): "We could not save your like.", former state kept;
    "Try again" saved it. Load failure (faked): heart unusable, message, "Try again" loaded it.
  - Bulk prices: product tiers on Navy, own tier on White; two named tables when a second White size was
    added to the response in the browser; no section on Campus Hoodie (no tiers).
  - Cart line of 10 Medium Navy stays at ₦6,500; the checkout quote total is ₦62,000, that is 10 × ₦6,000
    plus ₦2,000 shipping, so the server applies the tier the page shows. No order was placed.
  - Mobile 375×812: no horizontal overflow. No console error.
- Not run: Playwright e2e, CI. Not walked: a screen reader.

After the review 1 fixes, same day:

- New and strengthened tests seen failing: 7 failed, 50 passed. After the fixes: 108 passed on the product
  detail and helper files.
- Without the read cancel in the component: 2 tests fail ("is not overwritten…", "stays one write…").
- `pnpm --filter app test` 63 suites, 638 tests passed; app `typecheck` and `lint` clean;
  `playwright:validate` and `docs:validate` passed; Prettier clean on changed files; `git diff --check`
  clean.
- Browser, same throwaway stack: failed write then "Try again" saves and focuses the heart; leaving and
  returning during a pending `DELETE` shows the heart busy, a second press sends nothing, the final state
  is the server answer; failed load then "Try again" loads and focuses the heart. No console error.
- Servers stopped, database `tamiym_workshop_test_ttw277` dropped, Redis DB 11 flushed.

After the wording change, same day: the updated test failed first (1 failed, 4 passed), then
`product-detail-bulk-prices` 5 passed; app `typecheck` and `lint` clean; the note read in the browser at
desktop and mobile width (throwaway database, since dropped), no horizontal overflow, no console error.
The full app suite was not rerun after this text change.

2026-11-28: merged into `main` and pushed (`377f55c`). On that commit, CI (run 46175322967) and
Playwright Comprehensive (run 46175323016) passed.
Statements above saying that push or CI are left are out of date.

## Completion summary

Shipped in `apps/app`: the like button with its count (new `components/product-like-button.tsx`), the
three like calls and the new optional product fields (`lib/products.ts`), the tier tables of the chosen
colour (`lib/product-variants.ts` and the product page), and their tests. No API, schema or contract
change; no new dependency.

Left to do: commit when the product owner asks, then merge (parent session); Playwright e2e and CI on a
push; the TTW-277 row in the local `docs/tickets/ROADMAP.md`; the minor review
findings above. Follow-up: TTW-270 (reviews).

Found during the browser walk, not changed (pre-existing, outside this ticket): after "Review quote", the
checkout summary keeps the cart prices on the lines and on "Items subtotal" while "Total" comes from the
quote (`apps/app/app/dashboard/checkout/page.tsx:568`, `:602`, `:621`). With a bulk tier it showed
subtotal ₦65,000, shipping ₦2,000, total ₦62,000.

## Merge into local main (2026-11-28)

TTW-277 (`47c576c`) and TTW-278 (`10a6ea7`) combined on top of `main` (`701ea57`). One
conflict, in `docs/tickets/README.md` (both rows kept). On the combined tree: `typecheck`
and `lint` 6/6; app tests 65 suites / 657 passed; `docs:validate` and
`playwright:validate` passed. Prettier reports only `apps/app/app/globals.css`, changed by
neither ticket. Not run: Playwright e2e, CI.
