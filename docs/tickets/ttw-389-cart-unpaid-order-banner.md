# TTW-389 — Tell the customer on the cart page that an unpaid order exists for these items

**Epic:** Customer app polish
**Status:** In review
**Risk:** Standard
**Blocked by:** None
**Blocks:** None

## Background

The customer cart lives in the browser (`apps/app/lib/cart-store.ts`). It is emptied only once the server confirms payment (`clearCartIfPendingOrder`, TTW-037). When an order has been created but not paid (order `PENDING_PAYMENT`, payment `INITIATED`), the cart keeps its lines and records `pendingOrderId`.

Only the checkout page tells the customer (`apps/app/app/dashboard/checkout/page.tsx`, link "View pending order"). The cart page (`apps/app/app/dashboard/cart/page.tsx`) shows the same items with no explanation. A customer who edits the cart makes `writeLines` start a new cart revision (new idempotency key, `pendingOrderId` back to `null`): the earlier order stays unpaid and forgotten.

## Proposal

- Cart page only: a calm banner at the top when the cart has a `pendingOrderId`: "You have an unpaid order for these items", with two actions:
  - "Pay now": link to `/orders/<id>/confirm` (the page that resumes payment).
  - "Edit cart": opens a confirmation dialog (`ConfirmDialog` of `@tamiym/ui`) warning that the unpaid order will be abandoned. Only "Edit anyway" lets the customer change the cart; "Cancel" keeps everything as is.
- While the banner is shown and the customer has not confirmed, "Proceed to checkout" is a greyed button and the line controls (`-`, `+`, "Remove") are disabled, so no edit can bypass the warning.
- No banner when `pendingOrderId` is `null`. No loading or error state is needed: the cart is read from local storage, no request is made.
- Only existing theme tokens and `@tamiym/ui` components; no new design.

Rejected: cancelling the old order on the server when the cart changes (touches payments and stock, critical; see follow-up below).

## Invariants

- `cart-store.ts`, the API, Paystack webhooks and the schema are unchanged.
- The checkout page behaves as before.
- Confirming "Edit anyway" does not itself change the cart or the order.

## Implementation plan

1. Tests first (`apps/app/__tests__/cart/cart-page.test.tsx`).
2. Banner and warning dialog on the cart page.
3. Gates, browser run, ticket update.

## Test and observability plan

- Unit/component: banner shown with `pendingOrderId`, absent without; "Pay now" href; "Edit cart" warns, "Cancel" keeps the lock, "Edit anyway" unlocks the line controls.
- Integration/e2e: browser run with the dev account.
- Failure, retry, concurrency: not applicable (no request).

## References

- `apps/app/lib/cart-store.ts` — `writeLines`, `setCartPendingOrder`, `useCart`.
- `apps/app/app/dashboard/checkout/page.tsx` — "View pending order".

## Acceptance criteria

- [ ] The cart page shows "You have an unpaid order for these items" only when the cart has a pending order.
- [ ] "Pay now" leads to `/orders/<id>/confirm`.
- [ ] "Edit cart" warns that the unpaid order will be abandoned before any edit is possible.
- [ ] No button without an action.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- Cancelling or expiring the abandoned order on the server (payments and stock, critical) → follow-up ticket to write if the client wants it.
- API, Paystack webhooks, schema.

## Design review

Self-review, 2026-12-23. Blast radius: one page of `apps/app`, no shared module changed. Duplication: reuses `ConfirmDialog` and the `pendingOrderId` already exposed by `useCart`. Edge cases: a cart edited in another tab (storage event updates the page, banner disappears); an order already paid (cart already cleared by TTW-037). Risk: the banner may stay if the order expired on the server; "Pay now" then lands on the confirm page, which explains the status (TTW-385). Verdict: approved.

## Implementation reviews

_To fill._

## Verification evidence

- Tests written first: 5 of the 7 new cases failed on the old page (banner missing), then passed.
- `pnpm --filter app typecheck`: OK.
- `pnpm --filter app lint`: 0 errors, 1 existing warning (`fundraiser/page.tsx`, unused `useMemo`, outside this ticket).
- `pnpm --filter app jest`: 91 suites, 989 tests, all pass (`__tests__/cart/cart-page.test.tsx`: 16 tests, 8 new). After the owner's review remark, "Proceed to checkout" is greyed while locked (test first, failed, then passed); not replayed in the browser.
- Browser run (2026-12-23, app of this worktree on :3002, dev API, account user@mail.com): signed in; cart with 2 lines and `pendingOrderId` set in local storage (an invented id, no real order created) showed the banner with "Pay now" and "Edit cart", line controls greyed out; "Edit cart" opened the warning; "Edit anyway" unlocked the controls; `+` raised the quantity to 3 and cleared `pendingOrderId`, banner gone. Not played in the browser: "Pay now" click (its href is covered by the Jest test) and a real unpaid order from Paystack.
- Observation: the "Edit anyway" button in the shared `ConfirmDialog` renders bright green (the dialog's default primary token, not changed here). Checked against `docs/design-rules.md` (primary action buttons use the green accent token): the green is by the rules. The Figma file itself could not be opened from here. "Pay now" uses the same blue as this page's existing "Proceed to checkout" button, for consistency on the page.

## Completion summary

Cart page shows the banner, "Pay now" link and an "Edit cart" warning dialog; line controls stay locked until "Edit anyway". Only `apps/app/app/dashboard/cart/page.tsx` and its test changed. Deviation: dialog text and the locking of the line controls were added to the first plan's wording. Follow-up to propose if wanted: expire or cancel an abandoned order on the server (payments and stock, critical).
