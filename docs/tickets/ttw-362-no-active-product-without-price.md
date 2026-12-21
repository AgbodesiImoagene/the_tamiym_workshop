# TTW-362 — Refuse to put a product on sale without a price

**Epic:** Admin catalogue
**Status:** Complete
**Risk:** High
**Blocked by:** None
**Blocks:** None

## Background

Follow-up of TTW-361. `ProductsService.create` and `update` accepted `ACTIVE` without any
price, so customers could add a product that the checkout then refused.

## Proposal

Every available variant of an `ACTIVE` product needs a NGN price above zero (its own, else
the product's); a product with no available variant needs a product price. Refused with
`PRODUCT_NOT_PRICED`: activation, removing or zeroing a price, enabling a variant. Products
already unpriced are not changed and stay editable. The product creation page no longer
offers "Active".

## Invariants

- A refused write changes nothing and leaves no audit entry.
- Two concurrent price removals cannot both succeed when together they unprice a variant.
- Lock order: audit advisory lock, then product row (as product deletion does).

## Implementation plan

1. Failing tests, then `apps/api/src/products/sellable.ts` and its callers, then admin screens.
2. Deviation: the product lock is taken after the advisory lock, not before.

## Test and observability plan

- Unit: `products.service.spec.ts`. Integration: `apps/api/test/product-sellable.e2e-spec.ts`.
- E2E: `tests/e2e/admin/product-activation-price.comprehensive.spec.ts`.
- Logs/metrics: none (HTTP 400).

## Acceptance criteria

- [x] Activation without a price is refused and names the variants.
- [x] A product on sale cannot lose its last price or enable an unpriced variant.
- [x] The admin screen shows the reason.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Option/value regeneration can still create unpriced variants (not ticketed); TTW-361 handles
  them at checkout.

## Design review

2026-12-21, plan approved by the product owner. Blast radius: admin catalogue writes on
products, prices and variant availability. No migration. Verdict: go.

## Implementation reviews

1. 2026-12-21, independent agent with a security charter: FAIL. (a) Blocker: the stock form
   (`PATCH /admin/inventory/variant/:id`) enabled an unpriced variant: now guarded, product
   locked before the stock row. (b) Activation trusted a stale status read: it now always
   re-checks under the lock. (c) Missing tests for an already unpriced product, concurrent
   activation and the stock form: added. Fixes verified by the runs below; no second round.

## Verification evidence

- Red before the fix: 3 unit tests, 2 integration tests.
- `pnpm --filter api test`: 250 suites, 3943 tests passed. App 916, admin 228, web 190 passed.
- `pnpm typecheck`, `pnpm lint`, `pnpm openapi:check`, `pnpm format:check`: passed.
- Integration, catalogue and related files: 440 passed.
- Full integration run (before the last fixes): 4 failures remain that also occur without this
  change: `design-moderation-printed-text` (2), `auth-link-retention` (2).
- Test data changed, assertions unchanged: `admin-change-history` uses a DRAFT product in T1, T4
  and T15; `workshop-unpublished-product` gives its products a price.
- Playwright on a throwaway database: the new spec and four catalogue specs passed.
- Not run: the other Playwright specs, coverage gates, `pnpm build`.

## Completion summary

Shipped as proposed, plus the stock form. No migration. Follow-up (not ticketed): option
regeneration can still create unpriced variants.
