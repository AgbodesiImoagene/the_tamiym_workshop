# TTW-297 — Show every product option on the product page, not only size and colour

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** None

## Background

Raised by the product owner on 2026-12-01. In the admin (`/catalog/products/<id>`, "Options &
values"), an admin can add any option to a product (code is free text, up to
`MAX_OPTIONS_PER_PRODUCT = 5`, `apps/api/src/constants.ts:12`). The API crosses all option values
and generates one variant per combination (`regenerateVariants`).

The customer app only understands two options, `color` and `size`
(`apps/app/lib/product-variants.ts`, `COLOR_CODE` / `SIZE_CODE`):

- Variants are grouped by the colour option only (`groupVariantsByColor`).
- Each row of "Quantity per size" is labelled with the size value only (`sizeLabel`, falling back
  to the variant name).
- With a third option (for example `fit`: Slim, Regular), two variants of the same colour and size
  give two rows with the same label, with nothing to tell them apart. The difference appears only
  in `optionSummary`, which is used in the cart.
- The bulk-price table (`bulkTierTables`, same file) already falls back to the variant name when
  two variants of a colour share a size. That name is the API's full combination
  (`"Black / M / Slim"`, `products.service.ts:1716`), so the colour is repeated inside a colour
  group. It is correct but not the same wording as the rows.

`apps/web` already shows one button group per option, whatever its code
(`apps/web/components/public-fundraiser-detail.tsx`), and the admin variant list already prints all
options. The gap is in `apps/app` only.

## Proposal

- In `apps/app`, treat every option other than colour as a choice shown on the product page. The
  size keeps its place and its wording; each other option is shown with its own name, so that no
  two rows look the same.
- A row of "Quantity per size" names the variant by all its non-colour options, for example
  "M · Slim". A product with only size and colour looks exactly as today.
- The bulk-price table uses the same row names (instead of the variant-name fallback).
- No API, schema or OpenAPI change: the order already works on `variantId` and `quantity` only.
  The server recomputes price, stock and the order's option snapshot from the variant, for all of
  its options (`pricing.service.ts`, `sumOptionValueUpcharges`, `optionPresentationSnapshot`).
- To settle in the design review: the exact layout of the extra options (rows suffix versus one
  selector per option) against the approved Figma. The Figma screenshots in
  `revue-client/screenshots/` are the reference; do not invent a new flow.
- Rejected: limiting products to size and colour (removes a capability the admin offers and the API
  supports).

## Invariants

- The cart line, the quote and the order request carry the same `variantId` and `quantity` as today.
- Prices, stock and the order's option snapshot stay computed by the server; the page only displays.
- A product with only size and colour is rendered as before.
- A product without a colour option still gets the single "Default" group.
- A variant that is out of stock or unavailable cannot be added to the cart.

## Implementation plan

1. Branch `claude/ttw-297-show-every-product-option-on-the-product-page` from `main`, in its own
   worktree.
2. Tests first: `product-variants` unit tests and the product page with a third option; a failing
   run is recorded before the change.
3. `apps/app/lib/product-variants.ts` (row label, bulk-price table) and
   `apps/app/app/dashboard/products/[id]/page.tsx`.
4. Browser journey: product with a third option, from the page to the cart; the cart keeps the
   right variant.
5. Gates, then an independent review.

## Test and observability plan

- Unit/component: `apps/app/__tests__/lib/product-variants.test.ts` (three options, a missing
  size, a missing colour, five options), and the product page test.
- Integration/e2e: Playwright journey on a product with a third option, up to the cart. Update the
  PRD manifest if a behaviour listed there changes.
- Failure, retry, and concurrency: a variant out of stock; two rows that would have the same
  label; a value without a display name.
- Logs, metrics, traces, and alerts: nothing new.

## References

- `apps/app/lib/product-variants.ts` — grouping, row label, bulk-price table.
- `apps/app/app/dashboard/products/[id]/page.tsx` — "Quantity per size", add to cart.
- `apps/web/components/public-fundraiser-detail.tsx` — option groups already generic.
- `apps/api/src/products/products.service.ts` — option and variant generation.
- `apps/api/src/pricing/pricing.service.ts` — server-side price from all option values.
- `apps/admin/components/admin-product-merchandising.tsx` — "Options & values".

## Acceptance criteria

- [x] On a product with a third option, every variant of a colour has its own distinct row label.
- [x] The bulk-price table shows no duplicated size.
- [x] Adding such a variant to the cart and ordering it sends the right `variantId`, and the order
      shows all its options.
- [x] A product with only size and colour looks and behaves as before.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Limiting the admin to size and colour.
- Any change to the API, the schema, pricing, or the order.
- The public fundraiser page in `apps/web` (already generic).

## Design review

Standard risk. Self-review by the author, 2026-12-01; the independent review is still to do.

- Blast radius: `rowLabel` in `apps/app/lib/product-variants.ts`, read by the product page rows,
  the cart summary of the row, and the bulk-price tables. No API, schema or contract change.
- Interfaces: the `VariantChoice.sizeLabel` field keeps its name (a rename would touch the existing
  tests); its comment now says it is the row label.
- Decisions: the row label is the size, then the other non-colour options, joined by `·`. The
  section title stays "Quantity per size", the Figma wording (TTW-253 row 14), and the product page
  needed no change. A suffix in the row was kept over a selector per option: Figma shows no
  product with a third option.
- Edge cases: no size option (the other options, else the variant name), the size listed after
  another option, five options, a variant with no option other than colour.
- Verdict: go.

## Implementation reviews

Review 1, 2026-12-01, fresh read-only subagent, charter: correctness, regression, tests, seed and
e2e, repository rules. It read the code and the diff; it did not run the tests (the numbers in
this ticket are the author's).

- Blocking: none. Important: none.
- Minor 1 — an option coded `colour` (the spelling written before TTW-266, see
  `apps/api/src/products/color-option.ts`) is not recognised as the colour by this page, which
  already grouped such a product under one "Default" group. Its row now reads "M · Black" instead
  of "M", so rows are distinct. Accepted, not changed: it is the intended effect, and recognising
  `colour` for the grouping is outside this ticket.
- Minor 2 — a value with an empty `displayName` left a dangling separator ("M · "). Fixed, with a
  test written first that failed ("Expected `M`, received `M · `").
- Minor 3 — an existing product with a constant third option (for example "Cotton") now shows
  "M · Cotton" instead of "M". This is the visible effect asked for by the ticket. Accepted.
- Also noted: the comment "oldest of 24 seeded products" in
  `tests/e2e/app/campaign-authoring.comprehensive.spec.ts:62` is now one short (25). Left as is:
  the ticket does not edit an existing test, and the assertion still holds.
- Verdicts: correction PASS, regression PASS, tests PASS, seed/e2e PASS, conformity PASS.
  Overall PASS.

## Verification evidence

Branch `claude/ttw-297-show-every-product-option-on-the-product-page`, 2026-12-01.

- Tests first: `pnpm --filter app test -- __tests__/lib/product-variants.test.ts
__tests__/products/product-detail-options.test.tsx` failed on the four new label tests
  ("Expected `M · Slim`, received `M`", "`Slim`, received `Black / Slim`"), before the change.
- After: the same command passes, and `pnpm --filter app test` runs 79 suites, 854 tests (after review fix 2), all
  passing (the existing tests are unchanged).
- `pnpm --filter app typecheck` and `pnpm --filter app lint`: no error. `prettier --check` on the
  changed files: clean.
- E2E on a throwaway database `tamiym_workshop_test_ttw297` (dropped afterwards; `REDIS_DB=14`;
  `migrate deploy`, then `pnpm --filter api seed:e2e`; branch built with `pnpm build`, exit 0):
  - `pnpm exec playwright test tests/e2e/app/product-third-option.spec.ts --project=setup
--project=chromium-app`: 11 passed (10 setup, 1 test). The page shows "Medium · Slim" and
    "Medium · Regular"; ordering 2 "Regular" puts only the Regular variant in the cart.
  - The seed adds the product `e2e-product-fit-tee` (size, color, fit; two variants) in its own
    category, dated before every other product. Run with the three specs that read the product
    list and counts (`products-cart.comprehensive`, `catalog-products-list.comprehensive`,
    `campaign-authoring.comprehensive`) and the new one, on `chromium-app` and `chromium-admin`:
    48 passed, 3 skipped. The 3 skips are "No draft campaign seeded for organiser"
    (`campaign-authoring`, line 29), unrelated to this fixture.
  - The e2e test was not run against the old code. Its labels ("Medium · Slim") cannot come from
    the old code; the old behaviour is shown by the failing unit tests above.
- `pnpm --filter api typecheck`: no error. `pnpm --filter api lint`: 0 errors, 14 warnings (not
  compared with `main`). `prettier --check` on the seed and the spec: clean.
- After review fix 2: `pnpm --filter app typecheck`, `lint` and `test` (79 suites, 854 tests) pass.
  The e2e run above was made before this small fix.

## Completion summary

Shipped 2026-12-01 on `claude/ttw-297-show-every-product-option-on-the-product-page`, merged
locally into `main` (not pushed; no pull request).

- Each row of "Quantity per size" is named by the size then the variant's other non-colour
  options (`M · Slim`); the bulk-price tables use the same names. A product with only size and
  colour is unchanged. No API, schema, cart or order change.
- Deviations from the plan: the field `sizeLabel` was not renamed and the section title was not
  changed (see Design review). The bulk-price fallback to the variant name was already there; the
  ticket text was corrected.
- Seed: the product `e2e-product-fit-tee` (own category, dated before every other product) was
  added to `seed-e2e-dummy-data.ts`. A shared test database seeded before this change does not
  have it; the new Playwright test needs a database seeded with this version.
- Follow-ups, none ticketed: recognise the legacy `colour` code in the product page grouping;
  the comment "24 seeded products" in `campaign-authoring.comprehensive.spec.ts:62`.
