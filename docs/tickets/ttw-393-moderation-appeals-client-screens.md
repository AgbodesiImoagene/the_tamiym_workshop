# TTW-393 — Add the customer moderation appeal screens

**Epic:** 8 — Client review delivery\
**Status:** In review (code done, not committed)\
**Risk:** High\
**Blocked by:** None\
**Blocks:** None

## Background

Customer half of TTW-150 (client review row 9.1, "Moderation appeals have no screens"). The admin half is done in TTW-392. Today an owner whose design is rejected sees a red "Rejected" badge on `apps/app/app/dashboard/design/page.tsx` (`MODERATION_BADGE`, line 16) and nothing else: no reason, no way to appeal.

**Mock-up (step 0, checked 2026-12-23).** No Figma capture shows this journey. The 54 captures in `revue-client/screenshots/` cover the dashboard, product list, design workshop, checkout, orders (My Designs, with a status chip per design), fundraiser and the public site. None shows a rejection, a reason, an appeal form, an appeal status or a withdraw action, and `revue-client/client-message-open-questions.md` has no question on it (only the 14-day retention, item 15). `docs/tickets/ROADMAP.md` has no pending client decision on appeals either. The product owner decided on 2026-12-23 to **reuse the existing screens and components, with no new mock-up**; a written description of the screens is validated before any code (see Proposal). This is a recorded deviation from "Figma is the reference".

**Owner API, real rules** (`apps/api/src/moderation/moderation-appeals.controller.ts`, `moderation-decision.service.ts:255-420`, `docs/moderation/ttw-027-interim-policy.md`):

- `GET /moderation/appeals` (own appeals, newest first, no pagination), `GET /moderation/appeals/:id`, `POST /moderation/appeals` `{ decisionId, statement }` (throttled 10/min), `POST /moderation/appeals/:id/withdraw` (throttled 20/min). Owner views omit `internalEvidence`.
- Create: statement required, trimmed, max 2000 characters (`APPEAL_STATEMENT_MAX_CHARS`); the decision must exist (404), belong to the caller (`assertOwner`), be the **latest** decision of its subject, have outcome `REJECTED` or `FLAGGED`, be at most 14 days old (`APPEAL_WINDOW_MS`) (400 each), and have no `PENDING` appeal (409, also from the partial unique index).
- Withdraw: only the owner (403), only while `PENDING` (400).
- Statuses: `PENDING`, `WITHDRAWN`, `UPHELD`, `OVERTURNED` (`ESCALATED` exists, nothing sets it). A pending appeal is auto-withdrawn when the content is edited or a new AI decision lands. A pending appeal does not make the content public or sellable.

**Gap found: the owner cannot reach the decision id.** The appeal needs `decisionId`, but no owner route returns it: the design list and detail (`apps/app/lib/designs.ts`) carry only `moderationStatus`; there is no reason either (the `customerExplanation` and `reasonCodes` are only on a decision that already has an appeal). TTW-392 noted the same ("customers have no way to list decisions yet"; its Playwright reads the id from the database). So this ticket needs a small API extension.

## Proposal

Scope (to validate): **designs only**. Media and campaign decisions are out of scope for now: the fundraiser area is postponed and hidden behind a switch (client: not a priority), and the app has no media screen of its own. The API stays generic, so media can be added later.

1. **API (small extension, option decided at design review).** Give the owner, on the design routes already used by `apps/app` (list and detail), a `moderation` block for a `REJECTED` or `FLAGGED` design: `{ decisionId, outcome, customerExplanation, decidedAt, appealableUntil, appeal: { id, status } | null }`, built only from the latest decision, with `customerExplanation` and no `internalEvidence`, notes or reason codes. Alternative to weigh: a new `GET /moderation/appealable?subjectType=DESIGN`. Preferred: the block on the design routes, one request, no new route. `pnpm openapi:generate` and `pnpm openapi:check`.
2. **My Designs page (existing, `apps/app/app/dashboard/design/page.tsx`).** On a rejected or flagged card: the reason in plain English, and either an "Appeal" button (opens a dialog), or the appeal status (Pending / Upheld / Overturned / Withdrawn) with a "Withdraw appeal" button while pending, or "Appeal window closed" after 14 days. No new route unless the design review asks for one. Reuse the app's `Badge`, dialog/confirm components and tokens.
3. **Appeal dialog.** One field (statement, 1–2000 characters, counter), Zod + React Hook Form, "Send appeal" disabled while sending, visible API errors (400 window or not latest, 403, 404, 409 already appealed, 429), then the card shows the pending state.
4. **Follow and withdraw.** Status after resolution (Upheld: still rejected; Overturned: new outcome), the owner's explanation from the admin when there is one; withdraw with a confirmation, 400/409 messages if it was resolved meanwhile.
5. **Typed client** `apps/app/lib/moderation-appeals.ts` (+ Zod schemas), React Query keys, explicit loading, empty, error and not-authorised (401/403) states.

Rejected alternatives: a separate "Appeals" menu entry and list page (extra navigation nobody designed; the list API is there if the design review wants it); building new mock-ups ourselves; also doing media now.

## Invariants

- Behaviour of the admin queue (TTW-392), the appeal rules and the policy (`ttw-027-interim-policy.md`) is unchanged; the UI invents no rule, no deadline and no status.
- An owner only sees and acts on their own designs and appeals; `internalEvidence`, admin notes and reason codes never reach the owner.
- A rejected design stays not orderable while an appeal is pending (existing behaviour).
- All text in English; theme tokens only; no button without a wired action.
- Out of scope but untouched: the rejection reason in the user e-mail (TTW-109 area), bulk actions.

## Implementation plan

1. Design review recorded below (security: ownership, data exposure, throttling; the API extension).
2. Tests first, shown failing: API unit/e2e for the `moderation` block (owner only, no internal data, window, existing appeal); Jest app for the client, schemas, dialog, card states; Playwright `tests/e2e/app/` "reject a design in admin, appeal as the owner, resolve in admin, owner sees the result", plus withdraw and a second user who sees nothing; `docs/playwright/prd-test-manifest.json`.
3. API extension, then `pnpm openapi:generate` / `pnpm openapi:check`.
4. App client, dialog, card states, withdraw.
5. Gates, play the journey in the browser (own API on port 3101, `apps/api/.env.test`, `REDIS_DB=15`; the dev API on 3001 is not touched), independent security and implementation reviews.
6. Update this ticket and TTW-150 (reduce or close).

## Test and observability plan

- Unit/component (Jest app): schema (empty, whitespace, 2001 characters), client error mapping, dialog (validation, double submit, 409/400/429), card states (none, appealable, pending, resolved, expired).
- Integration/e2e: API e2e on the extension (another user gets no data; `APPROVED` has no block; expired window; latest-decision rule). Playwright with the real API, no first-party mock: admin rejects, owner appeals, admin resolves, owner sees the outcome; owner withdraws a pending appeal; a second owner cannot see or withdraw it.
- Failure, retry, concurrency: double click, appeal withdrawn by an edit while the dialog is open, resolved while the owner looks, window closing between display and send.
- Logs, metrics, traces, alerts: nothing new. No statement text, tokens, cookies or PII in logs.

## References

- `apps/api/src/moderation/moderation-appeals.controller.ts`, `moderation-decision.service.ts:255-420`, `dto/create-appeal.dto.ts`, `moderation.constants.ts` — real rules.
- `docs/moderation/ttw-027-interim-policy.md` — appeals matrix, availability while pending.
- `docs/tickets/ttw-027-add-moderation-appeals-and-evidence-retention.md`, `ttw-392-moderation-appeals-admin-queue.md`, `ttw-150-build-moderation-appeal-screens.md`.
- `apps/app/app/dashboard/design/page.tsx`, `apps/app/lib/designs.ts` — screen and client to extend.
- `tests/e2e/admin/moderation-appeals.comprehensive.spec.ts` — the admin half of the journey.

## Acceptance criteria

- [ ] An owner sees that a design was rejected or flagged, with the reason meant for them.
- [ ] They can appeal with a message (1–2000 characters), follow the status through to Upheld or Overturned, and withdraw while it is pending.
- [ ] Window closed, appeal already open, not the latest decision, other owner, throttling: each gives a clear message, none is hidden.
- [ ] Loading, empty, error and not-authorised states are explicit; no internal data reaches the owner.
- [ ] Playwright: reject a design in admin, appeal as the owner, resolve in admin, owner sees the result; manifest updated and `pnpm playwright:validate` passes.
- [ ] Required quality gates pass with evidence recorded below; security and implementation reviews PASS.
- [ ] Swagger/OpenAPI and docs updated for the API extension.

## Out of scope

- Media and campaign appeals in the app (fundraiser postponed) → later ticket.
- Rejection reason in the user e-mail, bulk actions, evidence uploads, escalation, notifications → TTW-027 deferred items.
- New mock-up from the client: asked for later if they want a different layout.

## Design review

Self-recorded on 2026-12-24 by the implementing session, **during** implementation (the plan was validated by the product owner on 2026-12-23 before any code; a separate design-only review was not run). The independent review below covers security and implementation.

- **Blast radius:** read side of `GET /designs` and `GET /designs/:id` (new `moderation` field), nothing written. `findOne` stays untouched because nine internal callers use it; the route uses the new `findOneWithModeration`. Appeal rules, admin screens and the policy are unchanged.
- **Interfaces:** `moderation` is `null` unless the latest decision is `REJECTED`/`FLAGGED`, or resolved an appeal (so the owner still reads the outcome of an accepted appeal). Fields: `decisionId`, `outcome`, `customerExplanation`, `decidedAt`, `appealableUntil`, `canAppeal`, `appeal {id,status,createdAt}`. No reason codes, notes or `internalEvidence`. Option chosen: block on the design routes, no new route.
- **Duplication check:** reuses `Dialog`, `ConfirmDialog`, `Textarea`, `Badge` from `@tamiym/ui`, `apiClient`, React Query key `['my-designs']`, the existing My Designs page.
- **Edge cases:** window closed (verdict still shown, no button); appeal pending (no Appeal, Withdraw offered); withdrawn (appealable again); upheld (final, see decisions); overturned (design approved, outcome and explanation shown); 400/403/404/409/429 messages; list 401/403/other error states; double click on Send; owner-only filter in the view.
- **Risks:** one extra query pair per page of designs (two `findMany`, ids of the page only).
- **Verdict:** proceed.

## Implementation reviews

Independent read-only review (fresh sub-agent, 2026-12-24), charters security and implementation/tests.

- **Security: PASS with corrections.** No leak found (select lists, `toOwnerDesign`, e2e asserts no internal text), owner filter on appeals, React text nodes only, throttling on create/withdraw. Fixed: `ownerDesignViews` now filters on the owner's designs itself (defence in depth), with an e2e assertion.
- **Implementation/tests: PASS with corrections.** Fixed: e2e for several designs, a flag, an upheld appeal, list isolation; 403 on the designs list has its own message (+ test); a 409 on withdraw has its own wording (+ test); `break-words` on the reason. Kept as nits: tie-break of "latest decision" (`createdAt desc, id desc` in the view, `createdAt desc` in `createAppeal`; same timestamp is practically impossible); the appeal dialog can be closed while sending (no double send, closes on success); old zinc colours of the existing page left as they are.
- Not re-reviewed after the fixes (small, covered by the tests listed below).

**Final independent review (fresh sub-agent, 2026-12-24, on the whole diff including "upheld is final"): PASS with corrections, no blocking finding.** Earlier fixes confirmed applied; no leak; the two repaired e2e specs only gained setup data, no assertion changed; admin TTW-392 untouched. Fixed: the owner view now uses the same test as `createAppeal` for "upheld" (any upheld appeal resolved by the decision). Noted: the upheld-is-final check in `createAppeal` applies to media and campaign decisions too (consistent with the policy, documented there). Kept as nits: duplicated error cast in `page.tsx`.

## Decisions of the product owner

- **2026-12-24: an upheld appeal is final.** The decision that upheld it cannot be appealed again. API: `createAppeal` answers 400 ("An upheld appeal is final…") when an `UPHELD` appeal was resolved by that decision; the owner view gives `canAppeal: false`; the card says "This decision is final". Policy doc updated. A withdrawn appeal can still be replaced by a new one within the window.
- No client mock-up exists for this journey (see Background); layout may change if the client sends one.

## Verification evidence

Tests shown failing first: API e2e `design-owner-moderation` (no `moderation` field), Jest `__tests__/moderation/*` (modules missing), page tests (no error state, no panel).

- `pnpm --filter api typecheck` — 0 errors; `pnpm --filter api lint` — 0 errors (14 warnings, none in these files).
- `pnpm --filter app typecheck` — 0 errors; `pnpm --filter app lint` — 0 errors, 1 warning (unused `useMemo` in `fundraiser/page.tsx`, not mine). `pnpm --filter @tamiym/types typecheck` — 0 errors.
- API unit `jest src/designs src/moderation` — 19 suites, 366 passed. App `pnpm --filter app test` — 94 suites, 1016 passed, after fixing `hover-effects` (my sign-in link needed a hover style); 31 passed in `__tests__/moderation` + hover after the review fixes (full app suite not re-run after the last small fixes).
- API e2e (real Postgres): `design-owner-moderation` 3 passed; with `moderation-appeals`, `admin-email-change`, `admin-money-permissions`: 110 passed.
- `pnpm openapi:generate`, `pnpm openapi:check` — passed (description of the design routes; `packages/types` regenerated). `pnpm playwright:validate` — passed (entry `APP-MODERATION-APPEALS`).
- Playwright, real API and database, no first-party mock, API on port 3101 (`REDIS_DB=15`, `NEXT_PUBLIC_API_URL=http://localhost:3101/v1`), production builds: `tests/e2e/app/moderation-appeals.comprehensive.spec.ts` 3 of 3 passed ("reject in admin, appeal as the owner, resolve in admin, the owner sees the result"; withdraw and appeal again; another customer cannot read, appeal or withdraw). Admin spec `moderation-appeals.comprehensive.spec.ts` 3 of 3 still passes. Screenshots of the dialog and the pending card looked right (desktop only).
- Two API e2e specs were already red on `main` (`c9e60bb`, 5 tests) and are fixed here, test setup only: `design-moderation-printed-text` created its admin without a role (403 on every admin call, seen as a 500 inside the screening stub), so it now gets `SUPER_ADMIN_ROLE_ID`; `design-moderation-resave` posted `resolve` without `notes`, which TTW-392 made required, so it now sends a reason. No assertion changed. Both specs: 47 passed.

After the review fixes: api and app rebuilt, Playwright again: app spec 3 of 3 and admin spec 3 of 3 passed (the admin "own decision" test needed a rerun after a 429 on the login limiter, triggered by the many runs; it passed alone). Full app Jest suite: 94 suites, 1018 passed (it must run without `NEXT_PUBLIC_API_URL` pointing at the test API, otherwise 6 suites fail on the URL).

Not verified: the independent review was not repeated after the fixes; no mobile-width or axe check; the whole Playwright suite was not run.

## Completion summary

Shipped (not committed): owner `moderation` block on the design routes; My Designs shows the customer-safe reason, an Appeal dialog (Zod + React Hook Form, 1–2000 characters), the appeal status through Upheld/Overturned/Withdrawn, withdraw with confirmation, window-closed text, and explicit error states for the list. Typed client `apps/app/lib/moderation-appeals.ts`.

Deviations: no mock-up (decided by the product owner); designs only (media and campaigns later); the owner view of the decision id is on the design routes instead of a new route.

Follow-ups: media/campaign appeals in the app; TTW-150 can be closed once this is merged.

Upheld-is-final change (2026-12-24): tests first, shown failing (unit `createAppeal refuses a decision that upheld an earlier appeal`, e2e `design-owner-moderation`, Jest panel "final"); then `jest src/moderation src/designs` 367 passed, API e2e `design-owner-moderation`, `moderation-appeals`, `design-moderation-resave` 35 passed, Jest `__tests__/moderation` 29 passed. The Playwright journeys were not re-run for this change (they never uphold an appeal).
