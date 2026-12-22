# TTW-370 — Warn admins about refunds that are stuck

**Epic:** Orders and payments
**Status:** Complete
**Risk:** High
**Blocked by:** None. The delay is 24 hours, a value I proposed, confirmed by the owner on 2026-12-22. It is a setting (`REFUND_STUCK_AFTER_HOURS`, default 24, kept between 0 and one year), so changing it needs no code. TTW-368 is done.
**Blocks:** None

## Background

A refund stays `INITIATED` or `PROCESSING` until Paystack confirms it, and `NEEDS_ATTENTION` when Paystack wants bank details. Nothing tells an admin that one stays that way for days; the admin has to open the list and notice (TTW-367).

## Proposal

1. A scheduled job (pattern of `reconciliation-scheduler.service.ts`, lock held by one process) finds refunds `INITIATED` or `PROCESSING` older than `REFUND_STUCK_AFTER_HOURS` (default 24, confirmed by the owner on 2026-12-22) and every `NEEDS_ATTENTION` one, and emits one admin notification event per refund the first time it is found stuck (no repeat every run; a marker on the refund or a deduplicating event key, decided at design review).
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

- [x] The delay is settable and its default (24 hours) is recorded; the owner can change it without code.
- [x] A refund past the delay is flagged "Stuck" in the list and the detail, and an admin notification is sent once.
- [x] The job changes no refund.
- [x] Required quality gates pass with evidence recorded below.
- [x] Swagger, shared types, notification catalogue, observability and docs are updated.

## Out of scope

- Retrying or cancelling a stuck refund.
- Paging a person outside the admin notification channels.

## Design review

Done by the author on 2026-12-22 before any code. Risk is High (an alert job next to the refund money path,
a migration), not Critical: nothing here writes a refund or calls Paystack.

**The rule, in one place (`orders/refund-stuck.ts`).** A refund is stuck when its status is
`NEEDS_ATTENTION` (any age: Paystack wants bank details, or the stale sweep escalated an unsent one), or when
it is `INITIATED` or `PROCESSING` and was created more than `REFUND_STUCK_AFTER_HOURS` ago (default 24; a
missing, non-numeric or non-positive value falls back to 24). `createdAt` is the age, because
`updatedAt` moves with every webhook and would hide a refund that keeps flapping. The same helper gives the
boolean (`stuck`) and the Prisma `where`, so the list, the filter, the detail and the job cannot disagree. A
settled (`SUCCEEDED`) or `FAILED` refund is never stuck, so a refund that settles stops being stuck by itself.

**Deduplication: a table of its own, not a marker on `Refund`.** The Proposal left the choice open. A
`stuckAlertedAt` column would make the job write to `refunds`, against the invariant "read-only on refunds".
A deduplicating key in `NotificationOutbox` would not stop two processes emitting, since `emit` fans out to
several rows. So: new table `refund_stuck_alerts (refundId primary key, createdAt)`, one row per alerted
refund, foreign key to `refunds` with `ON DELETE CASCADE`. The database decides who alerts: the job inserts
the row first, and only the process whose insert succeeds emits (a unique violation means another run or
process has it: skip). One alert per refund, ever; no repeat on later runs.

**Failure after the marker.** If the emit throws after the row exists, the job deletes its own row and logs,
so the next run retries; the refund is alerted at least once and, with one scheduler, once. `emit` writes
one outbox row per recipient: if it fails half-way a recipient can get the alert twice on retry. This is
accepted for an operational alert and noted here. If the delete itself fails the refund would stay silent;
that failure is logged at error level with the refund id (no other data).

**Read-only on money.** The job selects refunds and inserts into `refund_stuck_alerts`; it never updates or
deletes a refund and never calls Paystack. A test asserts that the refunds table is unchanged by a run.

**Scale and bounds.** At most 100 refunds are alerted per run, oldest first; the next hourly run takes the
rest. The query is served by the existing `status` index plus the small result.

**Privacy.** The notification carries the order id, the refund id, the status and the age in hours. No
email, name, reason or amount of the customer. Logs carry ids only.

**Scheduling.** `@Cron` every hour at minute 17, in a new `RefundStuckAlertService` in the orders module.
`SchedulerRoleBootstrap` already strips cron jobs on api and worker processes, so it runs on the scheduler
role (or `all`); the unique row makes a second scheduler harmless.

**Migration.** One new table, generated by the Prisma CLI (`migrate dev --create-only` on a throwaway
database), no data to backfill: refunds already stuck when it ships are alerted once on the first run (this
is wanted).

**Reader.** `GET /admin/refunds` and `GET /admin/refunds/:id` return `stuck: boolean`; the status filter gets
the value `stuck`; the page shows a "Stuck" badge and the choice "Stuck" in the status filter, and the detail
shows the badge.

## Implementation reviews

One independent review (High risk), by a fresh agent, read-only. Verdict PASS with reservations. Found and fixed:

- `emit` returns silently when no route listens: the refund would have been marked alerted and lost. The job now counts enabled routes for `admin.refund.stuck` first and does nothing (warning in the log) if there is none; refunds stay in line. Tests: unit + e2e "keeps the refunds for later while no route listens".
- A huge but finite `REFUND_STUCK_AFTER_HOURS` (`1e10`) gave an invalid date and a 500. Values above one year now fall back to 24 h. Tests added (`1e10`, `8761`, `8760` accepted).
- `schema.prisma`: the comment of `Refund` was stuck to the new model; restored.
- The 24 h wording in this ticket said "not objected to": replaced by "proposed, not confirmed".
  Accepted and recorded: a refund that settles in the few milliseconds between the selection and the insert is alerted once anyway; if giving back the row fails after a failed send, the refund stays silent (error logged); the concurrency test runs three jobs in one process, not two processes (the guard is the primary key, so it holds for both); the e2e `beforeAll` drains already stuck refunds of the shared test database (they get a marker, which is the wanted first-run behaviour).

## Verification evidence

- Tests written first: `refund-stuck.spec.ts` and `refund-stuck-alert.service.spec.ts` failed with "Cannot find module" before the code.
- `pnpm --filter api typecheck`: 0 errors. `pnpm --filter api lint`: 0 errors. `pnpm --filter admin typecheck` / `lint`: 0 errors. `pnpm format:check`, `pnpm openapi:check`, `pnpm observability:validate`: pass.
- API unit (coverage run): 256 suites, 4028 tests pass. Ratchet lines 88.10% (floor 56%); diff coverage passes (floor 80%).
- API e2e (real Postgres): `refund-stuck-alert`, `admin-refunds-list`, `admin-refund-detail`, `refund-reason-code`: 4 suites, 39 tests pass. Cases: alerted once over two runs; never a settled or young refund; three parallel runs alert once; settled before the run; failed send retried and alerted once; no route listening; refund never changed; marker cascades; no customer data in the text.
- Admin jest: 246 pass. Playwright `chromium-admin`, `refunds-list.comprehensive.spec.ts`: 20 passed (throwaway database, removed afterwards).
- Migration `20261222184610_ttw370_refund_stuck_alert` generated by the Prisma CLI, applied on `tamiym_workshop_test`; `prisma migrate diff` against a fresh database: no difference.
- `pnpm docs:validate` fails only on `docs/tickets/README.md` TTW-259 "Done" (already failing before this ticket).

Not verified: the "Stuck" badge itself in the browser (the seeded data has no stuck refund; the badge is covered by the API tests and the page type-checks); two scheduler processes at once (guarded by the primary key); a real email or SMS reaching a recipient.

## Completion summary

Done: one stuck rule (`orders/refund-stuck.ts`); table `refund_stuck_alerts` as the once-only guard; hourly job `RefundStuckAlertService` (read-only on refunds, retries a failed send, waits while no route exists); event `admin.refund.stuck`; `stuck` flag on the list and detail, `status=stuck` filter; admin badge and filter choice; docs and `.env.example`.
Deviation from the plan: dedupe table instead of a column on `Refund`, so the job never writes a refund.
Follow-up (2026-12-22, owner request): the recipients are set by the variable `REFUND_STUCK_ALERT_EMAILS` (in addition to admin routes), `AdminNotifyService.emitToEmails`, `refundStuckAlertEmails`; documented in `docs/runbooks/webhooks-money.md`. Remains: the site owners put their address(es) in that variable; run `prisma migrate deploy` on the dev database.
