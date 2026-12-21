# TTW-361 — Name and remove a cart line that has no price at checkout

**Epic:** Customer checkout
**Status:** Complete
**Risk:** Standard
**Blocked by:** None
**Blocks:** None

## Background

A product can be `ACTIVE` without any price (dev data: "Un teste styler"). The quote then
failed with `No price found for product <id> / variant <id>`
(`apps/api/src/pricing/pricing.service.ts`), without a `code`, so the checkout could not name
the line or offer to remove it. The product page also let it be added at 0.

## Proposal

Refuse with the coded `VARIANT_NOT_PRICED` (same shape as TTW-299) for standard quotes and
orders. The checkout treats it like any unavailable line, shows pictures and a Remove button
on every summary line, and highlights the refused one. A variant priced 0 cannot be bought on
the product page. Campaign quotes are unchanged (fundraising is hidden, TTW-360).

## Invariants

- No order is created for a line without a positive price.
- Removing a line starts a new cart revision and asks for a new quote.

## Implementation plan

1. Failing tests, then API code, then app screens.
2. Playwright journey and manifest entry.

## Test and observability plan

- Unit: `pricing.service.spec.ts`, `checkout-page.test.tsx`, `product-variants.test.ts`.
- E2E: `tests/e2e/app/checkout-unpriced-line.spec.ts`.
- Logs/metrics: none (same HTTP 400).

## Acceptance criteria

- [x] The refused line is shown with its picture, name and size, never an internal id.
- [x] The customer removes it from the checkout in one click and gets a quote.
- [x] A product without a price cannot be added to the cart.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Preventing an admin from activating a product without a price: the root cause, not ticketed yet.

## Design review

2026-12-21, author plan approved by the product owner. Blast radius: standard quote/order
refusal, checkout summary, product page variant choice. Reuses the TTW-299 refusal path.
Verdict: go.

## Implementation reviews

1. 2026-12-21, independent agent: FAIL. (a) The Playwright fixture joined the seeded category and
   broke the related-products count of another spec: it now has its own category. (b) An unpriced
   variant read "Out of stock": the product page says "Unavailable" / "No price yet", tests added.
   (c) Two design lines shared one Remove button name: the design name is added.
   Fixes verified by the runs below; no second review round was run.

## Verification evidence

- Red before the fix: API 1 test, app 4 tests, then 1 test for the product page wording.
- `pnpm --filter api test`: passed. `npx jest` in `apps/app`: 85 suites, 916 tests passed.
- `pnpm test` (first run): web 190 and admin 228 passed.
- `pnpm typecheck`, `pnpm lint` (warnings only), `pnpm format:check`, `pnpm openapi:check`,
  `pnpm playwright:validate`, `pnpm docs:validate`: passed. App `tsc` and `eslint` rerun after the fixes.
- Playwright `checkout-unpriced-line.spec.ts` + `products-cart.comprehensive.spec.ts` with setup:
  42 passed, on a throwaway database, API :4001 and app :4002. Screenshots checked.
- Not run: the other Playwright specs, API integration tests, coverage gates, `pnpm build` (CI).

## Completion summary

Shipped as proposed, plus the product page wording. No migration. Follow-up (not ticketed):
refuse activating a product that has no price.
