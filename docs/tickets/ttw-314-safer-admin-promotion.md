# TTW-314 — Make granting admin access deliberate, and add search to the Admin team list

**Epic:** Admin console
**Status:** In progress
**Superseded in part (TTW-316):** "Make admin" and the "Add an admin" search were removed; admins are added by invitation (TTW-315/TTW-316). This ticket is kept as dated history of what was built then.
**Risk:** High (admin privileges)
**Blocked by:** None (TTW-312 done)
**Blocks:** None

## Background

On the Admin team page, "Add an admin" (TTW-312) promotes an existing account with two clicks. Findings from the code:

- A role is a single value. Making an account ADMIN replaces CUSTOMER: an ADMIN cannot sign in to the customer app and a customer cannot sign in to the admin (`apps/api/src/auth/auth-surface.ts` `isRoleAllowedForSurface`, `auth.service.ts` login). The account's orders and campaigns stay attached to an account that can no longer shop. Nothing on screen says so.
- Privileged roles need a verified email to sign in (`account-policy.service.ts` `isPrivilegedRoleUnverified`). Promoting an account with an unverified email therefore creates an admin who can never sign in. The API allows it today.
- No reason is asked or kept for an ADMIN grant, whereas CUSTOMER → ORGANIZER requires one (`dto/update-admin-user-role.dto.ts`). The audit entry only says "Admin changed user role".
- The admins list has no search (only the candidate search has one), and is capped at 100 rows.

## Proposal

API (enforced server side, not only in the UI), in `setUserRole` / `UpdateAdminUserRoleDto`:

- Granting ADMIN requires a `reason` of 10–500 characters, like ORGANIZER.
- Granting ADMIN requires the target to be ACTIVE and to have a verified email; otherwise 400 with a clear message.
- The audit entry for an ADMIN grant carries the reason in its note.

Admin team page:

- Search box (email or name) on the admins list, using the existing `q` and `role=ADMIN` on `GET /admin/users`.
- "Add an admin": accounts with an unverified email are listed but cannot be promoted ("Email not verified"). "Make admin" opens an inline form with a warning (the account becomes admin-only, loses access to the customer app, is signed out everywhere, keeps its orders; prefer a dedicated work account) and a required reason, then Confirm / Cancel.

Rejected for now: invitation flow that creates a brand-new admin account. It is cleaner but a new flow and a product decision; to be raised separately.

## Invariants

- The last ADMIN can never be demoted (unchanged).
- A role change still revokes the target's refresh tokens and sessions and writes an audit log.
- Demoting an admin, and CUSTOMER → ORGANIZER, behave as before (ORGANIZER email verification is NOT changed here, see Out of scope).
- Only ADMIN can call these routes.

## Implementation plan

1. Tests first: service spec (verified, active, reason), DTO spec for `UpdateAdminUserRoleDto`.
2. API: DTO rule, `setUserRole` checks and audit note; `pnpm openapi:generate` if the schema text changes.
3. Admin: team page search, unverified handling, promotion form with warning and reason; client passes `reason`.
4. Playwright: team spec (search, warning and reason gating, unverified listed but disabled, Cancel changes nothing).
5. Docs wording if needed.

## Test and observability plan

- Unit: `admin-users.service.spec.ts`, `update-admin-user-role.dto.spec.ts`.
- Integration/e2e: Playwright `admin-team.comprehensive.spec.ts`; no real promotion (it revokes sessions of shared seeded accounts).
- Failure paths: unverified target → 400, suspended target → 400, missing or short reason → 400.
- Logs/metrics: existing `admin.user.role_updated` audit event, now with the reason in `note`.

## References

- `apps/api/src/admin/admin-users.service.ts` `setUserRole`
- `apps/api/src/admin/dto/update-admin-user-role.dto.ts`
- `apps/api/src/auth/auth-surface.ts`, `auth.service.ts`, `account-policy.service.ts`
- `apps/admin/app/admin/team/page.tsx`

## Acceptance criteria

- [ ] The API refuses to grant ADMIN without a reason (10–500 characters), to an unverified or non-active account, each with 400.
- [ ] The audit entry of an ADMIN grant contains the reason.
- [ ] The admins list can be searched by email or name.
- [ ] "Make admin" shows the warning and needs a valid reason before Confirm is enabled; unverified accounts cannot be promoted from the UI.
- [ ] Quality gates pass with evidence below.

## Out of scope

- Invitation flow for brand-new admins (product decision).
- Email-verification check when promoting to ORGANIZER: same dead end exists (an unverified organiser cannot sign in) → separate ticket.
- Paginating the admins list (search covers the 100-row cap for now).

## Design review

Author self-review, 2026-12-04 (an independent reviewer is required before completion). Blast radius: one service method, one DTO rule, one page; no schema change. Existing test `setUserRole updates role, clears refresh tokens and sessions, audits` promoted an unverified account to ADMIN without reason, i.e. the behaviour now forbidden: only its inputs change (verified email, reason), its assertions stay. Verdict: proceed.

## Implementation reviews

Review 1 (independent fresh-context reviewer, 2026-12-04, charter: correctness and security of granting ADMIN): **PASS**, no blocking or security defect; ADMIN-grant rules are enforced server side before any side effect, demotion and the ORGANIZER path are unaffected, and the one pre-existing test whose inputs changed kept all its assertions. Nits:

1. The documented 400 of `PATCH /admin/users/:id/role` did not mention the new refusals. Fixed (Swagger text, OpenAPI regenerated).
2. A suspended but verified candidate kept an active "Make admin" that ended in a 400. Fixed: the button is disabled with "This account is not active". No e2e test covers this case (no seeded suspended account; the API refusal is unit tested).
   Not changed: the e2e test of the unverified account leaves one extra customer per run in the shared e2e DB; the admins search stays capped at 100; tiny race between the verification check and the transaction (negligible).

## Verification evidence

- Tests first: 5 new service/DTO tests failed (unverified, inactive, missing/short reason, audit note, DTO reason for ADMIN), the "remove admin access needs no reason" test passed throughout. Existing test `setUserRole updates role, clears refresh tokens and sessions, audits`: only its inputs changed (verified email, a reason); its assertions are untouched.
- `pnpm --filter api test -- src/admin`: 22 suites, 129 tests pass. `pnpm --filter api typecheck` OK; `pnpm --filter api lint` 0 errors (14 warnings, none in touched files).
- `pnpm --filter admin typecheck` OK; `pnpm --filter admin lint` 0 errors. `pnpm openapi:generate` then `openapi:check`, `docs:validate`, `playwright:validate`, `@tamiym/types` typecheck: pass.
- Dev servers stopped with the owner's approval, `pnpm build` OK, then `pnpm exec playwright test tests/e2e/admin/admin-team.comprehensive.spec.ts tests/e2e/admin/admin-users.comprehensive.spec.ts tests/e2e/admin/sidebar-navigation.comprehensive.spec.ts --project=setup --project=chromium-admin`: 27 passed (7 team tests, 3 of them new).
- After the review fixes: `pnpm --filter api test -- src/admin src/openapi/openapi-contract` 23 suites / 131 tests pass; typecheck and lint 0 errors; `openapi:check` pass; rebuilt and reran team + sidebar specs: 23 passed.
- NOT done: manual browser walkthrough by the owner; no e2e of a real ADMIN grant (it signs out shared seeded accounts); covered by service unit tests.

## Completion summary

Not complete.
