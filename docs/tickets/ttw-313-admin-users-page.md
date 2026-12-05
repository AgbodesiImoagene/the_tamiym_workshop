# TTW-313 — Add an admin "Users" page for customers and organisers

**Epic:** Admin console
**Status:** In progress
**Superseded in part (TTW-316):** "Make admin" and the "Add an admin" search were removed; admins are added by invitation (TTW-315/TTW-316). This ticket is kept as dated history of what was built then.
**Risk:** High (admin privileges: role changes)
**Blocked by:** None (TTW-312 done)
**Blocks:** None

## Background

Since TTW-312 the admin sidebar has "Admin team" (admins only). There is still no screen to find a customer or an organiser. `GET /admin/users` returns a plain array capped at 100 rows, with no page, no status filter and no stable ordering for ties (`apps/api/src/admin/admin-users.service.ts` `searchUsers`). The old team page also could not promote CUSTOMER → ORGANIZER: the API requires a `reason` of 10–500 characters (`dto/update-admin-user-role.dto.ts`) and the page never sent one.

## Proposal

- API: new `GET /admin/users/page` returning `{ items, total, page, limit, totalPages }` (same envelope as `GET /admin/shipping-zones/page`, TTW-310). Query: `q`, `role` (CUSTOMER or ORGANIZER only), `status` (ACTIVE or SUSPENDED), `page`, `limit` (1–50, default 10). It never returns ADMIN accounts or DELETED accounts. Order: newest first, `id` as tie-break. `GET /admin/users` is unchanged (used by the Admin team page).
- Sidebar: new entry "Users" (hint "Customers & organisers") above "Admin team", URL `/admin/users`.
- Page: search box, role and status filters, Previous/Next pager, table (email, name, role, status, joined). Customers get "Make organiser", which opens a form with a required reason (10–500 characters) and a Confirm step; it calls the existing `PATCH /admin/users/:id/role`. No way to grant ADMIN here.
- Rejected: changing the shape of `GET /admin/users` (would break the Admin team page); adding suspend/delete (no endpoint exists).

## Invariants

- The Users page can never list or grant ADMIN.
- Promotion keeps the server rules: reason required, approved organiser application created, refresh tokens and sessions of the target revoked, audit log written.
- `GET /admin/users` behaves as after TTW-312.
- Only ADMIN can call the new route (same guards as the controller).

## Implementation plan

1. Tests first: service spec for `listUsersPage`, DTO spec, controller spec.
2. API: DTO `list-admin-users-page-query.dto.ts`, service `listUsersPage`, controller route `users/page`, Swagger; `pnpm openapi:generate`.
3. Admin: client `getAdminUsersPage`, sidebar entry, `app/admin/users/page.tsx`.
4. Playwright: new spec + sidebar route + manifest entry.
5. Docs: `docs/00-package-state.md`, `docs/16-playwright-regression-strategy.md` wording.

## Test and observability plan

- Unit/component: `admin-users.service.spec.ts`, `admin-users.controller.spec.ts`, `list-admin-users-page-query.dto.spec.ts`.
- Integration/e2e: Playwright `tests/e2e/admin/admin-users.comprehensive.spec.ts` (list never shows admins, search, filters, pager, promotion form validation and Cancel; no real role change, which would revoke sessions of shared seeded accounts) and the sidebar spec.
- Failure, retry, and concurrency: invalid role/status/page → 400; empty result; error with Retry; page beyond the last falls back to the last.
- Logs, metrics, traces, and alerts: unchanged (existing `admin.user.role_updated` audit event).

## References

- `apps/api/src/admin/admin-users.service.ts`, `admin-users.controller.ts`
- `apps/api/src/shipping/shipping-admin.service.ts` `listZonesPage` — pagination pattern.
- `apps/admin/app/admin/shipping/zones/page.tsx` — pager UI pattern.
- `docs/tickets/ttw-312-admin-team-admins-only.md` — admins list capped at 100 (accepted there).

## Acceptance criteria

- [ ] Sidebar shows "Users" and "Admin team" as two entries.
- [ ] `/admin/users` lists customers and organisers only, 10 per page, with working search, role filter, status filter and Previous/Next.
- [ ] "Make organiser" requires a reason of at least 10 characters and a confirmation, and the page shows the API error if it fails.
- [ ] `GET /admin/users/page` rejects invalid role (including ADMIN), status, page and limit with 400.
- [ ] Quality gates pass with evidence below; OpenAPI regenerated.

## Out of scope

- Suspend/reactivate/delete an account (no endpoint) → future ticket if wanted.
- Demoting an organiser to customer from this page.
- Paginating the Admin team list (capped at 100) → future ticket if admins ever exceed that.

## Design review

Author self-review, 2026-12-04 (an independent reviewer is required before completion). Blast radius: one new read route, one new page, one sidebar entry; promotion reuses the existing, tested `setUserRole`. Duplication: reuses TTW-310 pagination pattern and `UpdateAdminUserRoleDto`. Edge cases: empty results, page past the end, reason too short, API error on promotion. Risk: role change is the privileged action; ADMIN is not selectable here. Verdict: proceed.

## Implementation reviews

Review 1 (independent fresh-context reviewer, 2026-12-04, charter: correctness and security of admin privileges): **PASS**, no way found for ADMIN or DELETED accounts to leak; guards, route order, pagination maths and promotion flow verified in code. Nits:

1. Previous/Next did not close the open promotion form or clear messages. Fixed (`changePage`).
2. A row refetched as non-customer kept an open reason box with no buttons. Fixed (`promoting` requires role CUSTOMER).
3. Service trusted the DTO for the DELETED exclusion. Fixed: only ACTIVE or SUSPENDED are honoured; test written first (failed), now passes.
   Left as is: no `@MaxLength` on `q` / `@Max` on `page` (same as `searchUsers`); the pager e2e test does not click Next because the shared DB makes the page count unpredictable. Fixes 1 and 2 are covered by no automated test (no component test harness in apps/admin; the e2e spec does not exercise them).

## Verification evidence

- Tests first: service, controller and DTO specs failed (5 failed, 1 suite could not load the missing DTO) before the API existed.
- `pnpm --filter api test -- src/admin`: 21 suites, 120 tests pass. `pnpm --filter api typecheck` OK; `pnpm --filter api lint` 0 errors (14 warnings, none in touched files).
- `pnpm --filter admin typecheck` OK; `pnpm --filter admin lint` 0 errors. `pnpm openapi:generate` then `pnpm openapi:check`, `pnpm docs:validate`, `pnpm playwright:validate`, `@tamiym/types` typecheck: pass.
- Dev servers stopped with the owner's approval, `pnpm build` OK, then `pnpm exec playwright test tests/e2e/admin/admin-users.comprehensive.spec.ts tests/e2e/admin/sidebar-navigation.comprehensive.spec.ts --project=setup --project=chromium-admin`: 20 passed. After the review fixes, rebuilt and ran users + team + sidebar specs: 24 passed.
- After review fixes: `pnpm --filter api test -- src/admin` 21 suites / 121 tests pass; api and admin typecheck OK; lint 0 errors; `openapi:check` pass.
- NOT done: manual browser walkthrough by the owner; no e2e of a real promotion (it revokes sessions of shared seeded accounts, covered by existing `setUserRole` unit tests).

## Completion summary

Not complete.
