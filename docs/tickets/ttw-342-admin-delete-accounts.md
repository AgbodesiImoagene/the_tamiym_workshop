# TTW-342 — Let an admin delete a customer or organiser account

**Epic:** 8 — Client review delivery  
**Status:** In progress  
**Risk:** Critical (irreversible erasure)  
**Blocked by:** None (TTW-339 and TTW-111 are on `main`)  
**Blocks:** None

## Background

`/admin/users` lets an admin view, change the role of, and suspend an account, but not delete it. The only deletion paths are the user's own erasure (`apps/api/src/privacy/privacy.service.ts`, immediate, password required) and the removal of an admin account (`AdminUsersService.deleteAdmin`). Stored files of an erased account are not removed (`object_store.media` is recorded `PROVIDER_DEFERRED`, see TTW-120).

## Proposal

Owner decisions (2026-12-17, not to be reopened):

- Delete sets `DELETED`, revokes every session and blocks sign-in; data stays intact and an admin can restore it for 90 days.
- After 90 days a scheduled task (scheduler role, idempotent, bounded) anonymises the account with the privacy erasure code. No second erasure code. The user row, orders, payments, payouts and audit entries stay.
- Refused while orders, campaigns or payouts are open (same rules as self-deletion), and while campaign money is still owed to the organiser.
- At anonymisation, images and designs tied to orders or to campaigns that sold are kept; all others are erased, thumbnails included, safely retryable.
- New permission `users.delete`, Super admin only. Never an admin, never yourself. Reason 10–500 characters, audit without personal data.
- Self-deletion stays immediate and unchanged.
- The 90-day period must be stated in the privacy policy.

## Invariants

1. A deleted account has no live session and cannot sign in, reset its password or link Google.
2. Deletion and restoration change no data other than status, sessions and the deletion record.
3. At most one open deletion per account.
4. Nothing is erased before the purge date; nothing is restored once erasure started (restore stays possible after the purge date until then).
5. Erasure never runs while obligations are open or a legal hold is in force.
6. A file referenced by an order (`designSnapshot`), a kept design or a product image is never erased.
7. An account is marked fully erased only once every purgeable file is gone.
8. No user, order, payment, payout or audit row is physically deleted.

## Implementation plan

1. Migration: `account_deletions` table and `users.delete` permission.
2. Tests on a real database, shown failing.
3. API: delete, restore, list of deleted accounts, guards.
4. Scheduled purge, reusing the privacy erasure and purging files.
5. Admin UI: Delete (table and drawer), Deleted filter, Restore, erasure date.
6. Playwright on a disposable database, docs, OpenAPI, gates, independent review.

## Test and observability plan

- Integration: permissions, each blocker, sequential and concurrent duplicates, restore against purge, storage failure then retry, `order-print-files.e2e-spec.ts` stays green.
- Playwright: delete, find under Deleted, restore.
- Logs: ids and counts only; no reason text, email or file link.

## References

- `apps/api/src/privacy/privacy.service.ts`, `privacy/user-tombstone.ts`
- `apps/api/src/suspensions/` (user-row lock, open-business queries)
- `apps/api/src/media/private-object-retention.service.ts` (bounded, retry-safe purge)
- `apps/api/test/order-print-files.e2e-spec.ts`

## Acceptance criteria

- [ ] A Super admin deletes and restores a customer or organiser account from the Users page.
- [ ] Deletion is refused with a clear message while business is open or money is owed.
- [ ] After 90 days the account is anonymised and its unprotected files are gone.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] Contracts, migrations and documentation are updated.

## Out of scope

- File erasure for self-deletion (TTW-120) unless the owner widens the scope.

## Design review

**State: approved by the owner on 2026-12-17, with the five recommendations below (including changing the two Playwright assertions).**

### Data

`account_deletions`: userId, `openUserId` (unique while open), reason, previous status, deleted by/at, `purgeAfter` (deleted at + 90 days), restored by/at, erased at, files purged at, pending avatar key, last attempt and error code. It tells an admin deletion (restorable) from a self-erasure (never restorable).

### Delete

One transaction: lock the user row `FOR UPDATE`, check the guards, set `DELETED`, revoke sessions and refresh tokens, create the record, write the audit entry.

Guards: role is not ADMIN, not yourself, not already deleted; no open order, campaign (DRAFT included) or payout (same lists as self-deletion); no positive campaign ledger balance; no erasure request active or on hold.

### Restore

Lock the user row, require an open record and erasure not started (owner decision 2026-12-18: the 90 days are a minimum, restore stays possible after `purgeAfter` until the erasure really starts); restore the previous status, close the record, audit. Sessions are not restored.

### Purge

Daily cron (scheduler role), bounded batch, oldest attempt first so failures do not starve it.

1. In the erasure transaction: lock the user row, re-check the record is still open and due, re-check obligations, then run the existing executors (`PrivacyService`, given a precondition hook; a `PrivacyRequest` of type ERASURE records the actions). The avatar key is saved on the deletion record before the row is cleared.
2. After commit: delete unprotected files; a database row changes only after its storage delete succeeded. A failure leaves `filesPurgedAt` empty and is retried.

A blocked account (payout reversed, legal hold) is skipped, shows why, and is retried.

### Concurrency

The user row lock serialises delete/delete, delete/suspend, restore/purge and purge/purge. `openUserId` unique is the database backstop. Paths that move money already require ACTIVE under the same lock (TTW-111). An order or campaign created by a request in flight during deletion is caught again by the obligation check before erasure.

### A deleted, not yet anonymised account

- Sign-in: "Invalid credentials"; Google: "Account is unavailable"; JWT and refresh refuse non-ACTIVE.
- Same email: stays reserved until anonymisation (registration answers as usual but sends nothing).
- Forgot password and resend verification already exclude `DELETED`.
- Admin lists, detail, role change and suspension already exclude `DELETED`; the new Deleted filter lists only restorable deletions.
- Public campaign pages show ACTIVE campaigns only, and an ACTIVE campaign blocks deletion.

### Files

Protected: designs named by an order item or by a campaign with at least one paid order; uploads named by any `designSnapshot`, by a protected design, by another user's design, or used as a product image. Everything else of the account is erased (originals, derivatives, thumbnails). A campaign product of a never-sold campaign is detached from an erased design before the design row is removed.

### Owner decisions (2026-12-17, recommendations accepted)

1. Suspended account: may it be deleted? Recommended: yes; restore brings it back suspended, the suspension stays open and is closed at anonymisation.
2. Public design share links of a deleted account: recommended refused while deleted (read-time check, no data change).
3. "Campaign that sold": recommended at least one paid order, even if refunded later.
4. File erasure for self-deletion: recommended left to TTW-120 (the purge is written to be reusable).
5. Permission to change the two existing Playwright assertions of "no Delete" (`admin-users.comprehensive.spec.ts:119` and `:134`).

## Implementation reviews

**Independent review (2026-12-18, fresh read-only agent).** No path erases order print files; restore vs. erasure races, double delete, storage retry, access while deleted, permissions and self-erasure were found sound. Findings and what was done:

1. High, money owed to a deleted account could not be paid out (a buyer pays an open order after deletion). **Fixed**: deletion is refused while a buyer can still pay an order on the organiser's campaigns. Test first (red), then green.
2. Medium, orders held by a suspension could never be released once the account is anonymised. **Fixed**: deletion is refused while a suspension still holds an unshipped paid order ("release them first"). Test first (red), then green.
3. Medium, the 90 days are not in the public privacy policy page. **Fixed (owner approved the wording, 2026-12-18)**: one sentence added to `apps/web/app/policies/privacy/page.tsx`, and documented in `docs/privacy/ttw-025-data-inventory.md`.
4. Low, the free-text reason may contain personal data and stays in the audit metadata and in `account_deletions.reason`. **Kept as is (owner decision)**: same convention as the suspension reason (TTW-111).
5. Low, an unshipped `PARTIALLY_REFUNDED` order does not block deletion (same rule as self-erasure, `open-obligations.ts`). **Moved to TTW-343** (owner decision): it changes the existing self-erasure rule.

Owner decisions on the open points (2026-12-18): (2) reason kept as is, as for suspensions; (3) **done**: restore stays possible after day 90 until the erasure really starts (test changed first: the old test pinned a refusal after 90 days); (4) a partially refunded unshipped order stays out of scope here, handled in its own ticket.

## Verification evidence

Run 2026-12-18 in the worktree, throwaway databases only.

- `pnpm lint`: 0 errors (22 admin and 14 api existing-style warnings). `pnpm typecheck`: 6/6. `pnpm test`: api 3741, admin 205, app 885, web 108, all passed. `pnpm openapi:check`, `pnpm docs:validate`, `pnpm format:check`: passed.
- API e2e on a real database: `admin-account-deletion` (31 tests), `privacy`, `admin-user`, `order-print-files`: 88 passed after the review fixes.
- Diff coverage `pnpm coverage:diff --base main`: 258/259 lines (99.61%, floor 80%). `pnpm coverage:ratchet` passed.
- Playwright (admin project, own ports and throwaway database, one run at a time): 203 passed; 2 failures not related and reproducible without this change: product image upload (needs MinIO) and an MFA login smoke that passed when re-run alone with `admin-users` and `admin-activity` (33 passed). The two "no Delete" assertions were changed with the owner's approval.
- Journey played in a real browser (Playwright screenshots): Users list, Delete with reason, Status "Deleted" with Restore and the erasure date, Restore. Account back to ACTIVE.

## Completion summary

Delete and restore from the Users screen (row button and drawer), Status "Deleted" with the erasure date, daily scheduled erasure reusing the privacy code, file clean-up that keeps order and sold-campaign files. Nothing committed. Before use on the dev database run `prisma migrate deploy` on `tamiym_workshop_dev` and restart the API. The seed file also changed (one new account): it may conflict with TTW-341. Remaining: items 3 to 5 above and the owner question.
