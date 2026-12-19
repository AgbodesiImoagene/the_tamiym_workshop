# TTW-351 — Let an admin change their own sign-in email

**Epic:** 8 — Client review delivery\
**Status:** In review\
**Risk:** Critical (authentication: the email is the sign-in identity and the password-reset address)\
**Blocked by:** None (TTW-350 is merged in local main; the three decisions below were answered)\
**Blocks:** None

## Background

TTW-350 lets the signed-in admin edit their name, phone and password. It cannot change the email:
`UpdateProfileDto` has no email field, and no route changes it. An admin who changes mailbox
today needs a second admin to delete and re-invite the account.

The email is `User.email`, unique (`apps/api/prisma/schema.prisma:576`), and `emailVerifiedAt`
records its verification. Today's verification and reset tokens live in `AuthToken`
(`TokenType.EMAIL_VERIFICATION`, digest only, TTW-083), which has no place to store a new, not yet
confirmed address.

## Proposal

Two-step change, so a typo or a hijacked session can never lock the admin out or redirect the account:

1. **Request** (`POST /auth/admin/change-email`, admin surface only, authenticated): body
   `{ newEmail, currentPassword }`. The API checks the current password and that `newEmail` is free
   (the answer must not reveal whether an address is taken), stores a pending change (new address +
   token digest + expiry), and emails a single-use link to the **new** address. `User.email` is
   not touched yet. A notice goes to the **old** address.
2. **Confirm** (`POST /auth/admin/change-email/confirm`, public with the token): in one
   transaction, consume the token (conditional delete, as `verifyEmail`), re-check that the address
   is still free, set `User.email` and `emailVerifiedAt`, revoke every session of the account, and
   write an audit entry (old and new address masked). A second notice goes to the old address.
3. **Admin UI:** an "Email" section on `/admin/account` (TTW-350) with the form, a "check your
   inbox" state, and a pending-change line with a Cancel button. The confirm link opens a small page
   on the admin app that confirms and sends the admin to the login page.

Storage: a new table `EmailChangeRequest` (userId unique, newEmail, tokenHash, expiresAt, createdAt)
through a CLI-generated Prisma migration, rather than overloading `AuthToken`. One pending request
per user; a new request replaces the old one.

Rejected: changing the email directly with only the password (no proof of access to the new
mailbox); sending the link to the old address only (does not prove the new one works).

## Decisions (answered by the product owner, 2026-12-19)

- An admin changes their own email (not only another admin).
- The confirmation link lasts 1 hour.
- The change also asks for a fresh authenticator (TOTP) code, on top of the password.

## Invariants

- `User.email` stays unique; two concurrent confirmations of the same address cannot both win
  (database unique constraint, not a pre-read).
- The token is single use, digest-only, and expires; a replayed or expired link changes nothing.
- No email, token or password is written to logs (pino redaction).
- The response of the request never tells whether the new address already has an account.
- Confirming ends every session of the account, as a password change does (TTW-179).
- Customer accounts and the customer surface are untouched.

## Implementation plan

1. Design review (critical): threat and concurrency analysis, written before code.
2. Prisma model + CLI migration for `EmailChangeRequest`.
3. API: request, confirm, cancel; DTOs, Swagger, rate limit (`AuthRateLimitGuard`), audit events,
   mail templates (new address, old address notice).
4. `pnpm openapi:generate`, shared types.
5. Admin UI: Email section on `/admin/account`, confirm page, login notice.
6. Update `docs/14-auth-and-session-architecture.md` and the notification docs.

## Test and observability plan

- Unit: service rules (wrong password, address taken, expired token, replay).
- Integration (real Postgres): sequential and concurrent duplicate confirmation; two admins
  requesting the same new address, then both confirming; confirm after the address was taken.
- E2e: request, read the mail from the test outbox, confirm, sign in with the new address.
- Logs and audit: `admin.email.change_requested`, `admin.email.changed`, no secrets.

## References

- `apps/api/src/auth/auth.service.ts` — `verifyEmail` (single-use token pattern), `changePassword`.
- `apps/api/src/users/dto/update-profile.dto.ts` — no email field.
- `apps/api/prisma/schema.prisma:576` — `User.email` unique.
- `docs/tickets/ttw-350-admin-my-account.md` — the page this builds on.

## Acceptance criteria

- [ ] An admin enters a new address and their password, and receives nothing changed until the link is used.
- [ ] The link sent to the new address changes the sign-in email once, then is dead.
- [ ] The old address is warned at request and at change.
- [ ] A taken address is refused without revealing that it is taken.
- [ ] After the change, every session is ended and the admin signs in with the new address.
- [ ] Concurrent confirmations cannot create two accounts with the same email.
- [ ] Contracts, migration, docs and Playwright coverage updated; gates pass with evidence below.

## Out of scope

- Changing a customer or organiser email.
- Changing another admin's email.

## Design review

Reviewer: Claude (same session as the author, so NOT independent). Date: 2026-12-19. Risk is critical (sign-in identity, recovery address), so an independent implementation review is still required.

- **Blast radius:** a new table `email_change_requests` (additive migration `20261218221211_ttw351_admin_email_change`, generated by the Prisma CLI), `AuthModule` (new service, four routes), the mail queue (two jobs, two templates), the CSRF exempt list (one public path), the rate-limit guard (one bucket), the admin app (Email card, confirmation page). No existing column or route changes.
- **Threats considered:**
  - Stolen session: cannot redirect the account, because the request needs the current password and a fresh TOTP code; both are rate-limited per admin (`admin_email_change`, 5 per 15 minutes) and the old address is warned at request and at change.
  - Wrong address (typo): `User.email` does not change until the link sent to the new address is used.
  - Address enumeration: a taken address gets the same answer as a free one and no mail; an unusable link always gets the same 400 `INVALID_EMAIL_CHANGE_LINK`.
  - Link theft or replay: token only as sha256 digest, 1 hour, consumed by a conditional delete, carried in the URL fragment, page needs a button click (a mail scanner changes nothing), no token in any log or audit entry.
  - Cross-site: the confirm route is public and CSRF-exempt like the invitation route; the token in the body is the credential.
- **Concurrency:** two clicks on one link: the conditional `deleteMany` lets one win. Two admins confirming the same address: the unique index on `User.email` lets one win; the loser gets the same 400 (transaction rolled back). Request replaces the old row inside one transaction, behind a 1-minute cooldown. No transaction is open across a network call (the mails are queued after it).
- **Findings that changed the design:** (1) the first draft left a pending row behind if Redis refused the job: the row is now removed and the error rethrown; (2) the `GET`/`POST`/`DELETE /auth/admin/change-email` routes must be listed in `admin-route-permissions.ts` (self-service, `ANY_ADMIN`): found by `admin-route-permissions.spec.ts`; (3) `DTO` trims the address before validation (padded input was refused).
- **Left open:** no minimum delay between a password change and an email change; an admin without two-factor enabled cannot change the email (the code check fails): acceptable, since admin sign-in requires two-factor anyway.
- **Verdict:** PASS.

## Implementation reviews

Not done. An independent review (new session or `/code-review`) is required before this ticket is complete (critical).

## Verification evidence

- Tests written first: `apps/api/test/admin-email-change.e2e-spec.ts` (13 tests) failed on all 13 before the code existed (routes absent), then passed. The admin tests `account-email.test.ts` failed (module not found) before `lib/account-email.ts`.
- `pnpm --filter api test:e2e` on the new spec, plus `auth-link-retention`, `admin-invitations`, `auth-surface`, `auth-rate-limit`, `auth-token-hashing`: 6 suites, 79 tests pass (real Postgres and Redis; the migration was applied to `tamiym_workshop_dev` and `tamiym_workshop_test`).
- `pnpm --filter api test` (unit): the first full run found one failure, `admin-route-permissions.spec.ts` (the three new routes had no decision); fixed in `admin-route-permissions.ts`. A later complete run with coverage: 247 suites, 3871 tests pass.
- `pnpm --filter api typecheck`, `pnpm --filter api lint` (0 errors), `pnpm --filter admin typecheck`, `pnpm --filter admin lint` (0 errors), `pnpm --filter admin test` (23 suites, 228 tests), `pnpm format:check`, `pnpm migrations:check`, `pnpm openapi:check`, `pnpm observability:validate`: OK.
- Coverage: a first full `test:coverage` hung for over 10 hours without output and was killed (cause unknown, not investigated). A second run finished in 544 s (the text-summary reporter failed to load, `coverage-final.json` was written). On it: `pnpm coverage:diff` passed (750/809 changed lines, 92.71%, floor 80%) and `pnpm coverage:ratchet` passed (lines 87.28%, floors unchanged). The failing reporter was not looked into.
- NOT done: the signed-in journey in a browser (request, mail, confirm, sign in with the new address), and a Playwright spec for it.

## Completion summary

Not complete. API, migration, mails, admin UI and tests are written and pass where listed; the browser journey, Playwright coverage and the independent review remain. Nothing committed.
