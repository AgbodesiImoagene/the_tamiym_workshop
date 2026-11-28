# TTW-278 — Show the quoted amounts in the checkout order summary

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Standard (money shown at checkout; display only)\
**Blocked by:** None\
**Blocks:** None

## Background

After "Review quote", the checkout summary mixes two sources
(`apps/app/app/dashboard/checkout/page.tsx`):

- the item lines (`:568`) and "Items subtotal" (`:602`) use the **cart** prices;
- "Shipping", "VAT" and "Total" (`:608-623`) use the **server quote**.

Seen on 2026-11-28 during the browser walk of TTW-277, with a bulk tier: 10 units at a cart price of
₦6,500, line ₦65,000, subtotal ₦65,000, shipping ₦2,000, total **₦62,000** (10 × ₦6,000 + ₦2,000).

Two more amounts of the quote are not explained by the summary
(`apps/api/src/pricing/pricing.service.ts:298-375`):

- with VAT-inclusive prices (the default, 7.5%), "VAT" is already inside the other amounts but reads as
  an amount to add;
- the total is rounded to the nearest ₦100 (`apps/api/src/pricing/currency-rounding.ts:48-51`) and the
  difference (`roundingAdjustment`) is not shown.

`POST /orders/quote` already returns every amount; `OrderQuote` (`apps/app/lib/checkout.ts:11-27`) does
not declare `pricesIncludeVat` or `roundingAdjustment`.

## Proposal

Front only, `apps/app`. Before a quote, the summary stays as today. Once a quote is shown, every amount
comes from it:

| Summary row    | Value                                                                       |
| -------------- | --------------------------------------------------------------------------- |
| Item line      | `lineTotal` of the quote line with the same variant and design              |
| Items subtotal | `subtotalAmount`                                                            |
| Discount       | `discountAmount`, shown only when above 0                                   |
| Shipping       | `shippingFee`                                                               |
| VAT            | `vatAmount`; labelled "VAT (included)" when `pricesIncludeVat`, else "VAT"  |
| Rounding       | `roundingAdjustment` with its sign, when not zero (below ₦1 only with kobo) |
| Total          | `totalAmount`                                                               |

Kobo: the quoted amounts are written in whole naira, and with two decimals as soon as a line, the
subtotal, the discount, shipping or an added VAT has kobo, so that the written rows add up to the total
(`formatCurrency` gains an option for it). A quote that comes back after the cart or the address changed
is dropped.

Rejected: updating the cart prices from the quote (the cart is a stored snapshot, and its revision drives
the order idempotency key); recomputing any amount in the front.

## Invariants

- The front computes no price once a quote is shown.
- A quote that no longer matches the cart or the address is never shown (existing behaviour).
- The order and payment requests do not change.

## Implementation plan

1. Tests first, seen failing: new `__tests__/checkout/checkout-summary.test.tsx`. Existing tests are not
   edited.
2. `lib/checkout.ts`: optional `pricesIncludeVat` and `roundingAdjustment`.
3. The summary of `app/dashboard/checkout/page.tsx`.
4. App typecheck, lint, tests, `pnpm playwright:validate`.
5. Browser walk (bulk tier, before and after the quote); independent review; update this ticket.

Risks: the existing checkout tests use a quote without `items` (the page must keep the cart amount for a
line the quote does not list); `docs/tickets/README.md` will conflict with other open tickets.

Deviations:

- Plan approved by the product owner on 2026-11-28 ("J'approuve le plan"); the approval covered no
  commit, push or merge.
- Changed after review 1: the approved rule "rounding shown only when at least ₦1" let the written rows
  miss the total by ₦1. Kobo are now written when needed (above), and then every rounding is shown. The product owner approved
  this display on 2026-11-28 ("on garde").
- Added after review 1: the late-quote guard, `components/customer-dashboard-shell.tsx`
  (`formatCurrency`), and `__tests__/checkout/checkout-summary-amounts.test.tsx` (real formatter).
- Branch is `claude/ttw-278-checkout-summary-matches-quote`, from `main` at `701ea57`, in its own
  worktree: TTW-277 is not committed yet and the two do not share a file under `apps/app`.

## Test and observability plan

- Unit/component: before the quote (cart amounts, no discount or rounding row); after it (lines, two lines
  of one variant with different designs, subtotal, discount, both VAT labels, rounding up, down and none);
  back to cart amounts when the address changes.
- Integration/e2e: browser walk against a throwaway database. No new Playwright spec.
- Logs, metrics, traces, and alerts: none.

## References

- `apps/app/app/dashboard/checkout/page.tsx:555-625` — order summary.
- `apps/app/lib/checkout.ts:11-27` — quote type.
- `apps/api/src/pricing/pricing.service.ts:298-375` — quote totals.

## Acceptance criteria

- [x] Once a quote is shown, each line, the subtotal, discount, shipping, VAT, rounding and total are the
      quote's amounts.
- [x] With VAT-inclusive prices the VAT row says it is included.
- [x] Before a quote, and after the address changes, the summary shows the cart amounts as today.
- [x] App typecheck, lint, tests and `pnpm playwright:validate` pass, and the journey was walked in the
      browser, with evidence below.

## Out of scope

- Cart page and product page prices (cart snapshot; the quote is the price).
- Order detail, confirmation and invoice screens.
- Any change in `apps/api`.

## Design review

2026-11-28, self-review by the implementing session (not independent).

- Blast radius: the order summary of the customer checkout page and one type.
- Interfaces: reads fields the quote already returns; no API or contract change.
- Edge cases: two designs on one variant, a line missing from the quote, zero discount and rounding,
  negative rounding, VAT-exclusive settings.
- Verdict: ready to implement once the product owner approves the plan.

## Implementation reviews

Independent reviewer: a separate read-only agent with a fresh context, 2026-11-28.

### Review 1: FAIL

| Finding                                                                         | Severity   | Outcome                           |
| ------------------------------------------------------------------------------- | ---------- | --------------------------------- |
| Written rows could miss the total by ₦1 (decimals dropped, small rounding hid)  | Blocking   | Fixed, test first                 |
| A quote arriving after a cart or address change was shown (race that predates)  | Should fix | Fixed, test first                 |
| Tests used a formatter that keeps decimals and never checked that rows add up   | Should fix | New tests with the real formatter |
| Addresses read again replace the form without clearing the quote (pre-existing) | Minor      | Open                              |

### Review 2: PASS

Same reviewer: 64 checkout tests and app typecheck run. Open, none blocking:

- Pre-existing: a refusal (for example "shipping not covered") that arrives after the address changed is
  still shown.
- Pre-existing: addresses read again replace the form without clearing the quote.
- Coverage: the late quote is tested for a cart and a City change, not for a state selection or an edit
  while the address is being saved.

## Verification evidence

2026-11-28, Node 24.22.1, in the worktree.

- Tests first: `checkout-summary.test.tsx` 8 failed, 3 passed before the change;
  `checkout-summary-amounts.test.tsx` 6 failed, 2 passed before the review fixes. No existing test edited.
- Final: `pnpm --filter app test` 63 suites, 620 tests passed; app `typecheck` and `lint` clean;
  `pnpm playwright:validate` and `pnpm docs:validate` passed.
- Browser, this branch's app (`ttw278.localhost:3012`) and API (`:3011`) on a throwaway database with a
  bulk tier of 10 units, seeded test customer:
  - before the quote ₦65,000 everywhere; after it, line, subtotal ₦60,000, shipping ₦2,000,
    "VAT (included)" ₦4,326, total ₦62,000; back to the cart amounts after an address edit;
  - prices excluding VAT: ₦60,040 + ₦2,000 + VAT ₦4,653 + rounding ₦7 = ₦66,700;
  - final version: ₦4,020.00 + ₦2,000.00 + VAT ₦451.50 + rounding ₦28.50 = ₦6,500.00; a quote released
    after a City edit was not shown and "Place order and pay" stayed disabled;
  - mobile 375×812 (before the review fixes): no horizontal overflow. No console error. No order placed.
- Servers stopped, database `tamiym_workshop_test_ttw278` dropped, Redis DB 11 flushed.
- Not run: Playwright e2e, CI.

2026-11-28: merged into `main` and pushed (`377f55c`). On that commit, CI (run 46175322967) and
Playwright Comprehensive (run 46175323016) passed.
Statements above saying that push or CI are left are out of date.

## Completion summary

Once a quote is shown, the checkout order summary takes every amount from it, with discount, included VAT
and rounding written so that the rows add up. Front only; no API, order or payment change.

Left to do: commit when the product owner asks, then merge; Playwright e2e and CI on a push; the TTW-278
row in the local `docs/tickets/ROADMAP.md`; the open review points above.

## Merge into local main (2026-11-28)

TTW-277 (`47c576c`) and TTW-278 (`10a6ea7`) combined on top of `main` (`701ea57`). One
conflict, in `docs/tickets/README.md` (both rows kept). On the combined tree: `typecheck`
and `lint` 6/6; app tests 65 suites / 657 passed; `docs:validate` and
`playwright:validate` passed. Prettier reports only `apps/app/app/globals.css`, changed by
neither ticket. Not run: Playwright e2e, CI.
