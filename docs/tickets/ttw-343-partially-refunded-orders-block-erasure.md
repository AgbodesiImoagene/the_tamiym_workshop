# TTW-343 — Stop a partially refunded, unshipped order from being erased under its buyer

**Epic:** 8 — Client review delivery  
**Status:** Implemented, awaiting commit  
**Risk:** High (changes the rule of the user's own account erasure)  
**Blocked by:** None (TTW-342 on `main` or merged first, because both use `apps/api/src/privacy/open-obligations.ts`)  
**Blocks:** None

## Background

Found by the independent review of TTW-342. An order in status `PARTIALLY_REFUNDED` that has not shipped can still move to `PROCESSING` and be sent. `OPEN_ORDER_STATUSES` in `apps/api/src/privacy/open-obligations.ts` holds `DRAFT`, `PENDING_PAYMENT`, `PAID` and `PROCESSING` only, so such an order does not stop an account erasure. At erasure its shipping name, phone and address lines are redacted (TTW-197) and the parcel can no longer be addressed.

This is the rule of the user's own erasure (TTW-025) since before TTW-342. TTW-342 reuses the same list for the admin deletion, so an admin deleting an account hits it too, 90 days later, with the scheduled erasure.

## Proposal

To decide in the design review: add `PARTIALLY_REFUNDED` to the open statuses only while no shipment has been dispatched, or find another way to keep the parcel deliverable. Check what an order does after a partial refund (which transitions are possible) before choosing. The change applies to the self-erasure and to the admin deletion at the same time, since they share the list.

## Invariants

- An order that can still be shipped keeps a usable delivery address.
- Self-erasure and admin deletion keep one shared list of blocking obligations.
- No order, payment or refund row is deleted.

## Implementation plan

1. Design review: which transitions leave `PARTIALLY_REFUNDED`, and whether a dispatched shipment ends the block.
2. Tests first on a real database (privacy and admin-account-deletion e2e specs).
3. Change `open-obligations.ts`; update the error message the user sees on a blocked erasure.

## Test and observability plan

- Unit/component: `open-obligations` and the privacy service.
- Integration/e2e: `privacy` and `admin-account-deletion` specs, one case each for a partially refunded unshipped order and a shipped one.
- Failure, retry, and concurrency: a refund arriving while the erasure runs.
- Logs, metrics, traces, and alerts: none.

## References

- `apps/api/src/privacy/open-obligations.ts` — the shared list.
- `docs/tickets/ttw-342-admin-delete-accounts.md` — review finding 5.

## Acceptance criteria

- [x] An unshipped partially refunded order blocks both erasure paths, with a clear message.
- [x] A shipped one does not.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- Any other change to the erasure rules.

## Design review

Validated by the owner on 2026-12-18.

- `PARTIALLY_REFUNDED` is reached only from `PAID` (`refunds.service.ts`; a partial refund on `PROCESSING`, `FULFILLED` or `DELIVERED` keeps that status). It leaves only to `PROCESSING` (admin) or `REFUNDED` (full refund).
- A shipment can be created only while the order is `PROCESSING` or `FULFILLED`, so a `PARTIALLY_REFUNDED` order never has a dispatched shipment today. The "dispatched shipment lifts the block" exception is therefore a safeguard, kept for consistency with `suspensions/open-business.ts`.
- Decision: a `PARTIALLY_REFUNDED` order is open until a shipment has `dispatchedAt`. `REFUNDED` does not block. One shared list, one file.
- A refund arriving during an erasure no longer opens a gap: `PAID` and `PARTIALLY_REFUNDED` both block.

## Implementation reviews

Independent review (fresh subagent, read-only), 2026-12-18: nothing blocking. Notes:

1. The filter ignores `direction`; a RETURN shipment could lift the block. Not reachable today (only OUTBOUND is created); `open-business.ts` has the same pattern. Left as is, to report.
2. `open-obligations.spec.ts` pins the exact Prisma query shape; behaviour is proven by the e2e specs on a real database.
3. The self-erasure message now mentions partially refunded orders even when the block comes from a campaign or payout; the admin message stays "Open orders: N".
4. Not tested: a refund arriving during the erasure (the count runs inside the transaction in `privacy.service`).

## Verification evidence

- `pnpm --filter api typecheck`: passes.
- `pnpm --filter api lint`: 0 errors, 14 warnings (existing).
- New e2e cases first red (account erased instead of blocked), then green: `privacy-lifecycle` and `admin-account-deletion`, 37 of 38 pass.
- `pnpm --filter api test`: 3741 of 3743 pass.
- The 3 failing tests (2 unit in `account-deletion.service.spec.ts`, 1 e2e in `admin-account-deletion`, all about restoring after the 90 days) also fail on `main` without this change; they depend on uncommitted TTW-342 work. Not touched.
- `pnpm openapi:check`: passes. `pnpm docs:validate`: passes.
- `pnpm --filter api test:coverage`: 3739 of 3743 pass (4 failures in that first run, which ran while openapi:check and docs:validate were running in parallel; rerun alone with `jest --coverage`: 3741 of 3743, the same 2 pre-existing failures, so the 2 extra were not reproducible). `pnpm coverage:ratchet`: passes. `pnpm coverage:diff`: 92.42% (floor 80%), but computed against a local `origin/main` that does not yet contain TTW-342, so it covers 24 files.

## Completion summary

`countOpenObligations` now counts a `PARTIALLY_REFUNDED` order with no dispatched shipment as open, for self-erasure and admin deletion (immediate refusal and scheduled erasure). The self-erasure message names partially refunded orders. Remaining: the refund-during-erasure race has no dedicated test; the `direction` filter is left as in `open-business.ts`.
