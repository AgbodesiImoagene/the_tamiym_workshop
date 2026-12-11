# Admin invitation policy (TTW-315)

**Status:** implemented (backend, acceptance page, and the Admin team page to send, list and revoke invitations; "Make admin" removed in TTW-316).

A new admin is added by **inviting a new email address**. Nothing is promoted: no existing account ever becomes an admin through this flow.

## How it works

1. An admin calls `POST /admin/admin-invitations` with `{ email, firstName, lastName, reason }` (reason 10–500 characters, kept in the audit log).
2. No account exists yet. A row in `admin_invitations` holds the invitation: the address (trimmed, lower-cased, unique), the names, the reason, the SHA-256 digest of the token, the expiry and who invited.
3. The invitee gets an email with the link `<admin app>/auth/accept-invite#token=…`. The token is in the **URL fragment**, which a browser never sends to a server, so it is absent from server, proxy and CDN logs and from a `Referer` header.
4. The page `/auth/accept-invite` (public, outside the admin shell) reads the token, removes it from the address bar, and asks for a password. It calls the public `POST /auth/admin/accept-invitation`.
5. In one transaction the API consumes the invitation (a conditional delete) and creates the `User`: role `ADMIN`, status `ACTIVE`, email verified (only the mailbox holder has the link). No session is issued.
6. The new admin signs in at `/auth/admin/login` and is sent to TOTP enrolment, exactly like every admin. Sign-in still needs a verified email and TOTP.
7. The inviter receives an email: "your invitation was accepted".

## Rules

| Rule                                        | Value                                                                                                                                                                                                                                                       | Where                                                    |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Lifetime of a link                          | **3 days** (owner decision)                                                                                                                                                                                                                                 | `ADMIN_INVITATION_TTL_MS`                                |
| One pending invitation per address          | enforced by a unique constraint; a second invitation **replaces** the first, so the older link dies at once ("resend")                                                                                                                                      | `admin_invitations.email`                                |
| Address already has an account (any status) | refused with 409; an existing account is never modified. A **deleted** account no longer owns its address (TTW-320: its email becomes a tombstone), so that address can be invited again                                                                    | `AdminInvitationsService.create`                         |
| Resend cooldown                             | 60 seconds per address                                                                                                                                                                                                                                      | `ADMIN_INVITATION_RESEND_COOLDOWN_MS`                    |
| Pending cap                                 | 20 unexpired invitations in total. Replacing a still-pending invitation does not change that number; **re-inviting an expired address adds a pending one, so the cap applies** (TTW-318)                                                                    | `ADMIN_INVITATION_MAX_PENDING`                           |
| Throttle                                    | 10 invitations per hour **per admin** (not per IP)                                                                                                                                                                                                          | `ADMIN_INVITATION_THROTTLE_*`, `AdminUserThrottlerGuard` |
| Acceptance rate limit                       | own Redis bucket `admin_invitation_accept`: 5 per token and 20 per IP, per 15 minutes                                                                                                                                                                       | `AUTH_RATE_LIMIT_BUCKETS`                                |
| Unusable link                               | unknown, expired, used, revoked, replaced and address-taken links all answer the same 400, code `INVALID_ADMIN_INVITATION`                                                                                                                                  | `AdminInvitationsService.accept`                         |
| Inviter still eligible                      | the inviter must still be an **ACTIVE ADMIN** when the link is used; if they were demoted, suspended or deleted, the link is refused with the same generic 400 and removed. The link of a compromised or rogue admin therefore dies with their admin rights | `isInviterStillEligible`                                 |
| Link base URL                               | `ADMIN_APP_URL`, else the first `AUTH_ADMIN_ORIGINS` entry, else `http://localhost:3003`. Never taken from a request header                                                                                                                                 | `resolveAdminAppUrl`                                     |

Concurrency is settled in PostgreSQL: creation is serialised by an advisory lock (so the cap and the cooldown are exact), acceptance and revocation are conditional deletes (so of two simultaneous requests exactly one wins), and `users.email` and `admin_invitations.email` are unique. Integration tests: `apps/api/test/admin-invitations.e2e-spec.ts`.

Notes: the generic answer hides _why_ a link is dead, but a valid link takes longer to answer (a password hash is computed) than an unknown one; only someone already holding a valid 256-bit token could notice, so this is accepted. The "accepted" notice job carries the invitee's address (no token) and, like other mail jobs, can stay in Redis if it fails.

Known narrow windows (accepted): the inviter check at acceptance is not atomic with the commit, so a demotion made within milliseconds of an accept may not be seen; and an accept that commits exactly while a resend for the same address is being created can leave one stale invitation and email for an address that now has an account. It can never create or overwrite an account; the stale link answers the generic 400 and is removed.

## Listing and re-inviting (TTW-318)

The Admin team page has an Invitations tab fed by `GET /admin/admin-invitations/page` (envelope `{ items, total, page, limit, totalPages }`, search by email or name, `status=PENDING|EXPIRED`, newest first). It shows **pending and expired** invitations; an expired row stays until the daily cleanup removes it. "Re-invite" on an expired row is the same `POST /admin/admin-invitations` for the same address, names and reason: the expired row is replaced by a fresh pending one, with the same limits (hourly throttle, cap). The array route `GET /admin/admin-invitations` (pending only) is unchanged. Both require `admins.invite` (TTW-317); neither a revocation nor a replacement is allowed when the pending invitation carries a role with permissions the caller does not hold.

## Removing an admin deletes the account (TTW-320)

"Delete admin account" (drawer of an admin row on the Admin team page, after a confirmation) calls `DELETE /admin/users/admins/:id` (optional `reason` query parameter, 10 to 500 characters; the admin page sends none). Admins never had a customer account, so none is left behind. `PATCH /admin/users/:id/role` refuses to move an `ADMIN` to any other role (400, "delete the account instead").

- **Soft deletion, shared with the privacy erasure** (`apps/api/src/privacy/user-tombstone.ts`): status `DELETED`, email `deleted_<id>@privacy.invalid` (the real address is **freed**), no password, name "Deleted User", no phone, no picture. The row stays, so audit entries and `invitedBy` links keep pointing at it.
- **No way back in:** every session is revoked; one-time tokens, the second factor with its recovery codes, and linked OAuth accounts are deleted. A deleted account cannot sign in on either surface.
- **Guards**, checked inside one transaction under the role-change advisory lock (`ADMIN_ROLE_CHANGE_LOCK_KEY`, TTW-317) so two simultaneous removals cannot empty the team: needs `admins.manage` and every permission of the removed admin's role (403), never the last holder of `roles.manage` (409), not yourself (400), only `ADMIN` accounts (400; never a customer or an organiser), never the last ACTIVE admin (400), unknown or already deleted (404), and nothing that holds customer data, i.e. orders, campaigns, payouts or designs (409; admins promoted before TTW-316, development data only).
- **Invitations they sent:** kept, listed with their name as "Deleted User". Their pending links stop working, because the inviter must still be an ACTIVE ADMIN when the link is used (rule above).
- **Scheduled payout runs** are signed by an ACTIVE account only: a deleted admin keeps the `ADMIN` role, so `PayoutRunSchedulerService` filters on status.
- **Audit:** one `admin.user.deleted` entry in the same transaction (actor, target id, optional reason, no email address).
- **Invite again:** the same address can be invited as a brand-new admin; nothing of the old account comes back.
- The deleted account loses its admin role (`adminRoleId` is cleared).

## Who may invite (TTW-317)

Inviting, listing and revoking invitations needs the permission `admins.invite`, held through the admin's role (see `docs/admin-roles-and-permissions-policy.md`). The routes carry `@RequirePermission('admins.invite')` and `AdminInvitationsService` checks it again. The invitation carries an admin role (`adminRoleId`, required): the invitee receives it on acceptance. The inviter can only choose a role whose permissions they **all** hold (no escalation), and the same check runs again when the link is used: if the inviter has since lost `admins.invite` or a permission of that role, or is no longer an active admin, the link answers like any dead link. Invitations created before TTW-317 have no role and are refused on acceptance like any dead link (no admin is ever created without a role); send a new invitation. Acceptance also takes the role-change lock so a role cannot be edited or deleted halfway.

Safeguards that stay: the inviter is emailed when the invitation is accepted; every step is audited (`admin.invitation.created`, `.revoked`, `.accepted`; never the token, its digest, the link or the full address); the new account is visible in the admins list.

## Risk accepted: a 3-day link on a privileged account

If the invitee's mailbox is compromised during those 3 days, whoever reads the mail can set the password. Mitigations: the link is single-use; a resend or a revocation kills it at once; the inviter is told on acceptance; the account still needs TOTP enrolment at first sign-in, and an unwanted account is visible and removable in the admins list. An admin who suspects a leak should revoke the invitation (`DELETE /admin/admin-invitations/:id`).

## What is not supported

- Inviting an ORGANIZER or a CUSTOMER.
- Promoting an existing account by invitation. (Promotion no longer exists: `PATCH /admin/users/:id/role` with `ADMIN` returns 400, TTW-316.)
- Plus-addressing and Gmail dots cannot be policed: `a+1@x.com` and `a@x.com` are different addresses to the API.

## Break-glass

`pnpm --filter api admin:create` is unchanged: it creates an admin from the command line, with no email, for the first admin of an environment or when no admin can sign in.

## Operations

- Migration `…_ttw315_admin_invitations` adds one table. Rollout: deploy the migration, then the API. Rollback: the API ignores the table, so roll the code back first; `DROP TABLE "admin_invitations"` is safe once no code uses it (pending invitations are lost, which only means asking for new ones). No backfill, no change to existing tables.
- The mail job `admin-invitation-email` is in `AUTH_LINK_JOB_NAMES` and queued with `AUTH_LINK_JOB_OPTIONS` (`removeOnFail: true`): at its final failure the job, and so the link, leaves Redis, and a warning names the job id only. The processor skips the job if the invitation expired, was revoked or was replaced.
- The daily `AuthTokenCleanupService` run deletes expired invitations.
- `ADMIN_APP_URL` must be set (or `AUTH_ADMIN_ORIGINS`, required in production) to the public origin of the admin app, or invitation links point at the wrong place. `validateEnv` rejects a value that is not an http(s) URL.
