# TTW-327 — Stop double and unchecked payouts

**Epic:** Payouts
**Status:** Not started (owner answers recorded 2026-12-11; design review done 2026-12-11, PASS with changes applied)
**Risk:** Critical (money moves, ledger)
**Blocked by:** Paystack repeated-reference behaviour still to confirm (plan step 2): the test account cannot create transfers
**Blocks:** Any production use of payouts

## Background

TTW-322 only decides **who** may call the money routes. While designing it, weaknesses in **what those routes do** were found. They were checked again for this ticket by reading the code. **None has been reproduced yet**: no test was written or run. The failing tests below are the first implementation step.

Paths are under `apps/api/src/`; line numbers as of 2026-12-07.

### The six follow-ups of TTW-322, checked

| #   | Finding                                                           | Verdict                                | Evidence                                                                                                      |
| --- | ----------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| F1  | Executing one run twice at once can leave a sent payout `FAILED`  | Confirmed, and likelier than described | `payouts/payout-runs.service.ts:537-579`                                                                      |
| F2  | Two approvers can debit one manual adjustment twice               | Confirmed, with a provider condition   | `payouts/payouts.service.ts:775-826`; no unique index for `MANUAL_ADJUSTMENT` in `prisma/migrations`          |
| F3  | Direct payout: no balance check, no second person, no request key | Confirmed                              | `payouts/payouts.service.ts:245-355`; `admin/dto/initiate-payout.dto.ts`                                      |
| F4  | Adjustment approval: no eligibility check, pays the live account  | Confirmed                              | `payouts/payouts.service.ts:688-797`                                                                          |
| F5  | Bank account status change: no audit, any transition              | Confirmed                              | `fundraising/payout-profiles.service.ts:221-245`; `admin/admin-payout-profiles.controller.ts` passes no actor |
| F6  | Acknowledging a finding ignores its status                        | Confirmed                              | `admin/admin-reconciliation.controller.ts:304-328`                                                            |

**F1 detail.** The run status is read, then written without a condition (`:546-563`). Each execution then loops over its **own, now stale** list of `QUEUED` payouts. When execution B reaches a payout that A already claimed or sent, `executeSinglePayout` throws "Payout not queued", and B's `catch` writes `FAILED` over `PROCESSING`, `INITIATED` or `SUCCEEDED` (`:566-577`). No unlucky ledger collision is needed. A payout then shows `FAILED` with its reservation still held; the `transfer.success` webhook is ignored as stale (`payout-transfer-transitions.ts`, `allowedFromStatuses`); "Retry" releases the reservation and, because `providerRef` is set, uses a **new** transfer reference (`:752-791`): a second real transfer.

**F2 detail.** Both approvers pass the status read, both call Paystack with the same reference `manual-<id>`, both write a `MANUAL_ADJUSTMENT` debit. The double debit happens if Paystack answers success to the second call. Its behaviour on a repeated reference was not verified. If it refuses, only the ledger is saved by luck, not by our code.

**F3 detail.** The comment at `payouts.service.ts:345-347` says the reservation prevents double spending. It does not: nothing reads the balance before reserving. Payout row and reservation are also two separate writes.

**F4 detail.** The request stores bank code, name and mask but no profile id, destination version or recipient code. Approval takes the campaign's **current** profile, so a changed account receives the money while the payout row still shows the old one. A `SUSPENDED` account can be paid. The approver types a payout id and sees neither amount nor destination (`apps/admin/app/admin/payouts/manual/page.tsx`).

### Found while confirming (not in the TTW-322 list)

Included here because they break the same invariants in the same functions. The design review may move one out, with its own ticket.

| #   | Finding                                                                                                                                                                                                                                                                                       | Evidence                                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| N1  | **No concurrency needed:** two runs created for the same balance can both be executed. Creating a run reserves nothing, does not look at open payouts, and execution never reads the balance. Same for a run plus a direct payout, or a refund between creation and execution.                | `payout-runs.service.ts:134-225`, `:227`, `:675-684`           |
| N2  | A network error, timeout or unreadable answer from Paystack is treated as a refusal: reservation released, payout `FAILED`, although the transfer may exist. The balance can then be paid again under a new reference, and the success webhook cannot match (`providerRef` was never stored). | `payout-runs.service.ts:707-724`; `payouts.service.ts:397-416` |
| N3  | Approving a run is not conditional and re-queues **every** payout of the run, including sent ones, if a second approval is still running when execution starts.                                                                                                                               | `payout-runs.service.ts:466-518`                               |
| N4  | A run or retry that stops midway has no way forward: execute requires `APPROVED`; a retry whose pre-checks fail leaves a `QUEUED` row nothing can run. The queued job's own retries fail for the same reason.                                                                                 | `payout-runs.service.ts:546-550`, `:805-811`                   |

## Proposal

One rule: **a payout changes status only by a conditional update, and money is reserved, under a campaign lock and after a balance check, in the same transaction as that claim. Paystack is called after the commit.**

> **Slice order after the design review (2026-12-11).** The slices below keep their first numbering; the order to implement is **S0, then 1, 3, 5** (see "Design review"). Slice 2 is folded into S0 and slice 4 is replaced by S0's removal of the direct payout (P1).

### S0 — Foundations (new, from the design review)

- Remove the direct payout (P1): route in `admin-payouts.controller.ts`, `InitiatePayoutDto`, `PayoutsService.initiatePayout` and its spec, the admin card and `initiateAdminCampaignPayout`, its entry in `admin-route-permissions.ts`, OpenAPI artefacts, docs. Test: the route answers 404. TTW-322 must drop its permission code for this route. TTW-133 and TTW-225 overlap: mark them superseded if they still exist.
- Typed Paystack transfer result: `accepted` / `refused` / `unknown`, built from the HTTP status and body. `refused` is an allow-list only (400 or 422 with `status: false`, plus rejections before the call such as an amount under 1 NGN). Everything else is `unknown`. Never infer "reference already used" from a message text. Add an explicit `AbortSignal.timeout` to the transfer call.
- One helper `withCampaignBalanceLock(tx, campaignId, fn)`: `SELECT … FOR NO KEY UPDATE` on the campaign, then the balance computed **inside the same transaction, after the lock**, with `Prisma.Decimal` (or in SQL). `now` is taken after the lock or in SQL. Every negative ledger entry (reservation, adjustment) is counted whatever its `availableAt`; positive entries only when `availableAt <= now`. `getEligibleBalance` takes a `tx`. A test fails if a writer of negative ledger entries does not use the helper.
- Resolution of an `unknown` payout (P4): `GET /transfer/verify/:reference` on Paystack. Not found means never created: release and `FAILED`. Found: apply its state as a webhook would. **Confirmed by the owner on 2026-12-11:** this is an admin action in the ticket (a button on the payout, guarded by `payouts.approve`), not only a runbook. An alert alone left money blocked with no way out. Not found: only after the explicit not-found answer of `verify` **and** a minimum wait since the claim (proposed 1 hour; Paystack's `verify` errors the same way right after the call); any other error leaves the payout `PROCESSING`. The action is audited (admin, payout, answer). Add a test: not found releases once; found applies the webhook transition; Paystack down changes nothing.

### Slice 1 — Run execution (F1, N2, N3, N4)

- `approvePayoutRun`: lock the run's payouts, then the run, in one transaction; `updateMany` on the run `where status in (DRAFT, PENDING_APPROVAL)`; zero rows → 409. Queue only payouts `where status = DRAFT`.
- Run status writes in `executePayoutRun` are conditional too: `EXECUTING` by `updateMany`; the end of the run through `markRunCompletedIfAllTerminal` (row lock), so a webhook's `COMPLETED` is never overwritten.
- `executeSinglePayout` owns every transition of its payout:
  1. transaction (one payout only, so no cycle between payouts): `QUEUED → PROCESSING` (zero rows → skip, not an error), re-read organiser and profile **inside** it, `withCampaignBalanceLock`, `PAYOUT_RESERVED`, store in `providerRef` the value `toPaystackTransferReference(key)` (not the raw key, and never overwritten by the provider's answer; log any difference);
  2. Paystack call outside any transaction;
  3. `PROCESSING → INITIATED`, conditional (a webhook may already have moved it further).
- `executePayoutRun` never writes a payout status. It accepts `APPROVED` or `EXECUTING`, so a stopped run can be resumed; the per-payout claim makes repeats harmless.
- Provider outcome is one of three: **accepted**, **refused** (explicit refusal: release and `FAILED`, one transaction), **unknown** (timeout, network, 5xx, unreadable): stay `PROCESSING`, keep the reservation. A webhook settles it, because the reference was stored before the call. See P4.
- `FAILED` then always means "not sent", so a retry always takes a new reference. A refusal that means "this reference already exists" counts as **unknown**.
- A pre-check that fails (eligibility, snapshot, balance) moves `QUEUED → FAILED` conditionally, so it stays retryable.

### Slice 2 — Balance (N1) — folded into S0 and slice 1

- Before any reservation the balance must cover the amount (`PAYOUT_INSUFFICIENT_BALANCE` otherwise), through the S0 helper.
- Applies to run execution, retry and manual adjustment approval (P2).
- A refund requested **after** a payout was sent can still make a balance negative. That is not changed here (client decision, see TTW-225).
- A refund **in flight** at claim time is held back from the balance check (T16): the claim's balance check subtracts refunds whose status is `INITIATED`, `PROCESSING` or `NEEDS_ATTENTION` and that have no `REFUND_APPLIED` entry yet, read under the same campaign lock. This is a read inside the existing check, no new column and no new ledger entry type. If the owner prefers to leave it out, T16 is dropped and the limit stays documented.

### Slice 3 — Manual adjustment (F2, F4)

- Request: run the eligibility check and snapshot profile id, destination version and recipient code (columns already exist; recipient resolved outside any transaction).
- Approval: one transaction claims `PENDING_APPROVAL → PROCESSING`, rechecks eligibility and destination version (P3), checks the balance and writes the debit. Then Paystack, then the same three outcomes as slice 1.
- Database: partial unique index, one `MANUAL_ADJUSTMENT` per `payoutId`. The migration refuses to run if duplicates exist, as TTW-011 did.
- **Behaviour change:** a refused transfer releases the debit and ends `FAILED` (today it stays `PENDING_APPROVAL`). A new request is needed. The release happens only if the conditional `PROCESSING → FAILED` update changed one row, in the same transaction, so a concurrent webhook cannot release twice.
- **Refusals before the claim** (changed destination, suspended account, ineligible): the payout becomes `CANCELLED` with the reason, so no dead `PENDING_APPROVAL` row stays. Insufficient balance: 409, the request stays `PENDING_APPROVAL`.

### Slice 4 — Direct payout (F3) — replaced

Decided on 2026-12-11 (P1): the direct payout is removed. See S0. No request key, no two-person rule to build.

### Slice 5 — Audit and statuses (F5, F6)

- Bank account status: allowed transitions only (P5), conditional on the status read, audit event with the admin, old and new status, no account number.
- Acknowledge: only `OPEN → ACKNOWLEDGED`. Repeating it returns the finding unchanged (first author and date kept). `RESOLVED` / `WONT_FIX` → 409. Unknown id → 404.

### Rejected alternatives

- **Application lock or disabled button:** does not protect against two processes, a queued job or a direct API call.
- **Only the existing unique reservation index:** stops a second reservation, not the status overwrite (F1) nor two different payouts for one balance (N1).
- **One open payout per campaign (unique index):** an abandoned draft run would block the campaign for good; there is no "cancel run" action.
- **Holding the transaction during the Paystack call:** forbidden by `.cursor/rules/financial-integrity.mdc`.

## Invariants

- I1. At most one transfer per payout row; at most one live (sent or possibly sent) transfer per obligation.
- I2. A payout that was sent, or may have been sent, is never `FAILED` or `CANCELLED` unless the provider's answer is classified `refused`, or Paystack confirms the transfer does not exist.
- I3. No reservation or debit leaves a campaign's eligible balance below zero at the moment it is written.
- I4. At most one entry of each of `PAYOUT_RESERVED`, `MANUAL_ADJUSTMENT`, `PAYOUT_SUCCEEDED`, `PAYOUT_FAILED` per payout. Ledger rows are never edited or deleted.
- I5. Ledger net per payout: `-amount` while in progress or succeeded, `0` when failed or reversed (what `checkPayouts` in `reconciliation-runs.service.ts` already expects).
- I6. Money goes only to the destination shown on the payout row when it was approved. A suspension or edit committed after the claim cannot be covered; the claim transaction is the last check.
- I7. A refused request has no effect: no row, ledger entry, job or provider call.
- I8. No database transaction is open during a Paystack call.
- I9. Every money or bank-status change is traced to an admin, a webhook or "system".

## Threat and concurrency analysis

Isolation is PostgreSQL Read Committed (Prisma default).

| Interleaving                                                     | Today                                   | Guard after this ticket                                                                                                            |
| ---------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| execute ‖ execute (double click, two admins, admin ‖ queued job) | Sent payout overwritten `FAILED` (F1)   | Conditional claim per payout; loser skips                                                                                          |
| approve ‖ approve ‖ execute                                      | Sent payouts re-queued (N3)             | Conditional run claim; queue `DRAFT` only                                                                                          |
| run A then run B, same campaign (sequential)                     | Paid twice (N1)                         | Balance check under lock                                                                                                           |
| direct ‖ run ‖ adjustment, same campaign                         | Balance overspent                       | Same lock for all three: second one reads the first reservation                                                                    |
| approve adjustment ‖ approve adjustment                          | Two debits (F2)                         | Conditional claim; unique index behind it                                                                                          |
| bank account edit or suspension ‖ approval                       | Money redirected (F4)                   | Destination version and status rechecked in the claim transaction. An edit after the commit does not change the snapshot recipient |
| webhook before our "initiated" write                             | Ignored: no `providerRef` yet           | Reference stored at claim; final write conditional on `PROCESSING`                                                                 |
| retry ‖ retry                                                    | Safe today (row lock)                   | Unchanged; keep covered                                                                                                            |
| retry ‖ late webhook of the old row                              | Old row `CANCELLED`, webhook skipped    | Safe once I2 holds: only provably unsent rows are `FAILED`                                                                         |
| process dies after claim, before the answer                      | Row stuck, or released by a later retry | Stays `PROCESSING` with money held; alert; settled by webhook                                                                      |
| Paystack timeout                                                 | Released and `FAILED` (N2)              | "unknown" outcome                                                                                                                  |

Lock order: payout row, then campaign row, then run row. `FOR NO KEY UPDATE` does not block inserts that only reference the campaign. The reviewer must check this order against the webhook and refund transactions for deadlocks.

Threats: one admin acting twice or through two accounts (two-person rules compare accounts, not people: see TTW-322); an organiser changing bank details between request and approval (I6); a replayed request (I1). Logs and audit carry ids, codes and amounts only.

## Implementation plan

Each slice is a separate, reviewable diff, in order. Failing tests first.

1. Record the owner answers; design review (financial/database/concurrency charter; a second security/provider reviewer is justified for N2 and Paystack reference behaviour).
2. Check Paystack's official documentation on repeated transfer references and error shapes; record it here. Slice 1 depends on it. **Done in part on 2026-12-11**, from search results over paystack.com pages (How Transfers Work, Single Transfers, Transfer Errors); the pages themselves were not read in full and nothing was tried in test mode:
   **Test-mode run, 2026-12-11 (owner-provided test key, direct calls to `api.paystack.co`, nothing written to the repo):**
   - `GET /transfer/verify/<unknown reference>` answers **HTTP 404**, body `status:false`, `message:"Transfer not found"`, `type:"validation_error"`, `code:"not_found"`. Confirmed: this is an explicit, distinguishable not-found answer (to be combined with the minimum wait, as designed).
   - Duplicate reference on `POST /transfer`: **not tested**. The test account holds only an `XOF` balance of 0; creating an NGN recipient answers 403 "Sorry, We can't make the transfer to this recipient at the moment", and `POST /transfer` answers 400 "You cannot initiate third party payouts at this time" (twice, same reference). So no transfer was ever created and no duplicate could be observed. To finish: an account with transfers enabled and an NGN balance, or a Paystack support answer. Until then slice 1 must treat any non-explicit refusal as `unknown`, never as a failure.

   - A reference already used on a transfer is **refused** by Paystack ("Reference already exists on a transfer"); it does not create a second transfer. So F2's double debit does not come from Paystack accepting twice: it comes from our own ledger writes after a retry that finds the first answer in a different state. The design holds; the ledger index stays the real protection.
   - Paystack's advice for an inconclusive result is to **retry with the same reference**, after getting a conclusive status. Our rule "stay `PROCESSING`, resolve by verify, never new reference while unknown" agrees; a new reference is used only after a conclusive `FAILED` / not sent.
   - Verifying a transfer that was not created yet returns an error, and the same error appears for a reference that never existed or for another integration's key. So "not found" is **not proof that nothing was sent** right after the call. Rule added to S0: a not-found answer releases the payout only after a minimum wait (proposed: the 1 hour alert delay) and with the same live key; before that, the payout stays `PROCESSING`.
   - Reference format: lowercase letters, digits, `_`, `-`; 16 to 50 characters in the pages read (a newer version may allow 100). `toPaystackTransferReference` already fits.
   - Still to confirm in test mode: the exact error shape of a duplicate reference (to classify it as `unknown`, never `refused`) and the answer of `verify` for an unknown reference.

3. S0, then slice 1, 3, 5 (slice 2 is inside S0 and 1; slice 4 is S0's removal).
4. Each slice: update `docs/payouts/ttw-042-interim-policy.md` (state machine, outcomes, new codes), Swagger and `pnpm openapi:generate`.
5. Migrations by Prisma CLI only (`--create-only` for the partial index).

Shared files with TTW-322 (controllers, policy doc): do not implement both at the same time.

## Test and observability plan

New `apps/api/test/payout-money-safety.e2e-spec.ts`: production `AppModule`, real Postgres. Only Paystack is simulated, by replacing `globalThis.fetch` (as `banks.e2e-spec.ts` does); the fake records every transfer and can hold, refuse or drop an answer.

To force the races deterministically, without sleeps: (a) the test holds `SELECT … FOR UPDATE` on the run or payout row so that both callers finish their read before either writes; (b) the fake holds transfer answers until the expected calls have arrived or the other caller has returned.

Each test must be seen **failing for the stated reason** on today's code:

| Test | Setup                                                                                                                                        | Expected after the fix (fails today)                                                                                                                                                   |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1   | Two concurrent executes, one-payout run, answer held                                                                                         | While held, status is never `FAILED`; one transfer; one reservation; ends `INITIATED`                                                                                                  |
| T2   | Same, run of three payouts                                                                                                                   | No sent payout is `FAILED`; three transfers                                                                                                                                            |
| T3   | Two runs for one balance, both approved and executed in turn                                                                                 | One transfer; balance never below zero                                                                                                                                                 |
| T4   | Direct payout route (P1)                                                                                                                     | Route answers 404; no `initiatePayout` left; permission map has no entry for it                                                                                                        |
| T5   | _Dropped: direct payout removed (P1)_                                                                                                        | n/a                                                                                                                                                                                    |
| T6   | _Dropped: direct payout removed (P1)_                                                                                                        | n/a                                                                                                                                                                                    |
| T7   | Two admins approve one adjustment concurrently                                                                                               | One `MANUAL_ADJUSTMENT`, one transfer, loser 409                                                                                                                                       |
| T8   | Account changed, then suspended, between request and approval                                                                                | Refused, no transfer, no ledger entry                                                                                                                                                  |
| T9   | Timeout on the transfer, then `transfer.success` webhook                                                                                     | `PROCESSING` with money held, then `SUCCEEDED`; no retry possible in between                                                                                                           |
| T10  | Explicit refusal                                                                                                                             | `FAILED`, released once, retry sends once                                                                                                                                              |
| T11  | Second approval held while the run executes                                                                                                  | Sent payouts are not re-queued                                                                                                                                                         |
| T12  | Run left `EXECUTING` with one `QUEUED` payout                                                                                                | Execute resumes it, sends only that one                                                                                                                                                |
| T13  | Webhook arrives before the transfer answer returns                                                                                           | Applied; final status not overwritten                                                                                                                                                  |
| T14  | Rejected → verified directly; suspend                                                                                                        | Refused per P5; one audit event with actor                                                                                                                                             |
| T15  | Acknowledge a `RESOLVED` finding; acknowledge twice                                                                                          | 409; first author kept                                                                                                                                                                 |
| T16  | Refund `INITIATED`/`PROCESSING`/`NEEDS_ATTENTION` on a campaign (no `REFUND_APPLIED` yet), then a payout claim for the whole settled balance | Claim refused (or capped) because the in-flight refund amount is held back; once the refund is `FAILED` the held amount is free again; once `SUCCEEDED` it is deducted once, not twice |

Tests added by the design review: T3 concurrent (two runs executed at once); refund ‖ payout on one balance (the refund path updates the campaign row, so it must serialise with the lock); process crash after the claim (money stays held, no resend); `transfer.failed` webhook ‖ explicit refusal (one release only); `transfer.success` for a `FAILED` payout (alert and reconciliation finding); database-level uniqueness of `MANUAL_ADJUSTMENT`; migration with existing duplicates; re-execution of a run while a payout is `PROCESSING`; run completion not overwritten; transfer timeout (T9 needs a real `AbortSignal.timeout`).

Test notes: T10 (explicit refusal) probably passes on today's code, so it is a characterisation test, not proof of a defect. The "lock held by the test" technique is deterministic only if the test waits, before releasing, until both callers are blocked (`pg_locks` / `pg_stat_activity`, `wait_event_type = 'Lock'`), never a sleep.

- Also: sequential duplicates for T1 and T7; every test asserts I4 and I5 on the ledger.
- Unit: update `payout-runs.service.spec.ts` and `payouts.service.spec.ts` where they describe behaviour this ticket changes. Say which and why in the review; do not weaken assertions.
- Playwright: only if slice 4 changes the manual payout screen.
- Observability: counter for unknown outcomes and insufficient balance; alert on payouts `PROCESSING` longer than a set delay (proposed: 1 hour). No account numbers or secrets in logs.
- Gates: `pnpm verify`, `pnpm --filter api test:e2e`, `pnpm openapi:check`, `pnpm docs:validate`.

## Questions for the owner

Mots utilisés : un **solde** est l'argent qu'une campagne peut recevoir aujourd'hui ; un **lot** est un groupe de paiements préparés ensemble ; un **ajustement manuel** est un paiement exceptionnel demandé par un admin et approuvé par un autre.

**P1. « Paiement direct » : le supprimer, ou le garder avec des protections ?**
Un seul admin tape un montant et l'argent part, sans vérifier le solde. Un double clic ou une page renvoyée peut payer deux fois. Déjà décidé (TTW-322, Q2, 2026-12-07) : avant la mise en ligne, soit on le limite au solde disponible et on exige deux personnes, soit on le supprime. Reste à choisir lequel des deux.
_Recommandation :_ le supprimer. Les lots couvrent le cas normal, l'ajustement manuel (deux personnes) couvre les exceptions.

**P2. Un ajustement manuel peut-il dépasser le solde de la campagne ?**
Par exemple un geste commercial que la plateforme paie de sa poche.
_Recommandation :_ non. Si ce besoin existe, il faudra un écran et un suivi comptable à part.

**P3. Si l'organisateur change de compte bancaire après la demande d'ajustement, que fait-on ?**
_Recommandation :_ refuser l'approbation et refaire la demande, pour que la deuxième personne approuve bien le compte qui sera payé. Un compte suspendu n'est jamais payé.

**P4. Quand Paystack ne répond pas, on ne sait pas si l'argent est parti. Que faire ?**
_Recommandation :_ laisser le paiement « en cours », garder l'argent bloqué et attendre la confirmation de Paystack, avec une alerte au bout d'une heure. Inconvénient : l'organisateur peut attendre plus longtemps. L'autre choix (le déclarer échoué, comme aujourd'hui) risque de payer deux fois.

**P5. Un compte bancaire refusé peut-il redevenir « vérifié » d'un seul clic ?**
_Recommandation :_ non, il repasse d'abord « en attente de vérification ». Parcours autorisés : en attente → vérifié ou refusé ; vérifié → suspendu ou refusé ; suspendu → vérifié ou refusé ; refusé → en attente. Un compte remplacé ne change plus.

| Question | Answer                                                                                        | Date       |
| -------- | --------------------------------------------------------------------------------------------- | ---------- |
| P1       | Remove the direct payout (route, service method, admin card)                                  | 2026-12-11 |
| P2       | No: an adjustment cannot exceed the campaign balance                                          | 2026-12-11 |
| P3       | Refuse approval if the account changed; make a new request. A suspended account is never paid | 2026-12-11 |
| P4       | Unknown outcome stays in progress, money held, alert after 1 hour                             | 2026-12-11 |
| P5       | Transitions as listed; rejected goes back to pending verification first                       | 2026-12-11 |

## References

- `apps/api/src/payouts/payout-runs.service.ts`, `payouts.service.ts`, `campaign-ledger.service.ts`, `payout-transfer-transitions.ts`.
- `docs/payouts/ttw-042-interim-policy.md`, `.cursor/rules/financial-integrity.mdc`.
- `docs/tickets/ttw-322-permissions-payouts-reconciliation.md` (permissions; Q1 two-person rule for runs).

- `docs/tickets/ttw-330-never-send-a-refund-to-paystack-twice.md` (merged, refunds only): same rule "uncertain outcome is never a failure", with a `providerRequestedAt` column written before the call. Reuse that approach for N2 / P4; it does not touch payouts.

## Acceptance criteria

- [ ] T1 to T15 (those that apply after the owner answers) were seen failing, then pass against real Postgres.
- [ ] Invariants I1 to I9 hold, including under the concurrent cases.
- [ ] The approved answers to P1 to P5 are implemented.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] Migrations, OpenAPI, policy doc and observability updated.

## Out of scope

- Admin permissions (TTW-322) and the rule that a run's creator cannot approve it (decided 2026-12-07, belongs to TTW-322).
- New admin screens: list of pending adjustments (the approver still works blind from an id), cancel a run. (The "check this payout with Paystack" action is in scope, see S0.)
- Approving one reconciliation repair twice at once (`reconciliation-repair.service.ts`, `approveAndApply` updates without a condition). Today's commands only document or recompute, so no money moves twice.
- Marking an admin-verified bank account `LIVE_MATCH` although no live check ran (`payout-profiles.service.ts`, `adminSetStatus`).
- Amount limits of the payout DTOs (they accept more than `Decimal(10,2)` can store, and more than two decimals).

## Design review

**Reviewer:** independent subagent, financial / database / concurrency charter, read-only. **Date:** 2026-12-11. **Verdict: PASS with required changes**, now applied to this ticket (S0, slice 1, 3, invariants, tests). A second reviewer (security / provider) is still advised for the Paystack classification once its documentation is checked (plan step 2). The reviewer ran no test and no database: findings come from reading the code, and I did not re-read every line number they cite.

Findings and what changed:

1. **Blocking, balance check.** `getEligibleBalance` has no `tx` parameter and runs outside the lock; `createPayoutReserved` stamps `availableAt` with the application clock, so a reservation committed just after another caller took its `now` is invisible to it; the balance is a floating `Number`. → S0 helper `withCampaignBalanceLock`, lock first then compute, decimals, negative entries counted whatever their date.
2. **Blocking, unknown outcome.** A crash between claim and call, or a request that never arrived, leaves `PROCESSING` forever: no webhook will come, `checkPayouts` sees it as healthy, and the transfer call has no timeout. → `AbortSignal.timeout`, and a resolution by `GET /transfer/verify/:reference` (S0). The earlier "money blocked but no action, out of scope" was contradictory with the ticket blocking production use.
3. **Blocking, classification.** `initiateTransfer` throws the same error for every non-2xx and lets network or parse errors through raw, so accepted / refused / unknown cannot be told apart. → typed result with an allow-list for `refused` (S0).
4. `providerRef` at claim must be the cleaned reference `toPaystackTransferReference(key)` and must not be overwritten. No clash with the unique index (every retry has a new key). → slice 1.
5. Run status writes in `executePayoutRun` are unconditional and can overwrite a `COMPLETED` set by a webhook. → slice 1.
6. F1 was slightly overstated: a second execution that starts after the first wrote `EXECUTING` is rejected. The race window is between the read and the write, plus N3. The finding stays real; T1 holds that window with the lock technique.
7. Lock order: `approvePayoutRun` writes run then payouts, the webhook the reverse. Low risk today (draft payouts have no `providerRef`) but now fixed in slice 1; one payout per claim transaction. Not checked: any path taking campaign then payout (cascade deletes, moderation).
8. Destination and eligibility were read outside the transaction. → read again inside the claim (slice 1, I6 reworded).
9. Manual adjustment: refusal outcomes were undefined. → `CANCELLED` with reason for destination, suspension or ineligibility; 409 and still pending for insufficient balance; release only if the conditional update changed one row (slice 3). Ledger coherence with `checkPayouts` and the webhooks was verified by the reviewer.
10. Direct payout removal: the ticket still described keeping it. → S0, T4 to T6 rewritten. The route is also referenced in the admin page and client function, route permissions (shared with TTW-322), generated OpenAPI, and `docs/audit-findings.md`. TTW-133 and TTW-225 overlap.
11. Test plan gaps: added above.
12. Slicing: slice 2 duplicated slice 1's claim. → order S0, 1, 3, 5.
13. Noted, not fixed here: campaign deletion cascades to payouts and ledger entries (`schema.prisma`), against ledger immutability; `checkPayouts` uses floating numbers.

**Not verified by the review:** Paystack's behaviour on a repeated reference and the `transfer/verify` endpoint; absence of other ledger writers outside the modules searched; the route-permission consistency test of TTW-322.

## Implementation reviews

_Pending._

## Verification evidence

_Pending. Design only: findings come from reading the code; no test was run._

## Completion summary

_Pending._
