# TTW-395 — Make the moderation queue counters readable

**Epic:** 9 — Moderation  
**Status:** Complete  
**Risk:** Low  
**Blocked by:** None  
**Blocks:** None

## Background

TTW-391 added a counter next to the Designs and Media tabs of the moderation queues (`apps/admin/components/moderation-queue-count.tsx`). It is drawn with `text-primary` on `bg-primary/10`, a contrast of 2.46:1, below the 4.5:1 that `tests/e2e/admin/sidebar-layout.comprehensive.spec.ts` requires of every link text.

The counter only shows when items wait, so it never showed in the local test database. In CI, run `51659498251` on `3b38253`, the seeded database holds 21 waiting designs and `Admin links outside the sidebar › button links and queue tabs can be read` failed with `"21" 2.46:1`.

## Proposal

Draw the counter with the theme tokens `bg-primary-100` and `text-primary-800`, which pass 4.5:1 on the white and gray-100 backgrounds of the tabs. No other change.

## Invariants

- The counter keeps its behaviour: hidden from screen readers, shown only when something waits.
- Theme tokens only, no hard-coded colours.

## Implementation plan

1. Add a unit test that computes the contrast of the counter's classes from `packages/config/theme.css` and show it failing.
2. Change the two classes.
3. Run the admin unit tests, typecheck and lint, then the sidebar layout Playwright spec against a database that holds waiting designs.

## Test and observability plan

- Unit/component: contrast of the counter's text on its own background, over the white and gray-100 tab backgrounds.
- Integration/e2e: `sidebar-layout.comprehensive.spec.ts › button links and queue tabs can be read` with waiting designs.
- Logs, metrics, traces, and alerts: nothing.

## References

- `apps/admin/components/moderation-queue-count.tsx` — the counter.
- `tests/e2e/admin/sidebar-layout.comprehensive.spec.ts:248` — the readability check.
- `docs/tickets/ttw-391-moderation-queues-ux.md` — the ticket that added the counter.

## Acceptance criteria

- [ ] The counter's text reaches 4.5:1 on the tab backgrounds.
- [ ] The sidebar layout spec passes with waiting designs.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- The other failures of the same CI run come from other tickets: checkout idempotency (TTW-389), My account (TTW-350), user drawers, sidebar viewport (TTW-377).

## Design review

Not required for a low-risk ticket.

## Implementation reviews

1. Independent reviewer (read-only, fresh context), 2026-12-24, commit `f6ba3b8`: **PASS with minor remarks**, no blocking or important finding. Contrast maths (WCAG luminance, sRGB alpha composition, `primary` alias) and the two tab backgrounds checked; new badge #0e3d66 on #cceaff is 8.94:1, old one 2.67:1 on white and 2.46:1 on gray-100. Minor: the test hard-codes white as #ffffff (the theme defines #fefefe) and the tab backgrounds; ticket figures 2.46 (CI, gray-100) and 2.68 (local, white) are both true. The reviewer ran the admin Jest tests of the counter only; the Playwright evidence below was not replayed by them.

## Verification evidence

- Test first: `pnpm --filter admin test -- moderation-queue-count-contrast` failed with `Received: 2.68` (expected `>= 4.5`) before the change.
- After the change: `pnpm --filter admin test` 35 suites, 339 tests pass; `pnpm --filter admin typecheck` clean; `pnpm --filter admin lint` 0 errors (24 existing warnings); prettier clean on the touched files.
- Playwright on an admin build against the test database (131 waiting designs): `sidebar-layout.comprehensive.spec.ts › button links and queue tabs can be read` passes. In the same run, `opens with the entry of the current page in view` (line 184) still fails with `viewport ratio 0`: it belongs to the collapsible sidebar (TTW-377), not to this ticket.
- Not run: the full CI on this branch.

## Completion summary

The Designs and Media tab counters use `bg-primary-100` and `text-primary-800` (8.94:1). A unit test computes the contrast from the theme tokens. Merged into local `main` and pushed on 2026-12-24; `Playwright Comprehensive` passed on `6312faa`. No migration. Follow-up: none.
