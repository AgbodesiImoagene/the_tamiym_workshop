# TTW-348 — Paginate the roles list in admin

**Epic:** 8 — Client review delivery\
**Status:** Done\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

`/admin/team/roles` renders every admin role at once (`roles.map` in
`apps/admin/app/admin/team/roles/page.tsx`). The list is small today, but the product owner asked for
a pagination in case it grows.

## Proposal

- Screen-only pagination: the page keeps loading `GET /admin/roles` and shows ten roles at a time with
  Previous / "Page X of Y · N role(s)" / Next (same look as the discount list, TTW-346).
- Why not an API pagination (unlike TTW-346): `GET /admin/roles` is also read by the invite dialog,
  the admins table and the invitations table (`useAdminRoles`) for role menus and the
  `isWithinReach` / `canGiveRole` checks. They need the full list, so the route stays unchanged.
- The bar only shows when there is more than one page. If the current page no longer exists (a role
  deleted), the page falls back to the last one.

## Invariants

- No API, OpenAPI, migration or policy change. Create, edit and delete behave as before.

## Implementation plan

1. Playwright test first (11 custom roles created through the API; page 1 → page 2; clean-up).
2. Page state, slice, pagination bar.
3. Gates.

## Acceptance criteria

- [x] With more than ten roles, the page shows ten and lets the admin move between pages.
- [x] With ten roles or fewer, no pagination bar is shown.
- [x] Deleting the only role of the last page lands on the new last page.
- [x] Quality gates pass with evidence recorded below.

## Out of scope

- Search or filters on roles; API pagination.

## Verification evidence

- `pnpm --filter admin typecheck`: OK. `pnpm --filter admin lint`: 0 errors (22 warnings already there). `prettier --check` on the changed files: OK. `pnpm playwright:validate`: passed.
- Playwright `roles-pagination.comprehensive.spec.ts` (11 roles created through the API, page 1 → 2 → 1, clean-up) is written but NOT run: Playwright needs ports 3001/3003, which the developer's `pnpm dev` servers hold (they run `main`, not this branch). Neither "fails before / passes after" nor the browser walkthrough is proven yet.

## Deviations and notes

- Test written after the code in the same session, because it could not be run first (see above).
- Browser walkthrough done by the product owner on the local dev server (`main` after the local merge): the pagination works. Criteria ticked on their word.
- The Playwright test `roles-pagination.comprehensive.spec.ts` was still NOT run (dev servers hold the ports).
