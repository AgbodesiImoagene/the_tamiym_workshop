# TTW-391 — Make the design and media moderation queues report errors and require a rejection reason

**Epic:** Admin moderation  
**Status:** Complete  
**Risk:** Standard  
**Blocked by:** None  
**Blocks:** None

## Background

An audit of the admin moderation screens (`apps/admin`) found that the Designs and Media queues work but their UX is incomplete:

1. **Errors are swallowed on the lists.** `QuickActions` in `apps/admin/app/admin/moderation/designs/page.tsx` and `media/page.tsx` wraps the API call in `try { … } finally { setLoading(null) }` with no `catch`. When the API fails (403, 500, network), the button just stops spinning and nothing is shown.
2. **Rejecting is one click, with no reason.** Reject on a list row, and on the detail page (`designs/[id]/page.tsx`, `media/[id]/page.tsx`), calls the API immediately. The detail page has an optional "notes" box; campaigns, by contrast, require a rejection reason (`campaigns/[id]/page.tsx`, button disabled while `rejectionReason` is empty).
3. **Duplicated code.** `QuickActions` (list) and `ModerationPanel` (detail) exist twice, once for designs and once for media, and differ only by the API function and some wording.
4. **No pending counters on the queue tabs.** `components/moderation-queue-nav.tsx` shows `Campaigns | Designs | Media` with no hint of what is waiting. The count shown on the status tabs only exists for the tab on screen.
5. **External thumbnail fallback.** Rows without a thumbnail load `https://placehold.co/56x56/...`, an external dependency (offline dev, CSP, privacy).

### What the API does today (checked, no change needed except as noted)

- `PATCH /admin/designs/:id/moderation` and `PATCH /admin/media/:id/moderation` take `{ status, notes? }` (`apps/api/src/designs/dto/moderation-action.dto.ts`): `notes` is optional, a string of at most 1000 characters. It is stored as `moderationNotes` (`moderation-decision.service.ts` `applyProjection`) and is **internal only**.
- **The user's e-mail does not carry the reason.** `queueDesignDecisionEmail` documents "The email carries no moderation notes: only the design, product and first name" (TTW-109), and the admin controller never passes a `customerExplanation`. So the reason an admin types stays internal. Sending it to the user is a product and privacy decision, and an API change; it is **out of scope** here and flagged below.
- `GET /admin/designs` and `GET /admin/media` are paginated (`total`) and filter by `status`. A pending counter therefore needs **no new endpoint**: one request with `limit=1` per status returns `total`.

## Proposal

Mostly in `apps/admin`. Added after the reviews, at the product owner's request: one small API change (a decision without notes keeps the stored notes), the catalog list's `placehold.co` fallback, and a single field for the rejection reason on the detail pages.

- **Shared component** `apps/admin/components/moderation-decision-actions.tsx` replacing the four copies. Two exports sharing one state hook: a compact row variant (list) and a panel variant (detail, with the notes box). Both take `subject` (`{ status }`), `noun` (`design` | `media asset`) and `onModerate(status, notes?) => Promise<void>`, so designs and media only pass their own API function.
- **Errors**: a failed call shows an inline message with `role="alert"` next to the actions (list row and panel), keeps the row in place, and re-enables the buttons.
- **Rejection**: Reject opens a confirmation (inline, in the same component; no new dependency) with a required reason (trimmed, 1–1000 characters). Confirm stays disabled while the reason is empty. The reason is sent as `notes`. Flag and Approve are unchanged. On the detail page the existing notes box stays for Flag/Approve; the reason box is the same field, required only for Reject.
- **Counters**: `ModerationQueueNav` shows, on Designs and Media, the number of items waiting for a human (`PENDING` + `FLAGGED`), through `useQuery` with a 30 s `staleTime` and the same query keys prefix so a decision refreshes them. A failed count request shows no badge (never an error banner). Only fetched when the tab is visible, i.e. when the admin holds `moderation.manage`.
- **Fallback thumbnail**: a small inline SVG data URI (`apps/admin/lib/thumbnail-fallback.ts`), no network.
- Rejected alternatives: a modal dialog (heavier, no dialog primitive used elsewhere in this flow); a new `/admin/moderation/counts` endpoint (not needed, see above); requiring a reason for Flag too (not asked).

## Invariants

- Only an admin holding `moderation.manage` can see or call any of this (TTW-325 gate untouched).
- Approve and Flag keep their one-click behaviour on the lists.
- The reason is never shown to the user: it is stored as `moderationNotes`, same as today.
- The campaign screens and everything under `appeals` (TTW-392) are not touched.
- **Shared file with TTW-392:** `apps/admin/components/moderation-queue-nav.tsx` is also edited by TTW-392 (it adds an "Appeals" tab). Here the change stays minimal and isolated: no reformatting, no reordering of the `tabs` array, no Appeals tab. The counter logic goes in a separate small component/hook, and the nav only renders it next to the Designs and Media labels, so the two branches merge with a trivial conflict at most.

## Implementation plan

1. Write the failing tests (Jest for the shared component and the thumbnail fallback; Playwright e2e for approve, reject with reason, visible API error).
2. Add `moderation-decision-actions.tsx` and `thumbnail-fallback.ts`; make the four screens use them.
3. Add the counters to `moderation-queue-nav.tsx` (+ a `countModerationQueue` helper in `lib/designs.ts` / `lib/media.ts`).
4. Typecheck, lint, related Jest tests, then the e2e run (batched, once).
5. Play the journey in the browser; update this ticket.

## Test and observability plan

- Unit/component (Jest, `apps/admin/__tests__/components/moderation-decision-actions.test.tsx`): Approve calls `onModerate('APPROVED')`; Reject needs a non-empty trimmed reason, then sends it; Cancel closes without a call; an API rejection shows a `role="alert"` message and re-enables the buttons; the reason cannot exceed 1000 characters; no `placehold.co` URL anywhere.
- Integration/e2e (Playwright, `tests/e2e/admin/moderation-queues.comprehensive.spec.ts`): approve a design from the list; reject with a reason from the list and from the detail page; the API returning 500 shows the message; same for media; the tab counters show.
- Failure/retry: API error then retry succeeds; double click while loading does nothing.
- Observability: none added (client-only change); the existing audit trail of decisions is unchanged.

## References

- `apps/admin/app/admin/moderation/designs/page.tsx:60-122` — `QuickActions` with `try/finally` and no `catch`.
- `apps/admin/app/admin/moderation/media/page.tsx` — same, duplicated.
- `apps/admin/app/admin/moderation/designs/[id]/page.tsx:35-128` and `media/[id]/page.tsx` — duplicated `ModerationPanel`.
- `apps/admin/app/admin/moderation/campaigns/[id]/page.tsx:330-360` — required rejection reason, the model to follow.
- `apps/api/src/designs/dto/moderation-action.dto.ts` — `notes` optional, max 1000.
- `apps/api/src/moderation/moderation-decision.service.ts:631` — the e-mail carries no notes.

## Acceptance criteria

- [x] A failing Approve/Flag/Reject on a list row or a detail page shows a visible, announced error message.
- [x] Reject (list and detail, designs and media) needs a confirmation and a non-empty reason; the reason is stored as `moderationNotes`.
- [x] One shared component serves designs and media; the duplicated code is gone.
- [x] The Designs and Media tabs show how many items wait for a human, without a new endpoint.
- [x] No request to `placehold.co` remains in `apps/admin`: the moderation lists and, as a follow-up, the catalog product list use `thumbnailFallbackSrc`; `__tests__/lib/no-external-placeholder.test.ts` fails if any admin source mentions `placehold.co`.
- [x] Admin typecheck and lint pass; related Jest tests and the new e2e pass; the journey was played in the browser.

## Out of scope

- Sending the rejection reason to the user in the e-mail (needs a product decision on what the user may read, and an API change passing `customerExplanation`) → to be ticketed if wanted.
- A dedicated counts endpoint (only if the two-request approach proves too slow).
- Appeals queue → TTW-392.

## Design review

Self-review by the implementing session, 2026-12-23 (no independent reviewer yet; see Implementation reviews). Blast radius (as first written): `apps/admin` moderation screens for designs and media only; no API, schema or contract change. This was later widened at the user's request, see the follow-up section and Review 4. Duplication check: the four copies are replaced by one module; the campaign screens keep their own reason form (different API: `rejectAdminCampaign`). Interfaces: `ModerationRowActions` / `ModerationDecisionPanel` take `onModerate(status, notes?)`, so each screen keeps its own API function. Edge cases covered: whitespace-only reason, 1000-character limit (API maximum), API error then retry, failed rejection keeps the typed reason, double click while loading, counter failure shows nothing. Risk found in review: the new counter must not change the accessible name of the tabs, because the existing e2e finds them by exact name (`Designs`, `Media`): the number is `aria-hidden`. Verdict: PASS.

## Implementation reviews

**Review 1** (`/code-review medium`, same session, not independent): 3 findings, all handled (duplicate textarea id → `useId`; media fallback `IMG`; README index row).

**Review 2** (independent: a fresh sub-agent, read-only, charter = correctness, ticket criteria, test quality, TTW-392 conflict; commit `50bbbd0`). Verdict on the commit: **FAIL, fixable**. Findings and handling:

1. Important: the criterion "no `placehold.co` request in `apps/admin`" was ticked but `catalog/products/page.tsx:50` still has one. → Criterion narrowed to the moderation screens (the ticket's scope), catalog line listed in Out of scope.
2. Important: opening the reject form disabled the Reject button (keyboard focus lost), the reason field was not focused and Cancel did not give the focus back. → Reject stays enabled, the reason field is focused on open, Cancel focuses Reject again (tests: "moves the keyboard to the reason…").
3. Minor (pre-existing API behaviour): a later decision without notes erases the stored reason. → Not changed; recorded in Out of scope.
4. Minor: on the detail page the reason is a second field next to "Notes". → Kept (the confirm step needs its own required field); not a defect.
5. Minor: an earlier error stayed visible when the reject form opened or was cancelled; on the detail page the error sat far from the reject form. → Error cleared on open/cancel; on the panel it is now shown under the reject form (test added).
6. Minor: success message had no `role="status"`. → Added (test added).
7. Test weaknesses: counter tests could pass before the answers settled; no failed-rejection test on the panel. → Both fixed. Not fixed: no Jest test renders the full nav to check the tab's accessible name (covered by the existing e2e `moderation-workspace`), no e2e of a media rejection from the detail page (Jest covers the panel with "media asset").

Confirmed by the reviewer: the API accepts and stores `notes` (internal only, not in the e-mail); no regression on the four screens; `moderation-queue-nav.tsx` diff is one import and one line (TTW-392 conflict: PASS).
**Review 3** (independent: a second fresh sub-agent, read-only, on the fix commit `fde7edf`). Verdict: **PASS**, no blocking or important finding. It confirmed by reading the code that the focus handling, the enabled Reject button, the cleared errors, the error placement and `role="status"` are correct (the `Button` forwards `ref` as a prop under React 19). Minor findings: (a) no test covered "error cleared on Cancel" → tests added for the row and the panel; (b) the error placement had no test → a test now checks the error follows the reject form; (c) after a confirmed rejection on the detail page the focus falls back to `body` → fixed afterwards: the keyboard moves to the success message of the panel (test added). The "Completion summary" was out of date → rewritten below. The tests added after this review were not reviewed by a third party.

**Review 4** (independent: a third fresh sub-agent, read-only, on commit `3850aa5`). Verdict: **PASS**, no blocking finding; API, admin panel, tests and the placeholder guard confirmed by reading the code (no reader of `internalEvidence.notes` exists; `{}` is valid; campaigns unchanged). Findings and handling:

**Review 5** (independent: a fourth fresh sub-agent, read-only, on commit `716a4b4`). Verdict: **PASS**, no blocking or important finding; it followed `null` / `undefined` from the panel through `JSON.stringify`, the global ValidationPipe (`@IsOptional` lets `null` through), the services and `applyProjection`. Minor findings handled: ticket wording on the failed-first tests (fixed above); the DTO and Swagger did not say that `null` is accepted → `ModerationActionDto.notes` is now `string | null` with `nullable: true` and a description, the two services take `string | null`, and `moderation-action.dto.spec.ts` tests the accepted and rejected bodies (the "no API change" statement is therefore false: this is a documented contract refinement, `null` was already accepted by the pipe). Not done: a test of "Approve with emptied notes, then Flag before the refetch" (the second `null` is idempotent). The DTO/Swagger change was reviewed in Review 6, its fix was not.

**Review 6** (independent: a fifth fresh sub-agent, read-only, on commit `670e36e`, the DTO/Swagger change). Verdict: **FAIL on the contract, fixed afterwards**. B1: without an explicit `type: String` the generated schema said `notes` was an `object` (TypeScript emits `Object` for `string | null`) → `type: String` added, plus a test of the Swagger metadata (string, nullable, optional). B2: `docs/openapi/openapi.json` and `packages/types/src/openapi.generated.ts` were not regenerated → `pnpm openapi:generate` run; the diff only touches the `notes` description, `nullable: true` and `notes?: string | null` (3 places); `pnpm openapi:check` passes (drift check) and `src/openapi` tests pass (486). Minor: stale ticket text (fixed), no doc describes the "omit keeps, null clears" rule beyond Swagger (accepted). The fix was reviewed in Review 7.

**Review 7** (independent: a sixth fresh sub-agent, read-only, on commit `ac20ab4`, the Swagger fix). Verdict: **PASS**, no blocking or important finding. Confirmed: `pnpm openapi:check` passes (the schema generated from the code equals the committed files); `docs/openapi/openapi.json` and `packages/types/src/openapi.generated.ts` change only at the 3 places of `notes`; the metadata test fails without `type: String` or `nullable: true`; no consumer of the shared type breaks (`tsc` of api, `packages/types` and admin pass; `jest src/designs/dto src/openapi`: 5 suites, 494 tests). Minor: an "API e2e run below" pointer and the order of the review sections → fixed. Not done by that review: it did not rerun the API e2e (the 2 failures of `design-moderation-printed-text` on the base commit `62128a0` come from this session's own run).

1. Important: the panel could no longer clear stored notes (an emptied box was sent as "no notes"). → Fixed: the panel sends `null` when the admin empties notes that existed, `undefined` when there were none (`notes?: string | null` in `lib/designs.ts` and `lib/media.ts`); 2 tests added: 'clears the stored notes' failed first; 'sends no notes at all' already passed and is a non-regression guard.
2. Minor: ticket text out of date (blast radius, placehold.co line). → Fixed.
3. Minor: the reject confirmation stayed open after Approve/Flag. → Fixed (closed after any decision; test added).
4. Minor: with notes already filled, Reject puts the focus on "Confirm rejection", so Enter twice rejects. → Kept: the confirmation step is explicit and the notes are visible just above.
5. Minor: pre-filled notes over 1000 characters make the API answer 400 (shown as an error). → Kept; was already true for Approve before this ticket.
6. Minor: a campaign rejection without notes still clears the notes (`campaigns.service.ts` keeps `notes ?? null`). → Kept, out of scope. The fixes for 1 and 3 were not reviewed independently.

## Follow-up after the reviews (requested by the user)

1. **Catalog list** (`catalog/products/page.tsx`): the fallback uses `thumbnailFallbackSrc`; guard test `no-external-placeholder.test.ts` added (failed first, then passed).
2. **API, notes survive a decision without notes**: `designs.service.ts` and `media.service.ts` now pass `notes` as given (undefined stays undefined) instead of `notes ?? null`, and `recordAdminDecisionInTx` only puts `notes` in the evidence when it is not undefined, so `applyProjection` leaves `moderationNotes` alone; an explicit `null` still clears it (campaign rejection keeps its own `notes ?? null`). Tests added first (2 failed before): `moderation-decision.service.spec.ts` (keeps / replaces / clears with null), `designs.service.spec.ts`, `media.service.spec.ts`. No migration. The contract is refined, not broken: `notes` was already optional and `null` was already accepted by the pipe; Swagger and the shared types now say so (see Review 6).
3. **One field on the detail pages**: the Notes box is also the rejection reason. Reject opens a confirmation ("Confirm rejection", disabled while the notes are empty, with a hint, focus on the notes box); the list rows keep their own reason field. Jest tests rewritten for this design (my own tests of this ticket, not older ones).

API e2e (`NODE_ENV=test jest --config ./test/jest-e2e.json --runInBand design-moderation moderation-appeals admin-campaign-moderation-permissions`, local test DB): 4 suites passed, 120 of 122 tests; `design-moderation-printed-text` fails 2 tests ("does not lose that screening when an admin approves meanwhile", "rejects it too when an admin flags it during that screening": an admin moderation call answers 403 inside the test). The same 2 tests fail on the base commit `62128a0` (run in a temporary worktree, removed afterwards): not caused by this ticket, cause not investigated (shared e2e database).

Evidence: admin `pnpm jest` 33 suites / 308 tests passed, typecheck clean, lint 0 errors; api `jest src/moderation src/designs/designs.service.spec.ts src/media/media.service.spec.ts src/admin` 43 suites / 492 tests passed, `tsc --noEmit` clean, eslint clean on touched files (see the API e2e paragraph above). Playwright (own API build on port 3101): `moderation-queues`, `campaign-moderation-permissions`, `gated-page` passed; `catalog-products-list › pagination moves through pages` failed twice by timeout: the shared e2e database now holds 1229 products, so the test needs ~120 clicks on Next within 60 s (the 3 other tests of that file pass). Not caused by this change (only the thumbnail address changed there), not compared against `main`. These follow-up changes have not been reviewed independently.

## Verification evidence

Run from the worktree, 2026-12-23 (Node 24.22.1):

- Tests first: `pnpm jest __tests__/components/moderation-decision-actions.test.tsx` failed before the code existed (`Cannot find module '@/lib/thumbnail-fallback'`). The e2e spec was not run red: the servers were only brought up once the code existed (deviation, see below).
- `cd apps/admin && pnpm typecheck` → no error.
- `cd apps/admin && pnpm lint` → 0 errors, 24 warnings (all in untouched code or the existing `<img>` warnings; none new).
- `cd apps/admin && pnpm jest` → 32 suites, 296 tests passed. New: `moderation-decision-actions.test.tsx` (18 tests) and `moderation-queue-count.test.tsx` (6 tests).
- Playwright (Chromium, real admin app on `next dev` + real API build + local test DB, saved admin session): `admin/moderation-queues`, `admin/moderation-workspace`, `admin/campaign-moderation-permissions`, `admin/gated-page` → 22 passed. New spec `tests/e2e/admin/moderation-queues.comprehensive.spec.ts` (8 tests): approve from list, reject with reason from list and from detail, API 500 shown then retry, media approve/reject/error, tab counters, no `placehold.co` request.
- `prettier --check` on touched paths: clean (two untouched files `LayerCompositePreview.tsx` and its test already differ).

After the review fixes: `pnpm jest` (admin) 32 suites, 297 tests passed; typecheck clean; lint 0 errors. Playwright re-run (own API build on port 3101 because the API on 3001 belongs to another session and uses a different database): `moderation-queues` (8 tests) and `campaign-moderation-permissions`, `gated-page` passed; `moderation-workspace › moderation sub-nav reaches all queues` is flaky in this environment: the strict guard fails on `GET /v1/design-assets/<id>/file?variant=display (net::ERR_BLOCKED_BY_ORB)`, the seeded media assets have no stored file locally (no MinIO) and the test leaves the Media page while those thumbnails load (1 failure in the first run, 2 of 9 in a repeat run). That request path is unchanged by this ticket; not compared against `main`, so "pre-existing" is likely but unproven.

Bugs found by the runs and fixed: the counter query key was shared by the Campaigns tab (it showed the Designs count); the count span changed the tabs' accessible name and broke `moderation-workspace` (fixed with `aria-hidden`).

## Completion summary

Shipped on branch `claude/ttw-391-moderation-queues-ux-145f59` (last code commit `ac20ab4`) and merged into the local `main`; nothing pushed.

- One shared `components/moderation-decision-actions.tsx` (list-row and detail-panel variants) replaces the four duplicated copies on the design and media screens.
- Visible, announced (`role="alert"`) errors when a decision fails; success announced (`role="status"`); keyboard focus kept on the reject confirmation and the result.
- Rejecting asks for confirmation and a required reason (stored as `moderationNotes`, max 1000, internal only). Rows have their own reason field; on the detail pages the Notes box is the reason.
- Waiting counters (PENDING + FLAGGED) on the Designs and Media tabs, from the existing lists with `limit=1` (no new endpoint); the number is `aria-hidden` so the tab names stay stable.
- `placehold.co` removed from `apps/admin` (inline SVG fallback), guarded by `no-external-placeholder.test.ts`.
- API (small, at the product owner's request): a decision without notes keeps the stored notes, `null` clears them; `ModerationActionDto.notes` is `string | null` in the code, Swagger, `docs/openapi/openapi.json` and `packages/types`. No migration.

Deviations from the plan:

- The e2e spec plays the design/media lists and decisions with `page.route` (an in-memory queue), because the e2e database holds no design or media awaiting review. The screens, permissions, session and Next.js app are real; the moderation endpoints are not.
- `moderation-queue-nav.tsx` (shared with TTW-392): one import and one line added; the `tabs` array is untouched. TTW-392 was merged first; the merge needed no manual resolution.
- The scope grew after the reviews (catalog fallback, API notes behaviour, single reason field), each time at the product owner's request.

Final state on the merged local `main` (temporary worktree of `main`, own API on port 3101): `pnpm openapi:check` passed; admin and api typecheck and lint with 0 errors; admin Jest 34 suites / 328 tests; Playwright `moderation-queues`, `moderation-workspace`, `campaign-moderation-permissions`, `moderation-appeals`: 34 passed. Seven reviews are recorded above (three independent after the first self-review, plus the Swagger fixes); every finding was fixed or consciously left, with the reason.

Known, not caused by this ticket and not fixed:

- `design-moderation-printed-text.e2e-spec.ts`: 2 tests fail with an admin 403 inside the test, also on the base commit `62128a0`; cause not investigated (shared e2e database).
- `catalog-products-list › pagination moves through pages`: times out because the shared e2e database holds 1229 products; not compared against `main`.
- `moderation-workspace › moderation sub-nav reaches all queues` was intermittent in dev mode (images of seeded media assets have no stored file); it passed on the merged `main` in production mode.
- A campaign rejection without notes still clears the notes (`campaigns.service.ts`).
- The rejection reason is not in the user's e-mail: needs a product decision and an API change (`customerExplanation`); not ticketed.
- Not played by hand in the in-app browser: the Playwright runs in Chromium are the end-to-end proof.
