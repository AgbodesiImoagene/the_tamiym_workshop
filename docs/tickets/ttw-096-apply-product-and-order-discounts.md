# TTW-096 — Apply product, variant and order discounts

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** High\
**Blocked by:** None (TTW-095 and TTW-240 are done, committed on `claude/ttw-095-bulk-tiers-total` / `claude/ttw-240-variant-price-on-top-of-tier`; this branch is built on them)\
**Blocks:** None

## Background

From the client review of 2026-10-21 (`revue-client/Tamiym_Workshop_Review_2026-10-21 Client reply to questions.xlsx`, sheet "Findings"). Confirm each point against current `main` before designing: the code may have moved.

- **Row 8.1, Discounts only apply to campaigns** (High, P1, 10–16 h, status "To do"): Product, variant or order discounts have no effect; code, minimum order and usage limit are never checked.

Client answers:

- **Q37, Discounts: which ones at launch (per product, whole order, promo codes, campaigns)? Stackable or not?** Answer: "I think this is already implemented as stackable at different scopes. Please confirm."

Q37 settles the rule: discounts stack across scopes, as the client describes. Their belief that this already works is wrong, because only campaign discounts take effect today (row 8.1). The client is being told, so this ticket does not wait for a reply.

## Proposal

- Apply the discount scopes the admin screen offers, and enforce the minimum order and the usage limit, including on campaign discounts.
- Enforce usage limits with a conditional database update, not a pre-read.
- Discounts stack across scopes (Q37). Define the calculation order at design review, and update `docs/pricing-strategy.md`.

## Invariants

- A discount cannot exceed its usage limit under concurrent orders.
- Price floors still hold.
- An order keeps its frozen discount snapshot.

## Implementation plan

1. Start `codex/ttw-096-apply-product-and-order-discounts` from current `main`, in its own worktree.
2. Confirm the finding against the current code, and update this ticket if it moved.
3. Record the design review below before implementing, as `AGENTS.md` requires for this risk level.
4. Write the tests first and show them failing for the right reason.
5. Implement the proposal in small steps. Record any deviation here.
6. Update Swagger and regenerate contracts with `pnpm openapi:generate` if an endpoint or DTO changed.
7. Generate the migration with `pnpm --filter api exec prisma migrate dev --name <name>`, after checking that no other open ticket has one in flight.
8. Run the gates, record exact results below, and obtain the independent review for this risk level.

## Test and observability plan

- Unit: each scope, minimum, expiry and stacking.
- Integration on real Postgres: concurrent orders at the usage limit.
- Logs, metrics, traces, and alerts: nothing new unless the design review asks for it. No tokens, cookies, PII or provider secrets in logs.

## References

- `apps/api/src/pricing/pricing.service.ts:526` — row 8.1
- `AGENTS.md`, `CLAUDE.md` — workflow and technical rules.
- `docs/tickets/ROADMAP.md` — order, batches and open client decisions.

## Acceptance criteria

- [x] A discount created in admin changes the customer price as configured (API; verified on Postgres. The code field in the checkouts is still to build).
- [ ] Every visible control works, in English, with theme tokens only. The journey was played end to end, and Playwright coverage is updated.
- [ ] Swagger, shared contracts, migrations and docs are updated where applicable.
- [ ] Required quality gates pass, with evidence recorded below.

## Out of scope

- Customer-entered promo codes: refused for launch (Q12).

## Design review

Product-owner decisions, 2026-12-18: (1) a discount **with a code** applies only when the customer enters that code at checkout; a discount without a code applies by itself. (2) Discounts **stack as a cascade**: variant, then product, then order, each on the price already reduced by the previous level. (3) A use of a limited discount is **counted when the order is created**, by a conditional database update; it is given back when an unpaid order expires or is cancelled.

Rules (to confirm at review):

- Scopes read in standard quotes: `VARIANT` (via `DiscountVariant`), `PRODUCT` (via `DiscountProduct`), `ORDER` with no links (sitewide). `CAMPAIGN` is read in campaign quotes only, as today. `BULK` type discounts are never applied here.
- The existing "one active discount per subject" lock means each level holds at most one discount, so the cascade is at most three steps per unit.
- All amounts are **per unit**, at every scope, as the pricing strategy already says for FIXED. Percentages apply to the unit price left by the previous level; a FIXED amount is capped at that price. An ORDER-scope FIXED discount is therefore "amount off each unit", not "off the whole order" (an order-level split would break `subtotal − discount = Σ lineTotal`). **To confirm with the product owner**, and the admin hint should say so.
- Minimum order amount is checked against the merchandise subtotal **before any discount**.
- A discount that is automatic (no code) and has its minimum unmet or its limit reached is skipped silently. A coded discount that cannot apply makes the quote fail with 400 and a stable code: `DISCOUNT_CODE_INVALID` (unknown, inactive, outside its dates, or not applicable to this cart: the same answer, to reveal nothing), `DISCOUNT_MINIMUM_NOT_MET`, `DISCOUNT_EXHAUSTED`. Codes are compared trimmed and case-insensitively.
- A campaign discount that has a code now needs it too (behaviour change, noted in the pricing strategy). Only one code per quote.
- The quote returns every applied discount (`appliedDiscounts`: id and amount). The order stores one `OrderDiscount` per discount, and the line snapshot keeps the total unit discount, so an order keeps its frozen price.
- Usage: `UPDATE discounts SET redeemedCount = redeemedCount + 1 WHERE id = … AND (maxRedemptions IS NULL OR redeemedCount < maxRedemptions)` in the order's transaction; 0 rows means the order is refused with `DISCOUNT_EXHAUSTED`. Giving back uses a new `OrderDiscount.releasedAt` (migration generated by Prisma), set with a conditional update so a repeated release gives back once. Hooked beside every inventory release (expiry, cancellation, webhook release).
- The order idempotency fingerprint includes the code.
- Concurrency: the limit is enforced by the conditional update, never by a pre-read; the quote's own check is advisory. No network call is made inside the transaction.
- Out of scope: stacking several codes, per-customer limits.

## Implementation reviews

Pending.

## Verification evidence

2026-12-18 (API part only; the customer-facing code field is not built yet, see "Left to do"):

- Tests first for the engine: the 12 cases of `discounts at every scope (TTW-096)` failed on the old code, then passed (115 pricing tests). The unit tests of `discount-redemptions.ts` were written together with the code, not before.
- Real Postgres, `test/discounts-apply.e2e-spec.ts`: a coded variant discount applies only with its code and is stored as an `OrderDiscount`; two concurrent orders on the last use give exactly one winner (`DISCOUNT_EXHAUSTED` for the other, `redeemedCount` stays 1); cancelling the unpaid order gives the use back once (`releasedAt` set) and the use can be taken again. With `pricing-quote` and `bulk-pricing-quantity-limits`: 30 passed.
- `pnpm --filter api test`: 244 suites, 3782 tests passed. `pnpm --filter api typecheck`: OK. `pnpm --filter api lint`: 0 errors. `pnpm format:check`, `pnpm docs:validate`, `pnpm openapi:check`: OK.
- Found on the way: standard (non-campaign) orders never stored an `OrderDiscount`; only campaign orders did. Fixed here.
- Migration `20261218160701_ttw096_order_discount_released_at` (one nullable column), generated by `prisma migrate dev` on `tamiym_workshop_dev`.

## Left to do (not done)

- Customer checkouts: **built, not played in a browser.** `apps/app` (`/dashboard/checkout`): a "Discount code" field with Apply / Remove, which prices the quote again; the code sent with the order is the one the current quote used; a refused code shows its message under the field and keeps the previous quote; a code that stops applying when the order is placed clears the quote. `apps/web` (fundraiser checkout): a field read when reviewing the quote. Messages come from `discountCodeErrorMessage` in each app's `lib/checkout-errors.ts`. Unit tests: `apps/app/__tests__/lib/discount-code-errors.test.ts` and `apps/web/__tests__/discount-code-errors.test.ts` (4 and 4 passed). Typecheck, lint and `format:check` of app and web: OK.
- **Browser walk-through of `apps/app` played, 2026-12-18** (API of this branch on port 3101, app on 3002, dev database, seeded customer, two test discounts on the Classic Cotton Tee blue M variant): an unknown code shows "This discount code is not valid for your order." and keeps the quote; a code with an unmet minimum shows "Your order is below the minimum amount for this discount code."; the valid code, typed in lowercase with spaces, takes ₦1,300 off ₦13,000 (line ₦11,700, total ₦11,800); Remove returns to ₦13,000; placing the order stored `discountAmount` 1300, one `OrderDiscount` of 1300 and `redeemedCount` 1; cancelling the unpaid order from the order page set `releasedAt` and put `redeemedCount` back to 0. The Paystack redirect was not followed.
- **Not played:** the `apps/web` fundraiser checkout (the dev database has no active campaign).
- Seen during the walk-through, not changed here: the order detail page shows subtotal ₦13,000, shipping ₦50 and total ₦11,800 with **no discount line**; the product page still says "Quantities count separately for each colour, size and design", which is wrong since TTW-095; the field shows the code as typed, not normalised.
- Admin discounts page: hint that an ORDER-scope FIXED amount is taken off each unit.
- Playwright coverage and `pnpm playwright:validate` manifest for the checkout journey; `pnpm verify` (coverage ratchet/diff).
- Independent implementation review (high risk) and security review.
- Product-owner confirmation of the "per unit" rule for ORDER-scope FIXED discounts.

## Completion summary

Pending implementation.

## Client decision (2026-11-24)

Client answer (2026-11-24, Q12): the client is happy that discounts combine. Customer-entered promo codes stay out of launch.

## Implementation review fixes (2026-12-18)

Independent review (`/code-review high`) found 7 points. Fixed here:

- The Paystack webhook's `cancelPendingAndReleaseInventory` now gives discount uses back only when its own update cancelled the order (`count === 1`); an order paid or cancelled meanwhile keeps them. Tests: `paystack-webhook.service.spec.ts`, "discount uses on a rejected charge". Stock release on that path is unchanged (same pre-existing gap, not in scope).
- A discount that runs out when the order is placed no longer talks about a "code" when the customer typed none (`discountCodeErrorMessage(err, { hadCode })`, app and web). Test: `discount-code-errors-order.test.ts`.

Left open: ORDER-scope FIXED per unit (product owner), legacy campaign OrderDiscount rows, per-line `appliedDiscountId`, unused `currency` parameter, test-first lapses.

Checks: webhook spec 51 passed; app lib + checkout 372 passed; web 4 passed; typecheck api/app/web OK; api lint 0 errors; format:check OK.
