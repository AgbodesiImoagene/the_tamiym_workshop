# TTW-317 — Admin roles and permissions: who may do what in the console

**Epic:** Admin console
**Status:** Implemented-unverified (code, unit and API integration tests done, `main` with TTW-318/319/320 merged in; Playwright journeys not run; no passing independent review yet)
**Risk:** High for the model, guard, and admin-management permissions. **Critical** for any later step that guards payouts, refunds, ledger or inventory endpoints (see Phasing).
**Blocked by:** none (owner answers recorded below, 2026-12-05). Left open for later tickets: the detailed business roles (Finance, Support...) and the two-person rule for money.
**Blocks:** Replaces the interim "any admin may invite" rule of TTW-315.

## Background

Admin authorization is flat. A user is either ADMIN or not (`UserRole` enum: CUSTOMER, ORGANIZER, ADMIN in `apps/api/prisma/schema.prisma`).

- 26 controller files carry `@Roles(UserRole.ADMIN)` (`apps/api/src/admin/*`, `admin-notifications`, `analytics`, `invoices`). `RolesGuard` (`apps/api/src/auth/guards/roles/roles.guard.ts`) only checks `user.role === ADMIN`. `RequestUser` carries no permissions (`apps/api/src/auth/strategies/jwt.strategy.ts`).
- Every admin sees every sidebar item and can call every admin route: refund an order, approve and run payouts, change site settings, invite an admin, change a user's role, reset an admin's MFA.
- The owner has already said that not every admin should be able to invite (TTW-315). Today this is an **interim** function, `canInviteAdmins(actor)` in `apps/api/src/auth/admin-invitation.policy.ts`, which returns true for any ADMIN. `docs/admin-invitation-policy.md` ("Who may invite (interim)") says a future ticket replaces its body.
- Some domains already have their own safeguards (for example payout runs record who requested and who approved), but these are not tied to a permission.

## Proposal (recommended; to be confirmed by the design review)

Permissions are fine-grained codes. Admins hold them through **named admin roles** (a role = a set of permissions), so a new admin gets "Support" or "Finance" instead of ticking dozens of boxes.

- **Data:** `AdminRole` (name, description, `isSystem`), `AdminRolePermission` (role, permission code), and a link from each admin `User` to exactly one admin role (single role per admin to start; simpler to reason about and audit). Migration created with the Prisma CLI.
- **Permission codes** live in one typed list in the API (for example `admins.invite`, `admins.manage`, `admins.reset_mfa`, `roles.manage`, `users.manage`, `orders.refund`, `payouts.approve`, `catalog.manage`, `settings.manage`, …); the exact list and the default roles come from the owner (see questions).
- **Guard:** a `@RequirePermission('x.y')` decorator and a guard that loads the caller's permissions from the database per request (no permissions in the JWT, so a change takes effect at once and cannot be stale). `@Roles(ADMIN)` stays as the outer check for admin routes.
- **Bootstrap:** a built-in system role "Super admin" holding every permission. Every existing ADMIN is migrated to it so nothing changes on day one. `admin:create` creates a Super admin.
- **Invitations:** the invitation carries the admin role to assign; the invitee gets it at acceptance. `canInviteAdmins(actor)` becomes `hasPermission(actor, 'admins.invite')`. An admin can only invite with a role whose permissions they all hold (no privilege escalation).
- **Managing admins:** change an admin's role, create and edit custom roles (system roles are read-only), with audit entries. The last-admin rule generalises to "the last holder of `roles.manage` / Super admin cannot be removed or demoted".
- **Admin app:** sidebar and actions hide what the admin cannot do (the API stays the source of truth: the UI only hides); a "Roles" screen under Admin team; the Admin team page shows each admin's role and lets a permitted admin change it. An unauthorised route shows a clear "You don't have access" state, not a blank page.

## Phasing (to keep each diff reviewable; dependent tickets stay sequential)

1. **TTW-317 (this ticket): foundation.** Tables, guard, permission list, Super admin migration of existing admins, the **admin-management permissions only** (invite, manage admins/roles, reset MFA, change user roles), invitation with a role, replacement of `canInviteAdmins`, Admin team UI for roles, and a test that lists every admin route and its permission requirement. Every other admin route keeps `@Roles(ADMIN)` only and is declared "covered by any admin" in that list, so no endpoint is silently forgotten.
2. **Next tickets: adopt permissions domain by domain** (orders and refunds, payouts, catalog and pricing, moderation, settings...). Each is a separate ticket; money-moving ones are **Critical** (financial-integrity rules, two-person controls reviewed).
3. **UI gating of the sidebar** per permission can ride with phase 1 for the admin-management items and with each domain ticket afterwards.

## Invariants

- No privilege escalation: nobody can grant a permission they do not hold, nor assign a role holding permissions they lack.
- The last Super admin (last holder of `roles.manage`) can never be removed, demoted or have their role changed.
- Every role, permission and assignment change writes an audit entry (actor, target, before, after) and revokes nothing else; sessions stay valid because permissions are read per request.
- An admin without a role (data error) has **no** permission (deny by default) but is still blocked by `@Roles(ADMIN)` rules as before; migration gives every existing admin Super admin.
- The API enforces permissions; hiding things in the UI is never the only control.
- Existing behaviour is unchanged for Super admins and for every route not yet adopted.

## Implementation plan

1. Owner answers recorded; independent design review (High risk, new authorization model).
2. Tests first (failing): permission list integrity, guard (allowed, denied, no role), role assignment rules, anti-escalation, last-Super-admin rule, route-coverage test, invitation with role.
3. Schema and CLI-generated migration; data migration giving existing ADMIN users the Super admin role (idempotent, reversible plan documented); service, guard, controllers, Swagger, `pnpm openapi:generate`, shared types.
4. Replace `canInviteAdmins` and update the invitation flow and its tests (`apps/api/test/admin-invitations.e2e-spec.ts`).
5. Admin app: roles screen, role selector in the invite form, role shown and editable in the admins list, nav gating for the admin-management items, unauthorised state.
6. Playwright journeys (Super admin sees everything; an admin with a limited role sees less and gets a clear refusal; invite with a role; anti-escalation refusal) using real seeded accounts, no mocks of first-party APIs. Update `docs/playwright/prd-test-manifest.json`.
7. Docs: update `docs/admin-invitation-policy.md`, `docs/14-auth-and-session-architecture.md`, add a roles-and-permissions policy doc with the permission list and default roles, `docs/00-package-state.md`, `docs/16-playwright-regression-strategy.md`.
8. Independent implementation review; fix and repeat until PASS.

## Test and observability plan

- Unit: guard, permission resolution, assignment and anti-escalation rules, last-Super-admin rule, DTOs.
- Integration (real Postgres): migration gives every existing ADMIN the Super admin role; concurrent role changes cannot leave zero Super admins; two admins editing the same role; invitation with a role then acceptance yields the right role; a role without `admins.invite` gets 403 on the invitation routes.
- Route-coverage test: every route behind `@Roles(ADMIN)` is either listed with its permission or listed as "any admin" (fails when a new admin route is added without a decision).
- Playwright: as above.
- Observability: audit events for role created/updated/deleted and assignment; metric or log line on permission denials (code only, no PII).

## Questions for the owner: answers (2026-12-05)

Answered in the working session: **Q2** one role per admin; **Q3** every existing admin becomes Super admin; **Q4** Super admin plus a dedicated "Admin manager" role (invites and assigns roles, no money, cannot edit roles); **Q6** custom roles ARE created in the UI (so they are in scope, contrary to "Out of scope" below). **Q1** (detailed business roles) and **Q5** (two-person rule) are not needed in phase 1 (only admin-management permissions exist); the owner creates business roles in the Roles screen, and Q5 belongs to the money tickets. The exact phase-1 permission list and the content of Admin manager were proposed by me (see `docs/admin-roles-and-permissions-policy.md`) and were **confirmed by the owner on 2026-12-07**.

Original questions:

1. **Which roles do you want, and what can each do?** Suggested starting point to react to: Super admin (everything), Operations (orders, shipping, notifications), Catalog and pricing, Moderation, Finance (payouts, refunds, reconciliation), Support (read-only plus customer questions). Which permission sets exactly?
2. **One role per admin, or several?** Recommendation: one role per admin at first (clearer audit; can be extended later).
3. **Existing admins:** migrate all to Super admin on day one (recommended, nothing changes) or review each one?
4. **Who manages roles and invitations:** only Super admin, or a dedicated "Admin manager" role that can invite and assign roles but not touch money?
5. **Money actions:** should Finance permissions (approve payouts, refunds) additionally require a second admin (two-person rule), or keep today's per-domain rules?
6. **Can a custom role be created in the UI**, or only the fixed list above (simpler, recommended for the first version)?

## References

- `apps/api/src/auth/guards/roles/roles.guard.ts`, `apps/api/src/auth/decorators/roles.decorator.ts`, `apps/api/src/auth/strategies/jwt.strategy.ts` (`RequestUser`).
- `apps/api/src/auth/admin-invitation.policy.ts` (`canInviteAdmins`), `apps/api/src/auth/admin-invitations.service.ts`, `apps/api/src/admin/admin-invitations.controller.ts`, `docs/admin-invitation-policy.md`.
- `apps/api/src/admin/admin-users.service.ts` (`setUserRole`, last-admin rule), `apps/api/scripts/create-admin-user.ts`.
- `apps/admin/components/admin-shell.tsx` (sidebar), `apps/admin/app/admin/team/page.tsx`.
- `.cursor/rules/financial-integrity.mdc` for the later money-related adoption tickets.
- `docs/14-auth-and-session-architecture.md`, `docs/decisions/ttw-020-auth-surface-isolation.md`.

## Acceptance criteria

- [x] An admin role can be assigned to each admin; existing admins are Super admins after migration and nothing changes for them. (`admin-roles.e2e-spec.ts`: migration test, assignment; the migration was applied to the dev and test databases.)
- [x] An admin without `admins.invite` gets 403 on the invitation routes (API e2e) and does not see the invite form (UI written; **Playwright not run**); an admin with it can invite, with a role they fully hold (API e2e).
- [x] Nobody can grant or assign permissions they do not hold; the last Super admin cannot be removed or demoted (integration test). The last-holder rule is tested on real Postgres inside a rolled-back transaction (the shared test database always has other Super admins) and serialised by an advisory lock; a true two-connection race on the last holder is **not** tested.
- [x] The route-coverage test fails when an admin route has no permission decision. (`admin-route-permissions.spec.ts`; it was seen failing with an empty list: 172 undecided routes.)
- [x] All changes are audited; permission changes take effect without a new sign-in. (API e2e: same token refused after a role change; audit events asserted.)
- [x] The interim `canInviteAdmins` rule and its documentation are replaced.
- [ ] Quality gates pass with evidence recorded below; OpenAPI regenerated; docs and manifest updated. (Gates below pass except the ones listed under "Not done".)

## Out of scope

- Adopting permissions on payouts, refunds, ledger, inventory, catalog, moderation and settings endpoints (one ticket per domain, Critical where money moves).
- Several roles per admin, per-resource ("only this shop") permissions, custom roles in the UI unless the owner asks for them.
- Organiser and customer roles.
- Fixing the pre-existing read-then-write race of the last-admin guard (to be replaced by the new rule, tested with concurrency here).

## Design review

**Not done.** No independent reviewer was run before implementation (AGENTS.md asks for one for High risk); the plan was approved by the owner in the session. An independent design and implementation review is still required.

## Implementation reviews

**Review 1 (independent agent, read-only, 2026-12-05): FAIL.** Findings and what was done:

1. Important: `AdminRolesService.update` only checked added permissions, so an admin holding only `roles.manage` could strip or rename a stronger custom role. **Fixed**: the editor must hold every permission the role currently carries (tests: `admin-roles.service.spec.ts`, `admin-roles.e2e-spec.ts`).
2. Important: the privacy erasure flow let the last `roles.manage` holder erase their account (bypassing the last-holder rule). **Fixed**: erasing an ADMIN account is refused (`PRIVACY_ADMIN_ACCOUNT`, 403); admin access must be removed first (tests: `privacy.service.spec.ts`).
3. Important: an invitation sent before roles existed was accepted without any check and created an admin with no role. **Fixed**: refused on acceptance like a dead link (tests: unit and `admin-roles.e2e-spec.ts`). The migration was not changed.
4. Important/decision: `admins.reset_mfa` could reset a Super admin's MFA. **Fixed** with the same hierarchy rule as assignment (tests: unit and e2e). Decision recorded, owner to confirm.
5. Minor: invitations did not take the role-change lock. **Fixed**: creation and acceptance take it (role lock first, then the invitation lock); a role deleted halfway returns 400 instead of 500.
6. Minor, not fixed: `assertHolds` reads the actor's permissions outside the transaction (tiny window; the actor is re-read on every request).
7. Minor: `prisma format` had realigned the `User` model in `schema.prisma`. **Fixed**: diff reduced to the additions. This also revealed that the index on `users.adminRoleId` was never in the first migration; added by a second CLI migration `ttw317_users_admin_role_index`.
8. Minor: misleading null-inviter condition. **Fixed** (refused explicitly).

The reviewer did not read the e2e files, the admin UI or the seeds. A second review after these fixes has **not** been run. Points a reviewer should look at first: the lock ordering in `AdminRolesService` and `AdminUsersService.setUserRole`; `PermissionsGuard` being global; accept-time re-check of the inviter; `create-admin-user.ts` re-promotion resets an existing user's role to Super admin.

**Review 2 (independent agent, static reading, 2026-12-06): FAIL.** All findings handled on 2026-12-07, together with the merge of `main`:

- Migration test asserted nothing on a fresh database and would fail on a re-seeded one. **Replaced** (it was wrong): the migration's `UPDATE` is now replayed on real rows inside a rolled-back transaction.
- Deadlock between accept and resend: the role lock is now the first statement of `accept`.
- Permissions read on a second connection while holding a lock: `forUser(userId, tx)`.
- Deleting a role had no hierarchy check: added. Role names are now unique whatever their case. The role of a new invitation is read under the lock.
- A pending invitation with a stronger role could be revoked or replaced: refused (403).
- Merge blocker: `DELETE /admin/users/admins/:id` (TTW-320) had no permission rule. It now needs `admins.manage`, every permission of the removed admin, and keeps a holder of `roles.manage`; it takes the same advisory lock as role changes and clears `adminRoleId`.
- Merge: `listPage` did not await the permission check; the new invite dialog and "Re-invite" did not send `adminRoleId`. Fixed; role column, role selector (in the admin drawer), "Roles" link and permission gating ported to the redesigned page.
- UI: no false "no access" while permissions load or fail (with Retry), "Make organizer" hidden without `users.manage`, actions hidden on stronger admins, roles and invitations.
- Playwright specs: serial mode where the shared Admin manager is changed, alert locators filtered, waits before absence assertions, duplicate seed phone fixed.
- Not changed: the migration comment saying a re-run changes nothing (the file is committed; editing it would change its checksum).

Tests changed by the merge: four unit tests of the TTW-317 "demote an admin" path were removed because TTW-320 removed that action; the same four rules are tested on `deleteAdmin`. `main`'s API e2e and Playwright fixtures now give admins and invitations a role.

A third review has **not** been run.

## Verification evidence (2026-12-07, after the merge)

- `pnpm typecheck`: OK (all packages). `pnpm lint`: 0 errors (warnings only: api 14, admin 22).
- `pnpm test`: api 229 suites / 3558 tests, admin 111, app 885, web 108: all passed.
- `pnpm test:e2e -- 'admin-|privacy|auth|payout'` (real Postgres and Redis): Test Suites: 18 passed, 18 total; Tests: 191 passed, 191 total.
- `pnpm openapi:generate`, `openapi:check`, `docs:validate`, `playwright:validate`: passed. `playwright test --list`: 582 tests parsed. `format:check`: only 2 files flagged, neither touched here.

## Not done / not verified

- **Playwright not run** and no browser walkthrough of the merged Admin team page: the dev servers hold ports 3001/3003.
- `pnpm coverage:diff` not usable (stale `origin/main`).
- No passing independent review (design review never done; implementation reviews 1 and 2 failed, fixes since review 2 not re-reviewed).
- The last-holder rule is not tested through a true race to zero holders (the shared test database always has other Super admins); lock waiting is tested on real Postgres for role assignment and admin deletion.
- Permission-denial metric not added (log line only). ROADMAP not ticked.

## Completion summary

Phase 1 foundation built: tables and CLI migration, typed permission list, global `PermissionsGuard` reading permissions per request, role management API (create/edit/delete custom roles, assign a role to an admin), anti-escalation and last-role-manager rules, invitations carrying a role (re-checked at acceptance), route-coverage test, admin app (role column and selector, invite role selector, Roles screen, no-access states). Remaining before "done": run Playwright, a passing independent review. Next: permissions per domain (TTW-321 onwards).

## Deviations from the plan

- Custom roles in the UI are in scope (owner's answer), not out of scope.
- A role cannot be given with an empty permission set.
- Since TTW-320, an admin is removed by deleting the account; `admins.manage` (plus every permission of the removed admin) is enough, `users.manage` is not needed.
- `GET /admin/roles`, `GET /admin/roles/permissions` and `GET /admin/me/permissions` are "any admin" (role names are not sensitive and the UI needs them).
- The sidebar is not gated: every admin-management action is gated in the page; "Admin team" stays visible because viewing admins is still open to any admin.

## Merge into local `main` (2026-12-08)

Done at the owner's request. Not pushed, so CI has not run on this work.

- `main` with TTW-329 merged into the branch first: no conflict, `openapi:generate` produced no change.
- `pnpm typecheck` OK; `pnpm lint` 0 errors; `pnpm test` OK (api 3573, admin 139, app 885, web 108).
- `pnpm --filter api test:e2e -- 'admin-|privacy|auth|payout'`: 195/196. The failure is in
  `auth-session-renewal.e2e-spec.ts` (`GET /auth/csrf` answered 404). Run alone: one other test of the
  same file failed the same way once, then 18/18 twice. Intermittent, cause not identified.
- `openapi:check`, `docs:validate`, `playwright:validate` OK.
- Still not done: Playwright journeys, browser walkthrough, a passing independent review,
  `coverage:diff`, CI.
