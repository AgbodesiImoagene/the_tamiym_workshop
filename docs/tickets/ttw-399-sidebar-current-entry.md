# TTW-399 — Keep the current page's entry in view when the permissions arrive

**Epic:** 9 — CI health  
**Status:** Complete  
**Risk:** Standard  
**Blocked by:** None  
**Blocks:** None

## Background

`apps/admin/components/admin-shell.tsx` brings the current page's entry into view in a short window (`revealCurrentEntry`, TTW-294). It ran when the session finished loading, when the page changed and when the mobile menu toggled. The entries that need a permission (`visible()`) only appear once `useMyAdminPermissions()` has answered, and they push the current entry down after the effect ran. The current entry then stayed out of view.

`Playwright Comprehensive` failed on it in CI runs `51659498251` and `51661762201`: `stays in view while a long page scrolls` (`sidebar-layout.comprehensive.spec.ts:137`) and `opens with the entry of the current page in view` (line 184), `Received: viewport ratio 0`. The second one also failed locally on a build of `main`. The suite passed daily on `426de95`, before the menu grew (TTW-367 refunds, TTW-377 collapsible sidebar).

## Proposal

Run `revealCurrentEntry` again when the permissions finish loading: add `permissions.isLoading` and `permissions.isError` to the effect's dependencies. No other change.

## Invariants

- Only the sidebar scrolls, never the page (`revealCurrentEntry` is unchanged).
- Nothing moves when the current entry is already in view.

## Implementation plan

1. The two existing failing specs are the reproduction.
2. Add the two dependencies.
3. Run the whole sidebar spec and the admin unit tests.

## Test and observability plan

- Integration/e2e: `tests/e2e/admin/sidebar-layout.comprehensive.spec.ts` (20 tests).
- Unit/component: `apps/admin/__tests__/components/admin-shell.test.tsx`.
- Logs, metrics, traces, and alerts: nothing.

## References

- `apps/admin/components/admin-shell.tsx` — `revealCurrentEntry`, the effect, `visible()`.
- `docs/tickets/ttw-294-keep-the-admin-sidebar-fixed-and-readable.md` — the behaviour.

## Acceptance criteria

- [ ] The current page's entry is in view once the menu is complete, in a short window.
- [ ] The sidebar spec passes with 20 tests.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- The other failures of the same CI run (own tickets: TTW-396, TTW-397, TTW-398).

## Design review

Record before implementation for standard tickets: one effect re-runs on two more values; `revealCurrentEntry` is idempotent (it only scrolls when the entry is hidden). Verdict: no objection, to confirm by the implementation review.

## Implementation reviews

1. Independent reviewer (read-only, fresh context), 2026-12-24, commit `d6dc42a`: **PASS with minor remarks**, no blocking or important finding. `permissions` is defined before the effect; `isLoading` and `isError` are stable booleans, no loop, a refetch does not set `isLoading` again; `revealCurrentEntry` only moves the sidebar and is idempotent. No dedicated unit test: the two sidebar Playwright specs that failed before are the reproduction. Design review: the reviewer confirms the author's design note. The reviewer ran the admin Jest tests of the counter only; the Playwright evidence below was not replayed by them.

## Verification evidence

- Before: `sidebar-layout.comprehensive.spec.ts › opens with the entry of the current page in view` failed locally on a build of `main` (`viewport ratio 0`); lines 137 and 184 failed in CI.
- After: `pnpm exec playwright test tests/e2e/admin/sidebar-layout.comprehensive.spec.ts --project=setup --project=chromium-admin --workers=1`: 20 passed (19.5 s). `pnpm --filter admin test`: 35 suites, 339 tests pass; typecheck clean; lint 0 errors (24 existing warnings).
- Not run: full CI on this branch.

## Completion summary

The sidebar brings the current page's entry into view again once the permissions have loaded. Merged into local `main` and pushed on 2026-12-24; `Playwright Comprehensive` passed on `6312faa`. No migration. Follow-up: none.
