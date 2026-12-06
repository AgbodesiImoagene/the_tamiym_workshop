# TTW-319 — Admin team: invite button in the table toolbar and a details drawer for each row

**Epic:** Admin console
**Status:** Implemented and verified (uncommitted); no independent review yet
**Risk:** Standard (front-end only; it moves the "Remove admin access", "Revoke" and "Re-invite" actions, which change data)
**Blocked by:** None (TTW-318 is on `main`)
**Blocks:** None. TTW-317 (roles) will add a Role column and should show it in the drawer too.

## Background

After TTW-318 the owner asked for two changes to `/admin/team` (`apps/admin/app/admin/team/page.tsx`):

- The "Invite an admin" button sits in the page header (`AdminShell` `actions`), far from the table it feeds.
- The tables show a few columns and a row-level action button; there is no place to see the whole record of an admin or an invitation (full reason, who invited, exact dates).

## Proposal

- **Button**: "Invite an admin" moves into the table toolbar, right of the search and the filter, on both tabs. The dialog itself is unchanged.
- **Drawer**: a `Sheet` (from `@tamiym/ui`, already exists) opening from the right. A click on a row, or the "View details" button at the end of the row, opens it. Esc, the close button and the overlay close it.
  - Admin drawer: email, name, status, two-factor, last sign-in, joined, and the action "Remove admin access" (not offered for the signed-in admin; the existing confirmation dialog is kept).
  - Invitation drawer: email, name, status, invited by, reason (in full), sent, expires, and the actions "Re-invite" (expired only) and "Revoke".
  - The row actions move from the row into the drawer; the row keeps only "View details".
- **URL**: the open drawer is `?detail=<id>`. Opening is a history step (Back closes it); closing replaces the entry. Any change of tab, search, filter or page closes it. A `detail` id that is not on the loaded page shows nothing (no error).
- **No API change**: the rows already carry every field shown.
- Rejected: a separate details page (more navigation for a read-only view); a left drawer (it would cover the sidebar, see TTW-318).

## Invariants

- The signed-in admin never gets "Remove admin access" (not even in the drawer), and nobody gets it before we know who the signed-in admin is.
- Removing still asks for confirmation; Revoke and Re-invite behave as in TTW-318 (same API calls, same messages).
- A row action button never opens the drawer by accident; the row stays usable with the keyboard.
- Focus returns to the row's "View details" button when the drawer closes.
- The pager is still the table footer; the page keeps one `role="status"` banner after an invitation.

## Implementation plan

1. Ticket and design (this file).
2. Tests first: `parseTeamDetail`, `buildTeamSearch` with a detail, the drawer components, the toolbar action slot.
3. `lib/team-view.ts`: `parseTeamDetail`, optional `detail` in `buildTeamSearch` (existing tests untouched).
4. `components/team/team-detail-drawer.tsx` (shell and definition list), `admin-details-drawer.tsx`, `invitation-details-drawer.tsx`.
5. Tables: clickable rows, "View details", actions moved into the drawers; toolbar `action` slot; page passes the invite dialog.
6. Playwright: update the locators that used the row buttons; add `admin-team-drawer.comprehensive.spec.ts`; manifest and `pnpm playwright:validate`.
7. Verification and this ticket.

## Test and observability plan

- Unit/component (jest, `apps/admin`): URL helpers; each drawer renders its fields and actions, hides "Remove admin access" for the signed-in admin; the toolbar renders the action slot.
- E2E (Playwright): button in the toolbar on both tabs; row click opens, Esc closes, focus returns; `?detail=` survives a refresh and Back closes; row button does not double-open; remove (Cancel only) and revoke through the drawer; the load-failure and own-row specs still pass.
- Failure/concurrency: the drawer closes by itself when its row disappears (removed or revoked elsewhere).
- No logs, metrics or alerts change.

## References

- `apps/admin/app/admin/team/page.tsx` — header action and tabs.
- `apps/admin/components/team/admins-table.tsx`, `invitations-table.tsx`, `team-toolbar.tsx`.
- `packages/ui/src/components/ui/sheet.tsx` — the drawer primitive.
- `docs/tickets/ttw-318-admin-team-page-redesign.md`.

## Acceptance criteria

- [x] "Invite an admin" is in the table toolbar on both tabs and no longer in the page header.
- [x] Clicking a row of either table, or its "View details" button, opens a drawer from the right with the record's details.
- [x] "Remove admin access", "Revoke" and "Re-invite" are available from the drawer and work as before.
- [x] `?detail=` keeps the drawer open on refresh; Back closes it; focus returns to the row button.
- [x] Typecheck, lint, tests, admin build, `pnpm playwright:validate` pass, with evidence below.

## Out of scope

- A Role column or role editing → TTW-317.
- New fields from the API (for example last IP, audit trail) → separate ticket if wanted.

## Design review

Not requested for this Standard-risk front-end change; an independent review can be run on request.

## Implementation reviews

None yet (not requested).

## Verification evidence

Run in this worktree, 2026-12-06.

- `pnpm exec jest` in `apps/admin`: 8 suites, 107 tests pass (6 new in `__tests__/lib/team-detail-view.test.ts`, written first and seen failing before `parseTeamDetail` existed).
- `pnpm exec tsc --noEmit` and `pnpm exec eslint components/team app/admin/team lib __tests__` in `apps/admin`: no output (0 errors).
- `pnpm exec next build` in `apps/admin`: succeeds; `/admin/team` is listed.
- `pnpm playwright:validate`: passed. `pnpm docs:validate`: passed. `git diff --check`: clean. `prettier --check`: only `apps/admin/app/globals.css` is flagged; it is not touched by this ticket.
- Playwright on alternate ports (API 4001, admin 4003, test database; the owner's 3000-3003 untouched): `playwright test --project=setup --project=chromium-admin tests/e2e/admin/admin-team`: 30 passed, then 1 failed on the last rerun. Earlier run with the same code: 27 passed and 4 failed, which I fixed (own-row spec needed the seeded search, duplicate email in the drawer, focus id lost while closing). The last failure is "an address that already has an account is refused": the page showed `ThrottlerException: Too Many Requests`, the API limit of 10 invitations an hour per admin, used up by my repeated runs. That test passed in the earlier full run.
- New spec `admin-team-drawer.comprehensive.spec.ts` (5 tests): invite button in the toolbar of both tabs; row click opens the drawer, Escape closes it and returns focus; View details opens one drawer, refresh keeps it, Back closes it; remove from the drawer with Cancel; invitation drawer with Revoke.
- Locator-only updates (no assertion weakened) in `admin-team.comprehensive`, `admin-team-redesign.comprehensive`, `admin-team-invitations.comprehensive`: Remove and Revoke are now reached through "View details".
- Screenshots checked by eye: list with the button in the toolbar, drawer at 1360 px and at 390 px.

Not verified: Re-invite from the drawer in a browser (no expired invitation in the test data; the code path is the same mutation as before), a real removal (it would sign a seeded admin out), Firefox and WebKit, screen reader and axe, a run on the standard ports 3000-3003, and the full jest/Playwright suites of the other apps.

## Completion summary

- "Invite an admin" moved from the page header to the table toolbar (right of search and filter) on both tabs. It sits next to the search form, not inside it, because the dialog's events would otherwise bubble to the search form through the React portal.
- Each row opens a right-hand drawer (row click or "View details"). Admin drawer: name, status, two-factor, last sign-in, joined, and Remove admin access (not for the own account). Invitation drawer: name, status, invited by, reason, sent, expires, Re-invite (expired) and Revoke invitation. The email is the drawer's subtitle, so it is not repeated in the list.
- `?detail=<id>`: opening pushes a history entry, closing replaces it, any tab/search/filter/page change closes the drawer. A drawer closes by itself when its row disappears.
- Deviation from the plan: the invitation actions are named "Revoke invitation" and "Re-invite" inside the drawer; the row buttons with long labels are gone. TTW-317 will still need to add its Role column to the drawer.
- No API, schema or migration change.
