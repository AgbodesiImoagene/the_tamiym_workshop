# TTW-370 — Warn admins about refunds that are stuck

**Epic:** Orders and payments
**Status:** Scoped
**Risk:** High
**Blocked by:** Client or owner decision: the delay after which a refund is stuck (recommended 24 hours); TTW-368 for the badge on the detail
**Blocks:** None

## Background

A refund stays `INITIATED` or `PROCESSING` until Paystack confirms it, and `NEEDS_ATTENTION` when Paystack wants bank details. Nothing tells an admin that one stays that way for days; the admin has to open the list and notice (TTW-367).

## Proposal

1. A scheduled job (pattern of `reconciliation-scheduler.service.ts`, lock held by one process) finds refunds `INITIATED` or `PROCESSING` older than `REFUND_STUCK_AFTER_HOURS` (default 24, to be confirmed by the owner) and every `NEEDS_ATTENTION` one, and emits one admin notification event per refund the first time it is found stuck (no repeat every run; a marker on the refund or a deduplicating event key, decided at design review).
2. The list and the detail show a "Stuck" badge from the same rule, computed by the API (`stuck: boolean`), so the rule lives in one place.
3. A "Stuck" choice in the status filter.

## Invariants

- Read-only on refunds: the job never changes a refund, calls Paystack or touches money.
- One alert per stuck refund, not one per run; a refund that settles stops being stuck.
- No customer data in the notification text beyond the order id.

## Implementation plan

Design review (including the deduplication choice and whether a migration is needed), tests first, rule helper, job, event and template, API field and filter, admin badge, Playwright, independent review.

## Test and observability plan

- Unit/component: the stuck rule on each status and age, at the boundary; the badge.
- Integration/e2e: a stuck refund is alerted once across two runs; a settled one never; the filter.
- Failure, retry, and concurrency: two scheduler processes alert once.
- Logs, metrics, traces, and alerts: a counter of alerts sent; no PII in logs.

## References

- `apps/api/src/reconciliation/reconciliation-scheduler.service.ts` — scheduler and `AdminNotifyService` pattern.
- `apps/api/src/admin-notifications/admin-notification-events.ts`, `admin-notification-defaults.ts`.

## Acceptance criteria

- [ ] The owner has confirmed the delay.
- [ ] A refund past the delay is flagged "Stuck" in the list and the detail, and an admin notification is sent once.
- [ ] The job changes no refund.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] Swagger, shared types, notification catalogue, observability and docs are updated.

## Out of scope

- Retrying or cancelling a stuck refund.
- Paging a person outside the admin notification channels.

## Design review

To do before implementation.

## Implementation reviews

None yet.

## Verification evidence

None yet.

## Completion summary

Not started.
