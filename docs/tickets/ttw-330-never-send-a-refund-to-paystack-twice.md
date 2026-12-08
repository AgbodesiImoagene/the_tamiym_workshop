# TTW-330 — Never send the same refund to Paystack twice

**Epic:** Admin console  
**Status:** Not started  
**Risk:** Critical (money)  
**Blocked by:** None  
**Blocks:** Real-money refunds from the admin screen (to do before launch)

## Background

Found by the two independent reviews of TTW-329. All three are server behaviour older than TTW-329, which made them reachable by making the refund button work. TTW-329 changes no refund rule, so they are left here.

1. **Unreadable success answer.** `apps/api/src/orders/paystack-refund.client.ts` turns a 2xx whose body cannot be read into `{}`, then a 400. The refund row becomes `FAILED` although Paystack may have accepted it, and the screen lets the admin send a new one. Reproduced by the reviewer with `fetch` mocked: 400, then a second Paystack POST.
2. **Needs-attention, then retry.** If the answer to a refund is lost, a `refund.needs-attention` webhook arrives, and the admin clicks "Retry this refund", `RefundsService.initiateRefund` erases the provider id and POSTs again. Reasoned from code.
3. **Timeout, then retry.** A retry after a Paystack timeout POSTs again and relies on the `Idempotency-Key` header. Whether Paystack deduplicates refunds on it is **unverified** (no documentation found). Reasoned from code.

## Proposal

To design. First establish, from Paystack's documentation or support or in test mode, how a repeated refund request is treated. Candidate directions: treat an unreadable 2xx as uncertain (409, row kept in flight); ask Paystack for the refunds of the transaction before sending again; never re-send a refund Paystack already gave an id for without an explicit action.

## Invariants

- One intended refund moves money at most once at Paystack.
- An uncertain outcome is never recorded as a failure.

## Implementation plan

1. Confirm Paystack's behaviour and record it here.
2. Design review, then tests that reproduce the three cases, then the fix.

## Test and observability plan

- Integration: the three cases above with Paystack stubbed.
- Failure, retry, and concurrency: parallel retries of one key.
- Logs, metrics, traces, and alerts: count uncertain provider answers.

## References

- `apps/api/src/orders/refunds.service.ts` — re-drive of `INITIATED` and `NEEDS_ATTENTION`.
- `apps/api/src/orders/paystack-refund.client.ts` — classification of the provider answer.
- `docs/tickets/ttw-329-admin-refund-reason-code.md` — the reviews.

## Acceptance criteria

- [ ] The three cases are covered by tests and send at most one effective refund.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- The admin screen (TTW-329).

## Design review

Pending.

## Implementation reviews

Pending.

## Verification evidence

Pending.

## Completion summary

Pending.
