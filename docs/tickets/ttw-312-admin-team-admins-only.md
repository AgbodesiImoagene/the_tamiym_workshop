# TTW-312 — Make the admin "Team" page list admins only and rename it

**Epic:** Admin console
**Status:** In progress
**Superseded in part (TTW-316):** "Make admin" and the "Add an admin" search were removed; admins are added by invitation (TTW-315/TTW-316). This ticket is kept as dated history of what was built then.
**Risk:** High (admin privileges)
**Blocked by:** None
**Blocks:** TTW-313 (separate Users page)

## Background

`/admin/team` (sidebar label "Admins", page title "Admins & roles") is a mix of two jobs. It lists the 50 most recent accounts of every role (CUSTOMER, ORGANIZER, ADMIN) and only offers a per-row role dropdown (`apps/admin/app/admin/team/page.tsx`). The name does not say what it does, and granting ADMIN is one dropdown choice among customer-level changes. Staff access (few people, sensitive) and end-user management (many people, different actions) should not share a screen.

`GET /admin/users` has no role filter (`apps/api/src/admin/admin-users.service.ts` `searchUsers`), so the page cannot ask for admins only.

## Proposal

- API: `GET /admin/users` accepts an optional `role` filter (validated against `UserRole`). No filter keeps today's behaviour.
- Sidebar: entry `team` becomes "Admin team", hint "Staff & access". URL `/admin/team` is kept.
- Page: title "Admin team". It lists ADMIN accounts only. A second card, "Add an admin", searches existing non-admin accounts and offers "Make admin" with an explicit confirm step. Each admin row has "Remove admin access" (confirm step) that sets the role to CUSTOMER; disabled on the signed-in admin's own row. The last-admin guard stays server-side (`setUserRole`).
- Rejected: one page with tabs (same screen, same risk surface); a new `/admin/admins` endpoint (the filter on the existing endpoint is enough).

## Invariants

- The last ADMIN can never be demoted (server rule unchanged).
- A role change still revokes the target's refresh tokens and sessions and writes an audit log.
- `GET /admin/users` without `role` returns exactly what it returns today.
- Only ADMIN can call these endpoints (guards unchanged).

## Implementation plan

1. Tests first: service spec for `searchUsers` (current behaviour, then `role` filter); controller spec for `role` forwarding and invalid role.
2. API: DTO `list-admin-users-query.dto.ts`, controller + service, Swagger.
3. `pnpm openapi:generate`.
4. Admin: `searchAdminUsers` accepts `role`; sidebar rename; team page rewrite.
5. Playwright: sidebar heading, add-admin and remove-admin journeys.
6. Docs: `docs/00-package-state.md`, `docs/16-playwright-regression-strategy.md`, `docs/tickets/ttw-112-add-admin-two-factor-reset-screen.md` wording.

## Test and observability plan

- Unit/component: `admin-users.service.spec.ts`, `admin-users.controller.spec.ts`.
- Integration/e2e: Playwright `tests/e2e/admin/sidebar-navigation.comprehensive.spec.ts` plus a new team spec.
- Failure, retry, and concurrency: last-admin block surfaced in the UI; invalid `role` returns 400. Concurrent last-admin demotion is a pre-existing read-then-write check, not changed here (noted, not fixed).
- Logs, metrics, traces, and alerts: unchanged (existing `admin.user.role_updated` audit event).

## References

- `apps/admin/app/admin/team/page.tsx` — current page.
- `apps/admin/components/admin-shell.tsx:82` — nav entry.
- `apps/api/src/admin/admin-users.service.ts` — `searchUsers`, `setUserRole`.
- `tests/e2e/admin/sidebar-navigation.comprehensive.spec.ts:16` — heading assertion.

## Acceptance criteria

- [ ] Sidebar shows "Admin team"; page title is "Admin team".
- [ ] The page lists only ADMIN accounts.
- [ ] An admin can add another admin from an existing account (with confirm) and remove admin access (with confirm); own row cannot be removed from the UI.
- [ ] Removing the last admin is refused and the message is shown.
- [ ] `GET /admin/users?role=ADMIN` returns only admins; invalid role is 400; no `role` unchanged.
- [ ] Quality gates pass with evidence recorded below; OpenAPI regenerated.

## Out of scope

- Customers/organisers management page → TTW-313 (includes pagination, status filter, organiser promotion with reason; today the UI sends no `reason`, so CUSTOMER→ORGANIZER fails).
- MFA reset button → TTW-112.
- Suspend/delete accounts (no endpoint exists).

## Design review

Author self-review, 2026-12-04 (no independent reviewer yet; one is required before completion). Blast radius: admin app team page and sidebar, one read endpoint with an optional filter. Duplication: reuses `searchUsers`/`setUserRole`. Edge cases: last admin, self row, empty search, invalid role. Risk: dropping the generic dropdown removes the ability to set ORGANIZER from this page until TTW-313 — accepted because that path is already broken from the UI. Verdict: proceed.

## Implementation reviews

Review 1 (independent fresh-context reviewer, 2026-12-04, charter: correctness and security of admin privileges): **PASS**, no important API defect. Findings:

1. Own row showed "Remove admin access" while `/auth/me` was loading or failed. Fixed: no remove action until the profile query has succeeded (`canRemoveAdmins`). In practice the admin shell already blocks the page until its own `/auth/me` returns, so the window is tiny; fix is defensive. Guard test `no remove action is shown while the signed-in admin is still unknown` passes before and after (it could not be made to fail on the old page for that reason).
2. Candidate search fetched 20 rows and filtered admins in the browser. Fixed: new `excludeRole` query param on `GET /admin/users` (ignored when `role` is set); the page uses `excludeRole=ADMIN`. Tests written first (4 failed), then passed.
   Not fixed, left as nits: hard-coded `text-red-600` (same as other admin pages); remove/confirm/cancel buttons lack the email in their accessible name; load/search errors lack `role="alert"`; `take` has no numeric validation (unchanged behaviour); no HTTP-level test of `?role=ROOT` through the real ValidationPipe.
   Noted by the reviewer: the global ValidationPipe now rejects unknown query params on this route with 400 (the only caller sends q, role, take).
   Observed while testing: the shared e2e DB holds more than 100 admins, so the admins list (take=100) is silently capped. Pagination belongs to TTW-313.

## Verification evidence

- Tests written first: `searchUsers` role-filter cases and DTO spec failed (4 failed) before the API change; the "current behaviour" cases passed.
- `pnpm --filter api test -- src/admin src/openapi` (admin folder: 20 suites, 108 tests; with openapi contract: 7 suites, 502 tests): pass.
- `pnpm --filter api typecheck`: OK. `pnpm --filter api lint`: 0 errors (14 warnings, none in touched files).
- `pnpm openapi:generate` then `pnpm openapi:check`: pass. `pnpm docs:validate`, `pnpm playwright:validate`: pass.
- `pnpm --filter admin typecheck` OK; `pnpm --filter admin lint` 0 errors; `@tamiym/types` typecheck OK; prettier clean on touched files.
- `pnpm build` (5 tasks OK), dev servers stopped with the owner's approval, then `pnpm exec playwright test tests/e2e/admin/admin-team.comprehensive.spec.ts tests/e2e/admin/sidebar-navigation.comprehensive.spec.ts --project=setup --project=chromium-admin`: 19 passed (3 new team tests; sidebar spec on desktop/tablet/mobile with the "Admin team" heading). `seed:e2e` not re-run (shared test DB already seeded).
- Review fixes: API `src/admin` 20 suites / 111 tests pass; api typecheck, admin typecheck OK; api lint 0 errors (14 warnings), admin lint 0 errors (22 warnings); `openapi:check` pass. After `pnpm build`: admin-team + sidebar specs 19 passed; after the last test edit, `admin-team.comprehensive.spec.ts` alone 14 passed once, two immediate reruns hit the admin login throttle (429 in auth.setup), not re-verified.
- NOT done: no manual browser walkthrough by the owner. A real add/remove of an admin is not covered by e2e (a role change revokes sessions of shared seeded accounts); covered only by existing `setUserRole` unit tests.
- Deviation from plan: no pagination or `status` filter on `GET /admin/users` (admins are few; moved to TTW-313).
- Independent implementation review: done (see above).

## Completion summary

Not complete.
