# TTW-376 — Let the customer collapse the dashboard sidebar

**Epic:** Customer app — Figma alignment
**Status:** In progress
**Risk:** Low
**Blocked by:** None
**Blocks:** None

## Background

The customer dashboard sidebar (`apps/app/components/customer-dashboard-shell.tsx`) is always 300 px wide on
desktop. The product owner wants a button to shrink it and get more room for the page.

## Proposal

A chevron button at the bottom of the sidebar, under the logo and logout row (moved from the top at the product owner's request), toggles between expanded (300 px) and collapsed (80 px). Collapsed:
avatar, nav icons (with a tooltip carrying the label) and the logout button; texts, illustration and footer
logo are hidden. The choice is kept in `localStorage` (`tamiym.sidebar.collapsed`). Desktop only; mobile has no sidebar.

## Invariants

- Navigation links, active state and logout keep working in both states.
- Collapsed items keep an accessible name (the label).
- First render is expanded (no server/client mismatch); the saved state applies after mount.

## Implementation plan

1. Tests first in `customer-dashboard-shell.test.tsx`, seen failing.
2. Implement the toggle, collapsed layout and persistence.
3. Gates and browser check.

## Test and observability plan

- Unit/component: collapse, expand, persistence, links keep accessible names.

## References

- `apps/app/components/customer-dashboard-shell.tsx` — the sidebar.

## Acceptance criteria

- [ ] A button collapses and expands the sidebar.
- [ ] The choice survives a reload.
- [ ] app typecheck, lint and tests pass.

## Out of scope

- Mobile menu.

## Verification evidence

- Tests written first: 4 new cases in `customer-dashboard-shell.test.tsx` failed (4 failed, 3 passed), then passed after the change.
- `pnpm --filter app test -- customer-dashboard-shell dashboard`: 21 passed.
- `pnpm --filter app typecheck`: pass.
- `pnpm --filter app lint`: 0 errors, 1 pre-existing warning (`fundraiser/page.tsx` unused `useMemo`).
- Browser check: NOT done (preview server cannot start: macOS blocks the folder).

## Completion summary

Chevron button at the top of the sidebar; collapsed width 80 px (icons with tooltips, avatar, logout); choice saved in `localStorage` via `useSyncExternalStore` (expanded on first render, no hydration mismatch). Not committed. Visual check still to do.

## Follow-up (button moved to the bottom)

Product owner preferred the button at the bottom. Moved after the logo/logout row. Tests unchanged (they find the button by name). app typecheck, lint and the dashboard tests rerun: see below.
