# TTW-296 — Put the admin menu behind a button on small screens

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

Reported by the product owner on 2026-12-01 on the admin console (`apps/admin`), seen on a phone
while checking the products page (TTW-295). Below 1024px the sidebar stacked above the page
(TTW-294 kept it stacked on purpose): eleven entries pushed the content a full screen down, so the
page opened on a menu.

## Proposal

- Below `lg` (1024px): a slim top bar with the brand and a "Menu" button. The page comes first.
- The button opens the sidebar as a drawer over the page, with a backdrop. The drawer closes with
  the backdrop, with Escape (focus returns to the button), and by following a link (each page
  mounts the shell again, so it starts closed).
- At `lg` and above nothing changes: sticky sidebar, no top bar.
- The button has `aria-expanded` and `aria-controls`.

Product owner's choice (2026-12-01), among: a "Menu" button (chosen), a one-line scrolling menu.
This replaces the TTW-294 criterion "small screens keep the stacked sidebar" and its test.

## Invariants

- Every sidebar entry stays reachable at any width.
- Desktop layout and the TTW-294 behaviours (sticky, readable, current page marked) are unchanged.

## Implementation plan

1. Branch `claude/ttw-296-admin-mobile-menu` from `main`, in a worktree.
2. Tests first: `sidebar-mobile-menu.comprehensive.spec.ts`; the old "stays stacked" test removed
   from `sidebar-layout.comprehensive.spec.ts`; `clickAdminSidebarLink` opens the menu when its
   button is visible.
3. `admin-shell.tsx`.
4. Browser check, gates.

## Test and observability plan

- Unit/component: none (`apps/admin` has no unit tests).
- Integration/e2e: `tests/e2e/admin/sidebar-mobile-menu.comprehensive.spec.ts` (tablet 834 and
  mobile 393: page first and menu closed, open and current page, Escape, backdrop, navigation;
  desktop: no button).
- Logs, metrics, traces, and alerts: none.

## References

- `apps/admin/components/admin-shell.tsx`
- `docs/tickets/ttw-294-keep-the-admin-sidebar-fixed-and-readable.md`

## Acceptance criteria

- [x] Below 1024px the page shows first; the menu is hidden behind a "Menu" button.
- [x] The menu opens as a drawer and closes with the backdrop, Escape and a link.
- [x] Desktop is unchanged.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Swipe gestures, focus trapping inside the drawer, a closing animation.
- The sidebar contents.

## Design review

Not required (low risk).

## Implementation reviews

Independent reviewer (fresh agent, static review of the diff), 2026-12-01: PASS, no blocking
finding. Minor findings:

- Following the link of the page already open left the drawer open (no remount): fixed, the drawer
  closes on any click on one of its links; test added. The ticket line "closes by following a link"
  is now true for every link.
- Focus was lost after closing from the backdrop: fixed, it returns to "Menu"; asserted in the test.
- Not changed, accepted: the loading skeleton still shows the stacked sidebar on a phone before the
  session check ends (a layout jump); no focus trap and no scroll lock behind the drawer; no
  contrast or short-landscape test of the drawer; `clickAdminSidebarLink` assumes the shell is loaded.

## Verification evidence

Run on 2026-12-01 in the worktree, on spare ports (API 3011, admin 3013, `next dev`), with a
throwaway database `tamiym_workshop_test_ttw296` (dropped afterwards), `REDIS_DB=13` and a temporary
Playwright config (not committed).

- Old shell (`main`): the 8 new tablet/mobile tests failed; the desktop one passed.
- New shell: `sidebar-mobile-menu`, `sidebar-layout` and `sidebar-navigation` specs: 34 passed.
- `playwright test tests/e2e/admin --project=setup --project=chromium-admin`: 114 passed, 1 failed
  (`admin-mfa.smoke`, HTTP 429 from repeated logins on the same Redis database, as noted in TTW-294);
  after `flushdb` that spec alone: 12 passed.
- `pnpm --filter admin typecheck`: pass.
- Screenshots at 393 x 851: page first with a closed menu; open drawer over a dimmed page.
- After the review fixes: the 3 specs (menu, layout, navigation) 36 passed (2 more tests than before: current-page link and focus).
- Not done: no focus trap in the open drawer (Tab can reach the page behind it); no test on a real
  touch device.
