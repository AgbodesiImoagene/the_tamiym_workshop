# TTW-320 — Removing an admin deletes their account (no leftover customer account)

**Epic:** Admin console
**Status:** Not started (ticket written; nobody has designed or coded it yet)
**Risk:** High (it deletes an account and frees an email address; it touches sessions, audit rows and invitations)
**Blocked by:** None. Coordinate with TTW-317 (roles and permissions), which changes `AdminUsersService` and the Admin team page too.
**Blocks:** None

## Background

Admins join by invitation only (TTW-315/316): `PATCH /admin/users/:id/role` refuses the `ADMIN` role with 400, so nobody can promote an existing customer. An admin therefore never had a customer account.

Yet "Remove admin access" (TTW-312/318/319, the button in the drawer of an admin row on `/admin/team`) calls `PATCH /admin/users/:id/role` with `CUSTOMER`. The person is downgraded, not deleted:

- A customer account now exists that nobody asked for. It appears on the Users page.
- Its email address stays taken (`AdminInvitationsService.create` refuses any address that already has an account, whatever its status), so the same person cannot be invited again.
- They could sign in to the customer site with the admin's password.

The owner's decision (2026-12-06): removing an admin must delete their account, because "by default they should not have a user account".

## Proposal

To be confirmed in a design review before any code:

- "Remove admin access" deletes the account instead of downgrading it. Same guards as today: not the signed-in admin, not the last admin, a confirmation before acting, sessions revoked everywhere (the target is signed out of every session).
- Soft deletion, not a hard delete: status `DELETED`, personal data anonymised, the email address freed (a tombstone email), so audit rows, `invitedBy` links and other references stay valid and readable. The privacy flow already does this for customers: `apps/api/src/privacy/privacy.service.ts` (around line 384: `status: UserStatus.DELETED`, `email: tombstoneEmail`). Read it first and reuse it rather than writing a second deletion path. Check what it does for an ADMIN account (it may refuse, or need an admin variant).
- After the deletion, the same address can be invited again (the "email already belongs to an account" rule must not count a tombstoned account).
- API: decide between a dedicated route (for example `DELETE /admin/users/admins/:id` with a required reason, as for role changes) and reusing the role route. A dedicated route is clearer; the role route stays for non-admin roles.
- Admin UI: the drawer button and the confirmation text say that the account will be deleted and cannot be undone. The Admins list and the Users page never show the deleted account.
- Edge cases to decide: an admin with a pending invitation they sent (`invitedBy`), an admin with admin-MFA credentials and recovery codes (delete or keep), admin accounts that were promoted before TTW-316 and may have customer data (in development only: the product is not in production; list what the code finds and decide whether to block or downgrade those).

## Invariants

- The signed-in admin cannot delete themselves; the last admin cannot be deleted (checked in the API, under the same lock as today).
- Audit rows and invitations that point at the account stay readable.
- A deleted account cannot sign in, on either surface, and has no live session.
- Nothing here lets an admin delete a customer or an organiser.

## Implementation plan

1. Design review (read `privacy.service.ts`, `AdminUsersService.setUserRole`, the audit helpers, the MFA models); fill "Design review" below.
2. Tests first: unit and real-Postgres integration (deletion, address freed, re-invite works, last-admin and self guards, sessions revoked, audit kept, concurrency of two removals of the last two admins).
3. API change and Swagger; `pnpm openapi:generate` and `pnpm openapi:check`.
4. Admin UI (drawer text, confirmation, list refresh) and Jest tests.
5. Playwright: update `admin-team-drawer.comprehensive.spec.ts` and the removal specs (a real removal needs a throw-away admin created through the API, never a seeded one); manifest and `pnpm playwright:validate`.
6. Docs: `docs/admin-invitation-policy.md`, `docs/00-package-state.md`; independent review; fill this ticket with exact commands and results.

## Test and observability plan

- Unit/component: service rules, DTO, drawer text.
- Integration/e2e: real Postgres and Redis for the API; Playwright for the journey, on throw-away admins.
- Failure, retry, concurrency: two admins removing each other at the same time; removing an admin who is mid-session; removing twice.
- Logs: one audit entry per deletion (actor, target id, reason), no email in clear text in logs beyond what the audit already stores.

## References

- `apps/admin/components/team/admin-details-drawer.tsx`, `admins-table.tsx` — the current button and confirmation.
- `apps/api/src/admin/admin-users.controller.ts` (`PATCH :id/role`) and `admin-users.service.ts` (`setUserRole`) — the current downgrade.
- `apps/api/src/auth/admin-invitations.service.ts` (`create`, "emailTaken") — why the address stays blocked.
- `apps/api/src/privacy/privacy.service.ts` — existing soft deletion with a tombstone email.
- `docs/tickets/ttw-319-admin-team-detail-drawer.md`, `ttw-318-admin-team-page-redesign.md`, `ttw-317-admin-roles-permissions.md`.

## Acceptance criteria

- [ ] Removing an admin deletes their account; they do not appear on the Users page.
- [ ] The same email address can be invited again afterwards.
- [ ] The signed-in admin and the last admin cannot be removed; the API enforces it.
- [ ] The person is signed out everywhere and cannot sign in.
- [ ] Audit rows and invitation history stay readable.
- [ ] The confirmation says the account will be deleted.
- [ ] Quality gates pass with evidence recorded below.

## Out of scope

- Deleting customers or organisers from the admin console (privacy flow, separate).
- A "restore" or "undo" for a deleted admin: they are invited again instead.
- The roles and permissions model → TTW-317.

## Design review

To do before implementation (High risk): independent reviewer, blast radius, edge cases above, verdict.

## Implementation reviews

None yet.

## Verification evidence

None yet.

## Completion summary

None yet.
