# TTW-392 — Add the admin moderation appeals queue

**Epic:** 8 — Client review delivery\
**Status:** In review\
**Risk:** High\
**Blocked by:** None\
**Blocks:** None

## Background

Admin half of TTW-150 (client review row 9.1, "Moderation appeals have no screens"). The customer half (appeal, follow, withdraw in `apps/app`) stays in TTW-150 and is out of scope here.

The admin API exists and is guarded by `moderation.manage` (`apps/api/src/admin/admin-route-permissions.ts:80-82`, `apps/api/src/admin/admin-moderation-appeals.controller.ts`):

- `GET /admin/moderation/appeals?status=` — plain array (no `page`/`limit`/`total`), oldest first, each row = appeal + its challenged `decision`.
- `GET /admin/moderation/appeals/:id` — appeal + `decision` (with `internalEvidence`).
- `POST /admin/moderation/appeals/:id/resolve` — `{ resolution: UPHELD | OVERTURNED, status?, notes?, customerExplanation? }` (`apps/api/src/moderation/dto/resolve-appeal.dto.ts`).

No admin screen calls it. Real rules (`apps/api/src/moderation/moderation-decision.service.ts:467-590`, `docs/moderation/ttw-027-interim-policy.md`): only `PENDING` appeals can be resolved (400); a reviewer cannot resolve an appeal of their own `ADMIN` decision (403); a concurrent resolution gives 409; `OVERTURNED` defaults to `APPROVED` or takes `status` (`APPROVED`/`REJECTED`/`FLAGGED`); `UPHELD` repeats the challenged outcome. Statuses: `PENDING`, `WITHDRAWN`, `UPHELD`, `OVERTURNED` (`ESCALATED` exists in the enum but nothing sets it yet).

Gaps found while reading, to settle in the design review:

1. The list is not paginated by the server, and rows carry no subject name, owner name or thumbnail.
2. The detail carries no subject data and no decision history (only the challenged decision; `resolutionDecisionId` is an id only).
3. `notes` is optional in the DTO; the "reason required" rule would exist only in the UI.

## Proposal

- New admin screens `apps/admin/app/admin/moderation/appeals/page.tsx` (queue) and `[id]/page.tsx` (detail), wrapped in `ModerationAccessGate`, with an "Appeals" tab in `moderation-queue-nav.tsx` (hidden without `moderation.manage`, like Designs and Media).
- Queue: status filter, pagination with `useLocalPage` + `Pagination`, explicit loading, empty and error states.
- Detail: contested item (design or media, link to its review page; campaign decisions link to the campaign review), original decision and its reason codes/notes, the owner's statement, history, and a resolve form (uphold / overturn, with new outcome when overturning), required reason, confirmation, visible error.
- Typed client `apps/admin/lib/moderation-appeals.ts`; `pnpm openapi:generate` if the API changes.
- API gaps: decided with the product owner (option B): a small API extension. `GET /admin/moderation/appeals` is paginated (`PageQueryDto` + `status`) and each row carries the owner and a subject summary (`type`, `id`, `label`, `currentStatus`); the detail adds the owner, the subject and the full decision history of the item (oldest first); `notes` is required on resolve (non-blank after trim, max 4000). New read service `ModerationAppealsAdminService`; resolving stays in `ModerationDecisionService` and the resolution rules are unchanged.

## Shared file (merge risk)

`apps/admin/components/moderation-queue-nav.tsx` is also edited by TTW-391 (counters on Designs/Media, session in parallel). Here the change stays minimal: one "Appeals" entry added to the `tabs` array, nothing reformatted or reordered. The designs/media pages and components are not touched. The two branches will be merged together and the conflict resolved then.

## Invariants

- Behaviour of the existing designs/media/campaigns queues is unchanged (TTW-391 works on them in parallel; only `moderation-queue-nav.tsx` is shared).
- An admin without `moderation.manage` sees neither the tab nor the screens, and no appeal request leaves the browser.
- Resolution rules stay those of the API; the UI invents none and never edits an old decision.
- Internal notes and `internalEvidence` are shown to admins only and never sent to owners.
- All text in English; theme tokens only.

## Implementation plan

1. Create this ticket and record the design review (this file). Done.
2. Tests first, shown failing: API unit (`moderation-appeals-admin.service.spec.ts`, `resolve-appeal.dto.spec.ts`, controller spec), Jest admin (`moderation-appeals.test.ts`), Playwright `moderation-appeals.comprehensive.spec.ts`. Done.
3. API: `ListAppealsQueryDto`, `ModerationAppealsAdminService`, required `notes`, controller and module wiring; `pnpm openapi:generate`. Done.
4. Admin: typed client `apps/admin/lib/moderation-appeals.ts`, queue page, detail page, "Appeals" tab. Done.
5. Gates, manifest entry, play the journey. Done (see evidence). Independent reviews: pending.

## Test and observability plan

- Unit/component (Jest, admin): status filter, page slicing, resolve payload (reason required, status only when overturning), error mapping (400/403/409), tab visibility by permission.
- Integration/e2e: Playwright, real API, no first-party mocks: admin rejects a design, the owner appeals through the real customer API, admin resolves it in the UI; second admin without `moderation.manage` sees no tab and no screen; independence (403) and already-resolved (409) messages.
- Failure, retry, concurrency: resolve button disabled while sending; 409 refreshes the detail.
- Logs, metrics, traces, alerts: nothing new. No tokens, cookies or PII in logs.

## References

- `apps/api/src/admin/admin-moderation-appeals.controller.ts` — admin routes.
- `apps/api/src/moderation/moderation-decision.service.ts:445-590` — list, detail, resolve.
- `docs/moderation/ttw-027-interim-policy.md` — appeals matrix.
- `docs/tickets/ttw-027-add-moderation-appeals-and-evidence-retention.md`, `docs/tickets/ttw-150-build-moderation-appeal-screens.md`.
- `apps/admin/components/moderation-queue-nav.tsx`, `moderation-access-gate.tsx`, `apps/admin/app/admin/moderation/media/page.tsx` — patterns to follow.

## Acceptance criteria

- [x] An admin with `moderation.manage` lists appeals by status, opens one and resolves it (uphold or overturn) with a required reason, after a confirmation; errors are visible.
- [x] Loading, empty and error states are explicit; pagination works.
- [x] An admin without `moderation.manage` sees no Appeals tab and gets the no-access screen, with no request sent.
- [x] Playwright: reject a design, appeal it, resolve it in admin, with real API calls.
- [x] Required quality gates pass with evidence recorded below (independent reviews still pending, see below).
- [x] Contracts and docs are updated where the API changes.

## Out of scope

- Customer screens (appeal, follow, withdraw) in `apps/app` → remains TTW-150 (to be reduced to the customer part).
- Escalation (`ESCALATED`), SLA jobs, evidence uploads, notifications → TTW-027 deferred items.
- Designs/media queue UX → TTW-391.

## Design review

Self-recorded by the implementing session on 2026-12-23, before coding; **an independent design review is still to be obtained** (high risk, `AGENTS.md`).

- **Blast radius:** read side of the admin appeals only. `listAppealsForAdmin` and `getAppealForAdmin` (used by nothing but the admin controller) move to the new `ModerationAppealsAdminService`; `resolveAppeal` and every writer are untouched. The only behaviour change is that `POST .../resolve` now answers 400 without a non-blank `notes` (was optional): callers are the new screen and two e2e tests, both updated.
- **Duplication check:** pagination reuses `PageQueryDto` and `paginate`; the screens reuse `useLocalPage`, `Pagination`, `ModerationAccessGate`, `ConfirmDialog`.
- **Interfaces:** see Proposal. List rows omit `internalEvidence`; the detail keeps it (admin only, as before). Owner fields are `id`, `email`, `firstName`, `lastName` (what the other admin lists already show).
- **Edge cases:** subject deleted (label and status null, screen says so); `CAMPAIGN` subjects link to the campaign review; `ESCALATED` exists in the enum but nothing sets it, so it has a badge but no filter tab; appeal already resolved or withdrawn (400/409) gives a plain message and reloads; reviewer independence (403) gives a plain message; owner message over 500 characters would be silently replaced by the API template, so the form refuses it.
- **Security:** route and screens need `moderation.manage`; the gate renders nothing, and so sends no request, until the right is known. Notes and evidence stay admin-only. No secrets in logs.
- **Risks:** the queue is oldest first (as the API always was), so on a database with many pending appeals the newest is on the last page. The resolve button is disabled while sending and the API claims the appeal atomically, so a double click has one effect.
- **Verdict:** proceed (self), independent review pending.

## Implementation reviews

Pending: independent design, security and implementation reviews are still to be run (not done by the implementing session).

## Verification evidence

Tests shown failing first: `pnpm exec jest` on the new API specs (module missing; `notes` not required), Jest admin (module missing), API e2e `moderation-appeals` (400 on a resolve without `notes`).

- `pnpm --filter api typecheck` — 0 errors. `pnpm --filter api lint` — 0 errors, 16 warnings (none in the files of this ticket).
- `pnpm --filter admin typecheck` — 0 errors. `pnpm --filter admin lint` — 0 errors, 24 warnings (none in the files of this ticket).
- `pnpm --filter admin test` — 31 suites, 287 tests passed (includes `moderation-appeals.test.ts`, 15 tests).
- API unit: `jest src/moderation src/admin/admin-moderation` — 76 passed.
- API e2e (real Postgres, production AppModule): `moderation-appeals.e2e-spec.ts` and `admin-campaign-moderation-permissions.e2e-spec.ts` — 70 passed (queue page and filter, owner and subject, history order, 400 on a bad status, 400 without notes, overturn).
- `pnpm openapi:generate` run, `pnpm openapi:check` — passed. `pnpm playwright:validate` — passed (entry `ADMIN-MODERATION-APPEALS`).
- Playwright, real API and database, no first-party mock: `playwright test tests/e2e/admin/moderation-appeals.comprehensive.spec.ts --project=setup --project=chromium-admin` — 3 of 3 passed: "reject a design, then resolve the appeal in admin", "an admin cannot resolve the appeal of their own decision", "an Admin manager sees no Appeals tab and no access by URL".
- How it was run: production builds of api, web, app, admin; the developer's dev API already held port 3001 (dev database), so the run used the API on port 3101 with the admin rebuilt against it (`PORT=3101 PLAYWRIGHT_API_URL=http://localhost:3101`), on the shared `tamiym_workshop_test` database. Three appeals left pending by failed runs of this spec were set to `WITHDRAWN`.

Not verified: no visual review of the new screens at mobile widths and no axe accessibility run on them; no run of the whole Playwright suite.

## Completion summary

Shipped (not committed, nothing pushed): admin queue `/admin/moderation/appeals` (status tabs, pagination, loading/empty/error states) and detail `/admin/moderation/appeals/[id]` (contested item with link to its review page, original decision with reason codes and internal notes, owner's message, decision history, resolve form with required reason, optional owner message, new outcome when overturning, confirmation, visible errors), "Appeals" tab, and the API extension described in Proposal. The API change makes the reason required on resolve.

Deviations from the plan: API extended (option B) instead of front-only; the Playwright journey reads the decision id from the database because customers have no way to list decisions yet (customer screens are TTW-150); the rejection is made by the seeded approver and the resolution by the primary admin because of the independence rule.

Follow-ups:

- Customer side (appeal, follow, withdraw in `apps/app`) stays in TTW-150: reduce that ticket to the customer part. It will also need an owner route that exposes the appealable decision id.
- Independent design, security and implementation reviews (high risk).
- Merge note: `apps/admin/components/moderation-queue-nav.tsx` is also edited by TTW-391; this branch adds one line to the `tabs` array.
- The queue shows oldest first; a "newest first" toggle or a search by item or owner could help once there are many appeals.
- `ESCALATED` has no workflow yet (TTW-027 deferred).
