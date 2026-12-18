# TTW-345 — Gated admin pages keep one shell (no flash)

**Epic:** Admin console  
**Status:** In review  
**Risk:** Low  
**Blocked by:** None  
**Blocks:** None

## Background

Found while stabilising `tests/e2e/admin/sidebar-layout.comprehensive.spec.ts` (TTW-340). Pages wrapped in
`PageAccessGate` (`settings/site`, `users`, `notifications/failed`) draw `AdminShell` twice: the gate's own shell
while the permissions load, then the page's own shell, which remounts, shows the full-screen skeleton again and
calls `getMe` a second time. The sidebar disappears and comes back.

Reproduced on `/admin/settings/site` with slowed responses: shell at 1.6 s, full-screen skeleton (no sidebar) at
2.8 s, shell again at 3.4 s; `/auth/me` and the permissions are requested twice. `/admin/orders` (no gate) draws
one shell. The title and description can also change between the two shells (Users).

## Proposal

`PageAccessGate` renders `AdminShell` once and takes `actions` as well. Inside it: the loading skeleton, the retry
card, the no-access card, or the children once the right is confirmed. The three pages stop rendering their own
`AdminShell`; their title, description and actions move to the gate (descriptions unified on the page's longer one).

## Invariants

- Access rules unchanged: nothing under the gate renders, and no request from it leaves, until the right is confirmed.
- No API change. UI text stays English.

## Implementation plan

1. Failing Playwright spec first: slowed permissions on `/admin/settings/site`; the sidebar is never removed and
   `/auth/me` is called once; an admin without the right sees `no-access` inside the same shell and the page sends no request.
2. `apps/admin/components/page-access-gate.tsx`, then the three pages.
3. Verify: admin typecheck and lint, existing admin specs (`platform-permissions`, `sidebar-layout`), journey replayed in the browser.

## Out of scope

`apps/admin/components/moderation-access-gate.tsx` has the same pattern; to be handled in its own ticket.

## Verification and result

Done (not committed).

- `PageAccessGate` draws the single `AdminShell` (new `actions` prop); `settings/site`, `users` and
  `notifications/failed` no longer draw their own. Users and failed-notifications descriptions are the page's longer ones.
- `pnpm --filter admin typecheck`: no error. `pnpm --filter admin lint`: 0 errors, 22 warnings (already there).
- Replayed in a browser (admin dev server from this branch, `/auth/me` and the permissions mocked and slowed, the
  page's own API calls blocked and counted), before and after:
  - before, `/admin/settings/site`: shell, then full-screen skeleton with no sidebar at 2.8 s, then shell again.
  - after, the three pages: the sidebar is never removed; `/auth/me` is asked once (two calls at the same
    millisecond are React strict mode in dev); without the right the no-access card shows in the same shell and the
    page sends no request; with the right `users` loads its list.
- New spec `tests/e2e/admin/gated-page-single-shell.comprehensive.spec.ts` (real login: sidebar never removed;
  no-access without any page request). **Not run locally**: no seeded e2e database here (Postgres is down, the API on
  3001 uses the dev database). Left to CI; the existing `platform-permissions` and `sidebar-layout` specs were not run either.

Remaining: run the new and existing admin specs in CI; `moderation-access-gate.tsx` has the same pattern (own ticket).
