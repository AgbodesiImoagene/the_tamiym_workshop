# TTW-315 — Invite a new admin by email: backend, acceptance and sign-in path

**Epic:** Admin console
**Status:** Implemented, awaiting independent implementation review (nothing committed)
**Risk:** High (auth, admin privileges, new table and migration, outgoing email)
**Blocked by:** none for the code. Owner decisions marked "pending" below are recorded as documented defaults
**Blocks:** TTW-316 (admin UI and retirement of promotion). Roles and permissions ticket (number to be assigned) replaces the interim "any admin" rule.

## Background

Today an admin is created by promoting an existing account ("Make admin", TTW-312/TTW-314) or with the `admin:create` CLI script. Promotion has structural problems, confirmed in the code:

- It is one row, not two accounts. `User.email` is unique (`apps/api/prisma/schema.prisma`, model `User`), and promotion only changes the `role` column. The person's shopping account becomes their admin account: same email, same password, same history. An ADMIN cannot sign in to the customer app (`apps/api/src/auth/auth-surface.ts` `isRoleAllowedForSurface`), so they lose their shopping account while admin.
- The admin's password is the one they chose as a shopper.
- The product owner dislikes the concept of promotion and wants a dedicated admin identity.

Reusable pieces: `mintAuthToken`/`hashAuthToken` (`auth-token.crypto.ts`), the mail queue and `AUTH_LINK_JOB_OPTIONS`, the admin sign-in with TOTP enrolment on first login (verified in the design review: a never-signed-in ADMIN with a password and a verified email gets `ENROLLMENT_REQUIRED`, `auth.service.ts:531-546`), and e2e access to queued mail jobs (`tests/e2e/fixtures/signup-code.ts`).

## Proposal

An admin invites a **new** email address. The invitee sets a password from an emailed single-use link, then signs in to the admin console and enrols TOTP (existing flow). No account exists before acceptance. This ticket delivers the backend, the acceptance page and the sign-in path. The admin-facing UI and the removal of promotion are TTW-316, merged only after this ticket, so the platform is never left with the CLI as its only way to add an admin.

### Data

New table `AdminInvitation`, created with the Prisma CLI migration:

- `id`, `email` (**unique**, stored `trim().toLowerCase()`), `firstName`, `lastName`, `reason`, `tokenHash` (unique), `expiresAt` (indexed), `invitedById` (FK to `User`, `onDelete: SetNull`), `createdAt`.
- One pending invitation per email, enforced by the unique constraint. A row is **deleted** on acceptance and on revoke; the audit log is the history (so no `acceptedAt` column).
- Separate table, not a `User` row: a pending admin `User` would count in the admins list and the last-admin guard, and would be a sign-in target before the mailbox is proven. The admins list and the last-admin count read only `User`; before acceptance no `User`, `AuthSession` or `AdminMfaCredential` exists.

### API

All under `@Roles(ADMIN)` except acceptance. The invite check lives in one seam, `canInviteAdmins(actor)`, returning true for any ADMIN for now (interim, replaced by a permission check in the roles-and-permissions ticket).

- `POST /admin/admin-invitations` `{ email, firstName, lastName, reason(10–500) }`
  - Refuses (409) an email that already has any account, found with `user.findUnique({ email })` and **no status filter** (deleted accounts count). The message asks for another address.
  - Atomic upsert on `email`: a second invitation for the same email replaces token, expiry and details, so the older link dies at once ("resend").
  - Abuse limits: per-admin throttle (10 per hour, same `@Throttle` pattern as admin notifications), a cooldown between invitations to the same email, and a cap of 20 pending invitations. Limits are named constants.
  - Queues the mail job, audit `admin.invitation.created` (invitation id, domain of the email, reason; never the token).
- `GET /admin/admin-invitations`: pending, unexpired invitations.
- `DELETE /admin/admin-invitations/:id`: revoke (delete), audit `admin.invitation.revoked`.
- `POST /auth/admin/accept-invitation` `{ token, password }` (public). Named under `/auth/admin/...` so the surface is derived from the path as for admin login; like the other public admin routes it does **not** check Origin (decision recorded here).
  - Add the route to `CSRF_EXEMPT_PUBLIC_PATHS` (`csrf.guard.ts`), otherwise a browser holding an admin cookie gets 403.
  - Dedicated rate-limit bucket in `AUTH_RATE_LIMIT_BUCKETS`, small and IP-bound.
  - Password strength: reuse the `ResetPasswordDto` validator through a shared decorator, no copy.
  - Hash the password (bcrypt) **before** the transaction. In one transaction: conditional `deleteMany` of the invitation (`tokenHash` match, `expiresAt > now`); if count is 0 → generic error; create the `User` (ADMIN, ACTIVE, `emailVerifiedAt` = now, because only the mailbox holder has the link); audit `admin.invitation.accepted`.
  - If `user.create` hits a unique-email conflict (a customer registered in between), the transaction rolls back and the invitation would survive. So on that path the invitation is deleted in a separate step and the **same generic error** is returned (no distinct 409 that tells an unauthenticated caller the address has an account).
  - Invalid, expired, used, revoked, replaced and email-taken links all give the same error, with its own code (not `INVALID_RESET_TOKEN`).
  - After acceptance, the inviter gets a short "your invitation was accepted" email (mitigation for the interim "any admin" rule).
- Link: built only from configuration, never from request Host or Origin. New config read `ADMIN_APP_URL` (currently only in `.env.example` and docs; fallback to the first `AUTH_ADMIN_ORIGINS` entry), checked in `env-validation.ts`, documented. The token travels in the **URL fragment**: `<admin url>/auth/accept-invite#token=…`, so it never reaches server, proxy or CDN logs, nor a Referer header.
- Mail job: new job name added to `AUTH_LINK_JOB_NAMES` (so give-up is logged) and enqueued with `AUTH_LINK_JOB_OPTIONS` (so the raw link is not kept in Redis after failure). Payload carries `expiresAt` and the invitation id; the processor skips the job if the invitation expired or is no longer pending (revoked or replaced), like the sign-up code job. Logs carry the job id only, never the address or link.
- Cleanup of expired invitations in `AuthTokenCleanupService` (existing cron), spec extended.
- `ADMIN_INVITATION_TTL_MS` named constant = 3 days (owner decision). Risk recorded in the policy doc: a 3-day link on a privileged account is exposed if the mailbox is compromised; mitigated by single use, the inviter notification, and the accepted account being visible and removable in the admins list.

### Admin app (acceptance page only)

New public page `/auth/accept-invite` (outside any admin shell, like `/auth/login`): reads the token from the fragment, then clears it from the address bar; password and confirmation; `referrer: 'no-referrer'` and `noindex` metadata as on the web reset page (`apps/web/app/reset-password/layout.tsx`); on success a link to sign in, where TOTP enrolment starts.

Rejected: keeping promotion next to invitation; creating the `User` at invitation time; reusing `PASSWORD_RESET` tokens; token in the query string.

## Invariants

- No admin account exists, can sign in, or counts as an admin before acceptance.
- A token is single-use, expires, is stored only as a digest, and never appears in logs, audit rows, API responses, Redis after failure, or any server-received URL.
- Concurrent acceptances of one token create exactly one account; accepting, revoking, resending and expiring never leave a usable second link.
- An email that already has an account (any status) can never be invited; an existing account is never modified by an invitation.
- The last ADMIN can never be demoted (unchanged). Admin sign-in still needs a verified email and TOTP.

## Implementation plan

1. [x] Owner decisions recorded (lifetime 3 days; different email than any account; interim "any admin" rule behind `canInviteAdmins`; removed-admin dead end documented as unsupported, pending final owner confirmation).
2. [x] Tests first, watched failing for the right reason (missing modules and behaviours, see evidence), then schema and migration.
3. [x] Service, controllers, mail jobs and templates, CSRF exemption, rate-limit bucket, config and env validation, cleanup, Swagger, `pnpm openapi:generate`.
4. [x] Acceptance page and client call (`apps/admin/app/auth/accept-invite`).
5. [x] Docs: `docs/admin-invitation-policy.md` (new), `docs/14-auth-and-session-architecture.md`, `docs/00-package-state.md`, `docs/10-deployment-and-environments.md`, `apps/api/.env.example`.
6. [ ] Independent implementation review (not self-approved). The migration was **not** applied to the shared `tamiym_workshop_test` database: all runs used a throwaway database. Whoever merges must let the shared test and dev databases take it with `migrate deploy`.

### Deviations from the draft (found when reading the real code)

- **Throttle is per admin, not per IP.** The draft said "same `@Throttle` pattern as admin notifications". That pattern is `ThrottlerGuard` with its default tracker, which is the client IP: all admins behind one office address would share one budget. Added `AdminUserThrottlerGuard` (tracker = `admin:<id>`, IP only as fallback). Same `@Throttle` decorator, same constants.
- **Replace is delete + create under an advisory lock, not a single `upsert`.** A replaced invitation gets a **new id**, so the mail processor can tell "revoked or replaced" from the id alone (the job carries the invitation id, no digest). `pg_advisory_xact_lock` serialises creations, which makes the cap (20) and the cooldown exact; the `email` unique constraint stays as the backstop. `createdAt` is therefore the time of the latest send and drives the cooldown (no extra column).
- **Cooldown and cap answer 429**, an existing account answers 409 (as the ticket says).
- **Bad password strength on accept answers a validation 400 before the token is looked up** (same as a password reset). It does not consume the link and reveals nothing about it.
- **Mail processor now needs `PrismaService`** (to check the invitation is still pending); `MailModule` already imported `PrismaModule`.
- The shared strength rule is `@IsStrongAuthPassword()`; `ResetPasswordDto` now uses it (same rules, no behaviour change; its unit tests pass untouched).
- `docs/tickets/README.md` was **not** edited: the rows for TTW-309 to TTW-314 are absent there too, and TTW-316 is being written in parallel (merge-conflict risk). Add the TTW-315 and TTW-316 rows in one place when both merge.
- Playwright: run once the owner authorised it (ports were free). Two assumptions in the first draft of the spec were wrong and were fixed in the test, not the page: the page title is not an ARIA heading, and a spent link shows the form and is refused on submit.
- Known edge, not fixed: opening an invitation link in a tab already on `/auth/accept-invite` changes only the fragment, so the page does not reload and keeps its earlier state. Opening a link from an email is a new navigation and works.
- This work was done in the worktree branch `claude/keen-leavitt-345dab`, not on `claude/ttw-315-invite-admin`. Nothing is committed.

## Test and observability plan

- Unit: service (create, existing email incl. deleted, replace, cap, cooldown, revoke, accept happy/expired/used/revoked/replaced/email taken), DTOs, controllers, CSRF guard spec for the new path, mail processor (skips revoked/expired), cleanup service.
- Integration on real Postgres and Redis (`apps/api/test/*.e2e-spec.ts`, model `auth-token-hashing.e2e-spec.ts`): two simultaneous accepts; accept vs revoke; accept vs resend (old link dies); accept vs a customer registering the same email through sign-up verification; two simultaneous invites for one email; accept at expiry; acceptance while an admin cookie is present (CSRF); accept then admin login reaches `ENROLLMENT_REQUIRED`; extend `auth-link-retention.e2e-spec.ts` and the rate-limit e2e counters for the new bucket; assert the token is absent from logs and audit rows.
- Playwright: new helper next to `signup-code.ts` reading the invitation URL from the queued job (works because the mail processor does not autorun under `NODE_ENV=test`); journey: API-created invitation → accept page → password → admin login reaches TOTP enrolment; reuse of the link is refused.
- Observability: audit `admin.invitation.created|revoked|accepted`; rate-limit metrics; give-up warning via `AUTH_LINK_JOB_NAMES`.

## References

- `auth.service.ts` (`forgotPassword`, `resetPassword`, `login`, `webBaseUrl`), `auth-token.crypto.ts`, `auth-surface.ts`, `csrf.guard.ts:30-52`, `auth-rate-limit.guard.ts`, `constants.ts` (`AUTH_LINK_JOB_NAMES`, `AUTH_RATE_LIMIT_BUCKETS`, `PASSWORD_RESET_TOKEN_TTL_MS`), `mail.processor.ts`, `mail.module.ts`, `auth-token-cleanup.service.ts`, `admin-mfa.service.ts`, `account-policy.service.ts`.
- `apps/api/scripts/create-admin-user.ts` — break-glass bootstrap, unchanged.
- `docs/decisions/ttw-020-auth-surface-isolation.md`.

## Owner decisions

Decided (2026-12-05): lifetime 3 days; the invitee uses a different email than any existing account; `PATCH /admin/users/:id/role` will refuse `ADMIN` (done in TTW-316); "who may invite": not "every admin" in the long run. Roles and permissions come in another ticket; for now the invite routes keep the standard admin guard behind the `canInviteAdmins(actor)` seam. Interim reading to be confirmed by the owner.

Pending (from the design review):

1. Split into TTW-315 (this) and TTW-316 (UI and retirement of promotion). Recommended: yes.
2. A removed admin keeps a `User` row with that email, so they cannot be re-invited; the only way back is the `admin:create` CLI. Accept and document (recommended), or open a follow-up ticket.
3. Sign-off that removing "Make admin" and its tests is a deliberate behaviour removal (applies to TTW-316, listed there).

## Acceptance criteria

Legend: [x] verified by the evidence below; [~] partly verified, see the note.

- [x] `POST /admin/admin-invitations`, `GET`, `DELETE` work with the limits above; an existing email (any status) is refused with 409; a second invitation to the same email kills the first link. (`admin-invitations.e2e-spec.ts`: "creates an invitation…", "refuses with 409…", "enforces the resend cooldown, and a resend kills the older link at once")
- [x] The invitee opens the link, sets a password, signs in to the admin console and reaches TOTP enrolment; the link works once and expires after 3 days. (API: "creates one verified ACTIVE ADMIN who reaches TOTP enrolment, once…" and "lets an expired invitation expire at the boundary"; browser: `tests/e2e/admin/admin-invitation.comprehensive.spec.ts`, 2 passed)
- [x] Two simultaneous uses of one link create exactly one account (real Postgres test), and the other cases of the integration list pass. (describe "concurrency (real Postgres)": two accepts; accept vs revoke; accept vs resend; accept vs customer sign-up of the same address (concurrent and sequential); two simultaneous invites, from one admin and from two; accept at expiry; admin cookie present)
- [x] Accepting works while an admin cookie is present. ("works while an admin cookie is present…"; fails when the CSRF exemption is removed, see mutation check)
- [x] The token appears only in the URL fragment; it is absent from server logs, audit rows, API responses and Redis after a failed job. (e2e: link has an empty query and `#token=`; Logger and stdout captured during accept; audit rows and responses searched; `auth-link-retention.e2e-spec.ts` new case dumps every key of the mail queue after the final failure)
- [x] A revoked, replaced, expired, used or email-taken link gives the same generic error. (`expectGeneric` on each; expired and unknown bodies compared equal)
- [x] Per-admin throttle, resend cooldown and pending cap are enforced. ("throttles one admin… per admin and not per address", cooldown test, "refuses a new email once the pending cap is reached…")
- [x] The mail job is in `AUTH_LINK_JOB_NAMES` and a failed job is removed from Redis. (`mail.processor.spec.ts`; `auth-link-retention.e2e-spec.ts`)
- [x] The inviter receives an email when the invitation is accepted. (job `admin-invitation-accepted-email` queued after commit; e2e asserts its recipient. Delivery itself is the mail transport, stubbed under test)
- [x] Re-invitation of a removed admin is documented as unsupported. (`docs/admin-invitation-policy.md`, "What is not supported"; pending final owner confirmation)
- [~] Quality gates pass with evidence recorded below; OpenAPI regenerated; docs updated. (see Verification evidence for what was and was not run)

## Out of scope

- Admin UI for inviting and the removal of promotion → TTW-316.
- Promoting an existing account in any form; changing the `admin:create` CLI.
- Permissions: "only admins holding the invite permission may invite" → future roles-and-permissions ticket.
- Invitations for ORGANIZER or CUSTOMER.
- ORGANIZER email-verification dead end (separate ticket).
- Last-admin guard race (read then write; a SUSPENDED admin counts as an admin): pre-existing in `admin-users.service.ts`, flagged here, not fixed.
- Plus-addressing and Gmail dots cannot be policed.

## Design review

Independent design review, 2026-12-05 (fresh-context reviewer): **APPROVE WITH CHANGES**. Findings integrated above: CSRF exemption for the public route; auth-link job registration and Redis retention; admin link base URL config; token in the URL fragment with no-referrer; unique email for one pending invitation; correct handling of the unique-email conflict at acceptance (no distinct 409, bcrypt before the transaction); removed-admin dead end documented; flooding limits and a dedicated rate-limit bucket; list of affected tests (moved to TTW-316); concurrency test list; e2e token helper; cleanup in the existing cron; FK and index choices; 3-day lifetime risk recorded; inviter notification as mitigation of the interim "any admin" rule; split into two tickets. The reviewer judged "any admin may invite" acceptable as an interim rule (no regression from TTW-314) provided the mitigations above ship in this ticket.

## Implementation reviews

**Review 1, 2026-12-05 (fresh reviewer, security charter): CHANGES_REQUIRED.** No way found to bypass TOTP, take over an account or leak the token. Findings and what was done:

1. MAJOR, an invitation outlived its inviter's admin status (users are soft-deleted, so the foreign key never clears). **Fixed**: `accept` now requires the inviter to still be an ACTIVE ADMIN (`isInviterStillEligible`), else the same generic 400 and the row is removed. Tests: unit (gone, demoted, suspended, deleted) and two integration tests.
2. MAJOR, `create` could insert an invitation for an address that got an account between its first check and the insert. **Fixed**: the account check is repeated inside the locked transaction. Unit test added; the "accept versus resend" integration test passed 3 runs in a row. **Partly closed, see review 2:** `accept` does not take the advisory lock, so a very narrow interleaving remains.
3. MINOR, the completion summary contradicted the evidence. **Fixed** below.
4. MINOR, two e2e titles claimed more than they checked. **Fixed**: the first test now really covers unknown, expired, revoked, replaced and used links; the second is renamed.
5. MINOR, the identity limit (5 per token) of the new bucket is not exercised end to end. **Not changed**: only the IP limit is e2e-tested. Also noted: a real invitee who mistypes a weak password 5 times is locked out for 15 minutes.
6. MINOR, a valid link answers slower than a dead one. **Documented** in the policy (not exploitable without a valid token).
7. NIT, the "accepted" notice job keeps the invitee address in Redis if it fails. **Documented**, not changed.
8. NIT, Swagger: **fixed** (required fields on the invitation schema, 503 on the accept route). OpenAPI regenerated and checked.
9. NIT, not changed: "3 days" is hard-coded in the email template; no max length on `token`/`password`; the accept page loading state has no `role="status"`; any admin can revoke any invitation and the cap of 20 is global.

**Review 2, 2026-12-05 (fresh reviewer, full review of the corrected code): PASS.** No blocker or major issue; both review-1 fixes verified (inviter check inside the transaction, rollback then removal of the row, same generic 400, no audit or mail on refusal; mutation reasoning shows the new tests are not vacuous). Remaining, accepted and not changed:

- MINOR, `create` race only partly closed: if an accept commits between `create`'s account re-check and its insert, a stale invitation row and email can exist for an address that now has an account. It cannot create or overwrite an account (the later accept hits the unique constraint, gets the generic 400 and removes the row). Possible fix if wanted: make `accept` take the same advisory lock first. Not done, to keep the reviewed code unchanged.
- MINOR, the inviter check is not atomic: a demotion committed within milliseconds of an accept may not be seen.
- NIT, stacked doc comment: fixed (comment only). NIT, e2e inviter tests do not assert the absence of audit/mail (unit tests do).

The reviewer ran unit specs only (663 passed); integration, Playwright and OpenAPI regeneration were not rerun by them (the author ran them, see evidence).

## Verification evidence

Environment: Node v24.22.1; throwaway database `tamiym_workshop_test_ttw315` (created, migrated with `migrate deploy`, to be dropped) and Redis `REDIS_DB=7`. The shared `tamiym_workshop_test` was not touched; `seed:e2e` was not run.

**Tests first (red).** Before any implementation, the new and extended unit specs failed: 15 failed assertions plus 7 suites that could not load (`Cannot find module './admin-invitations.service'`, `./admin-invitation.policy`, `./admin-app-url`, `./accept-admin-invitation.dto`, `./create-admin-invitation.dto`, `./admin-invitations.controller`), for the right reason (missing code, not a typo in the test). Then green after implementation.

**Mutation checks** (production code temporarily broken, then restored; `diff` against the backup confirmed):

- Removing `auth/admin/accept-invitation` from `CSRF_EXEMPT_PUBLIC_PATHS`: "works while an admin cookie is present…" fails.
- Ignoring the consumed-count of the conditional delete in `accept`: "accept versus revoke" and "accept versus resend" fail. (The two-simultaneous-accepts test still passes, because `users.email` unique is a second backstop: one account either way. Both layers are intended.)
- Not deleting the invitation when the address was taken: both customer-versus-accept tests fail.

**Commands and results** (all from the worktree, `apps/api` unless noted):

| Command                                                                                      | Result                                                                                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm exec prisma migrate dev --create-only --name ttw315_admin_invitations`                 | migration `20261205112147_ttw315_admin_invitations` generated by the CLI (one `CREATE TABLE`, two unique and two plain indexes, one FK `ON DELETE SET NULL`); the unrelated comment change the CLI made to `migration_lock.toml` was reverted                                             |
| `pnpm migrations:check` (with a throwaway shadow DB, dropped)                                | `Prisma schema matches the migrations.`                                                                                                                                                                                                                                                   |
| `pnpm --filter api typecheck`                                                                | no output, exit 0                                                                                                                                                                                                                                                                         |
| `pnpm --filter api lint`                                                                     | 0 errors, 14 warnings, none in files touched here                                                                                                                                                                                                                                         |
| `npx jest` (all API unit tests)                                                              | Test Suites: 221 passed; Tests: 3450 passed                                                                                                                                                                                                                                               |
| `NODE_ENV=test … jest --config ./test/jest-e2e.json --runInBand` (all 87 integration suites) | 86 suites / 724 tests passed; 1 failed: `address-default-and-country-code` "a failed write rolls the cleared default back … edit" with `socket hang up`; re-run alone: 13/13 passed. Transient, in code this ticket does not touch                                                        |
| `test/admin-invitations.e2e-spec.ts` alone (after review 1: 22 tests, 3 runs in a row)       | 22 passed                                                                                                                                                                                                                                                                                 |
| `pnpm openapi:generate`, then `pnpm openapi:check`                                           | generated (additions only: 715 insertions, 0 deletions); `OpenAPI contract drift check passed.`                                                                                                                                                                                           |
| `pnpm --filter api build`                                                                    | exit 0; the two `.hbs` templates are copied to `dist/mail/templates`                                                                                                                                                                                                                      |
| `pnpm --filter admin typecheck` / `lint` / `exec jest`                                       | exit 0 / 0 errors (22 warnings, none in touched files) / 70 passed                                                                                                                                                                                                                        |
| `pnpm --filter admin build`                                                                  | exit 0; `○ /auth/accept-invite` listed                                                                                                                                                                                                                                                    |
| `pnpm --filter @tamiym/types typecheck` / `lint`                                             | exit 0 / exit 0                                                                                                                                                                                                                                                                           |
| `pnpm exec prettier --check` on every changed and new file                                   | all use Prettier code style                                                                                                                                                                                                                                                               |
| `git diff --check`                                                                           | clean                                                                                                                                                                                                                                                                                     |
| `pnpm --filter api test:coverage`, `pnpm coverage:ratchet`                                   | 86.57 % statements, 72.51 % branches, 78.95 % functions, 86.96 % lines; ratchet passed                                                                                                                                                                                                    |
| `pnpm coverage:diff`                                                                         | fails on lines of **other, unpushed local tickets** (`shipping-admin.service.ts`, `geo.service.ts`, `pricing.types.ts`, ...), because `origin/main` is behind the local `main`. The one line of this ticket it flagged (cleanup log line) was covered by a new test and no longer appears |
| `pnpm audit:prod`                                                                            | fails: 35 vulnerabilities (1 critical, 3 high) in the existing dependency tree. This ticket changes no `package.json` or lockfile                                                                                                                                                         |

**Playwright** (throwaway database `tamiym_workshop_test_ttw315_e2e`, migrated and seeded with `seed:e2e`; Redis db 7; servers started by Playwright from this worktree; web and app built with `next build`): `pnpm exec playwright test tests/e2e/admin/admin-invitation.comprehensive.spec.ts --workers=1` gave 2 passed (invite through the admin API, link read from the queued job, weak password refused, password set, sign-in reaches "Set up authenticator", reused link refused; missing and made-up tokens show "Link not valid"). Run together with `admin-login-no-google` (passed) and `admin-mfa.smoke`: its first test passed, its second failed with `429 Too many requests` on the seeded admin's MFA challenge, because my repeated runs used up that admin's `admin_mfa` limit. Not related to this ticket; not re-run.

**Not verified / not run:**

- Visual review and responsive layout of the acceptance page were not looked at.
- The real email (Handlebars render is unit-tested with the real templates; SMTP delivery is not exercised).
- `pnpm --filter web|app|ui` gates (those packages are not touched).
- The migration against a populated or the shared database (additive table only; no existing data involved).

## Completion summary

Backend and acceptance page of TTW-315 are implemented and verified at API, integration and unit level as listed above; the browser journey ran (2 Playwright tests passed, see above), the first independent review asked for changes that are fixed, a second review is pending, and nothing is committed. TTW-316 (admin UI, removal of "Make admin") is untouched.
