# TTW-377 — Let the admin collapse the console sidebar

**Epic:** Admin console
**Status:** In review
**Risk:** Low
**Blocked by:** None
**Blocks:** None

## Background

The admin sidebar (`apps/admin/components/admin-shell.tsx`) is always 280 px wide on desktop. The customer app
got a collapsible sidebar in TTW-376; the product owner wants the same in the admin.

## Proposal

A minimal button at the bottom of the sidebar (same look as the customer app: hairline above, double chevron,
"Collapse" label) toggles between 280 px and a slim 88 px column. Collapsed: a "T" brand link, one letter per
entry (name in a tooltip and for screen readers), hairlines instead of section titles. The choice is kept in
`localStorage` (`tamiym.admin.sidebar.collapsed`). Desktop only: the mobile drawer is unchanged and always full width.

## Invariants

- Every entry keeps its link, active state (`aria-current`) and permission filtering.
- Collapsed entries keep an accessible name.
- First render is expanded (no hydration mismatch); the saved state applies after mount.

## Implementation plan

1. Add `@testing-library/react` and `jest-dom` to the admin dev dependencies (same versions as `apps/app`) and a `jest.setup.ts`.
2. Tests first (`__tests__/components/admin-shell.test.tsx`), seen failing.
3. Implement the toggle, slim layout and persistence.

## Test and observability plan

- Component: starts expanded, collapses, expands, remembers, links keep names.

## References

- `apps/admin/components/admin-shell.tsx`; `apps/app/components/customer-dashboard-shell.tsx` (TTW-376).

## Acceptance criteria

- [x] A button collapses and expands the sidebar on desktop.
- [x] The choice survives a reload (tested at component level).
- [ ] Visual check in the browser.

## Out of scope

- The mobile drawer; the loading skeleton keeps its 280 px column.

## Verification evidence

- Tests first: 4 new cases failed, then passed after the change.
- `pnpm --filter admin test -- __tests__/components`: 4 passed.
- `pnpm --filter admin typecheck`: pass. `pnpm --filter admin lint`: 0 errors, 23 pre-existing warnings.
- Browser check: NOT done (preview server cannot start: macOS blocks the folder).

## Completion summary

Admin sidebar can be collapsed with a bottom button; adds testing-library to admin dev dependencies (lockfile updated by pnpm). Not committed.
