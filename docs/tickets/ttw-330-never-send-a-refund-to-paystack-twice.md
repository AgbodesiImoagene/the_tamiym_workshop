# TTW-330 — Never send the same refund to Paystack twice

**Epic:** Admin console  
**Status:** In review (implemented and reviewed; CI and real Paystack unverified)  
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

- [x] The three cases are covered by tests and send at most one effective refund. (`refund-single-send.e2e-spec.ts`)
- [x] Required quality gates pass with evidence recorded below. (local; CI not run)

## Out of scope

- The admin screen (TTW-329).

## Design review

**Status:** proposed 2026-12-08 by the implementing agent, **approved by the owner** the same day (whole plan, including the one test change below).

### What Paystack does with a repeated refund request

Not tested against Paystack. `paystack.com/docs` refused automated page reads (403); the statements below come from Paystack's public OpenAPI spec and from web search summaries of its pages.

- No `Idempotency-Key` or other idempotency field is described for `POST /refund` ([OpenAPI spec](https://github.com/PaystackOSS/openapi/blob/main/dist/paystack.yaml); the only mention is for transfers).
- Several partial refunds on one transaction are allowed until it is fully refunded ([Paystack blog](https://paystack.com/blog/product/improvements-to-the-process-of-issuing-multiple-refunds)). A full refund repeated is refused ([refund errors](https://paystack.com/docs/api/errors/refund/)); behaviour while a refund is still pending is undocumented.
- Listing refunds exists, but its transaction filter is described differently from one source to another.

Conclusion: **assume a repeated request moves money again.** The design must not depend on Paystack deduplicating.

### Proposed design: at most one POST per refund row

1. New column `Refund.providerRequestedAt` (migration; existing in-flight rows backfilled), written in the drive-claim transaction **before** the POST. A row that has it is never POSTed again. This also covers a crash during the call. A row reserved but never sent can still be sent.
2. Client classification: network error, timeout, 408, 5xx, unreadable 2xx, or 2xx without a refund id are **uncertain** (row stays in flight, 409). Only an explicit refusal (other 4xx, or `status: false`) is `FAILED`.
3. Retry with the same key: row with a Paystack id is returned as is (its id is never erased); sent row without an id answers 409 "already sent to Paystack, will not be sent again, check the Paystack dashboard".
4. A new refund (new key) on an order that holds an unconfirmed one (sent, in flight, no Paystack id) is refused. Without this, "Start a different refund", a second tab or a second admin can send the same partial refund again.
5. Webhook matching by transaction and amount: a single in-flight candidate wins over `FAILED` rows, so the confirmation of an unconfirmed refund is not dropped as ambiguous.

How an unconfirmed refund gets resolved: Paystack's webhook gives it its id. If Paystack never received it, the admin refunds the same amount from the Paystack dashboard and the webhook settles the row.

Accepted limit: if Paystack never received it and no refund is wanted, the order stays blocked for refunds in the console (no release action; follow-up).

Rejected: re-sending after asking Paystack for the transaction's refunds. A request still being processed may not be listed yet, and the list filter is unverified.

### Existing test that expects a second POST

`apps/api/test/refund-provider-ref-uniqueness.e2e-spec.ts`, "stays in NEEDS_ATTENTION when the same idempotency key retries into the same conflict": expects 2 provider calls and 2 audit entries. Under this design: 1 call, 1 audit entry, retry answers 409. Needs the owner's approval to change.

### Added after the implementation reviews (to confirm with the owner)

- Point 4 is wider: a new key is refused while any in-flight refund has no Paystack id, sent or not. A reservation that never left and is older than 45 s is retired as `FAILED`.
- Point 5 is narrower: only for events that carry an id no refund holds.
- A webhook that reports a refund marks it as sent. The id from the POST answer is kept even if a webhook moved the status during the call.

## Implementation reviews

Independent agent, 2026-12-08.

- Pass 1, FAIL: idless webhook given to the wrong refund; two keys could both send between reservation and claim; id lost when a webhook arrives during the call. All fixed with tests.
- Pass 2, FAIL: a reported reservation could be retired; an idless repeat of a failed refund's event could fail the unconfirmed one. Both fixed with tests.
- Pass 3, **PASS**: no blocking finding. Remaining points are in the runbook and in Follow-ups.

## Verification evidence

All on a throwaway PostgreSQL 17 cluster (the local server was stopped); Paystack stubbed.

- Before the fix: 5 new client tests failed; `refund-single-send` + `refund-provider-ref-uniqueness` 7 of 16 failed. Review tests failed before their fixes (4, then 2).
  Final run (2026-12-08):

- apps/api `jest`: 225 suites, 3525 tests pass.
- `tsc --noEmit` and eslint on the touched files: pass. `pnpm openapi:generate`: 409 description only.
- `pnpm test:e2e paystack order refund reconcil analytics`: 19 suites, 152 tests pass.

A second existing test also expected a second POST (missed by the design review): `paystack-late-payment-refund`, timeout case. Changed with the owner's approval: one POST, retry refused, then `refund.processed` settles it.

Not verified: real Paystack, in particular whether refund webhooks carry `data.id`; CI; Playwright; the admin screen with the new answers.

## Follow-ups

- Before launch: in Paystack test mode, check the refund webhook payload and the repeated-request behaviour.
- Admin screen: after the 409 it still offers "Retry this refund", which can no longer send; the form does not say refunds are blocked; a retired reservation reads "failed at Paystack"; stale comment in `apps/admin/lib/refunds.ts`.
- A console action to release an unconfirmed refund that Paystack never received.

## Completion summary

A refund row is POSTed to Paystack at most once (`Refund.providerRequestedAt`, migration `20261208065705_ttw330_refund_provider_requested_at`); an uncertain answer stays in flight; no other refund is accepted on the order until it is confirmed. Left: CI and the follow-ups above.
