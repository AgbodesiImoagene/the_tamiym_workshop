# TTW-318 — Redesign the Admin team page: invite in a dialog, paged tabs, filters

**Epic:** Admin console
**Status:** Complete. Independent review PASS (findings addressed); owner saw the page in a browser and approved; committed and merged into local `main` on 2026-12-05 (not pushed).
**Risk:** High (the page lists admin accounts and drives admin invitations)
**Blocked by:** None (TTW-312, TTW-314, TTW-315, TTW-316 are on `main`)
**Blocks:** None. Overlaps with TTW-317 (roles and permissions) on the same page: see "Invariants" and "Out of scope".

## Background

`apps/admin/app/admin/team/page.tsx` grew over four quick tickets. It now stacks three cards on one page: the admins table, an always-visible "Invite an admin" form, and a "Pending invitations" list. The owner tested the invitation flow end to end and it works; the layout is the problem:

- The invite form takes the space of a whole card although it is used rarely (`page.tsx`, card "Invite an admin").
- The admins list is capped at 100 rows with no paging and no status filter (`GET /admin/users?role=ADMIN&take=100`, `AdminUsersService.searchUsers`: `take` is clamped to 100). `GET /admin/users/page` never returns admins by design (TTW-313).
- Pending invitations are a plain list with no paging, no search and no filter (`GET /admin/admin-invitations` returns every unexpired row as an array, `AdminInvitationsService.list`). An expired invitation vanishes from the page and cannot be seen or re-sent.
- "Remove admin access" confirms with inline Confirm/Cancel buttons that make the row jump.
- Raw `ACTIVE` text instead of a badge; no sign of who has set up two-factor authentication, nor of the last sign-in.

## Proposal

### Page

One page, two tabs (`Tabs` from `@tamiym/ui`), the active tab kept in the URL:

- **Header action** (`AdminShell` `actions`): a button "Invite an admin" that opens a **modal dialog** (`Dialog` from `@tamiym/ui`; it already exists, so no new primitive). A left drawer was rejected: it would cover the admin sidebar. The existing `Sheet` stays unused.
- **Tab "Admins"**: toolbar (search by email or name, status filter All / Active / Suspended), then one table whose footer is the pager. Nothing is rendered under the table. Columns: Admin (email, name, "(you)"), Status (badge), Two-factor (badge: Enabled / Not set up), Last sign-in, Joined, actions. Row action: "Remove admin access" opens a confirm dialog (`ConfirmDialog`, destructive). The signed-in admin has no action. A new column (TTW-317: Role) is one `TableHead` plus one `TableCell` in `admins-table.tsx`.
- **Tab "Invitations"** (label chosen because expired invitations are now shown; the owner's wording was "Pending invitations"), with a count badge of the _pending_ invitations: toolbar (search, filter All / Pending / Expired), one table with the pager as its footer. Columns: Invitee (email, name), Status (badge Pending / Expired), Invited by, Sent, Expires, actions. Actions: Revoke (all rows), "Re-invite" (expired rows only: same address, names and reason, same endpoint as a new invitation).
- **Invite dialog**: same fields and rules (email, first name, last name, reason 10–500, trimmed), same warning text about what an invitation does, now with Zod + React Hook Form like the other admin forms (`site/page.tsx`, `failed/page.tsx`, login). API refusals (409 existing account, 429 limits) are shown inside the dialog as received. On success the dialog closes, the page switches to the Invitations tab (Pending filter, page 1), and a `role="status"` message names the address and says the link works once and expires in 3 days. Radix handles focus trap, focus return to the button, Escape and overlay click; closing resets the form.
- **State in the URL** (`tab`, `q`, `status`, `page`), read with `useSearchParams`, written with `router.replace` (same pattern as `orders/page.tsx`): a view can be shared and survives a refresh. Changing a filter, the search or the tab resets the page to 1; a page past the last one falls back to the last. Unknown values fall back to defaults (a hand-edited URL never breaks the page).
- **States**: skeleton rows while loading, per-tab and per-filter empty states ("No admin matches these filters.", "No invitation yet."), an error with Retry, `keepPreviousData` while paging.
- Styling: only the classes and tokens the admin app already uses (`text-black/55`, `border-black/8`, `rounded-xl`…); `AdminStatusBadge` gets `SUSPENDED` and `EXPIRED` tones. Responsive: toolbar stacks under `sm`, tables scroll horizontally inside their frame.

### API

Both new routes are `@Roles(ADMIN)`, documented in Swagger, and share the envelope `{ items, total, page, limit, totalPages }` of `GET /admin/users/page` and `GET /admin/shipping-zones/page`.

1. `GET /admin/users/admins` (new). Query `q` (email or name, case-insensitive), `status` (`ACTIVE` | `SUSPENDED`; anything else is a 400, `DELETED` never listed), `page` (default 1), `limit` (default 10, max 50). Only `role = ADMIN`, never `DELETED`. Order `createdAt desc, id asc` (stable). Item: the usual list fields plus `lastLoginAt` and `mfaEnabled` (true when `AdminMfaCredential.enabledAt` is set; the secret is never selected). No schema change.
2. `GET /admin/admin-invitations/page` (new, next to the unchanged array route). Query `q` (email or name), `status` (`PENDING` = not expired, `EXPIRED`; absent = both), `page`, `limit` (same bounds). Order `createdAt desc, id asc`. Item: the existing invitation view plus `status`. Calls `assertCanInvite` like every invitation entry point (seam `canInviteAdmins` untouched).
   - The old array route `GET /admin/admin-invitations` is **kept as is**: Playwright cleanup code (`admin-team-invitations.comprehensive.spec.ts`, `admin-invitation.comprehensive.spec.ts`) and `apps/api/test/admin-invitations.e2e-spec.ts` read it. A `/page` sibling is the repo's precedent (TTW-310, TTW-313). Removing the array route is deferred.
3. **Cap fix needed by "re-invite"**: today `create` skips the pending-cap check whenever a row exists for the address (it is a "replace"). Replacing an _expired_ row adds a new pending invitation, so it would slip past the cap of 20. The cap is now checked when the existing row is absent **or expired**. Resend of a still-pending row is unchanged.

OpenAPI regenerated with `pnpm openapi:generate` (never by hand); `pnpm openapi:check` stays green.

### Rejected alternatives

- Breaking the array route into an envelope: it breaks four existing consumers for no gain; not in production, but needless.
- Counting pending invitations from the filtered list: the badge would change with the search. It uses its own `limit=1` request to `/page?status=PENDING` and reads `total`.
- A kebab menu for row actions: each row has at most one action, a visible button is faster and more accessible.
- Closing the admin sidebar with a drawer, a role selector, an "invite again" for still-pending rows, bulk actions, CSV export: out of scope (see below).

## Invariants

- The last-admin rule, "Remove admin access" (sets the account back to customer, signs the person out of other sessions, needs the confirm step), and the refusal to remove oneself (no action on the signed-in admin's row, and none shown while `/auth/me` is still loading) do not change.
- Invitation limits are unchanged: 10 per hour per admin, 60 s cooldown per address, 20 pending in total (now also for re-invitations of expired rows), address with an account refused with 409.
- A pending invitee is never an admin and never appears in the admins table.
- The invitation API never returns a token or its digest; the new routes return the existing view only (plus `status`).
- The new admins route never returns a non-ADMIN, a DELETED account, a password hash, a TOTP secret or the avatar key.
- The accept-invitation page and the sidebar are untouched.
- TTW-317: authorization stays in `@Roles(ADMIN)` plus `canInviteAdmins`; this ticket adds no permission logic, and the table file isolates columns so a Role column is additive.

## Implementation plan

1. [x] Ticket and design review (this file).
2. [x] Tests first, watched failing for the right reason: API unit and integration (admins page: filters, search, paging, order, DELETED/non-admin exclusion, no secrets; invitations page: filters, search, paging, status; cap on expired re-invite), DTO specs, admin lib (URL state, invitation form schema, client functions).
3. [x] API: DTOs, service methods, controllers, Swagger, cap fix; `pnpm openapi:generate`.
4. [x] Admin app: `lib/team-view.ts` (URL state), `lib/dashboard.ts` client functions, components under `components/team/`, page rewrite, `AdminStatusBadge` tones, `admin-invitation-form.ts` Zod schema (the existing `validateInvitationForm` and its tests stay).
5. [x] Playwright: update locators of the two existing team specs (no assertion removed), add journeys, update `docs/playwright/prd-test-manifest.json` and run `pnpm playwright:validate`.
6. [x] Docs: `docs/admin-invitation-policy.md` (expired visible, re-invite, cap), `docs/00-package-state.md`, `docs/16-playwright-regression-strategy.md`.
7. [x] Gates with evidence; browser check of the page (screenshots, desktop and phone width).
8. [x] Independent implementation review: PASS, findings addressed (see below).

## Test and observability plan

- Unit/component: `AdminUsersService.listAdminsPage`, `AdminInvitationsService.listPage` (Prisma mocked: where clause, skip/take, ordering, envelope, `status` derivation), DTO validation specs, controller guard/metadata specs, admin `team-view` URL parsing, invitation Zod schema parity with `validateInvitationForm`, client query-string builders.
- Integration (real Postgres): admins endpoint with seeded admins, a customer, a suspended and a deleted admin (only ADMIN, no DELETED, status filter, search, paging boundaries, stable order, `mfaEnabled`, no secret fields); invitations endpoint (pending vs expired, search, paging, never a token); cap applied to re-invitation of an expired row; 403 for a non-admin; 401 anonymous.
- Browser (Playwright, real API): button opens the dialog, Escape closes it and focus returns to the button, validation, API refusal inside the dialog, invite → lands on Invitations tab with the pending row (always revoked in `finally`), admins pager, filters, URL survives reload, remove-confirm dialog opens and Cancel changes nothing, own row has no action. **No new spec sends an invitation beyond the single existing happy-path journey and the existing 409 journey**, because of the 10-per-hour throttle shared with other specs. The remove action itself is never confirmed in e2e (it signs a seeded admin out).
- Failure/retry: the error state with Retry is exercised by blocking the list request in one Playwright test (external to first-party logic, a network failure, not a mock of an API answer).
- Logs, metrics: no new log lines; the routes are read-only; audit is unchanged (create and revoke already audited).

## References

- `apps/admin/app/admin/team/page.tsx` — current stacked page (448 lines).
- `apps/api/src/admin/admin-users.service.ts:60` — `listUsersPage`, template for the envelope.
- `apps/api/src/admin/admin-users.service.ts:107` — `searchUsers`, capped at 100.
- `apps/api/src/auth/admin-invitations.service.ts:280` — `list`, unexpired only; `:195` the cap check skipped on replace.
- `apps/api/src/admin/admin-invitations.controller.ts` — routes and throttling.
- `apps/api/src/auth/admin-invitation.policy.ts` — `canInviteAdmins`.
- `apps/admin/app/admin/orders/page.tsx:15` — URL-query state pattern.
- `packages/ui/src/components/ui/{dialog,tabs,skeleton,table}.tsx`, `confirm-dialog.tsx` — existing primitives.
- `docs/admin-invitation-policy.md`, `docs/tickets/ttw-317-admin-roles-permissions.md` (main checkout).

## Acceptance criteria

- [x] "Invite an admin" is a button that opens a dialog; no form is visible on the page until then; the dialog keeps the fields, the 10–500 rule, the warning, the API error messages, success feedback, focus return and Escape.
- [x] The admins table is paged (10 per page) with the pager as the table footer; nothing is rendered below it.
- [x] Invitations are a second tab with a pending-count badge, Revoke, the expiry date, paging; expired invitations are visible and can be re-invited.
- [x] Admins can be filtered by status and searched; invitations by Pending/Expired and searched; both survive a reload through the URL.
- [x] `GET /admin/users/admins` and `GET /admin/admin-invitations/page` exist with the shared envelope, stable order, Swagger, and tests against PostgreSQL; the array route and every existing consumer still work.
- [x] Re-inviting an expired address cannot exceed the cap of 20 pending invitations.
- [x] Last-admin rule, remove-confirm, own-row protection, invitation limits and sidebar unchanged (existing tests pass; locators updated, no assertion removed).
- [x] `pnpm openapi:check`, `pnpm playwright:validate`, typecheck, lint, tests and build pass with evidence recorded below.
- [x] Independent implementation review: PASS.

## Out of scope

- Roles, permissions, a Role column, who may invite → TTW-317.
- Resending a still-pending invitation from the UI (the API already supports it), bulk actions, export, sorting by column.
- Re-activating a removed admin (documented gap in `docs/admin-invitation-policy.md`).
- Removing the array route `GET /admin/admin-invitations` and the old `GET /admin/users?role=ADMIN` use: kept for existing consumers.

## Design review

- **Reviewer:** author's checklist, 2026-12-05. An independent design reviewer must confirm before the work is called done; no code was written before this section.
- **Blast radius and callers:** the page and its new components; `AdminUsersController`/`Service` (one route and method added), `AdminInvitationsController`/`Service` (one route and method added, one condition changed in `create`), `AdminStatusBadge` (two tones added; other users unaffected), `docs/openapi/openapi.json` and `packages/types/src/openapi.generated.ts` (regenerated). Existing consumers of the array route: two Playwright specs and `admin-invitations.e2e-spec.ts` (unchanged contract). `searchAdminUsers` stays for the Users page callers.
- **Duplication check:** reuses the `/page` envelope shape, `USERS_PAGE_SIZE` style constant, the orders-page URL pattern, `@tamiym/ui` `Dialog`, `Tabs`, `Skeleton`, `ConfirmDialog`, `Table`. A small shared `paginate(page, limit)` helper is not introduced (two lines, three copies would be, so the new methods reuse the arithmetic of `listUsersPage` verbatim).
- **Interfaces:** see Proposal. `status` values: admins `ACTIVE|SUSPENDED`; invitations `PENDING|EXPIRED`. `mfaEnabled: boolean`, `lastLoginAt: string|null`.
- **Edge cases:** page beyond the last (service clamps nothing, returns empty items with the real `totalPages`; the client falls back to the last page); `limit` out of 1–50 is a 400; empty search after trim ignored; `%` and `_` in `q` are literal (Prisma `contains` escapes them); invitation expiring while the page is open (row shows Pending until refetch; Revoke still works, Re-invite then hits the cooldown/replace rules and any error is shown); the signed-in admin removed from another tab (list refetch, mutation error shown); two admins removing each other (last-admin rule decides in the API, unchanged); `/auth/me` slow (no remove action shown, as before); `q` of 254 characters (no limit needed, Prisma parameterises).
- **Concurrency:** read-only routes. The cap fix runs inside the existing advisory-lock transaction, so it is exact under concurrency.
- **Security:** both routes behind `JwtAuthGuard` + `RolesGuard` + `@Roles(ADMIN)`; invitations also through `assertCanInvite`. Selected columns are explicit (no `passwordHash`, no `avatarKey`, no MFA ciphertext: only `enabledAt` is read and turned into a boolean). Search term only reaches Prisma as a parameter. Page state in the URL contains no personal data beyond the search text the admin typed. No secret ever enters the URL (the invitation token is not on this page).
- **Migration/rollback:** none (no schema change). Rollback is a code revert; OpenAPI regenerated.
- **Accessibility:** dialog from Radix (focus trap, Escape, labelled by title and description); tabs keyboard-navigable; icon-free buttons with text; badges carry text, not colour alone; pager is a `nav` with an `aria-label` and a live region for "Page x of y"; table frame scrollable with a caption-less labelled region.
- **Risks:** (1) TTW-317 will edit the same page: columns are isolated in `admins-table.tsx`, and the overlap is flagged to the owner. (2) Playwright and the invitation throttle: no new invitation-sending spec. (3) The tab label differs from the owner's example ("Invitations" instead of "Pending invitations").
- **Test plan:** above. **Verdict:** proceed (pending independent confirmation).

## Deviations from the plan

- **Tab label** is "Invitations" (with a pending-count badge), not "Pending invitations", because expired invitations are listed too.
- **Admins "Joined" column shows the date only** (the time made the row too wide); "Last sign-in" keeps date and time.
- **Found while testing in a browser:** a tab that is leaving stays mounted for a moment, so the Admins table briefly asked the API with the Invitations filter (`status=PENDING`), which answered 400 and logged a console error. Fixed in `page.tsx` (each table is rendered only while its tab is active). The Playwright guard against console errors caught it.
- **Existing Playwright specs, locators only** (no assertion removed, weakened or skipped): in `admin-team.comprehensive.spec.ts` the empty-state text is now "No admin matches these filters." (was "…this search."); in `admin-team-invitations.comprehensive.spec.ts` each journey first clicks "Invite an admin"; the pending item is a table row instead of a list item and its text is "Expires"; "the invitee is not in the admins table" now clicks the Admins tab first (the Invitations tab has a table too); the existing-account refusal presses Escape and looks at the Invitations tab.
- No component (jsdom) tests: the repo has no Testing Library. Page logic is in pure, unit-tested modules (`team-view.ts`, the Zod schema, the client functions); behaviour is covered by Playwright.

## UX improvements added beyond the owner's list (to confirm or remove)

1. Status shown as a **badge** (Active / Suspended; Pending / Expired) instead of raw text.
2. **Two-factor badge** (Enabled / Not set up) and **Last sign-in** ("Never" when none) on each admin row (data already in the database, no schema change).
3. **Invitations: Invited by, Sent and Expires** columns; **expired invitations visible** with a **Re-invite** button.
4. **View in the URL** (`tab`, `q`, `status`, `page`): shareable, survives a refresh, each change is a history step so the Back button undoes it; a hand-edited URL falls back to defaults.
5. **Skeleton rows** while loading, a **clear empty state** per tab and per filter with a **Clear filters** button, an **error state with Retry**, and the previous page stays on screen while the next one loads.
6. **Confirm dialog** for "Remove admin access" (names the person, says what happens) instead of inline Confirm/Cancel buttons that moved the row.
7. After a successful invitation the page **switches to the Invitations tab** so the new row is visible, with a dismissible confirmation.
8. The invite dialog shows a **character counter** for the reason, field errors under each field, and the API's own refusal inside the dialog; closing it clears the form.
9. Long emails are **truncated with a tooltip**; tables scroll horizontally inside their frame on small screens.
10. API fix: **re-inviting an expired address now counts against the cap of 20 pending invitations** (it used to slip past it).

## Implementation reviews

### Review 1 — independent reviewer (did not write the code), 2026-12-05

**Verdict: PASS** (no blocking finding; 4 non-blocking findings below). The reviewer changed no code; this section is the only edit. Charter: High risk, security and data exposure, cap change, contracts, page UX and accessibility, test quality, TTW-317 fit.

**1. Security and data exposure**

- `GET /admin/users/admins` (`apps/api/src/admin/admin-users.controller.ts:77`): class-level `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(ADMIN)`. Fields come from `ADMIN_USER_LIST_SELECT` plus `lastLoginAt` and `adminMfaCredential.enabledAt` only (`admin-users.service.ts`, `listAdminsPage`), turned into a boolean; no hash, avatar key or TOTP secret is selected. `role = ADMIN` and `status != DELETED` are fixed in the `where`; the DTO accepts only `ACTIVE|SUSPENDED` (`DELETED` is a 400). `limit` max 50.
- `GET /admin/admin-invitations/page` (`admin-invitations.controller.ts:144`): same guards plus the throttler guard, and `listPage` calls `assertCanInvite` first. The `select` is explicit and has no `tokenHash`. The route is declared before `@Delete(':id')`; there is no `@Get(':id')`, so no route shadowing (also true for `admins` in the users controller).
- `q` only reaches Prisma as a parameter (`contains`, insensitive). Nothing secret enters the page URL.

**2. Cap change in `AdminInvitationsService.create`** (`auth/admin-invitations.service.ts`, around lines 190–225)

- All of it still runs inside the transaction after `pg_advisory_xact_lock`, so reading the row, counting pending and replacing are serialised: exact under concurrency. The count is `expiresAt > now`, so an expired row being replaced is not counted (correct: it adds one pending).
- Cooldown unchanged (checked first, whenever a row exists). A still-pending row is replaced without the cap (unchanged); a missing or expired row gets the cap. The delete-then-create order is kept. Behaviour before/after is identical except for the expired-row case, which is the intended fix. Integration test `re-inviting an expired address replaces it and respects the pending cap` shows 429 when full, with the expired row kept, then 201 and replacement.

**3. Contracts**

- Swagger complete on both routes (summary, description, 200 schema with the envelope, 400/401/403, bearer and cookie auth). The old array route `GET /admin/admin-invitations` is untouched (diff) and covered by the integration test `keeps the array route working for existing consumers`.
- `pnpm openapi:check`: "OpenAPI contract drift check passed."

**4. Page** (`apps/admin/app/admin/team/page.tsx`, `components/team/*`, `lib/team-view.ts`) — read in full against the acceptance criteria

- Button + Radix dialog (focus trap, Escape, focus return, reset on close, API refusals inside the dialog), two tabs with pending-count badge, paged tables with the pager as footer, URL state (`tab`, `q`, `status`, `page`) with safe fallbacks, skeleton / empty / error + Retry states, `keepPreviousData`, out-of-range page fallback, confirm dialog before removal, no action on the signed-in admin's row and none while `/auth/me` is unresolved or failed (safe default). A leaving tab is not rendered, so the Admins table never sends `status=PENDING`.
- Adding the TTW-317 Role column is additive: one `TableHead`, one `TableCell` and `COLUMN_COUNT` in `admins-table.tsx`; the invite form fields live in one dialog file.

**5. Tests** — new tests are relevant (where clause, paging, tie-break, DELETED/non-admin exclusion, no secret field, cap on expired rows, DTO bounds, URL parsing, client query strings, Zod parity with `validateInvitationForm`). Existing tests: in `git diff` of the three existing specs no assertion was removed or weakened; only locators changed (open the dialog first, row instead of list item, click the Admins tab before checking the table, empty-state wording). The 409 journey still proves nothing was created, by looking at the Invitations tab after Escape.

**Findings (all non-blocking; fix, or accept in writing)**

1. **Low–medium, accessibility.** `apps/admin/components/team/admins-table.tsx` (`<TeamToolbar key={view.q} …>`) and `invitations-table.tsx` (same). `key={view.q}` remounts the whole search form whenever the applied search changes, so a keyboard user who types and presses Enter loses focus on the search box (focus falls back to `body`). Not exercised in a browser by the reviewer (no Playwright run). Suggested fix: sync the draft in the toolbar with a state-reset on prop change instead of a key, or restore focus after submit; add one Playwright check that the search box is still focused after Enter.
2. **Low, inaccurate claim.** Ticket "UX improvements" item 4 says "back button works". `router.replace` (`page.tsx` `setView`) adds no history entry, so Back leaves the page instead of undoing a tab or filter change. Either say so in the ticket or use `router.push` for tab changes. The comment "Clear, back button" in `team-toolbar.tsx` is moot for the same reason.
3. **Low, test hygiene.** `apps/api/test/admin-team-lists.e2e-spec.ts` (`re-inviting an expired address…`) inserts up to 20 filler pending invitations into the shared test database. For its duration any other session or Playwright run that sends an invitation gets a 429. It cleans up in `finally`, but it is a cross-run coupling worth a comment. There is also no concurrent-request test for the cap on expired rows; the advisory lock covers it by design, so this is not blocking.
4. **Low, documentation.** The ticket header still says "awaiting independent review" and the criterion "Independent implementation review: PASS" is unticked: update both once the author accepts this review. A pending row can show Pending for up to one refetch after its expiry second (accepted in the design review).

**Commands re-run by the reviewer (real output)**

- `pnpm turbo run typecheck lint --force` (no cache): `Tasks: 12 successful, 12 total`; lint 0 errors (admin 22 warnings, api 14 warnings, none in the changed files).
- `pnpm typecheck` (first run, turbo cache hit): 6 successful. `pnpm lint`: 0 errors.
- `pnpm --filter api test`: Test Suites 223 passed, Tests 3482 passed.
- `pnpm --filter admin test`: Test Suites 7 passed, Tests 101 passed.
- `pnpm openapi:check`: "OpenAPI contract drift check passed."
- `pnpm playwright:validate`: exit 0. `pnpm docs:validate`: exit 0. `git diff --check`: exit 0.
- Integration (real PostgreSQL/Redis), `jest --config ./test/jest-e2e.json --runInBand test/admin-team-lists test/admin-invitations`: Test Suites 2 passed, Tests 32 passed.

**Not verified by this reviewer:** Playwright was not run (ports 3000–3003 left alone, per instructions): the 15 browser tests and the author's screenshots are the author's evidence only; focus behaviour (finding 1), the dialog, the tabs and the phone layout were read in code, not seen. No screen reader or automated accessibility scan. `pnpm build`, `coverage:diff` and `coverage:ratchet` were not re-run. Behaviour of re-invite in a browser is covered by API tests only (as the author states).

### Review findings addressed (author, 2026-12-05)

1. Search box lost focus after Enter (form was re-keyed): the toolbar no longer remounts; its draft follows the applied search. Playwright: `Enter keeps focus in the search box, and Back undoes a tab change`.
2. "Back button works" was inaccurate (`router.replace`): changes now use `router.push` (one history step each); only the out-of-range page correction replaces. Same Playwright test.
3. Comment added in `admin-team-lists.e2e-spec.ts` about the temporary filler invitations on the shared database. No concurrent-cap test added: the advisory lock serialises it by design (accepted).
4. Ticket status and criteria updated. A pending row may show Pending until the next refetch after its expiry second (accepted in the design review).

## Verification evidence

**Update after the review fixes (2026-12-05):** admin typecheck, lint (0 errors) and tests (101) re-run and green; Playwright (alternate ports as below) 16 team tests passed (the new `Enter keeps focus in the search box, and Back undoes a tab change` included) plus the 10 setup tests; `docs:validate`, `playwright:validate`, `git diff --check` and `prettier --check` clean. **Test robustness found on the way:** other suites leave hundreds of admins in the shared test database, so the seeded e2e admin was no longer on page 1 (newest first). The team specs now open the seeded admins through the search (`?q=e2e%40tamiym.test`) instead of relying on their position; only navigation changed, no assertion was removed. The list below is the first run.

All run in this worktree on 2026-12-05.

- Tests written first and seen failing for the right reason: API unit specs (`listAdminsPage is not a function`, `listPage is not a function`, `error.getStatus is not a function` for the cap case = the old code answered 201), DTO specs (module not found), admin lib specs (`getAdminsPage is not a function`, `Cannot find module team-view`), integration spec `apps/api/test/admin-team-lists.e2e-spec.ts` (404 on both new routes; 201 instead of 429 for the expired re-invite).
- `pnpm typecheck`: 6 successful, 0 errors.
- `pnpm lint`: 0 errors (admin 22 and api 14 warnings, none in the new or changed files; the files were linted separately before).
- `pnpm test`: api 223 suites / 3482 tests, admin 7 / 101, app 80 / 885, web 15 / 108, all passed.
- API integration against real PostgreSQL and Redis: `test/admin-team-lists.e2e-spec.ts` 10 passed (admins only, no DELETED, status filter, search, stable paging with identical `createdAt`, page beyond the end, 400 on bad query, 401, 403, no secret field, pending/expired filter, array route unchanged, cap on expired re-invite and replacement); `test/admin-invitations.e2e-spec.ts` still passes (32 tests across the two files).
- `pnpm openapi:generate` then `pnpm openapi:check`: "OpenAPI contract drift check passed."
- `pnpm playwright:validate`, `pnpm docs:validate`: passed. `git diff --check`: clean. `prettier --check` on every changed file: clean.
- `pnpm --filter admin build`: compiled, `/admin/team` generated.
- `pnpm coverage:diff`: 656/811 lines (80.89%, floor 80%), passed; `pnpm coverage:ratchet`: passed.
- Playwright (Chromium, real API and database): 15 team tests passed (3 existing files updated plus the new `admin-team-redesign.comprehensive.spec.ts`: dialog open/Escape/focus return, field validation, pager is last, URL state and reload, empty state and Clear filters, status filter, badges, remove confirm and Cancel, load failure and Retry), plus the existing sidebar specs: 50 passed, 1 failed (see below).
- **How Playwright was run:** not on ports 3000-3003 (the owner's servers were left alone). A separate API on 3101 (built from this worktree, test database) and a separate admin on 3103 were started and stopped afterwards, with a wrapper config that points Playwright at them. The owner's servers on 3001 and 3003 were not touched (checked after).
- The one failure, `sidebar-layout.comprehensive.spec.ts › text links on review pages can be read`, is `net::ERR_BLOCKED_BY_ORB` on design thumbnails served by the 3101 API to the 3103 origin: an artefact of the alternate ports, on moderation pages this ticket does not touch. **Not re-run on the standard ports.**
- Seen in a browser: screenshots of the Admins tab, the Invitations tab, the invite dialog with validation errors, and the page at phone width (390 px), taken with Playwright against the worktree build. The test database holds 532 admins, which shows the pager working (page 1 of 54).

### Not verified

- Re-invite of an expired invitation in the browser (no route creates an expired row; covered by API unit and integration tests only).
- Confirming a removal in the browser (it signs a seeded admin out; the API rules are unchanged and covered by the existing service tests).
- Firefox, WebKit, a screen reader, an automated accessibility scan; the standard-port Playwright run; the whole API integration suite (only the two invitation-related files).
- The hourly invitation throttle (10 per admin per hour) was not hit by this run; two specs send or attempt one invitation each.

## Completion summary

Shipped: invite dialog, Admins and Invitations tabs (paged, filters and view in the URL), `GET /admin/users/admins`, `GET /admin/admin-invitations/page`, the cap fix for expired re-invites, docs and manifest. No Prisma schema change and no migration. Commit: `feat: redesign the Admin team page ... (TTW-318)` on `claude/vibrant-jepsen-1ad95b`, fast-forwarded into local `main` (hash in `git log`). Not pushed. The API changed, so the dev API must restart; `apps/admin` hot-reloads. Follow-ups: none ticketed; TTW-317 adds the Role column.
