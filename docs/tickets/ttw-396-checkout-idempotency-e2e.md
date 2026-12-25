# TTW-396 — Align the checkout retry e2e with the unpaid-order cart

**Epic:** 9 — CI health  
**Status:** Complete  
**Risk:** Low  
**Blocked by:** None  
**Blocks:** None

## Background

`tests/e2e/app/checkout-idempotency.spec.ts` (TTW-037) ends on the cart page and expects a link named "Proceed to checkout". Since TTW-389 the cart page, when the cart holds an unpaid order (`pendingOrderId`), shows the banner "You have an unpaid order for these items" and renders "Proceed to checkout" as a disabled button (`apps/app/app/dashboard/cart/page.tsx`, `locked`). After a failed payment initiation that is exactly the state the test creates, so the link is no longer there. `Playwright Comprehensive` failed on it in CI runs `51659498251` and `51661762201`, while it passed daily on `426de95`.

## Proposal

Test only. The final assertions now check what the customer sees by design: the cart keeps its lines, the banner is shown, "Pay now" points to the one order that was created (`/orders/<id>/confirm`), and "Proceed to checkout" is a disabled button, not a link. The one-order guarantee (`createdOrderIds`, two initiate calls) is unchanged. No product code changes.

## Invariants

- A retry after a failed payment initiation still creates one order and keeps the cart.
- Only the last assertions of the spec change.

## Implementation plan

1. Replace the last assertion of the spec.
2. Run the spec against a build of `main`.

## Test and observability plan

- Integration/e2e: `tests/e2e/app/checkout-idempotency.spec.ts`.
- Logs, metrics, traces, and alerts: nothing.

## References

- `docs/tickets/ttw-389-cart-unpaid-order-banner.md` — the behaviour the test now follows.
- `apps/app/app/dashboard/cart/page.tsx:50` — banner, "Pay now", locked button.

## Acceptance criteria

- [ ] The spec passes on `main`.
- [ ] It asserts the banner, the "Pay now" target and the disabled button.

## Out of scope

- The other failures of the same CI run: My account, admin users, sidebar (own tickets).

## Design review

Not required for a low-risk ticket.

## Implementation reviews

1. Independent reviewer (read-only, fresh context), 2026-12-24, commit `0399afe`: **PASS**, no blocking or important finding. Only the last assertion changed; the one-order checks (two initiate calls, one distinct order id, cart kept) are intact. New assertions match `apps/app/app/dashboard/cart/page.tsx` (banner line 57, Pay now line 66, locked button). The reviewer ran the admin Jest tests of the counter only; the Playwright evidence below was not replayed by them.

## Verification evidence

- Before: failed in CI on `getByRole('link', { name: 'Proceed to checkout' })` (element not found), runs `51659498251` and `51661762201`.
- After: `pnpm exec playwright test tests/e2e/app/checkout-idempotency.spec.ts --project=setup --project=chromium-app` on a build of `main`: passed (2.2 s).
- Not run: full CI on this branch.

## Completion summary

The checkout retry spec now follows the unpaid-order cart of TTW-389. Merged into local `main` and pushed on 2026-12-24; `Playwright Comprehensive` passed on `6312faa`. No migration. Follow-up: none.
