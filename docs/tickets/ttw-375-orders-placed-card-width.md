# TTW-375 — Widen the "Orders Placed" card on the dashboard home

**Epic:** Customer app — Figma alignment
**Status:** In progress
**Risk:** Low
**Blocked by:** None
**Blocks:** None

## Background

On the customer dashboard home (`apps/app/app/dashboard/page.tsx`), the blue "Orders Placed" card is capped
at `max-w-[160px]`, so it is taller than it is wide. The product owner wants it wider and closer to a square.

## Proposal

Raise the cap from 160 px to 200 px. The height does not change (about 170 px), so the card is nearly square.
Style only: no data, API or behaviour change.

## Invariants

- The order count and the "Orders Placed" label are unchanged.
- The card stays within its row on mobile (`w-full` keeps it from overflowing).

## Implementation plan

1. Change `max-w-[160px]` to `max-w-[200px]` on the card.
2. Check it in the browser on desktop and mobile.

## Test and observability plan

- Unit/component: none (no behaviour change; no existing test targets this class).
- Visual check in the browser at desktop and 375 px.

## References

- `apps/app/app/dashboard/page.tsx:149` — the card.

## Acceptance criteria

- [ ] The card is 200 px wide at most and looks near-square on desktop.
- [ ] No overflow on a 375 px screen.
- [ ] app typecheck and lint pass.

## Out of scope

- Any other change to the dashboard layout.

## Verification evidence

- `pnpm --filter app typecheck`: pass.
- `pnpm --filter app lint`: 0 errors, 1 pre-existing warning (`fundraiser/page.tsx` unused `useMemo`, not touched).
- Browser check: NOT done. The preview server could not start (macOS blocked access to the folder).

## Completion summary

Changed `max-w-[160px]` to `max-w-[200px]` on the card in `apps/app/app/dashboard/page.tsx:149`. Not committed. Visual check on desktop and 375 px still to do.
