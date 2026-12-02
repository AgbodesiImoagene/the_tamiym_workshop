# TTW-299 — Say which cart line is gone when checkout refuses a variant

**Epic:** 5 — Orders and checkout\
**Status:** In progress\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** None

## Background

Reported by the product owner on 2026-12-02. An admin changed a variant of a product (option "ONE"
turned into "SIZE" with several values). The old variant was replaced. A customer had it in an
unfinished cart (stored in the browser, `apps/app/lib/cart-store.ts`). On
`/dashboard/checkout`, "Place order and pay" showed `Variant cmwsdnqjt000dkzgo5vuj15eg not found`.
The customer cannot tell which product it is, nor what to do.

- `apps/api/src/pricing/pricing.service.ts` (variant lookup) and
  `apps/api/src/pricing/design-order-eligibility.ts` throw a `BadRequestException` with that text
  and no code.
- The "is not available" refusals (`pricing.service.ts`, `product-orderability.ts`) have the same
  kind of raw message; only the product one carries a code (`PRODUCT_NOT_AVAILABLE`).
- `apps/app/app/dashboard/checkout/page.tsx` shows `apiError.message` as it is, both when reviewing
  the quote and when placing the order.

## Proposal

- API: refusals of a missing variant and of an unavailable variant carry a stable `code`
  (`VARIANT_NOT_FOUND`, `VARIANT_NOT_AVAILABLE`) and the `variantId`. The message text is unchanged,
  so nothing new is revealed (no product name, no status).
- Checkout: on those codes, find the cart line by `variantId` and show the product and option name,
  say it is no longer available, and offer "Remove from cart" and a link to the product page. The
  cart is kept, the quote is reset.
- Rejected: checking the whole cart when `/dashboard/cart` opens (separate ticket).

## Invariants

- Order creation is unchanged: same refusals, same status 400, same transaction behaviour.
- The API answer does not reveal the name or status of a product.
- UI text in English; theme tokens only.

## Implementation plan

1. Tests first (API unit, checkout component), failing.
2. API: helper in `product-orderability.ts`, used by the four throw sites.
3. App: `checkout-errors.ts` helper, `checkout/page.tsx` message and button.
4. `pnpm openapi:generate` if the committed contract changes.

## Test and observability plan

- Unit/component: `pricing.service.spec.ts`, `design-order-eligibility.spec.ts`,
  `apps/app/__tests__/checkout/checkout-page.test.tsx`.
- Integration/e2e: none added (error shape only); to be played by hand in the browser.
- Failure, retry, and concurrency: not applicable (no state change).
- Logs, metrics, traces, and alerts: unchanged.

## Acceptance criteria

- [ ] A refused missing variant shows the product and option name and a "Remove from cart" button.
- [ ] The same for an unavailable variant.
- [ ] Removing the line keeps the other lines and clears the message.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- Validating the cart when it is opened, or when an admin edits variants.

## Design review

Self-review by the author, 2026-12-02 (standard ticket, small blast radius: two API files, one page).
No schema or migration. Contract change limited to a new error `code`/`variantId` on existing 400s.

## Implementation reviews

2026-12-02, `/code-review` (medium, same session, so not fully independent): 7 findings, none blocking.
Fixed: new codes documented in the four 400 descriptions (orders and campaigns controllers) and in
`docs/pricing-strategy.md`, OpenAPI regenerated; ticket added to `docs/tickets/README.md`; message
reworded (no empty parentheses, no "was changed" claim). Left on purpose: web campaign checkout
(`apps/web`) still shows the raw message (follow-up); only the first refused line is named; the
button uses the same raw red classes as the neighbouring alerts; no direct unit test of the
`ApiClient` parsing of `variantId`.

## Verification evidence

- `pnpm --filter api test -- src/pricing`: 4 suites, 82 tests pass (new: missing variant →
  `VARIANT_NOT_FOUND`, unavailable variant → `VARIANT_NOT_AVAILABLE`, `variantId` on all three codes).
- `pnpm --filter app test -- __tests__/checkout`: 4 suites, 70 tests pass (new block "cart line the
  API no longer knows (TTW-299)": 3 codes on order, quote refusal, remove button, unknown line).
- `pnpm --filter api typecheck`, `pnpm --filter app typecheck`: no error.
- `pnpm --filter api lint` (0 errors, 14 existing warnings), `pnpm --filter app lint`: no error.
- `pnpm openapi:check`: passes (the new fields are not in the documented schema).
- Browser, 2026-12-02 (app :3002, API :3001 restarted on this branch, account user@mail.com): a cart
  line with a variant id that does not exist, then "Review quote" → the page shows "Classic Tee
  (ONE) is no longer available…" with "Remove from cart" and "View product"; the button empties the
  cart line and the message disappears. Before restarting the API (old build) the raw
  "Variant … not found" showed, which confirms the change is what fixes it.
- Not verified in the browser: the "Place order and pay" refusal (covered by component tests only),
  a real admin edit of a variant (the missing variant was simulated in the cart), the e2e
  `order-inactive-product.e2e-spec.ts` (not run; it uses `toMatchObject`).
- After the review fixes: app checkout tests 70 pass, api and app typecheck and lint clean,
  `pnpm docs:validate` and `pnpm openapi:check` pass.
- Deviation: tests and code were written in the same pass; the new tests were not run red first.

## Completion summary

To be written after review and the browser check.
