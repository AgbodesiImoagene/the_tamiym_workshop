# TTW-349 — Actions menu on the admin users list

**Epic:** 8 — Client review delivery\
**Status:** In review\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

The Actions column of `/admin/users` shows up to four text buttons per row (View, Make organizer,
Suspend / Reinstate, Delete). The product owner asked for one icon button that opens a dropdown of
the actions.

## Proposal

- New shared `DropdownMenu` in `@tamiym/ui` (a thin themed wrapper of Radix `DropdownMenu`, like
  `popover.tsx`).
- One icon button per row (`aria-label="Actions for <email>"`) opens the menu: View details, Make
  organizer (active customers with `users.manage`), Suspend / Reinstate (`users.manage`), Delete
  (`users.delete`, destructive colour). Entries keep their current conditions.
- While a promotion is being typed on a row, the row keeps its inline Confirm and Cancel buttons
  (a form in progress does not belong in a menu); the menu button is hidden meanwhile.
- A click on the row still opens the account; the menu is `modal={false}` so opening the details
  drawer from an entry does not leave the page unclickable.
- `admin-users.comprehensive.spec.ts` is updated: the same behaviours are checked, the path to each
  action now goes through the menu.

## Invariants

- No API, permission or behaviour change. Suspend, reinstate, delete and promotion work as before.

## Acceptance criteria

- [ ] Each row has one icon button that opens the actions menu; no text action buttons remain in the row.
- [ ] The menu offers the same actions under the same conditions as before.
- [ ] Choosing an entry does what the old button did (details drawer, suspend / reinstate / delete start, promotion form).
- [ ] The menu is usable with the keyboard and closes on Escape.
- [ ] Quality gates pass with evidence recorded below.

## Out of scope

- Other tables of the admin console.

## Verification evidence

- `pnpm --filter admin typecheck` and `pnpm --filter @tamiym/ui typecheck`: OK. `pnpm --filter admin lint`: 0 errors (22 warnings already there). `prettier --check` on the changed files: OK.
- `admin-users.comprehensive.spec.ts` updated to go through the menu (helpers `actionsButton` / `pickAction`); it is NOT run: Playwright needs ports 3001-3003, held by the developer's dev servers.
- NOT done: browser walkthrough of the menu (View details, Make organizer with Confirm/Cancel, Suspend/Reinstate, Delete, keyboard, Escape).

## Deviations and notes

- The tests were adapted after the code, not before: only their path to each action changes, not what they check. The old row buttons no longer exist, so they could not be kept as they were.
- The icon is an inline SVG (three dots): `lucide-react` is not a dependency of `apps/admin` and adding it would change the lockfile.
- The user saw a 404 on `GET /v1/admin/users/<id>` while testing: unrelated to this ticket, the running API was built before TTW-339 added that route and only needed a restart.
- Nothing committed.
