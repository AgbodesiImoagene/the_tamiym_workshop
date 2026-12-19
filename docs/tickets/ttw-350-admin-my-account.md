# TTW-350 — "My account" page for the signed-in admin

**Epic:** 8 — Client review delivery\
**Status:** In review\
**Risk:** High (authentication: password change)\
**Blocked by:** None\
**Blocks:** None

## Background

The admin console has no way for the signed-in admin to manage their own account. The header of
`apps/admin/components/admin-shell.tsx` shows "Signed in as" (name, role) and a "Sign out" button,
nothing else. The Settings page (`apps/admin/app/admin/settings/site`) only holds site settings.

The API already has `POST /auth/change-password` (`auth.controller.ts`, current + new password) and
`PUT /users/profile` (`UpdateProfileDto`: `firstName`, `lastName`, `phone`). No admin screen calls
them. There is no route to change an email.

## Proposal

- Make the "Signed in as" block a menu with "My account" and "Sign out".
- New page `/admin/account` (visible to every signed-in admin, no extra permission):
  - Profile form: first name, last name, phone (email shown read-only) → `PUT /users/profile`.
  - Change-password form: current password, new password, confirmation → `POST /auth/change-password`.
- Zod + React Hook Form, with loading, error and success states. Reuse the admin API client in
  `apps/admin/lib/api.ts` (CSRF and session renewal already handled there).
- Plain English UI text.

## Invariants

- No API, DTO or permission change. The API still verifies the current password.
- No password or token is logged or stored by the page.
- Admin and customer sessions stay separate (TTW-020).

## Implementation plan

1. Tests first: form validation (Zod) and client calls.
2. Page `/admin/account` with the two forms.
3. Menu on the "Signed in as" block.
4. Playwright acceptance test for the journey (update `docs/playwright/prd-test-manifest.json` if required).

## Test and observability plan

- Unit/component: Zod schemas, error mapping (wrong current password).
- E2e: edit the profile, change the password, sign out, sign in with the new password.
- Failure: wrong current password, weak new password, API down.

## References

- `apps/admin/components/admin-shell.tsx` — header "Signed in as" and "Sign out".
- `apps/api/src/auth/auth.controller.ts` — `POST /auth/change-password`.
- `apps/api/src/users/users.controller.ts` — `PUT /users/profile`.

## Acceptance criteria

- [ ] The "Signed in as" block opens a menu with "My account" and "Sign out".
- [ ] The admin can change their name and phone; the change shows in the header.
- [ ] The admin can change their password; a wrong current password shows a clear error.
- [ ] After the change the admin can sign in with the new password.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- Changing the email (needs a new API route and email verification) → separate ticket to create.
- Two-factor settings of the admin's own account.
- Profile picture.

## Design review

Reviewer: Claude (same session as the author, so NOT independent: the independent implementation review is still to do). Date: 2026-12-18.

- **Blast radius:** `apps/admin` only (new page, new `lib/account.ts`, header menu in `admin-shell.tsx`, a notice on the login page). No API, DTO, schema or permission change.
- **Duplication check:** the customer app has the same forms (`apps/app/components/customer-settings-form.tsx`). Not reused: it is another surface (surface ownership rule) and depends on libraries the admin does not have. The admin keeps its own small version.
- **Interfaces:** `GET /users/profile`, `PUT /users/profile`, `POST /auth/change-password`, all existing and behind `JwtAuthGuard`. The user is always the session's user, taken from the token: no id in the request, so no way to edit another account.
- **Finding 1 (changes the design):** `AuthService.changePassword` revokes every session of the account and deletes the refresh tokens (TTW-179). The admin is therefore signed out right after a successful change. The page signs out explicitly (the logout call may answer 401, ignored), then goes to `/auth/login?passwordChanged=1`, which shows a notice. The page says so before the change.
- **Finding 2:** the API requires a strong new password (8+, upper, lower, number, symbol). The form applies the same rule so the admin gets the message before the request; the API stays the authority.
- **Finding 3:** `UpdateProfileDto` has no email and `IsPhoneNumber()` needs the international format, so the phone field asks for `+<country code>…`. An empty phone is left out of the request (the API refuses an empty string) which means a saved phone cannot be removed from this page.
- **Edge cases:** profile load failure (error + Retry); wrong current password (API message shown, the admin stays on the page); new password equal to the current one (refused client-side); Google-only account (API message shown).
- **Risks:** a password change ends the admin's sessions (expected, announced). No password is logged or stored: values live only in the form state, which is reset on success.
- **Verdict:** PASS to implement.

## Implementation reviews

Not done yet. An independent review (new session or `/code-review`) is required before this ticket is complete (high risk).

## Verification evidence

- `pnpm --filter admin test`: 22 suites, 221 tests pass, including the new `__tests__/lib/account.test.ts` (16 tests). The test file was run first without `lib/account.ts` and failed (module not found), then passed.
- `pnpm --filter admin typecheck`: OK. `pnpm --filter admin lint`: 0 errors (22 warnings, none in the new files). `pnpm format:check`, `pnpm docs:validate`, `pnpm playwright:validate`: OK.
- Browser: `/auth/login?passwordChanged=1` shows "Your password was changed. Sign in again with the new password." on the running admin dev server.
- NOT done: the signed-in journey (account menu → My account → save profile → change password → signed out → sign in with the new password). It needs an admin login with an authenticator code, which this session does not have. The Playwright spec `tests/e2e/admin/admin-my-account.comprehensive.spec.ts` (manifest `ADMIN-MY-ACCOUNT`) was written but NOT run (ports 3001-3003 are held by the dev servers). It deliberately never completes a password change, because that would end the shared seeded admin's sessions.

## Completion summary

Not complete. Code is written and unit-tested; the walkthrough, the Playwright run and the independent review remain. Nothing committed. The email change stays out of scope: a separate ticket still has to be created.

## Follow-up: menu entry made visible (2026-12-19)

The user found the link to My account hard to see: it was a small "Account ▾" text next to the role badge. The whole "Signed in as <name>" card in the header is now the button (label `Account menu`, with a ▾) that opens "My account" and "Sign out" (`apps/admin/components/admin-shell.tsx`). The `Account menu` accessible name is unchanged, so `admin-my-account.comprehensive.spec.ts` still applies; it was not re-run. Checked: admin typecheck OK, admin lint 0 errors, admin tests pass. NOT checked: looked at in a signed-in browser (needs the admin's authenticator code).

Second step (same day, asked by the user): a permanent "My account" link in the sidebar, in its own "Your account" section (visible to every admin, no permission), and the sign-in email shown at the top of the account menu ("Signed in with"). Same file. Checked: admin typecheck OK, lint 0 errors, 228 admin tests pass. Not run: Playwright `admin-my-account` (the `Account menu` button and the `My account` menu item keep their accessible names; the sidebar entry is a link, so the menu-item locator stays unique). Not looked at in a signed-in browser.
