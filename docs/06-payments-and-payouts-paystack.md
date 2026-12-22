# Payments & Payouts — Paystack (Nigeria-only v1)

## Principles

- Only Paystack is implemented now.
- All payment logic goes through an interface:
  - `PaymentProvider.createCheckout(...)`
  - `PaymentProvider.verifyWebhook(...)`
  - `PaymentProvider.refund(...)`
  - `PaymentProvider.payout(...)` (for fundraiser organizers)

## Customer payments

- Checkout creates an `Order` in `PENDING_PAYMENT`.
- Create Paystack transaction (initiate payment).
  - TTW-259: the initialisation always sends `currency: NGN` and the offered `channels`. Card only at launch; `PAYSTACK_CHANNELS` (comma-separated) can open others, and an unknown name stops the API at startup. An account that cannot take NGN is refused at initialisation, before any money moves.
  - TTW-259: card-only must also be configured in Paystack. In the dashboard (Settings → Preferences → "Accept payments via"), tick Card only and untick Bank, USSD and Bank Transfer, separately for test and live mode. The API restriction above does not change the account's own settings. To open another channel later, enable it in both places.
  - TTW-012: reserve a `PENDING` payment row **before** calling Paystack (`providerRef` = attempt reference + `Idempotency-Key`). A partial unique index allows at most one `PENDING`/`INITIATED` attempt per order. **Only the DB-reserve winner** calls Paystack initialize (single-flight). Concurrent losers poll until `INITIATED` and reuse the same `authorizationUrl`, or receive `409` while the winner is still in flight. Expired or stale-`PENDING` attempts become `FAILED` so a new attempt can start. Metrics: `payment_initiation_total{outcome=created|reused|blocked|failure}`.
- Redirect customer to Paystack or embedded checkout (based on design).
- Webhook confirms:
  - Mark payment `SUCCEEDED`
  - Transition order to `PAID`
  - TTW-014: consume reserved inventory for tracked lines in the same settlement transaction (`InventoryMovement` effect keys `inventory.consume:orderItem:{id}`)
  - Emit `PaymentConfirmed` domain event

## Inventory lifecycle (TTW-014)

- Order create reserves stock with effect key `inventory.reserve:orderItem:{id}` after line rows exist.
- Unpaid cancel/expiry releases with `inventory.release:orderItem:{id}` (guarded counters; no-op if already released or consumed).
- Payment settlement consumes (`reserved` and `stockOnHand` decrement together). Refunds do not restock (→ TTW-041).
- Policy ADR: `docs/decisions/ttw-014-inventory-consumption-policy.md`.
- Metrics: `inventory_movement_total{kind,outcome}`.

## Refunds (admin-triggered, policy-driven)

- Admin triggers refund request (optional `idempotencyKey`).
- TTW-013: reserve an `INITIATED` refund row under a cumulative captured-value cap **before** calling Paystack. Provider acceptance moves the row to `PROCESSING` / `NEEDS_ATTENTION`; order/campaign/ledger values do **not** change yet.
- Webhooks: `refund.pending|processing|needs-attention` update local status only; `refund.failed` releases the in-flight reservation; `refund.processed` takes an exactly-once `RefundSettlementClaim` (`provider` + `businessKey = refund.processed:{refundId}:{providerRef}`, and one claim per refund) and applies financial effects once.
- TTW-081: one local refund per Paystack refund id. Postgres enforces `UNIQUE (provider, providerRef)` (NULLs stay allowed). If a provider id already belongs to another refund, whether it comes from the create-refund response or from a webhook, the refund being written moves to `NEEDS_ATTENTION` without taking the id. From the create-refund response, it also drops its `driving:` placeholder (`providerRef = null`), so the same `idempotencyKey` can retry it; from a webhook, it keeps its previous `providerRef`. It counts toward the captured-value cap again, even if it was `FAILED` before, so an operator must resolve it before the order's remaining value can be refunded. Each conflicting attempt or webhook delivery writes its own audit entry. Nothing is settled, the owner is not touched, and the service writes an error log, a `refund.provider_ref_conflict` audit entry (`outcome = FAILURE`, target = owning refund) and `refund_settlement_total{outcome="rejected"}`.
- On confirmed success: order becomes `PARTIALLY_REFUNDED` or `REFUNDED` from cumulative succeeded amounts; campaign `currentAmount` decrements; one `REFUND_APPLIED` ledger row per refund (partial unique index); customer/admin notifications use `dedupeKey = RefundCompleted:{refundId}`.
- TTW-370: a refund is **stuck** when it is `NEEDS_ATTENTION` (any age), or `INITIATED` / `PROCESSING` and created more than `REFUND_STUCK_AFTER_HOURS` ago (default 24; a missing, non-numeric or non-positive value uses 24). One rule (`orders/refund-stuck.ts`) feeds the `stuck` flag of the admin refund list and detail, the `stuck` status filter and the alert job. The job `RefundStuckAlertService` (hourly, scheduler role) inserts a row in `refund_stuck_alerts` (primary key = refund id) and sends the admin notification `admin.refund.stuck` only if the insert succeeded, so a refund is alerted once, even with two scheduler processes. It never writes a refund or calls Paystack. If sending fails it deletes its row and the next run retries. The text has the order id, refund id, status and age in hours, nothing about the customer. Metric: `refund_settlement_total{outcome="stuck_alerted"}`. The alert needs recipients: the email addresses of `REFUND_STUCK_ALERT_EMAILS` (comma separated) and/or an enabled admin notification route for `admin.refund.stuck`; with neither it sends and marks nothing. See `docs/runbooks/webhooks-money.md`.
- Metrics: `refund_settlement_total{outcome}`.
- TTW-372: the search box of the admin refund list (`GET /admin/refunds?q=`) looks for the text in the order id, the provider reference (never the internal `driving:` placeholder) and the customer's email, first name and last name, without regard to case. Two or more words also find a full name: the first word against the first name and the rest against the last name, or the reverse ("Ada Obi" and "Obi Ada" both find Ada Obi). Each field is still searched on its own, so a single word finds what it always found. No index backs this search: measured at about 0.2 s with 100 000 refunds, and trigram indexes did not change the query plan (see `docs/tickets/ttw-372-refund-search-index.md`).

## Fundraiser organizer payouts (Nigeria-only)

- Organizers must provide payout bank details (validated).
- Payouts are triggered by admin (recommended for v1), to avoid fraud.
- Use Paystack Transfers:
  - Create transfer recipient
  - Initiate transfer
  - Track status via webhook
- Emit `PayoutSucceeded` / `PayoutFailed`

## Security rules

- Verify Paystack webhook signatures.
- Never trust client-side payment success.
- Idempotency: webhook handlers must be idempotent (safe to re-run).
  - `charge.success` takes an exactly-once `ChargeSettlementClaim` (`provider` + `businessKey = charge.success:{providerRef}`) inside one DB transaction with payment/order/campaign/ledger/audit/outbox mutations (TTW-010). Losing duplicates are successful no-ops; metrics use `charge_settlement_total{outcome}`.
  - Customer `PaymentConfirmed` outbox rows use `dedupeKey = PaymentConfirmed:{orderId}`.
  - At most one `PAYMENT_SETTLED` ledger credit per order (partial unique index).
  - Transfer webhooks (`transfer.success|failed|reversed`) apply conditional payout transitions atomically with at most one reserve, one success marker, and one release per payout (TTW-011); stale/out-of-order events are acknowledged without changing balances. Admin retry of a failed run payout creates a **new** payout row (same uniqueness constraints cannot re-reserve the failed id). The original is `CANCELLED` under a row lock so duplicate retries cannot double-initiate.
