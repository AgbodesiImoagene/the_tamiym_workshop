# TTW-329 — Let an admin start a refund from the order screen

**Epic:** Admin console  
**Status:** In review (second independent review: PASS; CI and Paystack test mode not run)  
**Risk:** Critical (money)  
**Blocked by:** None  
**Blocks:** TTW-244 (delivered here)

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
- Admin: a refund whose outcome is unknown (409, 5xx, network, or not yet received by Paystack) is kept with its key in `sessionStorage`; the form is locked and offers "Retry this refund" (same body, same key) or "Start a different refund". A refund Paystack holds, a `FAILED` one or a 400 drops the key.
- Added from TTW-244: a late payment has its reason preselected and its full amount prefilled (`refundOptions.requiredAmount`); a browser journey runs through the real webhook, API and database with only `api.paystack.co` replaced (`tests/e2e/setup/paystack-refund-stub.cjs`, preloaded by `playwright.config.ts`); policy, runbook and the local client message say the refund is made from the admin screen.

Rejected: copying the status matrix into `apps/admin` (two sources of truth).

## Invariants

- No refund business rule changes: `evaluateRefundEligibility`, caps, late-payment rules and settlement are untouched.
- The server stays the authority: it re-checks every request.
- A retry from the same tab never creates a second local refund. This is not a guarantee at Paystack (TTW-330), and another tab or another admin shares no pending state.

## Implementation plan

1. Pure helper listing allowed reasons per order (unit tests first), exposed on the admin order detail with the same facts as `assertRefundPolicy`.
2. Admin client sends `reasonCode`; page gets the selector and key renewal.
3. Playwright spec for the screen; manual run against the real API with `api.paystack.co` stubbed.

Deviations: the first version kept the key after any `NEEDS_ATTENTION` (review 1, B1), replaced by the rule above. The selector keeps the id `refundReason`, which the existing orders-workspace spec reads.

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

Wording chosen at implementation: "Select a reason" for the empty choice.

Second round (2026-12-08):

5. Messages for a failed refund, missing Paystack information and an unknown outcome (with its two buttons) approved as proposed.
6. The note field reads "Note (visible to the customer)"; the server behaviour is unchanged.
7. The three remaining items of TTW-244 are done in this ticket.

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
- Server behaviour around uncertain Paystack answers → TTW-330.
- From TTW-244, not done: the stable refusal code is not shown next to the message, and the reason labels are a map in `apps/admin/lib/refunds.ts`, not a shared generated type.

## Design review

No separate design review. The owner answered the four product questions before implementation.

## Implementation reviews

### Review 1 — 2026-12-07, independent agent, commit `eca9f4a`: FAIL

Blocking:

- B1. The page keeps the key after a 200 `NEEDS_ATTENTION` (`apps/admin/lib/refunds.ts`). A later refund of the same amount makes the server reset that row and call Paystack again (`refunds.service.ts` re-drive): possible double refund counted once, and the intended second refund is lost. Reproduced by the reviewer (2 provider calls, 1 row). Whether Paystack deduplicates on the header is unverified.

Should fix:

- S1. The kept key is not tied to the form: after a 409/5xx another amount is refused until reload; the same amount with another reason returns the first refund as a success.
- S2. The key lives in component state only: reload after an uncertain error gives a second refund. The invariant above is therefore overstated.
- S3. An unreadable 2xx body from Paystack becomes a 400 (`paystack-refund.client.ts`), so the page takes a new key. Server change.
- S4. `FAILED` and `INITIATED` read as success; a network error does not say the outcome is unknown.
- S5. The "Note" and the raw reason code reach the customer (order page, refund e-mail, Paystack `customer_note`). Needs an owner decision.
- S6. `onError` refetches; if that fails too the page shows "Order unavailable" and loses the refund message.
- S7. Swagger does not mention `refundOptions`. This ticket duplicates TTW-244 (Scoped), whose extra criteria (preselect late-payment reason and full amount, browser journey without a faked route, policy and client message update) are neither done nor dropped. No design review or concurrency analysis.
- S8. Page key retention, two partial refunds and `hasCustomizedLine` wiring are untested.

Nits: 3-decimal amounts, `admin-orders` not invalidated on error, reasons offered when nothing is left to refund, inert `required`.

Passed: reason codes and eligibility, no business rule change, authorization, scope.

Checked by the implementer in code: B1, S3, S5, S6 and the TTW-244 duplicate are real.

### Review 2 — 2026-12-08, same independent reviewer, whole change: PASS

B1, S1, S2, S4, S5, S6, S7 and most of S8 closed; S3 deferred to TTW-330 and judged acceptable here. No new blocking finding. Provider behaviour unverified against real Paystack.

Fixed after the review, not re-reviewed: "Start a different refund" left the form filled (F1); a late answer could erase a newer stored attempt (F2); `/* global Response */` in the stub.

Accepted limits: two tabs, a closed tab or two admins get no warning; the new journey is single-use (fresh seed); a locally reused API on port 3001 runs without the stub.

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

Second round (2026-12-08), before the fixes: 9 new admin tests and 4 new `orders.service` tests failed; the F2 test failed before its fix.

After:

- apps/api `jest`: 225 suites, 3519 tests pass; `tsc --noEmit` and eslint on the touched files pass.
- apps/api `pnpm test:e2e admin-refund-from-order order-print-files paystack-refund-lifecycle paystack-late-payment`: 4 suites, 30 tests pass.
- apps/admin `jest`: 11 suites, 138 tests pass; `tsc --noEmit` and eslint pass.
- `pnpm openapi:generate`: description of `GET /admin/orders/:id` only.
- Playwright on a freshly seeded throwaway database (dropped afterwards), `order-refund orders-workspace order-print-files admin-late-payment admin-shipment.journey refund-lifecycle`: 45 passed.

Not verified: real Paystack (test mode), CI. A green push run proves neither new browser spec: `ci.yml` runs `@smoke` only; `order-refund.comprehensive` and the late-payment journey run in the nightly workflows.

## Completion summary

The admin order page offers the policy reasons the API allows, sends `reasonCode`, shows refusals, keeps an unknown outcome for an exact retry, and prefills a late payment. `GET /v1/admin/orders/:id` gains `refundOptions`. No migration, no refund rule change. TTW-321 touches the same files.
