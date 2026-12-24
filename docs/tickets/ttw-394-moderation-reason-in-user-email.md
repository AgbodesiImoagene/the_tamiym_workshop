# TTW-394 — Tell the owner why a design was rejected, in the rejection e-mail

**Epic:** Admin moderation  
**Status:** In review  
**Risk:** High (notifications, user data; design review, security review and API integration tests required by `AGENTS.md`)  
**Blocked by:** None (decision recorded)  
**Blocks:** None

## Background

When an admin rejects a design, the owner receives the e-mail `design-moderation-rejected` ("Update on your design"). It says the design was not approved and nothing else: the reason the admin typed is not in it.

- TTW-391 made the reason **required** on rejection in the admin screens. It travels as `notes` (`ModerationActionDto`, nullable, max 1000) and is stored as `moderationNotes`. `notes` is **internal only** (TTW-027 policy: `internalEvidence` / "Projection notes" are admin-only) and may hold remarks that must not reach the owner.
- `queueDesignDecisionEmail` (`apps/api/src/moderation/moderation-decision.service.ts:617`, dispatch around line 664) sends only `designId`, `designName`, `productName`, `firstName` (TTW-109). Its comment: "The email carries no moderation notes".
- The template (`apps/api/src/mail/templates/design-moderation-rejected.hbs`) and its mapping (`resolveOutboxMail`, `apps/api/src/mail/mail-outbox-templates.ts:149`) have no reason field.
- The decision row already has a **customer-safe** column, `ModerationDecision.customerExplanation` ("Customer-safe explanation only", `schema.prisma:1781`). The admin design/media endpoints never fill it: `DesignsService.updateModeration` (`designs.service.ts:636`) passes only `notes`, so the decision gets the generic template ("Your content was rejected under our content policy. You may edit and resubmit, or appeal if eligible.", `moderation.constants.ts`). Campaign rejections already fill it from a required `rejectionReason` (`campaigns.service.ts:1659`).
- `customerExplanationForOutcome` (`moderation.constants.ts:95`) silently replaces an override with the generic template when it is over 500 characters, has a decimal number, or contains `category:`, `categories above`, `maxscore` or words such as `hate`, `violence`, `sexual`. TTW-392's review noted that this silent replacement surprises admins (the appeal resolution message has the same behaviour).
- Appeals: the owner can appeal a `REJECTED` design within 14 days (TTW-027 policy). The current e-mail does not say so.
- Only design rejections send an e-mail. Media rejections send nothing (`queueDesignDecisionEmail` returns for non-`DESIGN` subjects); this ticket does not change that.

## Step 0 — Product decision (blocking)

Options put to the product owner; the decision is recorded here before any code.

- **(a) Separate field (recommended).** A new optional-then-required field "reason for the owner" typed by the admin at rejection, stored in the existing `ModerationDecision.customerExplanation`, distinct from the internal `notes`. No Prisma migration: the column exists.
- **(b) Reuse `notes`.** Rejected in the recommendation: `notes` is documented as internal and stores AI-flavoured or sensitive remarks; one text box would make every internal remark a message to the customer, with no moment where the admin decides what the owner reads.

**Decision (product owner, 2026-12-24):** option **(a)** confirmed ("Oui, option (a)") after the recommendation and the proposed answers to points 1-8 below were put to them; the proposed answers are applied as written. No separate answer was given per point.

Open points the decision must settle (proposed answers in brackets):

1. Option (a) or (b). [(a)]
2. Is the owner reason **required** at rejection or optional? [Required for a design rejection from the admin screens, since TTW-391 already forces an explanation; API: required when `status = REJECTED`, 400 otherwise; absent for Approve/Flag.]
3. Maximum length. [500 characters, the limit the safety filter already applies; the admin form shows a counter.]
4. What if the text trips the safety filter (decimal numbers, taxonomy words)? [Refuse with a 400 and a clear message so the admin rewrites it, instead of today's silent replacement by the generic text.]
5. Does the e-mail mention the appeal? [Yes, one sentence: the owner may appeal within 14 days; and the same text says they can edit and resubmit.]
6. Should the owner also see the reason on their screen (`apps/app`)? [Yes, but that screen belongs to TTW-393, which is in progress: the API exposes it, TTW-393 or a follow-up shows it. Not touched here.]
7. Flag, and appeal resolutions to `REJECTED` (`APPEAL_RESOLUTION`, which already accepts an optional `customerExplanation`): in or out? [Appeal resolution: in, same safe text rules, it already carries the field. Flag: out, no e-mail today.]
8. Media rejections send no e-mail today. [Out of scope.]

## Proposal (if option (a) is confirmed)

- **API contract.** `ModerationActionDto` gets `reasonForOwner?: string` (max 500, trimmed, required when `status = REJECTED`, forbidden otherwise). `notes` stays internal. `DesignsService.updateModeration` and the media equivalent pass it as `customerExplanation` to `recordAdminDecision`. Swagger text says: "Shown to the owner (e-mail, decision history); never put internal remarks here". `pnpm openapi:generate` and `openapi:check`.
- **Validation.** Same rules as `isSafeCustomerExplanationOverride`, applied **before** saving and answered with 400, not by silent replacement. Control characters and line breaks are normalised (one paragraph).
- **E-mail.** `queueDesignDecisionEmail` adds `reason` to the payload only for `REJECTED` decisions, taken from the decision's stored `customerExplanation` and only when it is the admin's own text, never the generic template (so the e-mail never repeats the standard sentence as if it were a personal reason). `resolveOutboxMail` passes it through `asScalarString`; the Handlebars template prints it with `{{reason}}` (double braces: escaped, never `{{{ }}}`). No new data goes to the outbox log: the payload is already redacted by `notification-redaction.helpers.ts`, to be checked by a test.
- **Exact e-mail text (English)**, subject unchanged ("Update on your design"):

  > Hi {{firstName}},
  > Your design **{{designName}}** for **{{productName}}** was not approved.
  > **Reason from our team:** {{reason}}
  > You can edit your design and submit it again. If you think this decision is wrong, you can appeal within 14 days.
  > Design ID: {{designId}}

  Without a reason (older rows, appeal resolution without text): the current paragraph is kept and the "Reason" line is omitted.

- **Admin screens (`apps/admin`).** The reject confirmation (shared `moderation-decision-actions.tsx`, TTW-391) gets a second field "Reason sent to the owner" (required, 500 characters counter, helper text "The owner will read this in an e-mail") next to the existing internal notes field. Designs list and detail; media gets the field only if decision 8 changes.
- **Rejected alternative:** reusing `notes`; sending the admin text raw with the filter's silent fallback; a new Prisma column (the existing one does the job).

## Invariants

- `notes` / `moderationNotes` / `internalEvidence` never reach the owner, in any e-mail, response or log.
- An owner-visible reason exists only when an admin typed it in the dedicated field and it passed the safety filter.
- The e-mail is still created in the same transaction as the decision and stays idempotent per decision (`dedupeKey`); a repeated rejection by an admin still sends nothing.
- The reason is HTML-escaped when rendered; no raw HTML is ever sent.
- No reason, name or e-mail address appears in application logs.
- TTW-393 files in `apps/app` are not touched.

## Implementation plan

1. Record the decision (step 0) and run the design review.
2. Write the failing tests (below) and show them failing.
3. DTO, service wiring, safety validation, outbox payload, template, Swagger, `openapi:generate`.
4. Admin reject form (second field), shared component and its two list/detail users.
5. Typecheck, lint (api, admin, types), related tests, API integration test, Playwright admin (own API on port 3102, `apps/api/.env.test`, `REDIS_DB=15`), manifest and `pnpm playwright:validate`.
6. Security review and independent implementation review until PASS; update this ticket.

## Test and observability plan

- Unit: `moderation-decision.service.spec.ts` (reason in the outbox payload for admin rejection and rejected appeal; absent for approve, flag, notes only; internal notes never in the payload), `mail-outbox-templates.spec.ts` and a template render test (reason printed, HTML such as `<script>` and `{{` escaped, line omitted when empty, appeal sentence present), DTO validation (required on reject, max 500, refused unsafe text, forbidden on approve/flag).
- Integration (`apps/api/test`, real Postgres + Redis, `.env.test`): admin rejects a design with an owner reason and internal notes, the outbox row holds the reason and not the notes; the message sent contains the reason; 400 without reason; 400 on unsafe text; owner endpoints never return `moderationNotes`.
- Playwright (`tests/e2e/admin/`): reject from the list and from the detail page with both fields; missing reason blocks Confirm; API error shown. Manifest entry and `pnpm playwright:validate`.
- Failure/retry: duplicate rejection sends nothing; mail failure leaves the outbox row retried as today.
- Logs: a test asserts the reason and notes are absent from logger output and from the redacted outbox log.

## References

- `apps/api/src/moderation/moderation-decision.service.ts:617` — current e-mail, no reason.
- `apps/api/src/mail/mail-outbox-templates.ts:149`, `apps/api/src/mail/templates/design-moderation-rejected.hbs` — mapping and template.
- `apps/api/src/moderation/moderation.constants.ts:49-107` — safety filter and generic texts.
- `apps/api/src/designs/designs.service.ts:636` — admin decision, passes only `notes`.
- `apps/api/src/designs/dto/moderation-action.dto.ts`, `apps/api/src/moderation/dto/resolve-appeal.dto.ts` — DTOs.
- `docs/moderation/ttw-027-interim-policy.md` — customer vs internal fields, appeal window.
- `docs/tickets/ttw-391-moderation-queues-ux.md`, `docs/tickets/ttw-392-moderation-appeals-admin-queue.md` — origin of this follow-up.

## Acceptance criteria

- [ ] Product decision recorded in this ticket before code.
- [ ] A rejected design e-mail shows the admin's owner reason, escaped, with the appeal sentence; the internal notes never appear anywhere owner-facing.
- [ ] Rejecting without an owner reason, or with unsafe text, is refused with a clear 400 and the admin screen shows it.
- [ ] Required quality gates pass with evidence recorded below (typecheck and lint for api, admin, types; `pnpm openapi:check`; related unit tests; API integration test; Playwright admin; `pnpm playwright:validate`).
- [ ] Swagger, generated contracts, docs (`07-notifications.md` / moderation policy customer fields) updated.
- [ ] Design review, security review and independent implementation review PASS.

## Out of scope

- Showing the reason on the owner's own screens in `apps/app` → TTW-393 or a follow-up.
- E-mail for media rejections or for flags.
- Translating the e-mail.

## Design review

Reviewer: the author, before coding, against the code read for this ticket (2026-12-24). Blast radius: `PATCH /admin/designs/:id/moderation` (new required field on REJECTED), `queueDesignDecisionEmail`, the rejection template, the admin reject form. Duplication check: the existing `customerExplanation` column and `isSafeCustomerExplanationOverride` are reused, no new column, no migration. Interfaces: see Proposal. Edge cases: appeal resolution (already carries an optional explanation), repeated rejection (deduped), generic copy never shown as a reason, media and flags untouched. Risks: other callers of the PATCH route (found and updated: four API e2e helpers, two Playwright specs). Verdict: go.

## Implementation reviews

**Review 1 (independent agent, security and correctness): FAIL, one blocking finding.**

1. Blocking: an appeal resolved to REJECTED without a text for the owner would print the generic copy as "Reason from our team". Fixed: the generic copy is never a reason (`queueDesignDecisionEmail`); test `does not present the generic copy of an appeal resolution as a personal reason` (seen failing, then passing).
2. Should-fix: control, zero-width and bidi characters were not normalised (a NUL byte gave a 500; a zero-width space hid a word from the filter). Fixed in `normalizeOwnerReason`; two tests added in `designs.service.spec.ts`.
3. Should-fix, not done: the shared filter matches words as substrings, so "whatever" (contains "hate") is refused with a clear 400. The filter predates this ticket and is shared with appeals and campaigns: left as is, to ticket if it annoys admins.
4. Should-fix, documented limit: a second rejection with a corrected reason stores the new reason but sends no second e-mail (the existing "an admin repeating a human decision sends nothing" rule, TTW-109).
   5-7. Nits: "required" is enforced by the DTO, not by the service (direct service callers unchanged); internal notes became optional on design rejections in the admin (the owner reason is the required one); "14 days" is written in the template, next to `APPEAL_WINDOW_MS` in the code.

**Review 2 (same reviewer, the two fixes): PASS.** Remaining nits: a comment of `normalizeOwnerReason` does not mention the cleaning; one comment is long.

## Verification evidence

Run 2026-12-24 in the worktree, base `main` c9e60bb.

- Unit tests failing first (14 failures, the feature did not exist), then passing: `npx jest src/designs src/mail src/moderation src/admin` in `apps/api`: 65 suites, 760 tests passed. New: `design-moderation-action.dto.spec.ts`, `design-moderation-rejected.template.spec.ts` (real template, escaping), cases in `mail-outbox-templates.spec.ts`, `moderation-decision.service.spec.ts`, `designs.service.spec.ts`.
- Admin component tests failing first (8 failures), then `pnpm --filter admin exec jest __tests__`: 34 suites, 338 tests passed.
- API integration (real Postgres `tamiym_workshop_test` and Redis): `design-moderation-owner-reason.e2e-spec.ts` (new: HTTP PATCH, 400 cases, reason in outbox and decision, notes absent, owner view, media refuses the field), `design-moderation-emails`, `moderation-appeals`: 16 passed. These were written after the code, not seen failing; the unit tests carry the red-first evidence.
- Playwright admin on my own API (port 3102, `apps/api/.env.test`, `REDIS_DB=15`, admin on 3003; the dev API on 3001 untouched): new `moderation-owner-reason.comprehensive.spec.ts` (real API and database: required field, refused wording gives a visible error and records nothing, accepted wording, decision and outbox row hold the reason and not the note), plus `moderation-queues` and `moderation-appeals`: 22 passed in the first run, the new one passed after allowing its intentional 400 console line. Manifest entry `ADMIN-MODERATION-OWNER-REASON`, `pnpm playwright:validate` passed.
- `pnpm --filter api typecheck`, `pnpm --filter admin typecheck`, `pnpm --filter @tamiym/types typecheck`: no error. Lint api, admin, types: 0 errors (existing warnings only). `pnpm openapi:generate` then `pnpm openapi:check`: passed.
- Existing callers updated for the new contract (reason required on REJECTED, nothing weakened): `design-moderation-resave` and `design-moderation-printed-text` helpers, `moderation-appeals` and `app/design-order` Playwright helpers, the two 391 queue tests (new field labels).
- Baseline debt, not from this ticket: 5 API e2e tests fail identically on `main` (`design-moderation-resave` x3, `design-moderation-printed-text` x2): their appeal-resolve helper sends no `notes`, required since TTW-392.
- Not run: `tests/e2e/app/design-order.spec.ts` (customer app, other session's area; only a request body changed).

## Completion summary

Shipped (not committed, nothing pushed): `reasonForOwner` (required on a design rejection, 500 characters, plain wording, stored as the decision's `customerExplanation`), shown in the rejection e-mail ("Reason from our team") with the appeal sentence, separate from the internal notes; admin reject form with the two fields (designs only); Swagger, shared types, manifest and docs updated; no migration. Deviations: the media form is unchanged (no e-mail); the requirement is enforced at the DTO, not in the service, so direct callers keep working. Follow-ups: owner's own screen should show the reason (TTW-393 area); the 5 baseline e2e failures above need their helper fixed; optional word-boundary matching in the safety filter; a second rejection does not re-send the e-mail.
