# TTW-316 — Invite admins from the Admin team page and retire "Make admin"

**Epic:** Admin console
**Status:** Implemented, awaiting independent review (2026-12-05). TTW-315 is on `main` (`af6a48c`) and this branch was fast-forwarded onto it; owner sign-off to remove the tests below received 2026-12-05 ("Oui, supprimer"). API retirement, page, Playwright journeys and docs are done.
**Risk:** High (admin privileges)
**Blocked by:** TTW-315 merged, and the owner sign-off below
**Blocks:** None

## Background

TTW-315 adds the invitation API, the acceptance page and the sign-in path. Until the Admin team page uses them, "Make admin" (TTW-312/TTW-314) is still how an existing account becomes an admin. The owner wants the promotion concept removed. Promotion is removed only after TTW-315 is merged, so the CLI is never the only way to add an admin.

## Proposal

- Admin team page: replace the "Add an admin" card (search and promote) with "Invite an admin" (email, first name, last name, reason 10–500) and a "Pending invitations" list with Revoke and the expiry date. The admins list, its search and "Remove admin access" stay. Errors from the API (existing email, throttle, cap) are shown as is.
- API: `PATCH /admin/users/:id/role` with `role: ADMIN` returns 400 pointing to invitations. Demotion, ORGANIZER and last-admin rules unchanged. The TTW-314 ADMIN-grant branch in `setUserRole` and the DTO rule for ADMIN become dead and are removed; OpenAPI regenerated.
- Docs: replace promotion wording in `docs/00-package-state.md`, `docs/16-playwright-regression-strategy.md`, `docs/playwright/prd-test-manifest.json` (`pnpm playwright:validate`), and tickets that describe it.

## Tests removed on purpose (owner sign-off required, none removed before it)

These exist only to protect the "Make admin" behaviour that this ticket deliberately removes. Each is replaced by a test of the new behaviour:

- `apps/api/src/admin/admin-users.service.spec.ts`, describe `granting ADMIN (TTW-314)` (5 tests: unverified, inactive, short reason, success with audit note, demotion unaffected — the demotion test stays). Replaced by: granting ADMIN is refused.
- `apps/api/src/admin/dto/update-admin-user-role.dto.spec.ts` ADMIN-reason case. Replaced by: ADMIN role needs no reason because it is refused by the service.
- `tests/e2e/admin/admin-team.comprehensive.spec.ts`: "add an admin asks for confirmation and Cancel changes nothing", "searching for an admin does not offer them as a candidate", "Make admin warns, needs a reason…", "an account with an unverified email is listed but cannot be made admin". Replaced by invitation journeys (invite form, pending list, revoke, existing-email refusal).
- The existing `setUserRole updates role, clears refresh tokens and sessions, audits` test keeps its assertions; it would be moved to a demotion scenario if the ADMIN target no longer applies.

## Out of scope

- Invitation backend and acceptance page → TTW-315. Permissions → future ticket.

## Acceptance criteria

- [ ] "Make admin" and the candidate search no longer exist on the Admin team page.
- [ ] An admin can send, list and revoke invitations from the page; the page shows API refusals.
- [ ] `PATCH /admin/users/:id/role` with `ADMIN` returns 400.
- [ ] Playwright journeys for invite, revoke and existing-email refusal pass; sidebar spec unchanged.
- [ ] Gates pass with evidence; docs and manifest updated.

## Design review

Covered by the TTW-315 design review (split recommended by the reviewer); to be re-checked at implementation.

## Implementation plan

Done while TTW-315 is not on `main` (nothing mocked on the server side; the contract is the one in the TTW-315 ticket):

1. [x] Client functions `createAdminInvitation`, `getAdminInvitations`, `revokeAdminInvitation` in `apps/admin/lib/dashboard.ts`, with test `apps/admin/__tests__/lib/admin-invitations-client.test.ts`.
2. [x] Pure form check `apps/admin/lib/admin-invitation-form.ts` (email shape, names, reason 10–500 on the trimmed text), with test `apps/admin/__tests__/lib/admin-invitation-form.test.ts`.

After TTW-315 is on `main` (branch rebased; `pnpm openapi:generate` for `docs/openapi/openapi.json` and `packages/types/src/openapi.generated.ts`, never merged by hand):

3. [x] Reconcile the `AdminInvitation` type with the generated OpenAPI type (the TTW-315 ticket does not name the GET response fields; the list shape used here is an assumption).
4. [x] (played end to end in Playwright after the rebase, see evidence) `apps/admin/app/admin/team/page.tsx`: replace the "Add an admin" card by "Invite an admin" and a "Pending invitations" list (Revoke, expiry date); API refusals shown as received; keep the admins list, its search and "Remove admin access". Not wired earlier on purpose: a form posting to a route that does not exist yet would be a visible control with no working action.
5. [x] API (done 2026-12-05): `PATCH /admin/users/:id/role` with `ADMIN` returns 400 pointing to invitations (test first); remove the ADMIN-grant branch of `setUserRole` and the ADMIN reason rule in `UpdateAdminUserRoleDto`; regenerate OpenAPI.
6. [x] Owner sign-off received. Removed: the 5 `granting ADMIN (TTW-314)` service tests (replaced by `granting ADMIN (TTW-316)`: refused with 400 mentioning invitations, nothing written or audited; the demotion test kept), the ADMIN-reason DTO case (replaced by "no reason needed with ADMIN"), the 4 e2e tests named above. The `setUserRole updates role…` test keeps its assertions, moved to an ADMIN→CUSTOMER demotion. Added: `admin-team-invitations.comprehensive.spec.ts` (3 journeys). Playwright journeys (invite, revoke, existing-email refusal): needs ports 3000–3003 and the shared e2e database, so ask the owner first and never run alongside another session.
7. [x] Docs: `docs/00-package-state.md`, `docs/16-playwright-regression-strategy.md`, `docs/playwright/prd-test-manifest.json` (`pnpm playwright:validate`), tickets that describe promotion.
8. [ ] Independent implementation review.

## Implementation reviews

Not started.

## Verification evidence

Step 1 and 2 (2026-12-05, `apps/admin`, no component test library is installed in `apps/admin`, so the page itself is covered by Playwright later, not by jest):

- Tests first: `pnpm test -- admin-invitations-client` failed with 3 failures, `TypeError: (0 , _dashboard.revokeAdminInvitation) is not a function` (functions absent). `admin-invitation-form` failed with `Cannot find module '../../lib/admin-invitation-form'`.
- After implementation: `pnpm test -- admin-invitation` → 2 suites passed, 7 tests passed. `pnpm typecheck` clean. `pnpm lint` 0 errors (22 pre-existing warnings).
  Step 5, API (2026-12-05):

- Tests first: `pnpm test -- src/admin/admin-users.service.spec.ts src/admin/dto/update-admin-user-role` → 2 failed, 20 passed: the DTO still demanded a reason with ADMIN, and the service still granted ADMIN instead of throwing.
- After: `pnpm test -- src/admin` → 126 passed. `pnpm typecheck` clean (one TS2367 caught on the dead `newRole !== ADMIN` check, fixed). `pnpm lint` 0 errors (14 pre-existing warnings). `pnpm openapi:generate` run in the worktree: `docs/openapi/openapi.json` and `packages/types/src/openapi.generated.ts` changed by 6 lines each (descriptions only). Must be regenerated again after rebasing on TTW-315, never merged by hand.
- E2E spec after removal: `tests/e2e/admin/admin-team.comprehensive.spec.ts` keeps 3 tests (list/own row, no remove while self unknown, admin search), prettier clean. `pnpm playwright:validate` passes. Playwright NOT run (ports and shared database; owner asked first).
- Page rewritten (Make admin and candidate search removed; Invite an admin form; Pending invitations with Revoke and expiry; API refusals shown as received). `pnpm typecheck` clean, `pnpm lint` 0 errors. Not played in a browser: the invitation routes do not exist on `main`. The branch must not be merged before TTW-315.
- Left as is, to flag: the last-admin message still says "Promote another admin first." (`admin-users.service.ts`); wording to revisit with the page.
- Playwright run (2026-12-05, owner approved, ports free, other session idle; `.env` files copied from the main checkout, api/web/app/admin built in the worktree): `playwright test tests/e2e/admin/admin-team.comprehensive.spec.ts --project=setup --project=chromium-admin` → 10 passed (setup), **3 failed**: all three team tests fail in the `adminPage` fixture with "Unexpected console error: … 404 (Not Found)". Cause: the page calls `GET /admin/admin-invitations`, which does not exist until TTW-315 is merged. Expected, not a page defect; to be re-run after the rebase. Invitation journeys (invite, revoke, existing-email refusal) not written yet: they need the TTW-315 routes.
  After TTW-315 merged (2026-12-05):

- Branch fast-forwarded to `main` (`af6a48c`), no conflict. `pnpm openapi:generate` rerun (6 description lines changed in each generated file); `pnpm openapi:check` passes. `AdminInvitation` type checked against the real route: same fields, plus `invitedBy`; `DELETE` answers 204, already handled by the client.
- Migration `20261205112147_ttw315_admin_invitations` was missing on the shared `tamiym_workshop_test`; applied with `prisma migrate deploy` after the owner's yes. No `seed:e2e`.
- Playwright (`admin-team`, `admin-team-invitations`, `admin-invitation` specs, projects setup + chromium-admin): first run 2 failures in my own new tests (selector `getByRole('alert')` also matched Next's route announcer), fixed by filtering on the message; final run **18 passed** (setup 10 + the 3 team tests + the 3 new journeys + the 2 TTW-315 journeys).
- A wider run of `tests/e2e/admin` (setup + chromium-admin): 123 passed, some failures in unrelated specs (moderation, product image upload, shipping, sidebar text links) plus an admin MFA `429 Too many requests` from the shared throttle during the long run. A re-run of the failed ones gave 9 passed, 1 failed on that same 429 in the setup step. These failures were not analysed one by one and are not shown to be unrelated to this change; to check in the review or on CI.
- Gates: `pnpm test` api 221 suites / 3457 tests passed; admin 77 tests passed; api, admin and types typecheck exit 0; lint 0 errors (14 api and 22 admin warnings, pre-existing); `pnpm playwright:validate` passes (new manifest entry `ADMIN-TEAM-INVITATIONS`). Prettier flags `apps/admin/app/globals.css` (not touched by this ticket).
- Docs updated: `docs/00-package-state.md`, `docs/16-playwright-regression-strategy.md`, `docs/admin-invitation-policy.md`, manifest.
- Not run: web and app tests (unchanged), coverage ratchet, the full browser matrix.

## Independent review (2026-12-05, fresh-context subagent, read-only)

Verdict **PASS with reservations**, no blocker. Findings and what was done:

1. `PATCH role: ADMIN` on an account that is already an admin returned a silent 200 (the "same role" shortcut ran before the refusal). Fixed, test first: new test failed (1 failed, 19 passed), refusal moved before the shortcut; api `src/admin` now 137 passed.
2. Last-admin message still said "Promote another admin first." → "Invite another admin first.".
3. Playwright invitation journey could leave a pending invitation if it failed half-way → `try/finally` revokes it through the API.
4. Historical tickets 312/313/314 still describe "Make admin" → a "Superseded in part (TTW-316)" line added under each status.
5. `docs/16-playwright-regression-strategy.md` table alignment → `prettier --write`.
6. No `aria-invalid`/`aria-describedby` on the invite fields → done: `validateInvitationForm` now returns the faulty `field` (test first: 1 failed, then 5 passed); the page sets `aria-invalid` and `aria-describedby="invite-error"` on that field.
7. `revokingId` single id → done: `revokingIds` list, each Revoke stays disabled until its own request ends.

Re-check after the fixes: api tests 137 passed, api typecheck 0, lint 0 errors, `openapi:check` and `playwright:validate` pass. Playwright re-run: 16 passed, 2 failed with `429 Too Many Requests` on the invitation routes: the per-admin limit of 10 invitations per hour (and the shared e2e admin account) is used up by the repeated runs of this session. This is the API limit working, not a page defect, but the two journeys (invite/revoke, existing-email refusal) have **not** been re-confirmed green after the review fixes. They must be re-run once the hourly window has passed (the throttle store was not touched).

Follow-up after points 4, 6 and 7: `apps/admin` 78 tests passed, typecheck exit 0, lint 0 errors. The page changed after the last Playwright run, so the invitation journeys must be re-run once the hourly invitation limit has reset (not run).

## Completion summary

Not started.
