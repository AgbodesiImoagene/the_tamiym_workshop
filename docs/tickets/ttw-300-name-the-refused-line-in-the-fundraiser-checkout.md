# TTW-300 — Name the refused line in the fundraiser checkout

**Epic:** 5 — Orders and checkout\
**Status:** In progress\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

Follow-up of TTW-299, found by its review (2026-12-02). The public fundraiser checkout
(`apps/web/app/fundraiser/[slug]/checkout/page.tsx`) shows `apiError.message` as it is. When the API
refuses a line because its variant was changed, removed or switched off, the supporter reads
`Variant cmw… not found`. Since TTW-299 the API answers with a stable code
(`VARIANT_NOT_FOUND`, `VARIANT_NOT_AVAILABLE`, `PRODUCT_NOT_AVAILABLE`) and the `variantId`; the web
app ignores both. Its cart lines hold ids only (`apps/web/lib/campaign-cart.ts`), so the product name
has to come from the fundraiser the page already loads (`getPublicFundraiser`).

## Proposal

- `apps/web/lib/api.ts` keeps `variantId` from the error body. `apps/web/lib/checkout-errors.ts` gets
  `unavailableLineVariantId`, same contract as in `apps/app`.
- `apps/web/lib/campaign-cart.ts` gets `removeVariantFromCart(cart, variantId)`: drops the lines of
  that variant, starts a new idempotency key, and returns `null` when nothing is left.
- The checkout names the product (from the loaded fundraiser, by the cart line's `productId`) and
  offers "Remove from cart" and "Back to the fundraiser". Without a name it says "An item in your
  cart". The quote is reset, the rest of the cart is kept.
- Rejected: storing product names in the cart (a schema change of the persisted cart).

## Invariants

- The cart schema (`CAMPAIGN_CART_SCHEMA_VERSION`) does not change.
- No private data in the message; UI text in English; theme tokens only.

## Implementation plan

1. Tests first (`apps/web/__tests__`), failing.
2. Helpers in `lib`, then the page.

## Test and observability plan

- Unit: `apps/web/__tests__/checkout-errors.test.ts`, `apps/web/__tests__/campaign-cart-remove.test.ts`.
  The page has no component tests in `apps/web`; it is checked by hand in the browser.
- Logs, metrics, traces, and alerts: unchanged.

## Acceptance criteria

- [ ] A refused line shows the product name and a "Remove from cart" button.
- [ ] Removing it keeps the other lines; removing the last one empties the cart.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- Validating the cart before checkout; changing the persisted cart.

## Design review

Self-review by the author, 2026-12-02. Low risk: web page and two small helpers, no API change.

## Implementation reviews

Not done yet.

## Verification evidence

- Red first: `pnpm --filter web test -- __tests__/campaign-cart-remove.test.ts __tests__/checkout-errors.test.ts`
  failed with "is not a function" for `unavailableLineVariantId` and `removeVariantFromCart`.
- After the change: `pnpm --filter web test`: 14 suites, 94 tests pass; `pnpm --filter web typecheck`
  and `pnpm --filter web lint`: no error; `pnpm docs:validate`: passes.
- Not verified in the browser: the API has no public fundraiser in the dev database
  (`/v1/public/fundraisers` returns no item), so the checkout could not be reached with a real
  campaign. The page wiring (message, "Remove from cart", "Back to the fundraiser") has no automated
  test either: `apps/web` has no component tests.

## Completion summary

To be written.
