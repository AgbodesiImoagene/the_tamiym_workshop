# TTW-351 — Let an admin change their own sign-in email

**Epic:** 8 — Client review delivery\
**Status:** In review (reviews passed; browser journey and Playwright spec still to do)\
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

**Review 1 — independent subagent (fresh context, read-only), 2026-12-19, commit `1c4fdeb`. Verdict: PASS WITH FIXES.** No takeover path found. It read the code and ran no tests. I re-checked findings 1 to 3 in the code before recording them.

Important (to fix, then repeat the review):

1. Enumeration through the response: a taken address answers `expiresAt: null` (`admin-email-change.service.ts:164`), a free one a date; the cooldown only fires after a free request (429 vs 200); the free path does more work (timing); `GET` shows a pending row only for a free address. The ticket invariant says the answer must not reveal this. Fix: identical bodies, cooldown independent of the taken check, similar work on both paths.
2. A pending request survives a password change, password reset, MFA reset, suspension and deletion (nothing outside the service, the mail processor and the cleanup job touches `emailChangeRequest`). A stolen session plus password and code could queue a change to the attacker's mailbox that stays valid for 1 hour after the victim changes the password. Fix: delete the pending row in those events (or refuse in `confirm()` if the credentials changed after `createdAt`), with a test.
3. `docs/14-auth-and-session-architecture.md` was not updated (CSRF exemption, bucket, table), although the ticket plan promises it.

Minor: (4) two simultaneous requests can hit the unique constraint on `userId` and answer 500 instead of 429; (5) no TOTP replay protection (same as the existing login challenge, not a regression); (6) successful requests also use the rate-limit budget, and the confirm route shares the invitation bucket's IP budget; (7) test gaps: taken vs free responses, password change after a request, the simultaneous-request race, CSRF exemption with another admin cookie, confirm rate limit, suspended or deleted admin end to end.

Confirmed OK by the reviewer: email lower-casing everywhere, digest-only token in the fragment, no address or token in logs or audit, link built from configuration (no Host header), conditional-delete confirmation and unique-violation rollback, role and status checks, Swagger and migration. Not verified by the reviewer: the admin UI at runtime.

**Fixes made (branch `claude/ttw-351-review-fixes`):**

1. Enumeration: a taken address now stores the same row, sends the same notice to the old address, answers the same body (a real `expiresAt`) with the same cooldown and the same pending line; only the link mail is skipped. Tests: e2e "treats an address that already has an account exactly like a free one" and the matching unit test. Residual difference: one queue call fewer on the taken path (timing, not removed).
2. A pending request is deleted by `AuthSessionService.revokeAllForUser` (password change, password reset and the other callers) and by the admin MFA reset; a suspended admin is refused at confirmation. Tests: e2e (password change, MFA reset, suspended admin) and unit tests for `revokeAllForUser` and `resetMfaForUser`. Not added: deleting the row on account deletion, because `confirm()` re-checks role and status.
3. `docs/14-auth-and-session-architecture.md` now has the section "Admin sign-in email change (TTW-351)" and the CSRF exemption.
4. (minor) A simultaneous request that loses the unique index now answers 429; e2e test "never 500".

Not addressed (minor, decided to leave): 5 TOTP replay window (documented in doc 14), 6 shared confirm/invitation IP budget (documented), the remaining test gaps (confirm rate limit, CSRF exemption with another admin cookie).

Coverage after the fixes: 247 suites, 3873 tests pass; `coverage:diff` 843/903 changed lines (93.36%), `coverage:ratchet` OK (lines 87.85%).

**Review 2 — independent subagent (fresh context, read-only), 2026-12-19, commit `20b7050`. Verdict: PASS WITH FIXES, no critical or important finding.** It confirmed the three first-review issues closed from the code and ran `pnpm --filter api test -- src/auth src/privacy src/organizer src/admin` (74 suites, 723 tests pass); it ran no e2e. Minor findings: (1) the admin client typed `expiresAt` as nullable: fixed (`lib/account-email.ts`); (2) `POST /auth/sessions/revoke-all` also cancels a pending change: documented in doc 14; (3) suspension, role change and admin delete leave the row in place, so a suspension lifted or a demotion reversed within the hour would revive an old link (needs the old link, held only by the owner of the new address): NOT fixed, accepted as low risk, can be hardened later; (4) timing and queue-outage differences between a taken and a free address: accepted. The reviewer did not run the e2e specs; I ran them (39 tests pass) before the review.

**Verdict: PASS (with the accepted minors above).**

## Verification evidence

- Tests written first: `apps/api/test/admin-email-change.e2e-spec.ts` (13 tests) failed on all 13 before the code existed (routes absent), then passed. The admin tests `account-email.test.ts` failed (module not found) before `lib/account-email.ts`.
- `pnpm --filter api test:e2e` on the new spec, plus `auth-link-retention`, `admin-invitations`, `auth-surface`, `auth-rate-limit`, `auth-token-hashing`: 6 suites, 79 tests pass (real Postgres and Redis; the migration was applied to `tamiym_workshop_dev` and `tamiym_workshop_test`).
- `pnpm --filter api test` (unit): the first full run found one failure, `admin-route-permissions.spec.ts` (the three new routes had no decision); fixed in `admin-route-permissions.ts`. A later complete run with coverage: 247 suites, 3871 tests pass.
- `pnpm --filter api typecheck`, `pnpm --filter api lint` (0 errors), `pnpm --filter admin typecheck`, `pnpm --filter admin lint` (0 errors), `pnpm --filter admin test` (23 suites, 228 tests), `pnpm format:check`, `pnpm migrations:check`, `pnpm openapi:check`, `pnpm observability:validate`: OK.
- Coverage: a first full `test:coverage` hung for over 10 hours without output and was killed (cause unknown, not investigated). A second run finished in 544 s (the text-summary reporter failed to load, `coverage-final.json` was written). On it: `pnpm coverage:diff` passed (750/809 changed lines, 92.71%, floor 80%) and `pnpm coverage:ratchet` passed (lines 87.28%, floors unchanged). The failing reporter was not looked into.
- Playwright: `tests/e2e/admin/admin-email-change.comprehensive.spec.ts` (manifest `ADMIN-EMAIL-CHANGE`, helper `fixtures/admin-email-change-link.ts`) RUN 2026-12-19 on a throw-away database (`migrate deploy` + `seed:e2e`), a clean build, a copy of the repo on ports 4000-4003 and `REDIS_DB=14`, `NODE_ENV=test`: 5 specs + 11 setup = 16 passed (31.5 s). The first run found a bug in my spec (re-opening a spent link was a hash-only navigation, so the page did not reload); fixed in the spec, no product change. The throw-away database, copy and Redis db were removed afterwards. It uses throw-away admins, never the seeded one.
- NOT done: the same journey played by hand in a browser.

## Completion summary

Not complete. Shipped and merged into local main (not pushed): API (table, routes, two mails), admin UI, tests, two independent reviews (both PASS WITH FIXES, fixes made), coverage gates, architecture doc. Playwright spec run and green. Remaining: play the journey by hand in a browser. Accepted minors: see Review 2. Follow-up not ticketed: also delete the pending row on suspension, role change and admin delete.
