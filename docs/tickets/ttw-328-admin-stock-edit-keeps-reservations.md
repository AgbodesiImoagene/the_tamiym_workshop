# TTW-328 — Keep checkout reservations intact when an admin edits stock

**Epic:** Inventory integrity  
**Status:** In progress — slices 1 and 2 implemented-unverified (branch `claude/ttw-328-admin-stock-keeps-reservations`, uncommitted); independent implementation review, Playwright journey and listed extra tests still to do
**Risk:** Critical (inventory concurrency, payment settlement)  
**Blocked by:** Design review  
**Blocks:** Any production use of tracked stock

## Background

`PATCH /admin/inventory/variant/:variantId` calls `InventoryService.updateVariantInventory`. Checkout, cancellation and payment change the same counters through `InventoryLifecycleService`, which uses conditional updates inside a transaction. The admin path does not.

Everything below comes from reading the code on 2026-12-07. **None of it has been reproduced yet**: no test was written or run. The failing tests are the first implementation step.

| #   | Finding                                                                                                                                                                                                                                                                                                               | Evidence (`apps/api/src/`)                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| F1  | The method reads the row, checks `reserved <= stockOnHand` on that copy, then writes without condition or transaction. A reservation committed in between is not seen: `reserved` can end above `stockOnHand`.                                                                                                        | `inventory/inventory.service.ts:75-114`                                                                              |
| F2  | The admin may set `reserved` to any value, which erases the reservations of orders awaiting payment. The same units can then be sold twice, and the later release or consume of the first order can fail on "reserved counter insufficient".                                                                          | `inventory/dto/update-inventory.dto.ts` (`reserved`); `inventory/inventory-lifecycle.service.ts:127-140`, `:189-207` |
| F3  | **No timing needed.** The admin form always sends `stockOnHand` and `reserved` as loaded with the page, even to change only the threshold. A page opened before a sale puts the sold units back on hand and removes newer reservations.                                                                               | `apps/admin/components/admin-product-merchandising.tsx:1159-1160`, `:1207-1215`                                      |
| F4  | `isAvailable` is written by a second statement: one write can succeed and the other fail.                                                                                                                                                                                                                             | `inventory/inventory.service.ts:127-132`                                                                             |
| F5  | Two first-time updates of a variant with no stock row both try to create it; one fails on the unique `variantId` (unhandled).                                                                                                                                                                                         | `inventory/inventory.service.ts:110-124`                                                                             |
| F6  | `trackInventory` can be switched while orders are open. Release and consume look at the **current** flag, not at whether the line was reserved. Off then on: the reservation stays held for ever. On after an untracked order: its payment takes another order's reservation, or fails and rolls back the settlement. | `inventory/inventory-lifecycle.service.ts:106-110`, `:166-170`                                                       |
| F7  | The database has no constraint on these counters.                                                                                                                                                                                                                                                                     | `prisma/migrations/20260819100000_baseline/migration.sql:374`                                                        |

Reconciliation reports `reserved` that differs from the sum of movements as a CRITICAL finding (`reconciliation/reconciliation-runs.service.ts:777-820`), so a manual edit of `reserved` raises one on any variant that has been ordered.

## Proposal

One rule: **only the order lifecycle changes `reserved`; an admin stock write is one conditional update, in one transaction with the rest of the save.**

The choices marked Qn are recommendations until the owner answers.

### `reserved` (Q1)

| Option                                                              | Effect                                                                                                                                  | Verdict                          |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| A. Remove it from the admin request; show it read-only              | F2 closed. Sending it answers 400 (`forbidNonWhitelisted`). A wrong counter is repaired by a developer, after a reconciliation finding. | **Recommended**                  |
| B. Keep a separate "correct reserved" action, with reason and audit | Self-service repair, but a new screen, route, permission and record.                                                                    | Later ticket if the need appears |
| C. Keep it editable, refused if changed since loading               | Stops stale writes, still lets an admin detach the counter from open orders.                                                            | Rejected                         |

### `stockOnHand` (Q2)

An atomic update alone does not fix F3: an old absolute value is still a valid value. The request must say what the admin saw.

| Option                                                          | Effect                                                                                                              | Verdict          |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------- |
| A. New total plus `expectedStockOnHand`; 409 if the stock moved | Same screen. The admin reloads and retypes after a sale.                                                            | **Recommended**  |
| B. Adjustment (`+20`, `-3`) applied with `stockOnHand + delta`  | Never conflicts with sales, but changes the screen, and a retried request applies twice without an idempotency key. | Alternative      |
| C. Both                                                         | Most flexible, most code and tests.                                                                                 | Rejected for now |

Under option A:

- `stockOnHand` requires `expectedStockOnHand` when a stock row exists (400 otherwise).
- The write is `updateMany` with `where { variantId, stockOnHand: expected, reserved: { lte: next } }`. Postgres re-checks the condition after waiting for a concurrent reservation.
- Zero rows: re-read to choose the answer, 409 "stock changed" or 400 "below reserved" (Q3), with current values. Nothing is written.
- The admin app sends `stockOnHand` only when the field was edited, and other fields likewise.

### Structure of the write (all options)

- One `$transaction` for the stock row and `ProductVariant.isAvailable` (F4). No network call inside; the low-stock notifier stays after commit and takes its "before" value from the values the update was conditioned on.
- Missing row: `createMany({ skipDuplicates: true })` with zeros, then the same conditional update (F5).
- Migration: `CHECK ("stockOnHand" >= 0 AND reserved >= 0 AND reserved <= "stockOnHand")`, generated with `prisma migrate dev --create-only`, then the SQL added, and the object listed in `docs/database-only-objects.md`. The migration fails on rows that already break it: list them first (development data only).
- Rejected: serializable isolation (needs retry handling) and a version column (every reservation would invalidate the admin's page).

### Tracking switch (F6)

Release and consume act when the line **has a `RESERVE` movement**, whatever the current flag, and do nothing when it has none. No business choice: the counters then always match the open orders. With the `CHECK` above, a reserved line can always be consumed.

## Invariants

- `0 <= reserved <= stockOnHand`, enforced by the database.
- `reserved` equals the sum of `reservedDelta` of the variant's movements; only the lifecycle service changes it.
- An admin save never cancels a sale or reservation committed before it.
- An admin save applies entirely or not at all.
- A valid payment is never refused because an admin changed stock settings.

## Implementation plan

Two slices, each a reviewable diff.

**Slice 1 — admin write (F1 to F5, F7)**

1. Write the failing tests T1 to T5 and record their output.
2. Service and DTO changes, transaction, 400/409 answers with Swagger, `pnpm openapi:generate`.
3. `CHECK` migration and `docs/database-only-objects.md`.
4. Admin form: `Reserved` read-only (Q1), send edited fields only, show the 409/400 message and reload. English copy.

**Slice 2 — tracking switch (F6)**

5. Write T6 and T7, then change release and consume. Check first that no fixture or seed sets `reserved` without a movement and then releases or consumes it.

**Regression risks.** Existing callers sending `reserved` now get 400 (admin app only, updated in the same slice); unit tests of `inventory.service.spec.ts` assert the current `update` call and must be rewritten for the new interface: ask before changing any assertion. TTW-323 edits the same controller and form (permissions): implement one after the other.

## Test and observability plan

**API e2e, new `apps/api/test/inventory-admin-update.e2e-spec.ts`, real Postgres, HTTP route and production lifecycle service, no sleeps.** Concurrency is forced with a held row lock, then waited on through `pg_stat_activity` / `pg_locks` (as in `order-inactive-product.e2e-spec.ts` and `admin-roles.e2e-spec.ts`).

| Test | Scenario                                                                                                                        | Today (expected failure)                                         | After                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------ |
| T1   | A transaction reserves 5 of 10 and stays open; the admin sets stock to 2; once the admin write is waiting on the lock, commit.  | 200, stock 2, reserved 5                                         | Refused, stock 10, reserved 5        |
| T2   | Page loaded at 10; 3 units reserved and consumed; admin saves with the old values.                                              | Stock back to 10                                                 | 409, stock 7                         |
| T3   | Page loaded; 3 units reserved; admin saves only the threshold as the form does.                                                 | `reserved` 0                                                     | `reserved` 3                         |
| T4   | Variant row locked elsewhere; admin saves stock and `isAvailable`; read the stock from a third connection while the save waits. | New stock already visible                                        | Old stock until both commit          |
| T5   | Two simultaneous first saves of a variant without a stock row.                                                                  | One 500 (timing dependent; T1 to T4 are the deterministic proof) | No 500, one row                      |
| T6   | Reserve, switch tracking off, cancel, switch on.                                                                                | Reservation stuck                                                | `reserved` 0                         |
| T7   | Order created untracked, switch on, pay, with another order reserved.                                                           | Takes the other reservation or fails                             | Other reservation intact, order paid |

Also: two admins saving at once from the same value (one 200, one 409); admin save concurrent with a payment consume and with a cancel release; `reserved` in the body answers 400; reconciliation reports no inventory finding after each scenario.

- **Unit:** DTO rules (`expectedStockOnHand` required with `stockOnHand`, `reserved` refused).
- **Playwright:** admin edits stock and sees `Reserved` read-only; a stale page shows the conflict message. Update `docs/playwright/prd-test-manifest.json`.
- **Observability:** count refused admin stock writes by reason through `ObservabilityService` (no PII).
- **Gates:** `pnpm lint`, `typecheck`, `test`, `format:check`, `openapi:check`, `docs:validate`, `playwright:validate`, `coverage:ratchet`, `coverage:diff`, `pnpm --filter api test:e2e`.

## Owner decisions

The owner approved all three recommendations on 2026-12-12 ("Oui, tout valider"):

1. **Q1:** `reserved` is no longer editable by an admin; the screen shows it read-only (option A).
2. **Q2:** a save is refused when the stock changed since the page was loaded; the admin sees the new figure and retypes (option A, total plus `expectedStockOnHand`).
3. **Q3:** an admin cannot set stock below the reserved quantity (current behaviour kept).

Related tickets: TTW-331 (who changed prices, discounts and stock) and TTW-332 (option edits deleting variant data) cover what is out of scope here.

## References

- `apps/api/src/inventory/inventory.service.ts:75-141` — admin write.
- `apps/api/src/inventory/inventory-lifecycle.service.ts` — reserve, release, consume.
- `apps/api/src/admin/admin-inventory.controller.ts` — route.
- `.cursor/rules/financial-integrity.mdc` — conditional transitions, concurrency tests.
- `docs/tickets/ttw-323-permissions-catalog-pricing.md` — where this was found.

## Acceptance criteria

- [ ] T1 to T7 fail on the current code and pass after the change.
- [ ] An admin cannot change `reserved`, and a stale or too-low stock value is refused without any write (subject to Q1 to Q3).
- [ ] The database refuses counters that break the invariant.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] OpenAPI, migration, `database-only-objects.md` and Playwright manifest updated.

## Out of scope

- Who changed the stock and when: separate audit ticket (TTW-323, owner decision 7).
- A repair action for `reserved` (option B).
- Restocking after refunds (TTW-041 policy).
- Variant deletion by option changes removing stock rows (TTW-323 follow-up).

## Design review

**Reviewer:** independent subagent, charter inventory concurrency and payment settlement, read-only, 2026-12-12. **Verdict: PASS with reserves.** F1 to F7 are all real; the core design holds under READ COMMITTED (`updateMany` is one `UPDATE ... WHERE`, re-evaluated after a row lock; no deadlock between the admin transaction and the order path, which lock the variant and stock rows in compatible modes). Nothing was run: reasoning and code reading only.

### Amendments (mandatory, replace the matching text above)

- **B1 (blocking), slice 2.** The raw `UPDATE` statements of release and consume carry `AND "trackInventory" = true`. Removing only the `if (!inv?.trackInventory) continue` would make a consume with the flag off touch zero rows, throw a 409 inside the settlement transaction and cancel `PAID`. Remove that predicate from release and consume (keep it for reserve). T6 and T7 must run a real consume with the flag off, and T7 must go through a real `charge.success` webhook, with and without another order's reservation present.
- **B2 (blocking), slice 1.** `expectedStockOnHand` is **always** required when `stockOnHand` is sent (0 for a variant with no row). Otherwise two admins on a "no row" page both write, and F3 returns. `createMany({ skipDuplicates })` inserts zeros and defaults only; every requested value goes through the conditional update that follows.
- **I1.** The "before" values (low-stock notifier, and the audit of TTW-331 slice 3) are not known from a conditional `updateMany`. Use a raw `UPDATE ... RETURNING` (or a locked read in the same transaction). Lock order, written in this ticket and TTW-331: advisory lock, then stock row, then variant row. Never `SELECT ... FOR UPDATE` on `product_variants` (cycle risk).
- **I2.** The form also sends `isAvailable` from state shared with the catalog card. Send `isAvailable`, like every other field, only when edited. Add it to F3.
- **I3.** Slice 2 with a movement but no stock row (row deleted by variant regeneration): do nothing, keep the existing silent skip. Do not throw.
- **I4.** `inventory-lifecycle.service.spec.ts` and `inventory.service.spec.ts` need new mocks (an extra `RESERVE` lookup, the new interface). Ask the owner before changing any existing assertion.
- **I5.** The reconciliation test runs with the flag back on, because reconciliation skips untracked rows. Its "negative counters" branch becomes dead with the `CHECK`: note it, do not delete it here.
- **M1.** Move the "variant removed" check (TTW-332) inside the transaction, or record in writing that it is accepted outside.
- **M2.** Wrap the post-commit notifier in try/catch: its failure must not turn a saved write into a 500.
- **M4.** T5 is deterministic: a raw transaction inserts the row and stays open; the admin request waits on the unique index (visible in `pg_locks`); commit. Today: P2002, so 500, every time.
- **M5.** Migration timestamp later than `20261212001800`; add the `CHECK` to `docs/database-only-objects.md`.
- **Tests to add:** concurrent order expiry with an admin save (`order-expiry.service.ts:103`); double click with the same `expectedStockOnHand` (one 200, one 409); `reserved` in the body answers 400; second admin on a created-at-zero row loses; saving only the threshold sends no `expectedStockOnHand` and leaves `reserved` unchanged. Check that no existing e2e (`admin-catalog-pricing-permissions`, `admin-change-history`) sends `reserved`.
- **Stale references.** Line numbers in Background are out of date: TTW-323 and TTW-332 changed the controller, form and service since. Re-read and rebase before implementing; fix the references.
- **Coordination.** TTW-331 slice 3 waits on this ticket (I1). Other writers of `isAvailable` (`products.service.ts` `updateVariant`, `cleanupStaleVariants`) are out of scope; they are already noted in TTW-331.

Not verified by the reviewer: no test or Postgres run; lock behaviour by reasoning only; fixtures and dev seed by sample; the notifier's error handling; `docs:validate` on the new `CHECK` entry.

## Implementation reviews

**2026-12-12, independent reviewer (one charter: inventory concurrency and settlement). Verdict: PASS with reservations, no blocking finding.** No deadlock found by reading (admin: stock row then variant row `NO KEY UPDATE`; order paths take only `KEY SHARE` on the variant); the `CHECK` is not violated by any other writer, seed or fixture; contract change limited to the admin app and two e2e specs.

Fixed after the review:

- Swagger 400 (`EXPECTED_STOCK_REQUIRED`, `STOCK_BELOW_RESERVED`, rejected field) and 409 (`STOCK_CHANGED`, body `{ code, message, current }`) added to the admin route; OpenAPI regenerated, `openapi:check` passes.
- `stockOnHand: null` in the body is now a 400 (it was a Prisma 500 once stock equalled the expected figure and `reserved` was 0).
- The save transaction has `timeout`/`maxWait` of 15 s, so a wait behind a slow checkout does not end in P2028.
- T1 now asserts the error code `STOCK_BELOW_RESERVED`.

Recorded, not fixed here:

- ~~Tests promised by the design review~~ written afterwards, see "Concurrency tests" under Verification evidence.
- `seed-e2e-dummy-data.ts:1127` seeds `reserved: 1` with no `RESERVE` movement (variant `teeNavyM`): its pending order no longer releases or consumes that unit. Reconciliation already flagged this gap. A separate ticket should seed the matching movement.
- `paystack-webhook.service.ts:460-470`: the low-stock alert recomputes the previous availability for lines without a `RESERVE` movement; worst case a spurious notification.
- Theoretical deadlock: variant deletion or `cleanupStaleVariants` locks the variant then cascades to the stock row (reverse order); Postgres aborts one side, no corruption (note for TTW-331 I1).
- Variant deleted between the lookup and `createMany`: 500 instead of 404 (rare, counters safe).
- Not checked by the reviewer: full suites, mutation tests, Playwright, `docs:validate`.

## Verification evidence

Slice 1, 2026-12-12, throwaway database `tamiym_workshop_test_ttw328` (migrations applied, dropped afterwards).

- **Red before the change** (`pnpm --filter api test:e2e -- test/inventory-admin-update.e2e-spec.ts`): 8 of 10 failed, for the expected reasons. T1: save returned 200 with stock 2 and reserved 5 (the bug; the leftover row also made the new `CHECK` refuse to apply until it was deleted). T2, `reserved` accepted, stock without expected figure, two saves from one page (both 200), T4 (new stock visible while `isAvailable` waited), T5 (`PrismaClientKnownRequestError` unique constraint on `variantId`), stale "no row" page (200 instead of 409).
- **Green after**: same spec 3 runs in a row, 11 tests (adds the `CHECK` test); with `variant-inventory-visibility`, `inventory-lifecycle`, `admin-catalog-pricing-permissions`, `order-inactive-product`, `order-customer-cancel`, `product-option-variant-loss`: 6 suites, 317 tests passed (after the two input fixes below).
- `pnpm --filter api test`: 3665 passed, 4 failed before adaptation: the four mock-based `updateVariantInventory` tests of `inventory.service.spec.ts`, which asserted the old `findUnique` + `update` calls. Adapted with the owner's approval ("Oui, adapte-les"): same four scenarios on the new transaction, plus four new cases; `src/inventory` 27 passed.
- `pnpm --filter admin test`: 187 passed (new `inventory-patch.test.ts`, 7 tests). `tsc --noEmit` api and admin clean. `eslint`: 0 errors. `pnpm openapi:check` passed. `prisma migrate diff`: no drift.
- `pnpm format:check` fails only on `apps/app/__tests__/lib/products.test.ts`, untouched by this ticket.
- Existing databases hold no row that breaks the new `CHECK` (`tamiym_workshop_test`, `tamiym_workshop_dev`: 0).

Slice 2, 2026-12-12, same throwaway database.

- **Red before the change** (new `switching stock tracking` block): T6 `reserved` stayed 3, T6b `reserved` 5 and stock not consumed, T7 the other order's reservation fell from 4 to 1, T7b `ConflictException: Cannot consume inventory` (settlement rolled back). The "stock row deleted" test passed already (existing silent skip, kept as I3).
- **Change**: `inventory-lifecycle.service.ts` release and consume act when the line has a `RESERVE` movement (new `hasReservation`), whatever the flag; `AND "trackInventory" = true` removed from their two raw `UPDATE`s (B1), kept for reserve; no stock row: skip.
- **Green after**: `inventory-admin-update.e2e-spec.ts` 16 of 16; related e2e (`inventory`, `order-expiry`, `order-customer-cancel`, `order-inactive`, `paystack`, `refund`, `reconciliation`): 16 suites, 132 tests passed.
- Five old unit tests of `inventory-lifecycle.service.spec.ts` failed (their mock answered "no movement" to every lookup). Adapted with the owner's approval ("Oui, adapte-les"): the default mock now answers a `RESERVE` movement for reserve keys; assertions unchanged; four cases added (no movement, flag off but reserved, stock row gone). `src/inventory`: 31 passed. `tsc` and `eslint` clean.
- `pnpm --filter api test` after slice 2: 235 suites, 3677 tests passed.

Concurrency tests (after the review), same database, `inventory-admin-update.e2e-spec.ts` 20 of 20, three runs in a row: admin save held behind a payment consume (409, stock 7), behind a cancel release (save applies on the released stock), behind a blocker together with a real `OrderExpiryService.expirePendingOrders()` (both finish, no deadlock, stock 5, reserved 0, order cancelled), and reconciliation (`checkInventory`) with no finding for the variant after each scenario and after tracking off, pay, tracking on. Observed on the way: the expiry sweep is global and one order whose release fails (409) aborts the loop for the orders after it; the test moves other expired orders out of the window. Existing behaviour, not changed here.

Playwright, 2026-12-12, throwaway database seeded with `seed:e2e`, `pnpm build`, `chromium-admin`: new `tests/e2e/admin/variant-stock-edit.comprehensive.spec.ts` (manifest entry `ADMIN-VARIANT-STOCK-EDIT`, `pnpm playwright:validate` passes). Journey on a new product: first save sends `{stockOnHand: 10, expectedStockOnHand: 0}` and no `reserved`; threshold-only save sends `{lowStockThreshold: 3}`; a stale page (another admin set 20) saving 5 gets 409, shows "The stock changed since this page was loaded", reloads 20; Reserved is read-only. Result: 12 passed (setup + spec), twice; two further runs were stopped by the auth rate limit (429 in setup), not by the spec. First attempts failed because the screen resets its fields on reload; the test now waits for the variants reload before typing.

Metric, 2026-12-12: counter `inventory_admin_write_total{outcome=applied|stale|below_reserved|expected_stock_missing}` (`ObservabilityService.recordInventoryAdminWrite`, called from `InventoryService.updateVariantInventory`; unknown variant and other failures are not counted). Listed in `metrics.manifest.json` and `docs/09-observability-otel.md`. Tests first (4 red, then green) in `inventory.service.spec.ts`, plus `observability.service.spec.ts`. `InventoryService` now takes `ObservabilityService`: the only existing-spec change is the extra provider in `inventory.service.spec.ts` setup, no assertion touched. `pnpm observability:validate` and `:test` pass; `pnpm --filter api test` 235 suites, 3683 tests; e2e `inventory-admin-update`, `admin-catalog-pricing-permissions`, `variant-inventory-visibility` 288 passed.

### Deviations from the design

- Two existing e2e specs send a stock figure: `variant-inventory-visibility` and `admin-catalog-pricing-permissions` now add the required `expectedStockOnHand` to their request. Input only; no assertion touched.
- The service re-reads under `SELECT ... FOR UPDATE` and then writes with a conditional `updateMany`, instead of a raw `UPDATE ... RETURNING` (amendment I1): the before-values come from the locked read.
- Done afterwards (2026-12-12, owner's go): `prisma migrate deploy` on `tamiym_workshop_dev` and `tamiym_workshop_test` (0 violating rows before); it also applied the two pending TTW-334 migrations already in `main`. Throwaway database `tamiym_workshop_test_ttw328` dropped.
- Not done: the e2e seed fix (`seed-e2e-dummy-data.ts:1127`, separate ticket); CI run after a push.

## Completion summary

_Pending._
