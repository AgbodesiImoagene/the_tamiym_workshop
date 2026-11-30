# TTW-286 — Keep a moderation verdict when a design is saved again

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** High\
**Blocked by:** None\
**Blocks:** None

## Background

Raised on 2026-11-30 by the independent review of TTW-285, and reproduced the same day against
real PostgreSQL with a temporary e2e probe (not committed).

- `apps/api/src/designs/designs.service.ts` (`update`) screens the design again on every body that
  holds `designData`, identical or not, and records an automatic decision.
  `ModerationDecisionService.applyProjection` writes its outcome over `moderationStatus`, without
  the `stricterStatus` rule that `uploadThumbnail` applies (TTW-237), and withdraws pending
  appeals.
- `duplicate` always creates a `PENDING` copy; `create` screens the content as new.
- Orders and quotes refuse only `REJECTED` designs; public sharing and campaign activation require
  `APPROVED`.
- The customer app sends a `PATCH` by itself a few seconds after a saved design is opened.

Probe results, for a design an admin set to `REJECTED` (appeal pending). "Quote" is
`POST /v1/orders/quote`.

| Action of the owner         | AI screening off                          | AI screening on (stub that approves)       |
| --------------------------- | ----------------------------------------- | ------------------------------------------ |
| (none)                      | REJECTED, quote refused                   | REJECTED, quote refused                    |
| rename only                 | unchanged                                 | unchanged                                  |
| save identical content      | PENDING, quote accepted, appeal withdrawn | APPROVED, quote accepted, appeal withdrawn |
| duplicate                   | copy PENDING, quote accepted              | copy PENDING, quote accepted               |
| create the same content new | PENDING, quote accepted                   | APPROVED, quote accepted                   |

A `FLAGGED` design behaves the same: an identical save makes it `PENDING` (AI off) or `APPROVED`
(AI on) and withdraws the appeal.

What the documents settle: `docs/moderation/ttw-027-interim-policy.md` says a content **edit** or a
new automatic decision withdraws pending appeals; TTW-252 says a **changed** content goes to
`PENDING` while screening is off; TTW-237 says a new picture can only tighten a status. None says
what an identical save, an edit of a rejected design or a copy should do.

## Proposal

Decisions by the product owner, 2026-11-30:

1. A real change (texts or images) to a `REJECTED` design sends it to an admin: `PENDING`. A
   `FLAGGED` design stays `FLAGGED`. Screening never approves such a design by itself.
2. The copy of a rejected or flagged design keeps its verdict.

3. Added after the first reviews: a design that was rejected, then changed or copied, cannot be
   ordered until a person approves it. Other `PENDING` designs stay orderable (this narrows the
   client decision Q28 for such designs only).
4. After the second reviews: only an approval lifts a rejection, not a flag or a refused appeal.
5. Campaign quotes and orders apply the same refusal, in this ticket.

Engineering reading, approved with the plan:

- A save whose design document is unchanged records nothing.
- On a `REJECTED` or `FLAGGED` design, a change that touches no text and no image (a layer moved,
  resized or recoloured, or re-serialised by the editor on opening) saves the document and keeps
  status, decisions and appeals.
- "Under human review" is derived from the immutable decisions, with no schema change: the latest
  decision among those that are adverse (`REJECTED` or `FLAGGED`), made by a person, or marked
  "review required" is not an approval. While it holds, an automatic outcome is at least `PENDING`.
  An admin or appeal approval ends it.
- The copy of a design under review that is `PENDING` carries a "review required" reason code, so
  it cannot be approved automatically either.
- The status is decided inside the write transaction with the design row locked, after screening,
  so a concurrent admin decision is never overwritten. This also covers the thumbnail upload.
- `APPROVED` and `PENDING` designs with no such history behave as today.

Rejected: a new database column for the review flag (the decisions already hold it); comparing the
whole document to detect a real change on an adverse design (the editor re-serialises on opening).

## Invariants

- A save that changes nothing records no decision, changes no status and withdraws no appeal.
- No automatic action lifts `REJECTED` or `FLAGGED` to `APPROVED`, directly or in two steps.
- Only an admin or an appeal resolution approves a design that was rejected or flagged.
- A concurrent admin decision wins over a save screened before it.
- Decisions stay immutable; no AI call happens inside a transaction.

## Implementation plan

1. Branch `claude/ttw-286-keep-moderation-on-resave` from `main`, in its own worktree. (Done.)
2. Tests first: e2e against PostgreSQL for the probe table, the two-step case (change, then change
   again), copies, an admin decision racing a save and a thumbnail upload; unit tests.
3. `designs.service.ts`: `update`, `uploadThumbnail`, `duplicate`; the review rule in the
   moderation module.
4. Update `docs/moderation/ttw-027-interim-policy.md`.
5. Gates, security review, independent review, evidence below.

Deviations: every design decision now locks the design before its appeals (the concurrency test
returned a 500 on the code before the change). A rejection or flag given while a save is being
screened keeps that status; the save changes the document only. The unit tests of the content
comparison are in `design-content-compare.spec.ts`.

After the first reviews: `decisionAfterSave` moved to `design-review-decision.ts`; the reading
of the decision history moved to `moderation/design-review.ts`; the ordering rule is in
`pricing/design-order-eligibility.ts`; `resolveAppeal` locks the design before the appeal; the
order routes' descriptions and the OpenAPI artefacts were regenerated.

## Test and observability plan

- Unit: the review rule over decision histories; content comparison; each status transition.
- Integration/e2e: step 2 above, with screening off and with a stub that approves.
- Failure, retry, and concurrency: admin decision between screening and write; two saves at once.
- Logs, metrics, traces, and alerts: no new ones; no design text in logs.

## References

- `apps/api/src/designs/designs.service.ts` — `create`, `update`, `duplicate`, `uploadThumbnail`,
  `stricterStatus`.
- `apps/api/src/moderation/moderation-decision.service.ts` — `recordDecisionInTx`,
  `applyProjection`.

## Acceptance criteria

- [x] An identical save changes no status, records no decision and keeps a pending appeal.
- [x] A changed rejected design is `PENDING` and a changed flagged one `FLAGGED`; neither is ever
      approved without an admin or an appeal, whatever the later saves.
- [x] A copy of a rejected or flagged design keeps the verdict and sends no e-mail.
- [x] A concurrent admin decision is not overwritten.
- [x] A rejected design, changed, copied or only flagged since, cannot be ordered, standard or
      campaign, until a person approves it; a flag or a refused appeal does not allow it.
- [x] An appeal resolved while the design is written never causes a server error.
- [x] Required quality gates pass with evidence recorded below.
- [x] The moderation policy document is updated.

## Out of scope

- A customer who creates the same content again as a new design is not recognised.
- `FLAGGED` and `PENDING` designs with no unlifted rejection remain orderable (client decision
  Q28). An order created before a rejection is not checked again at payment.

## Design review

2026-11-30, written by the implementer before implementation and updated after the reviews.

- Blast radius: `DesignsService` (`update`, `uploadThumbnail`, `duplicate`) and its callers (the
  editor's manual and automatic saves, "Duplicate"); the moderation decision service; standard and
  campaign quotes and orders. No schema change; the descriptions of four order routes and two new
  decision reason codes.
- Consequences accepted: a copy that keeps a verdict starts a new 14-day appeal window on the
  copy.
- Risks: unit tests that fake the database need the new reads; any change to an existing assertion
  is submitted to the product owner.
- Verdict: approved by the product owner on 2026-11-30, before implementation.

## Implementation reviews

2026-11-30, first security review (separate agent): **FAIL**. Blocking: B1 a rejection confirmed
during a screening was overwritten; B2 a deadlock between an admin decision and an appeal
resolution, introduced by this change; B3 a rejection became `PENDING`, and orderable, by a change
the print shop would not see. B1 and B2 fixed. B3 answered by the product owner's decision 3
(ordering refused); the comparison itself is unchanged.

2026-11-30, first independent review (separate agent): **FAIL**. Blocking: the same deadlock; a
stricter screening result dropped when the status moved during the screening; the same overwritten
decision; missing concurrency and review-rule tests. All fixed, with tests.

2026-11-30, second security review: **FAIL**. C1 campaign quotes and orders ignored moderation;
C2 a flag or a refused appeal lifted a rejection. Second independent review: **FAIL**, on C2
only; its first four findings confirmed fixed. Both answered by decisions 4 and 5, with tests.

Remarks not fixed:

- Before this ticket: the text sent to the screening skips the `Textbox` and `Text` spellings the
  validator accepts, and legacy `layers` beside an empty `objects` (to be a ticket of its own).
- Before this ticket: an admin decision is not bound to the revision they looked at; `createAppeal`
  takes no design lock; `withdrawAppeal` racing a resolution answers 200 to both; on a media or
  campaign appeal, a second decision racing the resolution can leave the appeal `WITHDRAWN`; a
  thumbnail replaced on an adverse design records no decision; an automatic approval can overwrite
  a concurrent automatic tightening to `PENDING`; the standard order checks then copies a design
  without locking it (the campaign order now does the same, reproduced by the targeted review).
- From this change: a copy opens a new appeal window, and because its decision has no actor, the
  admin who rejected the original may resolve the appeal on the copy; the notes of the original
  decision are not carried to a copy or a held save; an approval given while a layout-only change
  is screened leaves that unseen layout approved.
- Customer app: a held `PENDING` design still shows "Order", then "We could not get the price. Try
  again." (to be a front ticket).

2026-11-30, targeted review of the fixes made after the second reviews (a third, separate
agent): **PASS**, no blocking defect. It reproduced the approval-only and campaign rules, found no
leak and no other quote or order path, saw each fix's tests fail with the fix removed, and re-ran
the 31 moderation e2e tests, the api unit tests (203 suites, 3191), `openapi:check` and
`docs:validate`. Its remarks: the TTW-033 order policy and some wording were out of date
(corrected); not fixed: the web checkout shows the API message as it is, which speaks to the
design owner and names no line, with no Playwright coverage; part of TTW-247 is now covered.

## Verification evidence

2026-11-30: temporary probe `zz-ttw286-probe.e2e-spec.ts` on a throwaway database
(`tamiym_workshop_test_ttw286`, migrated, not seeded), run with `AI_SCREENING_ENABLED` off and on
(external AI replaced by a stub that approves): 1 test passed each time; results in the table
above. No product code changed.

2026-11-30, implementation, in the worktree, Node 24.22.1:

- Tests first: before the change, `test/design-moderation-resave.e2e-spec.ts` failed 13 of 14 on
  the expected assertions (the passing one covers behaviour kept as it was), one of them with a
  500 on a concurrent admin decision and save. After it: 14 of 14.
- Existing unit test changed in its setup only: the fake `ModerationDecisionService` of
  `designs.service.spec.ts` gained `lockDesignReviewInTx`. No assertion changed.
- `pnpm --filter api test`: 201 suites, 3152 tests passed. `typecheck` exit 0; `lint` 0 errors,
  14 warnings.
- Full API e2e suite on `tamiym_workshop_test_ttw286` (seeded with `seed:e2e`, Redis db 9): 637 of
  638 passed. The failure, `auth-session-renewal` ("never refuses a signed-out visitor with 429",
  an HTTP parse error), concerns no design; that file passed alone, 18 of 18.
- Coverage: ratchet passed (lines 86.81%); diff coverage 62 of 68 changed lines (91.18%).
- `pnpm format:check`, `pnpm docs:validate`, `pnpm openapi:check` passed.
- Not run: Playwright (no screen changes; the customer app was not driven), `pnpm verify` as a
  whole, CI.

2026-11-30, after the first reviews:

- Tests first: before the fixes, 9 of the 26 e2e tests and 3 new unit tests of the ordering rule
  failed. One (a rejection during a thumbnail screening) already passed: it covers behaviour the
  first version had fixed without a test.
- Existing unit tests changed in their fakes only, no assertion changed: the new decision reads in
  `designs.service.spec.ts`, `design-order-eligibility.spec.ts`, `orders.service.spec.ts` and
  `pricing.service.spec.ts`.
- `design-moderation-resave.e2e-spec.ts`: 26 of 26, six runs in a row.
- `pnpm --filter api test`: 203 suites, 3192 tests passed; `typecheck` exit 0; `lint` 0 errors,
  14 warnings; ratchet passed; diff coverage 99 of 105 changed lines (94.29%); `format:check`,
  `openapi:check`, `docs:validate` passed; the customer app typechecks.
- Full API e2e on the throwaway database: 649 of 650. The failure, in `auth-session-renewal`
  (a 404 from a test server that is not listening), concerns no design; the file passed alone, 18
  of 18. A different test of the same file failed the same way in the first full run.
- Not run: Playwright, `pnpm verify` as a whole, CI.

2026-11-30, after the second reviews:

- Tests first: before the fixes, 3 of the 31 e2e tests (approval only; two campaign cases) and 1
  new unit test failed.
- Tests of this ticket that encoded the wrong flag behaviour were corrected with the product
  owner's approval: one e2e case replaced, one case removed from `design-review.spec.ts` and one
  from `design-order-eligibility.spec.ts`. No test older than the ticket changed its assertions.
- `design-moderation-resave.e2e-spec.ts`: 31 of 31, three runs in a row.
- `pnpm --filter api test`: 203 suites, 3191 tests passed; `typecheck` exit 0 for the api, app,
  web and admin; api `lint` 0 errors, 14 warnings; ratchet passed; diff coverage 121 of 128
  changed lines (94.53%); `format:check`, `openapi:check`, `docs:validate` passed.
- Full API e2e on a throwaway database seeded with `seed:e2e`: 83 suites, 655 of 655 passed.
- Not run: Playwright, `pnpm verify` as a whole, CI. The fixes made after the second reviews have
  not been reviewed again.

2026-11-30, GitHub Actions, commit `418350d` (TTW-283 to TTW-286 together):

- Branch `claude/ttw-286-keep-moderation-on-resave`: `CI` run 46436743844, 19 of 19 jobs green.
- `main`: `CI` run 46440877765, 19 of 19 jobs green; `Playwright Comprehensive` run 46440877809
  green.

## Completion summary

A design that an admin or the screening rejected or flagged is no longer lifted by saving or
copying it, and a rejected design that was changed or copied cannot be ordered until a person
approves it, in standard and campaign orders. No schema change; two new decision reason codes, `SYSTEM_REVIEW_REQUIRED` and
`SYSTEM_REJECTION_HELD`; the descriptions of the order routes changed. The policy document is
updated.

Merged into the local `main` and pushed on 2026-11-30; the runs on `main` are green.
