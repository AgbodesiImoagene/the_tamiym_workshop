# TTW-344 — Two payout runs must not spend the same campaign balance

**Epic:** 1 — Financial and inventory integrity\
**Status:** In progress (implemented and reviewed, not committed)\
**Risk:** Critical (money)\
**Blocked by:** None\
**Blocks:** Real-money payouts

## Background

Found by the independent review of TTW-111. The defect predates TTW-111 and is in `main`.

A run line is created with the campaign's whole eligible balance, but nothing is held until the line is sent. So two runs prepared before either is executed each take the whole balance:

1. Campaign has 100 000 NGN available. Run A is created: a line of 100 000.
2. Run B is created before A is executed. It still sees 100 000 and makes a second line of 100 000.
3. Both are approved and executed. The organiser receives 200 000.

Causes, confirmed in the code on 2026-12-18:

- `previewPayoutRun` (`apps/api/src/payouts/payout-runs.service.ts:140`) reads `getEligibleBalancesByCampaign`, a sum of ledger entries. Lines in `DRAFT` or `QUEUED` have no ledger entry yet, so they are invisible to it.
- `createPayoutRun` (`:286`) copies that figure into the line. Its transaction locks the recipient accounts (TTW-111) but not the campaign, and does not recompute the balance.
- `executeSinglePayout` (`:726`) claims the line and calls `createPayoutReserved` in one transaction, but `createPayoutReserved` (`campaign-ledger.service.ts:99`) never checks that the balance covers the amount. The ledger can go negative.
- The same gap exists in the admin direct payout, `PayoutsService.initiatePayout` (`payouts.service.ts:~326`): it reserves without a balance check. Its comment says "so a concurrent payout cannot double-spend it", which is not true today.
- Since TTW-111, `previewPayoutRun` also takes `PAUSED`/`ENDED` campaigns whose payout a suspension cancelled (`campaignsWithCancelledPayouts`). They go through the same preview and the same execution, so they are covered by the same fix and need their own test.
- There is no route to cancel a `DRAFT` run (`admin-payout-runs.controller.ts`: preview, create, list, approve, execute, retry only).

## Proposal

To approve at design review (below). In short: an invariant enforced where the money is reserved (the backstop), plus a preview and run creation that no longer offer money that is already promised.

## Invariants

1. For one campaign, the sum of money sent or reserved by payout lines never exceeds the ledger balance that was available when each was reserved. A reservation that would make the balance negative is refused, atomically, under a lock.
2. A line that cannot be funded is never sent and never partly sent. It fails with a stable code and a trace; no ledger entry, no Paystack call.
3. Money held by prepared lines is not offered again by the preview or by a new run.
4. Cancelled, failed and reversed lines hold nothing.
5. With a single run and enough balance, behaviour is unchanged: same amounts, same statuses, same ledger entries.
6. Ledger entries stay immutable; no existing row is changed or deleted.

## Design review

**State: approved by the owner on 2026-12-18.** Option Y (a line holds money from approval); balance check on the direct payout; nothing in production so nothing to migrate; an unfundable line fails, never a partial payment; manual adjustments left out (owner: not decided, kept out of this ticket). Renumbered from TTW-343, which another session took.

### Options

- **(b) Check at the reservation (the backstop).** In the claim transaction of `executeSinglePayout` and `initiatePayout`: lock the account (existing `FOR SHARE`, first), then lock the campaign row `FOR UPDATE`, compute the balance of all entries with `availableAt <= now` (reservations already included, so it is "balance minus reservations"), and refuse if it is below the amount. Refusal: the line goes to `FAILED` with `PAYOUT_INSUFFICIENT_BALANCE` through the existing catch in `executePayoutRun`. Makes invariant 1 true whatever the other code does. Alone, run B is still created and approved, and fails at execution.
- **(a) Hold at preparation.** The preview and run creation subtract the amount of prepared lines that have no ledger entry yet (run lines in `DRAFT`/`QUEUED`, not manual adjustments; `PROCESSING` and later already have a reservation, so counting them would subtract twice). Run creation recomputes under the campaign lock, because two creations can run at once. Alone, it is racy against a direct payout and ignores future code.
- **(c) Both.** Recommended: (b) is the guarantee, (a) is what makes the screens honest and avoids runs that are doomed to fail.

### Decision for the owner: from when does a prepared line hold money?

- **Y. From approval (line `QUEUED`). Recommended.** Approval is the commitment point and needs a second person. A forgotten draft holds nothing, so no cancel route and no new screen. Two drafts can exist for the same money; the second is refused at approval (`approvePayoutRun` re-checks under the campaign lock) with a clear message. The preview subtracts `QUEUED` lines only.
- **X. From creation (line `DRAFT` or `QUEUED`).** Run B can never be prepared. But there is no way to cancel a draft run, so a forgotten draft would hold a campaign's money with no way out: it needs a new "cancel run" route and an admin button (an API and UI change, in English), which this ticket would then own.

### Concurrency

- Lock order everywhere: user rows (`FOR SHARE`, TTW-111) → campaign rows `FOR UPDATE`, sorted by id → payout and run rows. Suspension takes users `FOR UPDATE` then touches campaigns, so the order is the same and there is no deadlock. To be shown by a test, not only argued.
- Two lines of the same campaign executed concurrently serialise on the campaign lock; the second sees the first's reservation.
- Retry (`retryPayout`) creates a new `QUEUED` line and executes it: it goes through (b). A line cancelled, then retried after another run took the money, is refused.
- The balance read in (b) uses `availableAt <= now`, not the run's cutoff. Money that became available is usable; nothing future is.
- The Paystack call stays outside the transaction, as today.

### Schema and contract

- No migration needed for (b) and the preview. No change to the API shape: `eligibleBalance` in the preview now means "available and not already promised". If the owner wants the held amount shown separately, that is an additive field and an `openapi:generate`.
- No UI is planned. The admin payouts screen shows what the API returns; no new button or text is needed with option Y.

### Business questions (not decided, to answer before implementation)

1. **Option Y or X** above.
2. **Direct payout** (`initiatePayout`, admin ad-hoc): refuse an amount above the available balance, as proposed? Today it can send any amount.
3. **Manual adjustments** (off-ledger payouts, debited after the transfer): left out of this ticket and flagged. Should one be refused when it exceeds the balance, and should a pending one hold money? Recommended: separate ticket.
4. **Unfundable line**: fail it (recommended, retryable once money is back) or pay the part that is available? Recommended: never pay a part.
5. Nothing is in production, so no existing prepared lines need migrating. Confirmed by the "not in production" note; tell me if wrong.

## Implementation plan

1. Owner approves or amends the design review above.
2. Throwaway database named `tamiym_workshop_test_ttw344` (migrate deploy, dropped afterwards), never the dev or shared test database.
3. Write the tests first, show them failing for the right reason (below).
4. `CampaignLedgerService`: a method that reserves only if the balance covers it, under the campaign lock; a method for the amount held by prepared lines.
5. Use it in `executeSinglePayout` and `initiatePayout`; preview and `createPayoutRun` (and `approvePayoutRun` for option Y).
6. Gates, independent review (fresh session or `/code-review`), update this ticket and the README.

## Test plan (real database, written first)

- Two runs created before execution, both approved: only one line is paid, the other is refused; total sent is the balance once.
- Two runs executed concurrently (`Promise.all`): one sends, one is refused; ledger sums exactly; no negative balance.
- Line cancelled by a suspension, new run prepared, old line retried: refused if the money went elsewhere; accepted if not.
- `PAUSED`/`ENDED` campaign with a suspension-cancelled line: previewed once, not twice.
- Direct payout concurrent with a run line.
- Single run, enough balance: identical result (amount, statuses, ledger entries) before and after.
- Failed transfer releases the reservation (`PAYOUT_FAILED`) and the money is offered again.
- Preview and run creation exclude held money; minimum payout amount applies to what is left.
- Lock order against a concurrent suspension: no deadlock.
- Unit tests for the new ledger methods, and for `eligibleBalance` in the preview.

## Observability

A refused line logs the stable code, campaign id and payout id only (no amounts beyond what the payout row already stores, no bank data). A counter of refusals if `recordPayoutRun`-style metrics already exist; nothing new otherwise.

## Acceptance criteria

- [x] Invariants 1 to 6 hold, with tests on a real database for each path above.
- [x] `pnpm lint`, `typecheck`, `test`, `openapi:check` (if the API changes) and `pnpm coverage:diff` pass, output recorded below.
- [x] Independent review recorded below.
- [x] `docs/payouts/` updated with the rule (balance is checked at reservation; prepared lines hold money from approval or creation).

## Out of scope

- Manual adjustments (question 3).
- The TTW-111 gap: a campaign paused by a suspension with a balance and no payout line whose end date passes is not picked up by runs.
- Any new screen.

## Implementation notes (2026-12-18)

- `CampaignLedgerService`: `lockCampaigns`, `getHeldByQueuedLines`, `getBalanceNow`, `toKobo`, `subtractMoney`, `insufficientBalance`. No migration, no API or DTO change.
- `approvePayoutRun`: under the account then campaign locks, refuses the whole run (`PAYOUT_BALANCE_HELD`, run stays `DRAFT`) if balance minus money held by other approved runs does not cover its lines.
- `executeSinglePayout`: claim, balance check and reservation in one transaction under the campaign lock; a refusal rolls back, then the line is set to `FAILED` (`PAYOUT_INSUFFICIENT_BALANCE`) so it stops holding money.
- `retryPayout` and `PayoutsService.initiatePayout`: campaign lock, then balance minus held must cover the amount, before any row is created.
- `previewPayoutRun`: `min(balance at cutoff, balance now) - held`; a campaign with nothing left (`<= 0`) is not listed. **Behaviour change:** before, a zero-balance campaign made a 0 NGN line when the minimum payout was 0.
- All comparisons in kobo.
- Deviation from the test plan: no automated test of lock order against a concurrent suspension (argued from the lock order and reviewed, not proved). Not done: a refused scheduled approval leaves a harmless `DRAFT` run (see review).
- Existing tests touched, with the owner's approval of 2026-12-18, assertions unchanged: stubs for the three new ledger methods in `payout-runs.eligibility.spec.ts` and `payout-runs.service.spec.ts`; `balance: 10_000` on two `makeCampaign(other)` fixtures in `admin-user-suspension.e2e-spec.ts` (their lines had no money behind them, which the old code did not notice).

## Independent review (2026-12-18, separate read-only agent, no tests run by it)

No double-spend path and no new deadlock cycle found. Findings and what was done:

1. Retry skipped the held-money check: **fixed**, with a test.
2. Float arithmetic on money: **fixed** (kobo), with e2e and unit tests.
3. A scheduled `AUTO_EXECUTE` run whose approval is refused leaves a `DRAFT` run: **accepted**. It holds nothing, the preview already excludes held money so this needs a race, and it is the cost of choosing option Y. Not verified whether the schedule slot is deduplicated.
4. A `QUEUED` line can hold money if the executor dies before claiming, or between the rollback and the `FAILED` write: **not fixed, to track**. The first cause predates this ticket; holding money makes it matter more. Follow-up: release or fail stale `QUEUED` lines.
5. Approval reads its lines before the transaction (a line cancelled in between is still counted; stricter, harmless): accepted.
6. Test gaps: no lock-order test (above); the concurrency tests prove the outcome, not that the lock was contended; the guard unit spec is mock-based (the e2e covers the SQL).

- Not verified by the reviewer: lock behaviour on a real database (covered by the e2e), a recipient different from the campaign organiser.

## Verification evidence

2026-12-18, throwaway database `tamiym_workshop_test_ttw344` (dropped afterwards), worktree on local `main` at `8008128`.

- Tests written first: the 15 initial tests of `payout-runs-balance.e2e-spec.ts` were run before the code: 9 failed for the right reason (second run approved and paid, both concurrent lines sent, retry and direct payout over balance accepted, preview offering held money); 6 passed (guards for behaviour that was already right). Now 17 tests, all pass.
- `pnpm lint`: 0 errors (14 existing warnings in files not touched). `pnpm typecheck`: pass.
- `pnpm test`: api 3725, app 885, admin 201, web 108 pass. `pnpm --filter api test:coverage` and `coverage:ratchet` pass.
- `pnpm openapi:check`: pass (no API change). `pnpm coverage:diff`: 85.39% (floor 80%), against `origin/main`, which is older than local `main`.
- API integration suite, full run on one throwaway database: 1547 of 1554 passed; 4 suites failed. After the last fixes, `payout-runs-balance` and `admin-user-suspension` pass (54/54), `admin-catalog-pricing-permissions` passes alone (264/264), `auth-session-renewal` passed in a re-run. `auth-link-retention` (Redis mail jobs, 2 tests) fails alone and also fails on `main` without this change, with the same database: not caused by this ticket. The earlier failures of the catalogue permission suite (404 on existing routes) are the load flakiness already recorded in TTW-111.
- Not verified: the journey in a browser (no UI change), real Paystack, a real suspension racing a transfer.
