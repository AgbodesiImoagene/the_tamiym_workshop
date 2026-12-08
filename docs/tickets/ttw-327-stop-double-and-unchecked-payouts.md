# TTW-327 — Stop double and unchecked payouts

**Epic:** Payouts
**Status:** Not started (design written; owner answers and design review pending)
**Risk:** Critical (money moves, ledger)
**Blocked by:** Owner answers below for slices 2 to 4 (slice 1 needs only P4); design review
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

### Slice 1 — Run execution (F1, N2, N3, N4)

- `approvePayoutRun`: `updateMany` on the run `where status in (DRAFT, PENDING_APPROVAL)`; zero rows → 409. Queue only payouts `where status = DRAFT`.
- `executeSinglePayout` owns every transition of its payout:
  1. transaction: `QUEUED → PROCESSING` (zero rows → skip, not an error), lock, balance check, `PAYOUT_RESERVED`, store the transfer reference in `providerRef`;
  2. Paystack call outside any transaction;
  3. `PROCESSING → INITIATED`, conditional (a webhook may already have moved it further).
- `executePayoutRun` never writes a payout status. It accepts `APPROVED` or `EXECUTING`, so a stopped run can be resumed; the per-payout claim makes repeats harmless.
- Provider outcome is one of three: **accepted**, **refused** (explicit refusal: release and `FAILED`, one transaction), **unknown** (timeout, network, 5xx, unreadable): stay `PROCESSING`, keep the reservation. A webhook settles it, because the reference was stored before the call. See P4.
- `FAILED` then always means "not sent", so a retry always takes a new reference. A refusal that means "this reference already exists" counts as **unknown**.
- A pre-check that fails (eligibility, snapshot, balance) moves `QUEUED → FAILED` conditionally, so it stays retryable.

### Slice 2 — Balance (N1, F3)

- Before any reservation: `SELECT … FOR NO KEY UPDATE` on the campaign row, then eligible balance (`sum(amount) where availableAt <= now`) must be at least the amount, computed with decimals. Otherwise `PAYOUT_INSUFFICIENT_BALANCE`.
- Applies to run execution, retry, manual adjustment approval (P2) and direct payout if it survives (P1).
- A later refund can still make a balance negative after a payout. That is not changed here.

### Slice 3 — Manual adjustment (F2, F4)

- Request: run the eligibility check and snapshot profile id, destination version and recipient code (columns already exist; recipient resolved outside any transaction).
- Approval: one transaction claims `PENDING_APPROVAL → PROCESSING`, rechecks eligibility and destination version (P3), checks the balance and writes the debit. Then Paystack, then the same three outcomes as slice 1.
- Database: partial unique index, one `MANUAL_ADJUSTMENT` per `payoutId`. The migration refuses to run if duplicates exist, as TTW-011 did.
- **Behaviour change:** a refused transfer releases the debit and ends `FAILED` (today it stays `PENDING_APPROVAL`). A new request is needed.

### Slice 4 — Direct payout (F3)

Depends on P1. If removed: delete the route, the service method and the admin card; regenerate OpenAPI. If kept: slice 2 balance check; a required client request key stored in a new unique column (same key and same body → same payout, different body → 409); payout row and reservation in one transaction; two-person approval (TTW-322 Q2, 2026-12-07: balance cap and two people, or removal; which one is P1).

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
- I2. A payout that was sent, or may have been sent, is never `FAILED` or `CANCELLED` unless Paystack says so.
- I3. No reservation or debit leaves a campaign's eligible balance below zero at the moment it is written.
- I4. At most one entry of each of `PAYOUT_RESERVED`, `MANUAL_ADJUSTMENT`, `PAYOUT_SUCCEEDED`, `PAYOUT_FAILED` per payout. Ledger rows are never edited or deleted.
- I5. Ledger net per payout: `-amount` while in progress or succeeded, `0` when failed or reversed (what `checkPayouts` in `reconciliation-runs.service.ts` already expects).
- I6. Money goes only to the destination shown on the payout row when it was approved.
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
2. Check Paystack's official documentation on repeated transfer references and error shapes; record it here. Slice 1 depends on it.
3. Slice 1, then 2, 3, 4, 5.
4. Each slice: update `docs/payouts/ttw-042-interim-policy.md` (state machine, outcomes, new codes), Swagger and `pnpm openapi:generate`.
5. Migrations by Prisma CLI only (`--create-only` for the partial index).

Shared files with TTW-322 (controllers, policy doc): do not implement both at the same time.

## Test and observability plan

New `apps/api/test/payout-money-safety.e2e-spec.ts`: production `AppModule`, real Postgres. Only Paystack is simulated, by replacing `globalThis.fetch` (as `banks.e2e-spec.ts` does); the fake records every transfer and can hold, refuse or drop an answer.

To force the races deterministically, without sleeps: (a) the test holds `SELECT … FOR UPDATE` on the run or payout row so that both callers finish their read before either writes; (b) the fake holds transfer answers until the expected calls have arrived or the other caller has returned.

Each test must be seen **failing for the stated reason** on today's code:

| Test | Setup                                                          | Expected after the fix (fails today)                                                  |
| ---- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| T1   | Two concurrent executes, one-payout run, answer held           | While held, status is never `FAILED`; one transfer; one reservation; ends `INITIATED` |
| T2   | Same, run of three payouts                                     | No sent payout is `FAILED`; three transfers                                           |
| T3   | Two runs for one balance, both approved and executed in turn   | One transfer; balance never below zero                                                |
| T4   | Run execute ‖ direct payout (if kept) on the whole balance     | One transfer                                                                          |
| T5   | Direct payout above the balance                                | 400, no row, no transfer                                                              |
| T6   | Same direct request twice, sequential and concurrent (if kept) | One payout, one transfer                                                              |
| T7   | Two admins approve one adjustment concurrently                 | One `MANUAL_ADJUSTMENT`, one transfer, loser 409                                      |
| T8   | Account changed, then suspended, between request and approval  | Refused, no transfer, no ledger entry                                                 |
| T9   | Timeout on the transfer, then `transfer.success` webhook       | `PROCESSING` with money held, then `SUCCEEDED`; no retry possible in between          |
| T10  | Explicit refusal                                               | `FAILED`, released once, retry sends once                                             |
| T11  | Second approval held while the run executes                    | Sent payouts are not re-queued                                                        |
| T12  | Run left `EXECUTING` with one `QUEUED` payout                  | Execute resumes it, sends only that one                                               |
| T13  | Webhook arrives before the transfer answer returns             | Applied; final status not overwritten                                                 |
| T14  | Rejected → verified directly; suspend                          | Refused per P5; one audit event with actor                                            |
| T15  | Acknowledge a `RESOLVED` finding; acknowledge twice            | 409; first author kept                                                                |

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

| Question | Answer | Date |
| -------- | ------ | ---- |
| P1       |        |      |
| P2       |        |      |
| P3       |        |      |
| P4       |        |      |
| P5       |        |      |

## References

- `apps/api/src/payouts/payout-runs.service.ts`, `payouts.service.ts`, `campaign-ledger.service.ts`, `payout-transfer-transitions.ts`.
- `docs/payouts/ttw-042-interim-policy.md`, `.cursor/rules/financial-integrity.mdc`.
- `docs/tickets/ttw-322-permissions-payouts-reconciliation.md` (permissions; Q1 two-person rule for runs).

## Acceptance criteria

- [ ] T1 to T15 (those that apply after the owner answers) were seen failing, then pass against real Postgres.
- [ ] Invariants I1 to I9 hold, including under the concurrent cases.
- [ ] The approved answers to P1 to P5 are implemented.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] Migrations, OpenAPI, policy doc and observability updated.

## Out of scope

- Admin permissions (TTW-322) and the rule that a run's creator cannot approve it (decided 2026-12-07, belongs to TTW-322).
- New admin screens: list of pending adjustments (the approver still works blind from an id), "check this payout with Paystack", cancel a run.
- Approving one reconciliation repair twice at once (`reconciliation-repair.service.ts`, `approveAndApply` updates without a condition). Today's commands only document or recompute, so no money moves twice.
- Marking an admin-verified bank account `LIVE_MATCH` although no live check ran (`payout-profiles.service.ts`, `adminSetStatus`).
- Amount limits of the payout DTOs (they accept more than `Decimal(10,2)` can store, and more than two decimals).

## Design review

_Pending._

## Implementation reviews

_Pending._

## Verification evidence

_Pending. Design only: findings come from reading the code; no test was run._

## Completion summary

_Pending._
