# TTW-340 — Give admin roles their own sidebar entry

**Epic:** Admin console  
**Status:** In review  
**Risk:** Low  
**Blocked by:** None  
**Blocks:** None

## Background

The roles page (`/admin/team/roles`) is only reachable through a "Roles" button in the header of `/admin/team`. The product owner asked for it to be a menu entry of its own.

## Proposal

Add a "Roles" entry under "Admin team" in the admin sidebar, with the same permission list, so the same admins see it. Remove the "Roles" button from the team page and the "Back to Admin team" button from the roles page. The URL does not change.

## Invariants

- Who can see and use the roles page is unchanged; the API is unchanged.

## Implementation plan

1. Sidebar entry and `roles` nav key in `apps/admin/components/admin-shell.tsx`.
2. Remove the two header buttons; the roles page highlights its own entry.
3. Added during implementation at the product owner's request: make the roles page easier to read. Role cards with area tags, admin and permission counts and an expandable detail; "New role" at the top right of the roles card (moved from the page header after the product owner's feedback); a side drawer form grouped by area with per-area select all and a running count; Delete disabled, with the reason, while admins hold the role.

## Test and observability plan

- Unit/component: none (the admin app has no unit tests).
- Integration/e2e: `tests/e2e/admin/sidebar-navigation.comprehensive.spec.ts`, `tests/e2e/admin/admin-roles.comprehensive.spec.ts`.
- Failure, retry, and concurrency: not applicable.
- Logs, metrics, traces, and alerts: none.

## References

- `apps/admin/components/admin-shell.tsx` — sidebar entries.

## Acceptance criteria

- [ ] The sidebar has a "Roles" entry that opens the roles page and is marked current there.
- [ ] The Admin team page has no "Roles" button.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- Moving the URL to `/admin/roles`.

## Implementation reviews

1. 2026-12-17, `/code-review medium` (same session, inline): three findings, all fixed: a save error was lost if the drawer closed during the save; an outside click discarded the draft; a failed permission catalogue left role details empty.

## Verification evidence

- `pnpm --filter admin typecheck`: pass.
- `pnpm --filter admin lint`: 0 errors (existing warnings in untouched files).
- `pnpm playwright:validate`, `pnpm docs:validate`: pass.
- Playwright specs: **not run**. Ports 3001 and 3003 were held by the developer's `pnpm dev`, and the config would reuse those servers against the dev database. The new tests were therefore never seen failing either.
- Browser walkthrough: **not done**, the admin sign-in (password and MFA) is needed.

### Sidebar layout spec after the new entry (2026-12-17)

Comprehensive run 50134584523 failed on `sidebar-layout.comprehensive.spec.ts`, "stays in view while a long page scrolls": "Overview" had viewport ratio 0. At 1440×900 the menu is taller than the window and opens scrolled to the current entry (TTW-294). It already overflowed before this ticket (213 px on macOS); "Roles" added 50 px, and with wider (Linux-like) fonts that pushed "Overview" out.

Deviation from the plan, approved by the product owner: the spec changed, not the menu. The test now follows the current page's entry: fully visible, and at the same position before and after the page scrolls.

Evidence (real spec, production builds, API on 3201, admin on 3203, throwaway database, since dropped):

- `setup` + `chromium-admin`, `tests/e2e/admin/sidebar*`: 37 passed (line 164 included).
- Verdana forced from page load (stands in for Linux fonts): old test fails with "viewport ratio 0", new test passes.
- Sidebar made non-sticky: new test fails.
- New test, `--repeat-each=30`: 30 passed.
- `pnpm playwright:validate`, Prettier on the spec: pass.

Not verified: a run on Linux (GitHub).

### Flaky tests in the same spec (2026-12-17)

The corrected test passed on Linux: Comprehensive run 50141776729 on `main`, 417 passed, 1 flaky, "shows no scrollbar while it can scroll". CI run 50141776632 passed.

- Cause of that flake: on pages behind `PageAccessGate`, a first `AdminShell` shows the title while the permissions load, then is thrown away for the page's own shell. `openSiteSettings` waited for the title, so it could measure a removed sidebar. It now waits for the page's content ("Pricing defaults").
- Second race, seen once locally: "scrolls by itself to its last entry" could scroll before the permission-gated "Settings" entry existed. It now waits for that entry.
- No assertion removed or loosened.

Evidence:

- Production build, mocked API, CPU throttled: the old wait measured a non-scrolling sidebar 50 times out of 150; the new wait 0 out of 150.
- Permissions delayed by 2 s: the short-window check fails without the new wait and passes with it.
- Real specs (`setup` + `chromium-admin`, `tests/e2e/admin/sidebar*`, throwaway database): 37 passed; `sidebar-layout` with `--repeat-each=20`: 140 passed.

Seen and not changed: the double shell is visible to users as a flash of the loading skeleton on those pages.

## Completion summary
