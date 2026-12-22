# TTW-366 — Stop the fundraiser cart from being shared between people on one browser

**Epic:** Fundraising (on hold)
**Status:** Deferred
**Risk:** Standard
**Blocked by:** The fundraising switch (TTW-360) being turned back on
**Blocks:** None

## Background

The supporter cart of `apps/web` (`apps/web/lib/campaign-cart.ts`) lives in `localStorage` under one
key, `ttw.web.campaign-cart.v1`, for the whole browser. Nothing in it ties it to a person. The same
defect was fixed for the customer cart in TTW-363 (`apps/app`): two people on one browser can
receive the same cart, with its idempotency key and pending order.

The campaigns and the fundraiser are hidden behind one switch (TTW-360, client: not a priority), so
the cart cannot be reached today. Only the storage was read; the behaviour was not played, so the
defect is not reproduced here.

## Proposal

Decide at reactivation. Supporters may not have an account, so "one cart per account" (TTW-363)
may not apply as it is. Options to weigh then: empty the cart at sign-out; key it by the signed-in
user when there is one; expire a cart that has no pending order. Not chosen yet.

## Invariants

- One person never sees another person's cart or pending order on a shared browser.
- One idempotency key per cart revision, as today.

## Implementation plan

Written when the ticket is promoted: reproduce first with a failing test, then choose the option
above with the product owner.

## Test and observability plan

- Unit: `apps/web/lib/campaign-cart.test.ts`. Browser: two people on one browser, as in TTW-363.

## References

- `apps/web/lib/campaign-cart.ts:11` — single storage key.
- `docs/tickets/ttw-363-cart-per-account.md` — the same fix for the customer cart.
- `apps/web/lib/features.ts` — the switch that hides the fundraiser.

## Acceptance criteria

- [ ] A second person on the same browser does not see the first person's fundraiser cart or order.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- Turning the fundraiser back on (product owner decision).

## Design review

Not done: deferred.

## Implementation reviews

None yet.

## Verification evidence

None yet.

## Completion summary

Not started. Added to the backlog on 2026-12-22 after the TTW-363 review.
