# TTW-363 — Keep the customer cart per account, not per browser

**Epic:** Customer app
**Status:** Complete
**Risk:** Standard
**Blocked by:** None
**Blocks:** None

## Background

The customer cart (`apps/app/lib/cart-store.ts`) lives in `localStorage` under one key,
`ttw.app.customer-cart.v2`, for the whole browser. It is not tied to an account, and
`authApi.logout` (`apps/app/lib/auth.ts`) forgets the CSRF token but not the cart.

Reproduction: account A adds a product, signs out; account B signs in on the same browser and
finds A's cart. The cart also carries `idempotencyKey` and `pendingOrderId`, so B can continue
A's pending order.

## Proposal

Store the cart under a key made of the base key and the signed-in user id. The user id is the
"cart owner", held **in memory only** (per tab, per page load): set when the API says who is
signed in (login, register, sign-up confirmation, `getMe`), cleared on logout and when the
session ends on a 401. Until it is set no account's cart is served. (First version: a pointer in
`localStorage`; dropped after the review, see below.) Each account keeps its own
cart on a device and never sees another one. With no owner the base key is used (unit tests, and
the signed-out state where no cart screen is reachable). When an owner is set, the old shared keys
(`ttw.app.customer-cart.v2`, `ttw-customer-cart`) are deleted: their owner is unknown.

Rejected: emptying the cart at every logout (a customer would lose it for nothing); a server-side
cart (a larger change, not needed for this bug).

## Invariants

- A cart written for user A is never returned by `getCart()` while user B is the owner.
- The cart stores ids, quantities and labels only, never the user's email or token (the user id is
  in the storage key only).
- A page that has not yet learned who is signed in serves no cart (new tab, Google sign-in).
- Order creation keeps one idempotency key per cart revision.

## Implementation plan

1. Failing tests in `apps/app/__tests__/lib/cart-store.test.ts` and `auth-cart-owner.test.ts`
   (two accounts, one browser). Done: the bug reproduced (second account received the first
   account's cart).
2. `setCartOwner` / `clearCartOwner` in `cart-store.ts`; call them from `lib/auth.ts`
   (`login`, `register`, `signupVerify`, `getMe` select the owner; `logout` clears it). Done.
3. `tests/e2e/app/checkout-unpriced-line.spec.ts` seeded the old shared key: it now seeds the
   signed-in account's key. Deviation from the plan: setup of an existing test changed, its
   assertions did not.
4. After the review: owner kept in memory instead of `localStorage`; `useRequireUser` clears it on a
   401; the e2e seed uses the account id from the register response.
5. Play the flow in the browser with two accounts (after the local merge into `main`). Done.

## Test and observability plan

- Unit: `apps/app/__tests__/lib/cart-store.test.ts`, `apps/app/__tests__/lib/auth-cart-owner.test.ts`.
- E2E: play the two-account flow in the browser; add a Playwright case if the flow is cheap to seed.
- Logs/metrics: none (browser storage only).

## References

- `apps/app/lib/cart-store.ts:16` — single global storage key.
- `apps/app/lib/auth.ts:140` — `logout` does not touch the cart.

## Acceptance criteria

- [x] A second account on the same browser does not see the first account's cart or pending order. → `cart-store.test.ts`, `auth-cart-owner.test.ts`; played in the browser (see below).
- [x] The first account finds its cart again after signing back in. → same tests and browser run.
- [x] Required quality gates pass with evidence recorded below. → typecheck, lint, unit tests; `docs:validate` fails only on the unrelated line 170.

## Out of scope

- The fundraiser cart in `apps/web/lib/campaign-cart.ts` (behind the TTW-360 switch).
- A server-side cart that follows the customer across devices.

## Design review

2026-12-22, author's own review, no independent reviewer yet. Blast radius: the customer cart
storage and the four sign-in paths in `apps/app/lib/auth.ts`; no API, schema or money logic.
Risk: a cart written before this change is deleted at the next sign-in (dev only, no live
users). A user id is now in a `localStorage` key name, not in the cart body. Verdict: go.

## Implementation reviews

1. 2026-12-22, independent agent (correctness and browser-side security charter): FAIL, three
   important findings, no blocker.
   - The e2e seed raced with `getMe` (owner not yet set, key `…:null`). Fixed: the seed uses the
     account id returned by the register call.
   - The owner pointer survived a session that ended without logout, so a Google sign-in in
     the same tab showed the old account's cart until `getMe` answered. Fixed: the owner is in
     memory only (a fresh page load starts with none) and `useRequireUser` clears it on a 401.
     Tests: "serves no cart on a fresh page load until the owner is confirmed" and "stops serving the
     signed-in account's cart when the session ends on a 401".
   - Two tabs, two accounts: the shared pointer made one tab read the other account's cart. Fixed
     by the same change (each tab has its own owner). Residual, not changed: a tab left open
     for account A keeps A's cart while the browser's cookies belong to B; an order would be
     created for B with A's lines. That is how cookie sessions behave and is not a leak of B's data.
   - Minor (storage write failing leaves the old owner): no longer applies, the owner is not stored.
2. 2026-12-22, second independent pass on the fixes: PASS with reservations, no blocker. The
   three findings above are confirmed fixed (37 tests in the 3 related suites pass).

- Important, not fixed: the dashboard layout shows its pages before `/auth/me` answers, so an
  "Add to cart" clicked in that short window (or when `/auth/me` fails with a non-401 error)
  writes the base key, which `setCartOwner` then deletes: the item is lost while the page said
  it was added. No cart reaches another account. Suggested fix: disable "Add to cart" until the
  current user is known (`apps/app/app/dashboard/products/[id]/page.tsx`), or make the cart
  writers do nothing without an owner (this needs the existing cart tests to set an owner first).
  Left for a follow-up ticket: the product owner decides. **Follow-up TTW-364: the case does not
  happen** (the product page renders no button until `/auth/me` has answered, and `getMe` sets the
  owner before it returns); a regression test now pins it.
- Minor: an old shared cart is served for a moment on first render before `/auth/me` deletes
  it (data from before this fix only). Minor: the "ended" path of `renewSession` does not clear
  the owner itself; the following `/auth/me` 401 does, through `useRequireUser`.

## Verification evidence

From `apps/app`, 2026-12-22:

- `pnpm exec jest __tests__/lib/auth-cart-owner.test.ts` before the fix: 4 of 5 failed (a second
  account received the first cart).
- After the review fixes: `pnpm typecheck` exit 0; `pnpm lint` 0 errors, 1 warning that predates
  this ticket (`app/dashboard/fundraiser/page.tsx:41`, unused `useMemo`); `pnpm exec jest` (all app
  unit tests) 86 suites, 929 tests passed; `prettier --check` clean on the touched files.
- `pnpm docs:validate` fails on `docs/tickets/README.md:170` (TTW-259 state "Done"), not on this ticket.

- Browser, 2026-12-22, dev servers on the local `main` after the merge (app :3002, API :3001), two
  throwaway accounts created through `POST /auth/register`: account A signs in, adds 2 Classic
  Cotton Tee (M, blue) and sees them in the cart (₦13,000), the cart is stored under
  `ttw.app.customer-cart.v2:<A id>`; A logs out; B signs in and, after a full page load of
  `/dashboard/cart`, sees "Your cart is empty"; B logs out; A signs in again and finds the same
  2 items.

- Second independent review of the fixes: PASS with reservations (see "Implementation reviews").
  The one important reservation was checked in TTW-364: not reproducible, pinned by tests, plus a
  small fix in `useCurrentUser`.
- After the TTW-364 merge, on `main`: `pnpm typecheck` exit 0; app unit tests 87 suites, 933 tests passed.

Not verified: the Playwright spec `checkout-unpriced-line` (its seed was changed but it was not
run), the Google sign-in path in a real browser.

## Completion summary

2026-12-22. The customer cart is kept per account: stored under `ttw.app.customer-cart.v2:<user id>`,
with the owner held in memory and set by `lib/auth.ts` once the API says who is signed in (login,
register, sign-up confirmation, `getMe`), cleared on logout and on a 401. A second account on the
same browser no longer sees the first one's cart or pending order, and the first account gets
its cart back. Merged into local `main` (not pushed). Deviations: the first design (owner pointer in
`localStorage`) was replaced after the first review; the seed of
`tests/e2e/app/checkout-unpriced-line.spec.ts` was changed (assertions untouched) and that spec
was not run. Carts written before this change are deleted at the next sign-in (development only).
Accounts `ttw363.a@tamiym.test` and `ttw363.b@tamiym.test` were created in the development
database for the browser check and left there. Follow-ups: TTW-364 (done). Not ticketed: the
fundraiser cart in `apps/web/lib/campaign-cart.ts` keeps the same shared-key behaviour (behind the
TTW-360 switch); a server-side cart.
