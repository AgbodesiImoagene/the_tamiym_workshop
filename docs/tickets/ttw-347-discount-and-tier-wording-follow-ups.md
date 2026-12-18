# TTW-347 — Show the discount on the order page and fix the bulk-tier wording

**Epic:** 8 — Client review delivery  
**Status:** In review (implemented and verified; not committed)  
**Risk:** Low  
**Blocked by:** None (built on `claude/ttw-096-apply-discounts`: TTW-095 and TTW-096 are not in `main` yet)  
**Blocks:** None

## Background

Found on 2026-12-18 while playing the TTW-096 checkout in a browser (see that ticket):

1. The customer order page (`/dashboard/orders/[id]`) shows Total, Subtotal, Shipping and Refunded, but **no discount**. An order with a ₦1,300 discount reads subtotal ₦13,000, shipping ₦50, total ₦11,800: the figures do not add up for the customer. The API already returns `discountAmount`.
2. The product page (`/dashboard/products/[id]`) still says "Quantities count separately for each colour, size and design" and heads its price table "Quantity per size". Since TTW-095, product-level tiers read the product's **total** quantity across colours and sizes; a tier set for a named size still reads that size's line.
3. The checkout shows the discount code as typed ("Code ttw096test applied."), while codes are case-insensitive.

## Proposal

- Order page: a "Discount" tile, shown only when `discountAmount > 0`, with the amount as a negative figure.
- Product page: the all-sizes table is headed "Total quantity" and a named-size table "Quantity of this size"; the note reads "Prices for every size count the total quantity of this product across colours and sizes. Prices for a named size count that size only. Extra charges may apply; the final price is calculated at checkout."
- Checkout: show the applied code in capitals.
- The existing tests that assert the old wording are changed with it: the product decision (TTW-095) changed the text they pin down, not the other way round.

## Invariants

- Orders without a discount look exactly as before.
- No API, contract or pricing change.

## Implementation plan

1. Tests first: order page with and without a discount; product page wording; applied code in capitals. Show them failing.
2. Change the three components.
3. Run the app's typecheck, lint and tests; play the order page and product page in a browser.

## Test and observability plan

- Component: `apps/app/__tests__/orders/order-detail-page.test.tsx`, `apps/app/__tests__/products/product-detail-bulk-prices.test.tsx`, `apps/app/__tests__/checkout/`.
- Browser: the order page of a discounted order; the product page.

## References

- `apps/app/app/dashboard/orders/[id]/page.tsx` — summary tiles.
- `apps/app/app/dashboard/products/[id]/page.tsx` — bulk price tables and note.
- `apps/app/app/dashboard/checkout/page.tsx` — applied code line.
- `docs/tickets/ttw-096-apply-product-and-order-discounts.md`, `docs/tickets/ttw-095-compute-bulk-tiers-on-total-product-quantity.md`.

## Acceptance criteria

- [x] A discounted order shows its discount; an order without one shows no discount tile.
- [x] The product page wording matches the rule (total across colours and sizes; named sizes alone).
- [x] The checkout shows the applied code in capitals.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- The invoice and the fundraiser (`apps/web`) pages.
- The "per unit" rule for ORDER-scope FIXED discounts → TTW-096.

## Design review

Low risk: three presentation changes, no data or contract change. Implementation review only.

## Implementation reviews

Pending (independent review not yet done).

## Verification evidence

2026-12-18:

- Tests first: `customer order discount (TTW-347) shows the discount taken off`, the checkout capitals case and the product wording case failed before the change; the other new cases pass by design.
- Existing assertions changed with the wording (not weakened): `product-detail-bulk-prices.test.tsx` now pins "Total quantity" and the new note instead of "Quantity per size" and the old note.
- Added the component tests the checkout code field never had (TTW-096): the code is sent with the quote and the order, Remove sends none, a refused code shows its message and keeps the quote (`checkout-page.test.tsx`, "discount code").
- `pnpm --filter app test`: 81 suites, 894 tests passed. `pnpm --filter app typecheck`: OK. `pnpm --filter app lint`: 0 errors.
- Replayed in a browser (API on 3101, app on 3002, dev database): the cancelled discounted order shows "Discount −₦1,300" between Subtotal and Shipping, and the amounts add up (13,000 − 1,300 + 50 = 11,750, rounded 11,800); the product page shows "Total quantity" and the new note; the checkout shows "Code TTW096TEST applied." for a code typed in lowercase. Same session, TTW-095 end to end: 7 M + 5 S (12 pieces, two lines) are quoted at ₦6,000 each (the 10–29 tier of the whole product), not ₦6,500, and a 10% variant discount then takes ₦600 off each M (7 × 5,400 = 37,800).
- Not done: independent review.

## Completion summary

Pending.
