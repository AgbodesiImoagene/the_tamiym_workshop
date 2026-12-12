# TTW-335 — Make creating (and editing) a discount stop failing with 404

**Epic:** Catalog — admin pricing  
**Status:** In review (fix implemented and verified; not committed)  
**Risk:** Standard (small change in one service; discount exclusivity rules must not regress)  
**Blocked by:** None  
**Blocks:** None. TTW-331 (journal of price, discount and stock changes) will later modify `DiscountsService`, so the diff is kept small.

## Background

Found on 2026-12-12 while playing the TTW-333 walk-through in the admin screen: `POST /v1/admin/discounts` (create from `/admin/pricing/discounts`) answers **404 "Discount not found"** and creates nothing (0 rows in `discounts`), with valid values. The bug predates TTW-333.

Probable cause, to confirm by the failing test: in `apps/api/src/discounts/discounts.service.ts`, `create` runs `this.prisma.$transaction(async (tx) => { ... return this.findOne(discount.id); })`. `findOne` reads through `this.prisma`, a different connection from the transaction `tx`, so it cannot see the row that is not committed yet. It throws `NotFoundException`, and the transaction rolls back. `update` has the same shape (`return this.findOne(id)` inside its transaction): it only works when the row already exists, but it then reads the state from before the transaction's own writes (stale links, stale values), and the response is wrong or the read waits on locks.

The existing unit spec hides this: its `$transaction` mock is `fn(prisma)`, the same object, so a read outside the transaction sees everything.

## Proposal

Let `findOne` accept an optional Prisma client (default `this.prisma`) and pass `tx` from `create` and `update`, so the final read happens inside the transaction and sees its writes. No contract change, no migration. Rejected: moving the read after the transaction (the response would then be a second, separate read; a failure there would report an error for a discount that was saved).

## Invariants

- One active discount per subject; FIXED needs a currency; percentage and fixed cannot both be active for a subject (`validateActiveDiscountRules`, `syncActiveLocks`) behave exactly as before.
- Validation errors still return 400 and write nothing.
- Response shape of create and update is unchanged.

## Implementation plan

1. Failing tests: the transaction client is a distinct object from `prisma`; reads on `prisma` do not see rows created in the transaction (create), and see the pre-update state (update).
2. `findOne(id, client = this.prisma)`; `create` and `update` pass `tx`.
3. Verify with the unit tests, an API check, then create a discount from the admin screen.

## Test and observability plan

- Unit/component: `apps/api/src/discounts/discounts.service.spec.ts` (new cases for create and update with a separate `tx`).
- Integration/e2e: manual walk-through in the admin screen against `tamiym_workshop_dev` (create a discount, check the row).
- Failure, retry, and concurrency: validation failures still roll back (existing tests).
- Logs, metrics, traces, and alerts: none.

## References

- `apps/api/src/discounts/discounts.service.ts` — `create` (final `return this.findOne(discount.id)`), `update` (final `return this.findOne(id)`), `findOne`.
- `apps/api/src/discounts/discounts.service.spec.ts` — `$transaction` mock `fn(prisma)`.

## Acceptance criteria

- [x] Creating a discount from the admin screen succeeds and the row exists.
- [x] Editing a discount returns the state after the edit.
- [x] Exclusivity rules do not regress (existing tests pass).
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Clearing dates and limits on edit → TTW-333.
- Who changed a discount → TTW-331.

## Design review

Not done (standard risk, two-line production change). Plan approved by the owner in chat on 2026-12-12.

## Implementation reviews

None yet.

## Verification evidence

- Before the fix: the 2 new tests fail (create: `NotFoundException: Discount not found`; update: returns `valuePercent: 5` instead of 20).
- After the fix: `pnpm --filter api exec jest src/discounts` → 8/8 pass (6 existing + 2 new: "create returns the discount written in its transaction", "update returns the state read inside its transaction, not the old one"). `tsc --noEmit`, `eslint src/discounts` and `prettier --check` clean on the API.
- Walk-through in the admin screen (API and admin run from this worktree, throwaway database `tamiym_workshop_test_ttw335` migrated with `migrate deploy`, throwaway admin account): create a sitewide 10% discount → "Discount created.", row present; a second active sitewide discount → 400 "Another active discount already applies sitewide" (exclusivity intact); edit 10% → 20% → "Discount updated.", list shows 20%.
- Cleanup: throwaway database dropped, throwaway account deleted from `tamiym_workshop_dev`, which still has 0 discounts.
- Not run: the full API test suite and the e2e suite (only the discounts unit spec); the hooks at the end of the task run the project checks.

## Completion summary

Created and edited discounts are now read back inside their own transaction (`findOne(id, client = this.prisma)`; `create` and `update` pass `tx`). No contract or migration change, so no `openapi:generate`. Side finding: the shared dev database `tamiym_workshop_dev` is missing the TTW-322 and TTW-323 migrations, so a super admin there has no `pricing.manage` and the discounts screen is read-only. Resolved after the walk-through: on the owner's request `prisma migrate deploy` was run on `tamiym_workshop_dev` (2026-12-12), applying `20261211130036_ttw322_payout_reconciliation_permissions` and `20261211170000_ttw323_catalog_pricing_inventory_permissions`. The walk-through itself was not replayed on that database.
