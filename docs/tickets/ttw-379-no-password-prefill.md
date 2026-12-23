# TTW-379 — Never pre-fill the admin "Sign-in email" password, never return a password or hash

**Epic:** Admin account  
**Status:** Complete  
**Risk:** High (authentication)  
**Blocked by:** None  
**Blocks:** None

## Background

- Admin `/admin/account`, card "Sign-in email": the "Current password" field had `autoComplete="current-password"` (`apps/admin/app/admin/account/page.tsx`), which invites the browser to fill the saved password. The form default value was already `''`; nothing came from the API.
- Audit of `apps/api` (`select`/`include` on `User`, auth, admin, profile and privacy-export responses): no route returned `password` or `passwordHash`. Reads of `passwordHash` stay internal (change password, change email, erasure re-auth). Fragile spot: `loginWithGoogleProfile` loads the whole user row.

## Proposal

- Field: `autoComplete="new-password"`, value always empty.
- API: no behaviour change in responses. Google sign-in (`loginWithGoogleProfile`) now reads the user with an explicit `select` (`GOOGLE_SIGN_IN_USER_SELECT`, no `passwordHash`); the existing-account read that needs the hash for the pre-hijacking clean-up stays internal. Lock the guarantee with an e2e test that walks the routes returning a user or a session.
- Rejected: changing the "Password" card fields (`current-password` is correct there). Out of scope.

## Invariants

- No response body contains a key matching `password`, a bcrypt hash, or the clear password.
- The admin email-change form still works (field is typed by the admin).

## Implementation plan

1. Failing tests: admin component test, API e2e.
2. Field fix.
3. Harden user reads in the API.
4. Gates + browser check.

## Test and observability plan

- Unit/component: `apps/admin/__tests__/components/account-page.test.tsx`.
- Integration/e2e: `apps/api/test/no-password-in-responses.e2e-spec.ts`.
- Logs, metrics: none.

## Acceptance criteria

- [x] Field empty with `autocomplete="new-password"`.
- [x] e2e proves no password/hash in the audited routes.
- [x] typecheck, lint, tests pass.
- [x] Google sign-in no longer reads the password hash into the signed-in user.

## Out of scope

- Autocomplete of the "Password" card.

## Design review

Self-review: change is a single attribute plus read hardening; no schema, DTO or contract change, so no `openapi:generate`.

## Implementation reviews

Independent review of `9db1abd` (high effort), 6 findings, none blocking. Follow-up commit on `claude/ttw-379-review-fixes`:

- Google read narrowed with `select` (unit tests first, red then green). Five existing exact-argument assertions on `prisma.user.create/update` gained `select: expect.any(Object)`; nothing else about them changed.
- e2e extended: change-password, verify-email, reset-password, admin MFA enrol/confirm/challenge, `/auth/sessions` as admin. Checker now allows only `hasPassword`, matches bcrypt, argon2 and scrypt shapes, and fails if any test user's stored hash appears; its self-check covers each case.
- Component test: the "no leak" test now also checks every password input and that the form still sends what the admin types and empties after sending.
- Ticket text corrected (this section, status, summary).
- Skipped: the `new-password` autofill/suggestion concern. It needs a real browser with a saved credential; see "Not verified".

## Verification evidence

- Red first: `pnpm exec jest __tests__/components/account-page.test.tsx` (admin) failed with `Expected "new-password", Received "current-password"`; green after the fix.
- `pnpm --filter admin test`: 28 suites, 261 tests pass. `pnpm --filter admin typecheck`: ok. `pnpm --filter admin lint`: 0 errors (23 pre-existing warnings).
- `NODE_ENV=test pnpm --filter api test:e2e -- test/no-password-in-responses.e2e-spec.ts`: 6/6 pass (customer routes, register/forgot-password, privacy export + download, admin user lists/details/change-email, admin login challenge, self-check that proves the checker catches a leak). It asserts the real 2xx status so a refused call cannot pass.
- `pnpm --filter api typecheck`, eslint and prettier on the new test: ok.
- Browser (admin :3003 + API :3001, logged-in admin): `#account-email-password` has value `""` and `autocomplete="new-password"`; `/auth/me`, `/users/profile`, `/admin/users/page`, `/admin/users/admins`, `/auth/admin/change-email` return 200 with no `password` and no bcrypt hash.
- Review follow-up: `pnpm --filter api test -- src/auth` 30 suites / all pass (72 tests in `auth.service.spec.ts`); `no-password-in-responses.e2e-spec.ts` 8/8; admin `account-page.test.tsx` 3/3.
- Not verified: real browser autofill with a saved password (the browser may still offer a suggestion; the field itself is empty and not marked `current-password`).

## Completion summary

Admin field fixed. The API audit found no leak, so the e2e test is a regression guard. The Google sign-in reads were narrowed in the review follow-up; only the lookup of an existing account by email still reads the hash, because the pre-hijacking clean-up needs it, and that row is never used as the signed-in user. No DTO or contract change, so no `openapi:generate`. Committed in `9db1abd`; review fixes in the follow-up commit.
