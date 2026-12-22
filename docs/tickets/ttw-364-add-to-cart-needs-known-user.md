# TTW-364 — Check that "Add to cart" cannot write a cart with no owner

**Epic:** Customer app
**Status:** Complete
**Risk:** Low
**Blocked by:** TTW-363
**Blocks:** None

## Background

The second review of TTW-363 reported: the dashboard layout shows its pages before `/auth/me`
answers, so a click on "Add to cart" in that window (or after `/auth/me` fails with a non-401
error) writes the base cart key, which `setCartOwner` then deletes. The item would be lost while
the page said it was added.

## Findings (the reported case does not happen)

Read of the code, then confirmed by tests written first:

- `apps/app/app/dashboard/products/[id]/page.tsx:269`: the whole product body, including "Add to
  cart" and "Proceed To Checkout", is rendered only when `useCurrentUser().user` is known. Until
  then the page shows "Loading product...". The product query itself is `enabled: !!user`.
- `apps/app/lib/auth.ts:159-164`: `getMe` calls `setCartOwner(user.id)` before it returns, so
  `user` can only be defined after the owner is set. Login, register and sign-up confirmation do
  the same (lines 88, 111, 126).
- When `/auth/me` fails with a non-401 error, `user` stays undefined: the page stays on "Loading
  product..." and no button exists.
- `addCartItem` has one caller outside the cart store: this page.

So no click can reach `addCartItem` without an owner. The layout does show its children early, but
this page gates itself.

## Decision

The reported case needs no change: the page already gates itself, and the tests below pin it.

The residual case (a 401 on a refetch clears the owner while the cached `user` is still defined
for a few milliseconds before the redirect) is fixed in `useCurrentUser` (`apps/app/lib/current-user.ts`):
`user` is `undefined` when the query error is a 401. Every page that gates on `user` then falls
back to its loading state and shows no cart button. One line, no change to the cart store and to
its tests. Rejected: making the cart writers refuse to write without an owner (would force every
cart test to set an owner first).

## Tests added

`apps/app/__tests__/products/product-detail-cart-owner.test.tsx`:

- no "Add to cart" / "Proceed To Checkout" button while `/auth/me` is pending, nothing stored;
- same when `/auth/me` fails with a 500, nothing stored;
- once the user is known, an added line is stored under `…:<user id>` and not under the base key.

The first three pass on the code as it was (they lock the `!user` gate). The fourth (the session
ends on a 401 after the user was known, the buttons must disappear) failed before the fix and
passes after it.

## Acceptance criteria

- [x] The reported case is reproduced or shown not to happen, with a test.
- [x] A regression guard exists for the page.
- [x] Quality gates pass (below).
- [ ] Browser walk-through: not done (see below).

## Verification evidence

From `apps/app`, 2026-12-22:

- `pnpm exec jest __tests__/products/product-detail-cart-owner.test.tsx`: 4 tests; the 401 test failed before the `current-user.ts` change, all pass after.
- `pnpm typecheck`: exit 0.
- `pnpm lint`: 0 errors, 1 warning that predates this ticket (`app/dashboard/fundraiser/page.tsx:41`).
- `pnpm exec jest` (all app unit tests): 87 suites, 933 tests passed.
- `prettier --check` clean on the new test.

Not verified: a real-browser walk-through with a delayed `/auth/me`. The page cannot show the
button in that state (shown by the first two tests), so there is no click to play.

## Completion summary

One line in `lib/current-user.ts` (a 401 means no user), one test file and this ticket. TTW-363's "important, not fixed"
finding is closed as "does not happen on the product page".
