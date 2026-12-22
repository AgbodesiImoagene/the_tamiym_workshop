# Runbook — Webhooks & money

| Field     | Value                                                                                                                                                                         |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner     | payments                                                                                                                                                                      |
| Severity  | critical                                                                                                                                                                      |
| Alerts    | `TamiymWebhookFailureSpike`, `TamiymWebhookDeniedSpike`, `TamiymChargeSettlementRejected`, `TamiymExtraPaymentCapture`, `TamiymRefundSettlementFailed`, `TamiymPayoutFailure` |
| Dashboard | Grafana `Money & Webhooks` (`ttw-051-money-webhooks`)                                                                                                                         |

## User / business impact

Webhook failures delay charge settlement and refund reconciliation. Rejected settlements or failed payouts can block organiser payouts and customer refunds. Denied webhooks may indicate signature misconfiguration or abuse.

## Triage — Prometheus

```promql
tamiym:webhook_failure_rate:5m
tamiym:webhook_denied_rate:5m
sum by (outcome) (rate(tamiym_charge_settlement_total[5m]))
sum by (outcome) (rate(tamiym_refund_settlement_total[5m]))
sum by (outcome) (rate(tamiym_payouts_total[5m]))
sum by (outcome) (rate(tamiym_payout_runs_total[5m]))
sum by (outcome) (rate(tamiym_payout_transfer_event_total[5m]))
```

## Triage — logs & traces

- Paystack webhook handler spans (`recordWebhook` outcomes).
- Audit entries for settlement, refund, payout state transitions.
- Provider response codes in structured logs (no raw secrets).

## Containment

1. **Do not** manually duplicate Paystack transfers or refunds.
2. If signature validation fails broadly, verify Paystack webhook secret env (production change control).
3. Pause `AUTO_EXECUTE` payout runs if payout failures are active (site setting + env gate).
4. Quarantine replay of suspicious denied webhook bursts at edge/WAF if abuse is confirmed.

## Recovery

1. Fix root cause (payload mapping, idempotency key, provider outage).
2. Run approved reconciliation jobs / admin repair flows (TTW-015 scope).
3. Re-execute payout runs only through `PayoutRunsService` idempotent paths.

## Extra or late payment captures (`TamiymExtraPaymentCapture`)

A customer paid for an order that cannot use the money: a second payment on an order that is already paid (`extra_capture`, TTW-189) or a payment after cancellation (`late_captured`, TTW-088).

1. Find the order and reference in the error log (`charge.success captured again…` / `charge.success received for CANCELLED order…`) or in the open reconciliation findings (payment domain; `leftLabel` is `chargeSettlementClaim`, `evidence.kind` is `extra_capture_awaiting_refund`, `sourceIds` holds the payment and order ids).
2. Refund the customer. A late payment on a cancelled order with one captured payment can be refunded from its order page in the admin console, with reason `LATE_PAYMENT_AFTER_CANCELLATION`; an extra capture is refunded from the Paystack dashboard until TTW-191 exists.
3. The admin notification is sent after the database commit and can be lost if the notification step fails; this alert and the reconciliation finding are the safety net.
4. Acknowledge the reconciliation finding once the refund is done.

### Incomplete `charge.success` (`malformed`, TTW-248)

Paystack sent a signed `charge.success` without `amount` or `currency`. Nothing is settled and no money is recorded, so **do not refund first**: the customer may or may not have been charged.

1. Find the order and reference in the error log (`charge.success without … for order …`) or in the admin notification ("Payment needs attention").
2. Check the payment in the Paystack dashboard.
3. If the money was captured and the order is still `PENDING_PAYMENT`: an engineer settles the order by hand, as for any paid order. Paystack does not retry by itself, because the endpoint answered `200`. A resend from the Paystack dashboard replays the stored payload, so it only helps if that payload carries `amount` and `currency` (it settles exactly once if so); it may well be incomplete again, which raises a new alert and does no harm.
4. If the money was not captured: cancel the order from the admin order screen (status change to `CANCELLED`, allowed for `PENDING_PAYMENT`) so the reserved stock is released.
5. If the order was already expired (the message says so), it has been cancelled and its stock released. If the money was captured, a complete event received later is recorded as a late capture and refunded as above; if Paystack will not resend one, refund from the Paystack dashboard.

The order stays `PENDING_PAYMENT` with stock reserved only when it had not expired. The expiry job skips orders that still have an `INITIATED` payment, so an incomplete event on such an order stays stuck until step 3 or 4. This is an accepted risk of TTW-248; an automatic follow-up is proposed as a separate ticket. The e-mail and SMS alert is only sent once an admin has configured a notification route for the event `admin.payment.captured_on_cancelled_order`; none is seeded, so check that one exists.

## Unconfirmed refund (TTW-330)

A refund is sent to Paystack once. If no readable answer came back (timeout, 5xx, unreadable body, crash), it stays `INITIATED` or `NEEDS_ATTENTION` with no `providerRef`, counts as `tamiym_refund_settlement_total{outcome="provider_transient"}`, and no other refund is accepted on that order. It may or may not have reached Paystack.

1. Open the transaction in the Paystack dashboard and look at its refunds.
2. Paystack has the refund: nothing to send. Its `refund.*` webhook records the id and settles it; resend the event from the dashboard if it was missed.
3. Paystack has no refund: make it **in the dashboard**, for the same amount. Its webhook settles the waiting row.
4. No refund is wanted after all: there is no release action in the console yet; ask an engineer.

Steps 2 and 3 do not work, and an engineer is needed, when: two refunds of the same amount on the transaction are waiting (old data), or the row was flagged `refund.provider_ref_conflict` in the audit log (the webhook goes to the refund that owns the id). The same applies to a webhook without `data.id` when a `FAILED` refund of the same amount exists on the transaction: the match is ambiguous and nothing is written.

A reservation that never left (no `providerRequestedAt`) is retired as `FAILED` when the next refund is started on the order, 45 seconds or more after it.

## Stuck refund alert (TTW-370)

A refund is stuck when it needs attention, or is still `INITIATED` / `PROCESSING` after `REFUND_STUCK_AFTER_HOURS` (24 hours, confirmed by the product owner on 2026-12-22). The admin Refunds page shows a "Stuck" badge and a "Stuck" status filter.

**Setup needed before the alert reaches anyone.** Set `REFUND_STUCK_ALERT_EMAILS` in the API environment (`apps/api/.env.local` locally, the host's environment elsewhere): the addresses to email, separated by commas, 20 at most, for example `owner@example.com,finance@example.com`. Restart the scheduler process after changing it. Addresses that do not look like an email are ignored. Admin notification routes for the event `admin.refund.stuck` (admin API `POST /admin/notification-routes`) work too and are used in addition. While there is no valid address and no enabled route, the job sends nothing, marks nothing and logs a warning, so the refunds stay in line and are alerted once someone can be told. Each refund is alerted once.

**When alerted:** open the refund in the admin, check its status in the Paystack dashboard, and follow "Unconfirmed refund" above.

## Verification

- Settlement counters show expected `settled` / `duplicate` outcomes; `rejected`, `malformed` and `failed` at zero rate. A `malformed` outcome is a signed `charge.success` without amount or currency: the order stays `PENDING_PAYMENT` with stock reserved (the expiry job skips orders with an in-flight payment), so follow "Incomplete `charge.success`" above.
- Webhook failure/denied recording rules below alert thresholds for 15 minutes.
- Spot-check ledger rows vs provider dashboard for sample references.
- All money-family alerts resolved in Prometheus.
