# TTW-320 — Removing an admin deletes their account (no leftover customer account)

**Epic:** Admin console
**Status:** Implemented-unverified (code, API tests and the admin team Playwright specs pass; `pnpm verify`, the rest of Playwright and CI have not run)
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

- [x] Removing an admin deletes their account; they do not appear on the Users page.
- [x] The same email address can be invited again afterwards.
- [x] The signed-in admin and the last admin cannot be removed; the API enforces it.
- [x] The person is signed out everywhere and cannot sign in.
- [x] Audit rows and invitation history stay readable.
- [x] The confirmation says the account will be deleted.
- [ ] Quality gates pass with evidence recorded below.

## Out of scope

- Deleting customers or organisers from the admin console (privacy flow, separate).
- A "restore" or "undo" for a deleted admin: they are invited again instead.
- The roles and permissions model → TTW-317.

## Design review

**Not independent, and written after the code.** AGENTS.md asks for a design review before implementation on a High-risk ticket. What happened: the plan was approved by the owner before coding, and the notes below were written by the implementer afterwards. No independent design reviewer has looked at it.

- **Reuse of the privacy erasure.** `PrivacyService.executeErasure` is private, tied to a `PrivacyRequest`, and blocks on open orders, campaigns and payouts. Reusing it as is was not possible. The reusable core (tombstone row, then credentials) is extracted to `apps/api/src/privacy/user-tombstone.ts` and used by both paths; the privacy specs (24 tests) pass before and after.
- **Address freed by the tombstone itself.** The tombstone email changes `User.email`, so `AdminInvitationsService.create` no longer finds an account for the real address: no change to the invitation rule, only its comment.
- **Correction to the ticket.** The ticket says the last-admin rule is checked "under the same lock as today". On `main` there was no lock (`setUserRole` did `count` then `update`). The new `deleteAdmin` takes a Postgres advisory lock (key 3200001). TTW-317 (not merged) has its own `lockAdminRoleChanges`: both must take the same key when it lands.
- **Dedicated route** `DELETE /admin/users/admins/:id`; `PATCH :id/role` now refuses to move an `ADMIN` to any role (400).
- **`reason` is optional, in the query string** (deviation from the proposal "a required reason"): the approved UI confirms with a plain dialog and adding a reason field would change an approved design. The audit entry always has actor and target; the reason is stored when given (10 to 500 characters).
- **Edge cases decided:** an admin with customer data (orders, campaigns, payouts, designs) is refused with 409 and nothing changes (not anonymised in silence); invitations they sent are kept, and their pending links die by themselves (the inviter must still be an ACTIVE ADMIN); MFA credential, recovery codes, OAuth accounts and one-time tokens are deleted; the profile picture is deleted from the store after the commit (a failure is logged, never undoes the deletion).
- **Verdict:** proceed. Open risks: see "Not verified".

## Implementation reviews

**2026-12-06, `/code-review high`** run in the implementing session (not a fresh, independent one). Five findings, handled on 2026-12-07:

| #   | Finding                                                                                      | Handling                                                                                                            |
| --- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1   | The payout scheduler could sign a run with a deleted admin (a tombstone keeps `role: ADMIN`) | Fixed: `getSystemUserId` takes ACTIVE accounts only; new `payout-run-scheduler.service.spec.ts`, red before the fix |
| 2   | Nothing proved that deletions are serialised                                                 | Fixed: real-Postgres test holds the advisory lock and reads `pg_locks`; it fails when the lock is removed           |
| 3   | The Playwright journey had never run                                                         | Run (below). It found an outdated page header and a race in the new test, both fixed                                |
| 4   | `reason` travelled in a DELETE body                                                          | Fixed: query parameter; OpenAPI regenerated                                                                         |
| 5   | Design review not independent, no test of the dialog words                                   | Said plainly above; `lib/admin-delete-copy.ts` with a Jest test                                                     |

An independent review in a fresh session is still recommended before merging.

## Verification evidence (2026-12-07)

| Command                                                                                                                                                                                      | Result                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter api test:coverage`                                                                                                                                                            | 225 suites, 3504 tests passed                                                                                              |
| `pnpm coverage:ratchet`, `pnpm coverage:diff`                                                                                                                                                | passed (diff 81.65% of changed lines, floor 80%)                                                                           |
| `pnpm --filter api test:e2e -- privacy-lifecycle admin-invitations admin-team-lists admin-delete-admin auth-role`                                                                            | 5 suites, 52 tests passed (`admin-delete-admin`: 14)                                                                       |
| `pnpm --filter admin test`                                                                                                                                                                   | 9 suites, 110 tests passed                                                                                                 |
| `pnpm typecheck`, `pnpm lint`                                                                                                                                                                | passed                                                                                                                     |
| `pnpm openapi:check`, `pnpm docs:validate`, `pnpm playwright:validate`                                                                                                                       | passed                                                                                                                     |
| `pnpm format:check`                                                                                                                                                                          | only `apps/app/__tests__/lib/products.test.ts` and the local `ROADMAP.md`, untouched here                                  |
| `pnpm exec playwright test tests/e2e/admin/admin-team tests/e2e/admin/admin-invitation.comprehensive --project=setup --project=chromium-admin` on a throw-away database (dropped afterwards) | **34 passed** (last run, after the fix of the flaky test below), including the TTW-320 journey (delete, then invite again) |

Local trap met on the way: the generated Prisma Client on this machine came from the TTW-317 branch, so the built API answered 500 at sign-in on a database migrated from this branch. `pnpm db:generate` fixed it; all results above are from after that.

Existing tests changed on purpose, because the behaviour changed by design: in `admin-users.service.spec.ts`, "does not ask for a reason when removing admin access" became "refuses to demote an admin to any role", and the audit test now moves an ORGANIZER to CUSTOMER instead of an ADMIN. The admin Playwright specs have the new button and dialog words.

### Flaky test from TTW-319, fixed with the owner's approval

`admin-team.comprehensive.spec.ts`, "no remove action is shown while the signed-in admin is still unknown", failed 2 times out of 4: it pressed Escape before the own-row drawer had opened, so the drawer appeared afterwards and covered the table. One `await expect(drawer).toBeVisible()` was added after that click; no assertion changed. Then 8 passes out of 8 (`--repeat-each=8 --workers=1`).

Local trap: `pnpm build` can restore from the Turbo cache an API `dist/` built with another branch's generated Prisma Client (the cache does not see the gitignored client). `rm -rf apps/api/dist && pnpm --filter api build` fixed it.

### Open

- In the same spec, "lists admins only and protects the signed-in admin row" asserts that the drawer has no delete button right after the click, without waiting for the drawer: it can pass before the drawer opens. Noted, not changed.

- "Only two admins left, removing each other" cannot be set up on the shared test database: covered by the lock test plus the unit tests of the count.
- The full `pnpm verify`, the rest of the Playwright suite and CI have not run.

## Completion summary

Removing an admin now deletes their account (`DELETE /admin/users/admins/:id`): tombstone shared with the privacy erasure, address freed, sessions and credentials removed, role route no longer demotes admins. Committed and merged into the local `main` on 2026-12-07 at the owner's request. Left: an independent review, and the push (only when asked).
