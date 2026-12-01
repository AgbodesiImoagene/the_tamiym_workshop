# TTW-294 — Keep the admin sidebar in view and make the current page readable

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

Reported by the product owner on 2026-11-30, on the admin console (`apps/admin`).

- The sidebar scrolls away with long pages: the `aside` in
  `apps/admin/components/admin-shell.tsx` has no sticky position or height limit.
- The current page cannot be read in the sidebar. The active link asks for a white background and
  blue text, but `apps/admin/app/globals.css` has an unlayered `a { color: inherit }` rule. It beats
  every Tailwind `text-*` utility, so the link inherits the white text of the sidebar: white on
  white. `apps/app` had the same defect (TTW-293).

## Proposal

- Move the default link rule into `@layer base`, so a colour class on a link wins.
- From the `lg` breakpoint, keep the sidebar sticky, one window high, with its own scroll.
- Keep the sidebar dark (product owner, 2026-11-30), with theme tokens only: a dark grey from the
  theme, white text, and the current page in Tamiym green with very dark blue text.
- Mark the current page with `aria-current="page"` and give keyboard focus a visible outline.
- Open the sidebar on the current page's entry when the window is too short to show it.
- Keep the other admin links readable now that their colour classes apply.

Rejected: a Tamiym blue sidebar (the product owner chose to keep it dark); a new mobile menu (not
asked for).

Follow-up (product owner, 2026-12-01, after seeing it): the sidebar's scrollbar is ugly. Hide it;
the sidebar still scrolls with the wheel, the trackpad, touch and the keyboard. Accepted trade-off:
nothing shows that more entries exist below, apart from a cut-off entry.

## Invariants

- Every sidebar entry stays reachable at any window height.
- Below `lg` the sidebar still stacks above the content, as before.

## Implementation plan

1. Branch `claude/ttw-294-admin-sidebar` from `main`, in a worktree (TTW-293 is uncommitted in the
   main checkout).
2. Tests first.
3. `globals.css`, then the shell.
4. Browser journey, gates, independent review.

Deviations:

- Every page mounts `AdminShell` again, so the sidebar returned to its top and hid the current entry
  in a short window. The shell now scrolls the sidebar (not the page) to that entry. The
  "short window" scroll test therefore starts from the overview page; its assertions are unchanged.
- The link rule also made other colour classes apply. The review found some of them too faint, so
  their classes changed: text links use `text-primary-700`, the inactive moderation tabs
  `text-gray-600`, and "Open zone" (`text-foreground`) and the two notification button links
  (`text-gray-950`) keep dark text, as before this ticket.

## Test and observability plan

- Unit/component: none (`apps/admin` has no unit tests).
- Integration/e2e: `tests/e2e/admin/sidebar-layout.comprehensive.spec.ts`: sidebar position on a
  long page, short window, contrast of every text, current page, hover and focus, small screens, and
  the colours of the links outside the sidebar.
- Logs, metrics, traces, and alerts: none.

## References

- `apps/admin/components/admin-shell.tsx`
- `apps/admin/app/globals.css`
- `packages/config/theme.css`

## Acceptance criteria

- [x] On a long page only the content scrolls; the sidebar stays and is no taller than the window.
- [x] On a short window every entry is reachable by scrolling the sidebar itself.
- [x] Every text in the sidebar reaches a 4.5:1 contrast.
- [x] The current page stands out, also on hover and keyboard focus.
- [x] Small screens keep the stacked sidebar.
- [x] The sidebar shows no scrollbar, and still scrolls.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- A collapsible or mobile menu.
- The other hard-coded colours of the admin shell.
- White text on the theme's `primary` blue (2.95:1) on ordinary buttons across the admin.
- "Open zone" on hover (4.01:1), unchanged by this ticket.

## Design review

Not required (low risk).

## Implementation reviews

Independent reviewer (fresh agent, static review of the diff), 2026-12-01.

1. FAIL: colour classes that now apply left some other links under 4.5:1; the hover test measured
   before the CSS transition ended; wrong spec name in this ticket. All fixed.
2. FAIL: the two notification button links fell to 4.01:1 on hover. Fixed with `text-gray-950`.
3. PASS. Minor, accepted: that hover is at 4.50:1, just above the limit; the test guards it.

Scrollbar follow-up: independent reviewer (fresh agent, static): PASS, no blocking finding. Minor,
accepted: the test checks `scrollbar-width`, not the WebKit fallback or the rendering (the forced
scrollbar check below covers it); keyboard and touch scrolling are not tested on a short window.

## Verification evidence

Run on 2026-12-01 in the worktree, on spare ports (API 3011, admin 3013), with a throwaway database
`tamiym_workshop_test_ttw294`, `REDIS_DB=11` and a temporary Playwright config (not committed).

- Before the fix: the 7 first tests of `sidebar-layout.comprehensive.spec.ts` failed ("Settings",
  the current entry, measured 1.00:1); 16 setup and `sidebar-navigation` tests passed.
- Current-entry test: failed before `revealCurrentEntry` (viewport ratio 0).
- Link tests: failed before the class changes ("Open zone" 2.95:1, "Classic Tee" 2.95:1).
- Mutation check: `hover:text-gray-950` on the entries fails the hover test (1.24:1).
- `playwright test tests/e2e/setup tests/e2e/admin --project=setup --project=chromium-admin`:
  103 passed. An earlier run had 1 failure in `admin-mfa.smoke` after repeated logins on the same
  Redis database; it passed after a `flushdb` of that database.
- `pnpm --filter admin typecheck`: pass. `pnpm --filter admin lint`: 0 errors, 22 warnings (none
  added). `prettier --check` on the changed files (CSS is outside `format:check`): pass.
- `pnpm playwright:validate`, `pnpm docs:validate`, `git diff --check`: pass.
- Screenshots read at 1440×900, 1440×480 and 393×851.
- Not run: `pnpm verify`, other Playwright projects and browsers, CI. Not tried with the local
  `admin@mail.com` account.

Scrollbar follow-up, same day and same setup:

- Before the fix: "shows no scrollbar while it can scroll" failed (`scrollbar-width` was `auto`).
- After: `playwright test tests/e2e/setup tests/e2e/admin --project=setup --project=chromium-admin`:
  104 passed. The sidebar uses the theme's existing `no-scrollbar` utility
  (`packages/config/shadcn.css`) instead of two arbitrary classes (reviewer's suggestion); after that
  swap, typecheck, lint, an admin build and the setup, `sidebar-layout` and `sidebar-navigation`
  specs were run again: 28 passed.
- With a permanent scrollbar forced on every element (temporary spec, not committed), the sidebar
  reserves 0px; without the two new classes it reserves 15px. Both screenshots read.
- `pnpm --filter admin typecheck`: pass. `pnpm --filter admin lint`: 0 errors, 22 warnings (none
  added). `prettier --check` on the changed files: pass.

## Completion summary

The admin sidebar stays in view from the `lg` breakpoint, scrolls by itself, and shows the current
page in Tamiym green on a dark grey background. No migration or API change.

Committed on `claude/ttw-294-admin-sidebar` and merged into the local `main` on 2026-12-01, at the
product owner's request. The scrollbar follow-up is not committed yet. Remaining: commit it, push and
CI (not run), then close this ticket and its index row.
