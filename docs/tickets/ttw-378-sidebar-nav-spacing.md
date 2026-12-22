# TTW-378 — Tighten the vertical spacing of the customer sidebar menu

**Epic:** Customer app — Figma alignment
**Status:** In progress
**Risk:** Low
**Blocked by:** None
**Blocks:** None

## Background

In the customer sidebar (`apps/app/components/customer-dashboard-shell.tsx`), the `<nav>` uses `space-y-8`
(32 px) between entries that are only 40 px tall (`h-10`). The product owner finds the menu too spread out.

## Proposal

Use `space-y-4` (16 px) between entries. Style only. The value is easy to change if 16 px is not right.

## Invariants

- Links, active state, tooltips and the collapsed layout are unchanged.

## Test and observability plan

- Existing sidebar and dashboard tests must still pass; no behaviour change, so no new test.

## Acceptance criteria

- [ ] The menu entries are 16 px apart, in both open and collapsed states.

## Out of scope

- The admin sidebar.

## Verification evidence

- `pnpm --filter app test -- customer-dashboard-shell dashboard`: all passed.
- `pnpm --filter app typecheck`: pass. `pnpm --filter app lint`: 0 errors, 1 pre-existing warning.
- Browser check: NOT done (preview server cannot start).

## Completion summary

`space-y-8` changed to `space-y-4` on the sidebar `<nav>`. Not committed.
