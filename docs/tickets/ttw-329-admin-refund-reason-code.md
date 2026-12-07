# TTW-329 — Let an admin start a refund from the order screen

**Epic:** Admin console  
**Status:** In review (implemented and verified locally; no independent review yet)  
**Risk:** Critical (money)  
**Blocked by:** None  
**Blocks:** None

## Background

"Initiate refund" on the admin order page can never succeed. `createAdminRefund` (`apps/admin/lib/dashboard.ts`) posts `amount`, `reason` and `idempotencyKey`; `CreateRefundDto` (`apps/api/src/admin/dto/create-refund.dto.ts`) requires `reasonCode` since TTW-041. The API answers 400 before any refund logic runs.

Reproduced 2026-12-07:

- `apps/admin/__tests__/lib/admin-refund-client.test.ts` fails on the current client (no `reasonCode` in the body).
- Passing today's body through a `ValidationPipe` with `CreateRefundDto` gives 400: `reasonCode must be one of the following values: …` (temporary spec, removed after the run).

`tests/e2e/journeys/refund-lifecycle.smoke.spec.ts` mocks the route from `about:blank`, so it never exercises the screen.

Found while reading: the page keeps one idempotency key for as long as it is open (`apps/admin/app/admin/orders/[id]/page.tsx`). Hidden today because every request is refused. Once refunds work, a second partial refund of the same amount from the same page would return the first refund and report success without refunding anything; a different amount would get a 409.

## Proposal

- API: `GET /admin/orders/:id` also returns which refund reason codes the policy allows for this order, computed by the existing `evaluateRefundEligibility`. Read only; the client does not copy the matrix ("clients must not invent eligibility").
- Admin: required reason selector fed by that list; the free text stays as an optional note; the API refusal message is shown.
- Admin: new idempotency key after a definitive answer (200 or 400); the same key is kept after 409, 5xx or a network error so a retry cannot refund twice.

Rejected: copying the status matrix into `apps/admin` (two sources of truth).

## Invariants

- No refund business rule changes: `evaluateRefundEligibility`, caps, late-payment rules and settlement are untouched.
- The server stays the authority: it re-checks every request.
- A retry of an uncertain request never creates a second refund.

## Implementation plan

1. Pure helper listing allowed reasons per order (unit tests first), exposed on the admin order detail with the same facts as `assertRefundPolicy`.
2. Admin client sends `reasonCode`; page gets the selector and key renewal.
3. Playwright spec for the screen; manual run against the real API with `api.paystack.co` stubbed.

Deviations: the key is also kept after a 200 with status `INITIATED` or `NEEDS_ATTENTION` (the API re-drives that same refund for the same key). The selector keeps the id `refundReason`, which the existing orders-workspace spec reads.

## Test and observability plan

- Unit/component: policy helper per status; admin client body; key renewal rule.
- Integration/e2e: admin order detail returns the allowed reasons; a listed reason is accepted by the refund route with Paystack stubbed; Playwright on the screen.
- Failure, retry, and concurrency: refusal message shown; key kept on 409.
- Logs, metrics, traces, and alerts: unchanged.

## Owner decisions (2026-12-07)

1. The selector lists only the reasons the API allows for this order.
2. Labels are the "Meaning" column of the policy, without ticket references or "(audited free text)".
3. When nothing is allowed, the refund fields are disabled and the API sentence explains why.
4. The idempotency key defect is fixed in this ticket.

Wording not covered by those answers, chosen at implementation: the free-text field is now labelled "Note" (placeholder unchanged) and the empty choice reads "Select a reason".

## References

- `docs/orders/ttw-041-interim-policy.md` — codes and eligibility.
- `apps/api/src/orders/refunds.service.ts` — `assertRefundPolicy`, idempotent re-drive.

## Acceptance criteria

- [x] An admin starts a refund from the order screen (Paystack stubbed).
- [x] The reason is required and taken from the policy codes.
- [x] An API refusal is shown on the screen.
- [x] No refund business rule changes.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Permissions on orders and refunds → TTW-321 (same files).
- A 200 answer with status `FAILED` is shown in green as "Money settles when Paystack confirms" (existing copy).

## Design review

No separate design review. The owner answered the four product questions before implementation.

## Implementation reviews

None yet. Required before this ticket can be marked Complete (Critical risk).

## Verification evidence

Before the fix:

- `pnpm exec jest admin-refund-client` (apps/admin): 1 failed (no `reasonCode` in the body).
- `pnpm exec jest resolution-policy.spec` (apps/api): 11 new tests failed (helper missing).

After the fix (2026-12-07):

- apps/api `pnpm exec jest`: 225 suites, 3515 tests pass; `tsc --noEmit` and eslint on the touched files pass.
- apps/api `pnpm test:e2e admin-refund-from-order order-print-files paystack-refund-lifecycle paystack-late-payment`: 4 suites, 29 tests pass (shared `tamiym_workshop_test`).
- apps/admin `jest`: 11 suites, 127 tests pass; `tsc --noEmit` and eslint pass.
- `pnpm build`, then Playwright `--project=setup --project=chromium-admin order-refund orders-workspace order-print-files` on a throwaway database (dropped afterwards): 35 passed, including a temporary spec (removed) that started two real partial refunds from the screen with only `api.paystack.co` stubbed inside the API; both appeared as `PROCESSING`.
- The first Playwright run failed on `orders-workspace` (`#refundReason` gone); fixed by keeping that id, test unchanged.

Not verified: real Paystack (test mode), CI, the other Playwright projects.

## Completion summary

The admin order page offers the policy reasons the API allows, sends `reasonCode`, shows refusals and uses a new idempotency key for each new refund. `GET /v1/admin/orders/:id` gains `refundOptions`. No migration, no refund rule change. TTW-321 touches the same files.
