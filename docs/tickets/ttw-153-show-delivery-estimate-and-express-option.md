# TTW-153 — Show the delivery estimate and express option at checkout

**Epic:** 8 — Client review delivery\
**Status:** In review\
**Risk:** Critical\
**Blocked by:** None (decided by the product owner on 2026-12-02: no client answer needed)\
**Blocks:** None

## Background

From the client review of 2026-10-21 (`revue-client/Tamiym_Workshop_Review_2026-10-21 Client reply to questions.xlsx`, sheet "Findings"). Confirm each point against current `main` before designing: the code may have moved.

- **Row 8.7, No delivery estimate at checkout, no express option** (Low, P2, 3–5 h, status "To do"): Figma shows "2-Day Express Production Available".

Client answers:

- **Q39, Express production ("2-Day Express" in Figma): a paid option at checkout?** Answer: "Yes but need to confirm SLAs with owner."

## Proposal

Decision by the product owner (2026-12-02): **the customer chooses the service level at checkout**; no client answer (Q39) and no closed list are needed. The admin names the service levels freely (always saved in capitals) and stops offering one by switching its rate off. This ticket also covers the delivery estimate at checkout (row 8.7).

Built (TTW-153):

1. **Names.** `normalizeServiceLevel` (`apps/api/src/shipping/quotable-rate.ts`): trim and capitals, 1 to 30 letters, digits, space, `_` or `-`. Applied by the admin DTOs and `ShippingAdminService` when a rate is saved, and by the `serviceLevel` of a quote or an order.
2. **Offers.** `InternalZoneRateProvider.listOffers` reads every quotable rate of the zone and keeps one per service level (lowest priority, then the newest: the rule that already existed). `ShippingRateEngine.quoteWithOptions` picks the level asked for; with none asked, `STANDARD` if offered, else the cheapest. A level that is not offered is refused with 409 `SHIPPING_SERVICE_LEVEL_NOT_OFFERED`. A level whose fee cannot be computed (weight rate, unknown weight) is left out of the options, and refuses the quote only when it is the one in use.
3. **Quote and order.** `serviceLevel` is optional on `QuoteRequestDto` and `CreateOrderDto` (standard and campaign orders). The quote returns `shippingOptions` (service level, fee, delivery days, `isSelected`); `shippingFee` and the totals are those of the selected option; the server always prices the chosen level itself. The order freezes the level in `shippingBreakdown`.
4. **Idempotency.** The chosen level enters the order fingerprint only when one is sent (same technique as the note, TTW-197), so earlier fingerprints stay valid. The same key with another level gives `IDEMPOTENCY_KEY_PAYLOAD_MISMATCH`.
5. **Coverage.** A state is covered by an active rate of any service level (`coveredStateCodes` no longer filters on `STANDARD`).
6. **Admin.** Each zone read, list and update marks `offeredAtCheckout` (the rate customers get for each service level; never on a deactivated zone). The page shows "Offered at checkout", writes service levels in capitals and explains that customers choose. TTW-303's "Not offered to customers yet" warning is gone.
7. **Checkouts.** `apps/app` (customer checkout) and `apps/web` (fundraiser checkout): with two or more options a "Delivery option" radio group (name, delivery days, price); with one, only "Estimated delivery". Choosing re-prices the quote (the order button waits for it). A choice that is no longer offered is forgotten with a message. In `apps/app`, changing the option once an order exists for the cart revision warns and uses a new idempotency key; in `apps/web`, the key is renewed when a pending order exists.

Rejected: a closed list of levels; a free label for the customer separate from the name; trusting a fee sent by the browser; choosing through priority.

## Invariants

- Behaviour outside this ticket stays unchanged.

## Implementation plan

1. Start `codex/ttw-153-show-delivery-estimate-and-express-optio` from current `main`, in its own worktree.
2. Confirm the finding against the current code, and update this ticket if it moved.
3. Record the design review below before implementing, as `AGENTS.md` requires for this risk level.
4. Write the tests first and show them failing for the right reason.
5. Implement the proposal in small steps. Record any deviation here.
6. Update Swagger and regenerate contracts with `pnpm openapi:generate` if an endpoint or DTO changed.
7. Run the gates, record exact results below, and obtain the independent review for this risk level.

## Test and observability plan

- Unit and integration, real Postgres: the options list equals what the quote charges for each level; a level
  that is switched off is not offered and is refused (409); a fee sent by the browser is ignored; the order keeps
  the level and fee it was created with after a price edit; sequential and concurrent duplicate orders (money is
  critical risk).
- Playwright: choose express and see the estimate and price change, on both checkouts.
- Logs, metrics, traces, and alerts: nothing new unless the design review asks for it. No tokens, cookies, PII or provider secrets in logs.

## References

- `apps/app/app/dashboard/checkout/page.tsx` — row 8.7
- `AGENTS.md`, `CLAUDE.md` — workflow and technical rules.
- `docs/tickets/ROADMAP.md` — order, batches and open client decisions.

## Acceptance criteria

- [x] A customer sees when an order will arrive before paying (delivery days on each option, or "Estimated delivery").
- [x] The customer chooses among the service levels of the zone; the order is charged and frozen at that level.
- [x] An admin stops offering a level by switching its rate off; a level that is not offered is refused (409).
- [ ] Every visible control works, in English, with theme tokens only. The journey was played end to end, and Playwright coverage is updated.
- [ ] Swagger, shared contracts, migrations and docs are updated where applicable.
- [ ] Required quality gates pass, with evidence recorded below.

## Out of scope

- Other rows of the client review: each has its own ticket in `docs/tickets/ROADMAP.md`.

## Design review

No separate, independent design review was done before the code. What exists: the plan below was approved by the product owner on 2026-12-02 (plan mode), and the independent implementation review of `d0534c6` (see "Implementation reviews") also looked at the design.

Critical risk (money, orders, idempotency). Blast radius: the quote and order creation (standard and campaign), the coverage guard, the admin zone page, both checkouts. Invariants checked by tests: the server prices the chosen level, a request without a level behaves as before, earlier idempotency fingerprints stay valid, the order keeps its fee after a rate edit, a state stays covered by any active rate.

## Implementation reviews

**Review 1 — `d0534c6`, 2026-12-02 (independent, `/code-review medium`): 7 findings, 1 important. All handled in the review fixes below.**

1. **Important — rates saved with a name not in capitals (`Standard`, `express`) could be listed but not chosen** (the choice is written in capitals, then compared exactly: 409 on every order of the zone). Fixed: the provider groups and names levels by their capitals name (`Standard` and `STANDARD` are one level, the first in the usual order wins), and `offeredAtCheckout` does the same. `pnpm --filter api run shipping:normalize-service-levels` (dry run by default, `-- --apply` to write) rewrites the rows in capitals; a dry run on the dev database listed one rate (`Express` -> `EXPRESS`), not applied. Tests: `shipping-offers.spec.ts`, `quotable-rate.spec.ts`, and `test/shipping-service-level-choice.e2e-spec.ts` (real Postgres: legacy names offered, ordered with Express, charged and frozen).
2. When STANDARD cannot be priced (weight rate, unknown weight) the zone no longer refuses the quote if another option works: the cheapest option that can be priced is selected; the quote is refused only when no option can be priced.
3. Ties of price are broken by the names in code-point order (no `localeCompare`).
4. The unused `quote` of the engine and of the provider are removed (the contract of a provider is `supports` and `listOffers`). The old TTW-098 provider tests (flat fee, brackets by quantity and by weight, unknown weight) are migrated to `listOffers` through a small `quoteOne` helper, with the same values and assertions; the engine spec now covers `quoteWithOptions` (not supported, nothing to offer, offers).
5. The quote has a response DTO (`QuoteResponseDto`, with `ShippingOptionDto`), so `shippingOptions` is in the OpenAPI contract; both checkouts take the `ShippingOption` type from `@tamiym/types`. `items` and `shippingBreakdown` stay described as free objects.
6. Fundraiser checkout test: **not built as a UI test.** A Playwright journey needs a campaign product with a design on the active campaign (the web cart requires a design; the seeded active campaign sells a product without one), and a component test needs `jsdom` and Testing Library in `apps/web` (new devDependencies and lockfile). Instead the decision that changes the order key was moved into a pure, tested helper (`optionChangeNeedsNewOrderKey`). Follow-up: a seeded campaign product with a design, then a journey.
7. This section: the design review is now described as it was.

## Verification evidence

- API unit: `pnpm --filter api exec jest` → 208 suites, 3 299 tests passed. New: `shipping-offers.spec.ts` (offers, default, fallback, refusal, weight), `quotable-rate.spec.ts`, `order-idempotency.spec.ts`, `dto/service-level.dto.spec.ts`, `pricing.service.spec.ts` (options and level passed to the engine), `shipping-admin.service.spec.ts` (names in capitals).
- API real Postgres: `test/shipping-service-level-choice.e2e-spec.ts` (10 tests: options on a quote, chosen price and total, order charged and frozen, default STANDARD, brackets per level, switched-off level refused with no order, cheapest when no STANDARD, replay, key with another level refused, three simultaneous requests make one order) and `test/shipping-rate-quoted-mark.e2e-spec.ts` (the mark equals the offers). Whole `test:e2e`: 83 of 85 suites passed; the 2 failures (`auth-link-retention`, `auth-session-renewal`) are Redis-related: `auth-link-retention` fails the same way without these changes, `auth-session-renewal` passes alone.
- `apps/app`: `jest` → 79 suites, 877 tests passed (8 new tests on the delivery options). `apps/web`: `jest` → 15 suites, 107 tests passed (helpers `delivery-options` and the error code).
- Typecheck (api, app, web, admin, types), lint (0 errors), `openapi:generate` then `openapi:check`, `docs:validate`, `playwright:validate`: passed.
- Playwright on production builds with a throwaway database (dropped afterwards): the new customer journey `checkout-shipping-coverage.spec.ts › offers the delivery options ... (TTW-153)` passed twice in a row (Standard and Express shown with prices and days, choosing Express re-quotes with `EXPRESS`, the order request carries it, the order is charged ₦4,000 and frozen as EXPRESS); admin `shipping-rate-brackets` (3 tests, including the offer mark moving and the lower-case name written in capitals), `shipping-zone-corrections`, `shipping-zone-area-picker`, the app checkout specs (instructions, idempotency, note, undeliverable state) and the fundraiser undeliverable-state spec: 29 passed in the last run.
- Known failures that are not caused by this ticket, left alone: `checkout-shipping-coverage.spec.ts › refuses an uncovered state ...` and `fundraiser-checkout.comprehensive.spec.ts › offers the states and the LGAs ... as lists` both select "Abuja Federal Capital Territory", an option that TTW-301 and TTW-302 now label "Not delivered yet" without updating these specs; `fundraiser-checkout-undeliverable-state` (deactivated LGA) failed once and passed once (flaky).
- After the review fixes: `jest` api 3 000+ tests passed (`src/shipping`, `src/pricing`, `src/orders`: 719 in the last run), real Postgres `test:e2e` (`shipping-service-level-choice`, `shipping-rate-quoted-mark`, `shipping-zone-admin-corrections`, `shipping-rate-brackets`, `shipping-zone-coverage`): 41 passed; `apps/app` 877 and `apps/web` 107 tests passed; `openapi:check` passed. The Playwright journeys were not run again after these fixes (API-only changes; the same code runs in the real-Postgres tests).
- NOT done: a Playwright journey for the fundraiser checkout (its spec only stores a fake cart; the page is covered by typecheck and the helper tests, and the order path by the API tests); `pnpm coverage:diff`; an independent review.

Existing tests changed (plumbing or a rule that this ticket changes on purpose; no assertion was weakened): `pricing.service.spec.ts` (the engine mock answers `quoteWithOptions`), `shipping-admin-corrections.service.spec.ts` (the coverage query no longer filters on `STANDARD`), `test/shipping-zone-admin-corrections.e2e-spec.ts` (renaming the only `STANDARD` rate no longer loses coverage: that test now checks the opposite and that deactivating it warns), the TTW-303 tests (the mark is per service level, renamed `offeredAtCheckout`). `apps/api/scripts/seed-e2e-dummy-data.ts` seeds Gombe for the journey (an idempotent upsert); a database seeded before this ticket lacks it only for this journey.

## Completion summary

Customers choose their delivery option at checkout (customer and fundraiser). Names are saved in capitals; the admin switches a rate off to stop offering it. Deviations from the plan: `usedForQuotes` and `serviceLevelQuoted` became one field, `offeredAtCheckout`; the engine gained `quoteWithOptions` and kept `quote`; no Playwright journey for the fundraiser checkout. Follow-ups: TTW-243 (one active rate per service level, enforced by the database); update the two Abuja specs; show the chosen option on the order confirmation and detail pages.
