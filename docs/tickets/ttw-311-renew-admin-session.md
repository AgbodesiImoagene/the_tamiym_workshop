# TTW-311 — Renew the admin console session instead of signing the admin out after 15 minutes

**Epic:** Auth and sessions  
**Status:** In review  
**Risk:** High  
**Blocked by:** None  
**Blocks:** None

## Background

The API rotates the admin refresh token correctly: `POST /auth/refresh` (`apps/api/src/auth/auth.controller.ts:723`) reads the `ttw_admin_refresh` cookie for the ADMIN surface, `rotateSession` (`apps/api/src/auth/auth-session.service.ts:104`) mints a new 32-byte token stored only as a sha256 hash, with a conditional `updateMany` on the old hash so one concurrent refresh wins. The access cookie lasts 15 minutes and the refresh cookie 7 days.

The admin front never uses it. `authApi.refresh()` (`apps/admin/lib/auth.ts:115`) has no caller and `apps/admin/lib/api.ts` has no renewal on 401. After 15 minutes `getMe()` answers 401 and `apps/admin/components/admin-shell.tsx:215` sends the admin to `/auth/login`, so the rotation is never exercised in the console.

TTW-262 fixed this for `apps/app` only and listed `apps/admin` as a follow-up before launch (`docs/tickets/ttw-262-renew-the-customer-app-session-before-it-expires.md`, lines 93, 126, 184).

## Proposal

Port the TTW-262 client renewal to `apps/admin/lib/api.ts`: one `apiFetch` used by `ApiClient.request` and `getBlob`; on an eligible 401 call `GET /auth/csrf` (when no CSRF token is stored), then `POST /auth/refresh`, store the returned token, replay once. One renewal at a time per tab and per browser (`navigator.locks`, name `ttw-admin-refresh`). A CSRF 403 triggers one resync and one replay. No API change.

Rejected: sharing the code with `apps/app` through a package (the two clients differ in error shape and storage keys; extracting it is a separate refactor).

## Invariants

- A refresh token is single use: never two renewals at once (tab promise + browser lock).
- Never renew or replay `/auth/*` calls except `/auth/me`, `/auth/sessions*`, `/auth/change-password`. Admin login and MFA calls (`/auth/admin/...`) are never replayed.
- A refresh answered 401/403 ends the session; network error, 5xx, 429 do not.
- Replay only bodies that can be sent twice. No token or cookie value in logs or error messages.
- Cookie, storage and header names stay in sync with `apps/api/src/constants.ts`.

## Implementation plan

1. Add Jest to `apps/admin` (same setup as `apps/app`).
2. Write `apps/admin/__tests__/lib/api-session-renewal.test.ts`, ported from the customer one; see them fail.
3. Implement renewal in `apps/admin/lib/api.ts`.
4. Update `docs/14-auth-and-session-architecture.md`, this ticket.

## Test and observability plan

- Unit/component: ported renewal tests (refresh and replay, single flight, failure taxonomy, eligibility, CSRF resync, secrecy, timeout).
- Integration/e2e: API behaviour already covered by `apps/api/test/auth-session-renewal.e2e-spec.ts`; browser walk-through of an admin session with a short access TTL.
- Failure, retry, and concurrency: parallel 401s send one refresh; two tabs never refresh together.
- Logs, metrics, traces, and alerts: none added.

## References

- `apps/admin/lib/auth.ts:115` — unused `refresh()`.
- `apps/admin/lib/api.ts` — no renewal.
- `apps/app/lib/api.ts:78-300` — implementation to port.
- `apps/app/__tests__/lib/api-session-renewal.test.ts` — tests to port.

## Acceptance criteria

- [ ] An admin whose access cookie expired keeps working without returning to the login page.
- [ ] Parallel requests and two tabs send exactly one refresh.
- [ ] An expired or revoked refresh token sends the admin to login as today.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] Doc 14 updated.

## Out of scope

- `apps/web` renewal (separate follow-up listed in TTW-262).
- Aborting a renewal on logout (TTW-262 review nit).
- `uploadAdminProductImage` (`apps/admin/lib/products.ts:533`) still uses a raw `fetch`: not renewed, so a 401 after 15 idle minutes shows an error. Migrate it to `apiFetch` in a follow-up ticket.

## Design review

Pending (high risk: auth, admin). To be recorded before the implementation review.

## Implementation reviews

Independent agent, 2026-12-04, read-only. Verdict **PASS WITH CHANGES**, no blocker. Port faithful to `apps/app`; `/auth/admin/*` never renewed on 401; no token leak; no loop. Changes applied: doc 14 line saying admin does not renew removed and `/auth/admin` wording made exact (CSRF resync replay still applies); 6 tests added (admin login/MFA 401 not replayed, `getBlob` renew and error shape, admin lock name and storage key). Raw upload fetch recorded under Out of scope.

## Verification evidence

- `pnpm --filter admin test`: 1 suite, 51 tests pass (before the change: 48 failed, `apiFetch` missing).
- `pnpm --filter admin typecheck`: OK. `pnpm --filter admin lint`: 0 errors, 22 warnings (existing `<img>` warnings).
- Not verified: browser walk-through with a real admin login (MFA) and an expired access cookie; raw `fetch` uploads in the console are not covered by the renewal.

## Completion summary

Admin `ApiClient` now renews the session on an eligible 401 (CSRF sync, one refresh, one replay, single flight per tab and browser). No API change. Jest added to `apps/admin` (devDependencies jest, jest-environment-jsdom, @types/jest; lockfile via pnpm). Remaining: browser check, independent review, raw `fetch` uploads, `apps/web`.
