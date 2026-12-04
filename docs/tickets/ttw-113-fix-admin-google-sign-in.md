# TTW-113 — Fix or remove admin Google sign-in (resolved: removed)

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** High\
**Blocked by:** None\
**Blocks:** None

## Background

From the client review of 2026-10-21 (`revue-client/Tamiym_Workshop_Review_2026-10-21 Client reply to questions.xlsx`, sheet "Findings"). Confirm each point against current `main` before designing: the code may have moved.

- **Row 1.3, Admin Google sign-in is broken** (High, P1, 6–10 h, status "To do"): The button calls /auth/google/admin, which does not exist in the API.

## Proposal

- The button calls `/auth/google/admin`, which does not exist. Decide at design review: build the route (the 6–10 h in the review), or remove the button, which is far cheaper.
- If built, Google sign-in must still pass the admin two-factor step and the ADMIN surface.

## Invariants

- No admin session is issued without two-factor.
- Google sign-in cannot grant the admin role.

## Implementation plan

1. Start `codex/ttw-113-fix-admin-google-sign-in` from current `main`, in its own worktree.
2. Confirm the finding against the current code, and update this ticket if it moved.
3. Record the design review below before implementing, as `AGENTS.md` requires for this risk level.
4. Write the tests first and show them failing for the right reason.
5. Implement the proposal in small steps. Record any deviation here.
6. Update Swagger and regenerate contracts with `pnpm openapi:generate` if an endpoint or DTO changed.
7. Run the gates, record exact results below, and obtain the independent review for this risk level.

## Test and observability plan

- Integration or Playwright, depending on the choice made at design review.
- Logs, metrics, traces, and alerts: nothing new unless the design review asks for it. No tokens, cookies, PII or provider secrets in logs.

## References

- `apps/admin/lib/auth.ts:63` — row 1.3
- `AGENTS.md`, `CLAUDE.md` — workflow and technical rules.
- `docs/tickets/ROADMAP.md` — order, batches and open client decisions.

## Acceptance criteria

- [x] The admin login page has no broken button.
- [ ] Every visible control works, in English, with theme tokens only. The journey was played end to end, and Playwright coverage is updated.
- [ ] Swagger, shared contracts, migrations and docs are updated where applicable.
- [ ] Required quality gates pass, with evidence recorded below.

## Out of scope

- Other rows of the client review: each has its own ticket in `docs/tickets/ROADMAP.md`.

## Design review

Client decision of 2026-11-24 (Q7) settles the choice: remove the button, do not build `/auth/google/admin`. Removing a control that points to a non-existent route adds no auth surface. Invariants hold: the only admin login path stays password + two-factor, and Google sign-in cannot grant the admin role (no such path remains in `apps/admin`). The API was not touched: it never had a Google admin route. `GoogleOAuthButton` in `packages/ui` stays, since `apps/web` login and register still use it.

## Implementation reviews

Pending (independent review still to do).

## Verification evidence

- Red first: `tests/e2e/admin/admin-login-no-google.spec.ts` failed on the unchanged page (`getByRole('link', { name: /google/i })` expected 0, received 1).
- Green after removal: same spec, 1 passed (run with a throwaway Playwright config against `next dev -p 3003`, config deleted afterwards; full `playwright test` with build and seed NOT run).
- `pnpm --filter admin typecheck`: pass. `pnpm --filter admin lint`: 0 errors, 22 warnings (all pre-existing, none in touched files).
- `pnpm playwright:validate`: passed (new manifest entry `ADMIN-LOGIN-NO-GOOGLE`). `pnpm docs:validate`: passed.
- Prettier clean on touched files.
- Not verified: the existing admin MFA smoke (`admin-mfa.smoke.spec.ts`) was not re-run, it needs the full seeded stack.

## Completion summary

Removed from `apps/admin/app/auth/login/page.tsx`: the Google button, the "or use email" separator, the `?error=` effect that only mapped Google errors, and the Google mention in the description. Removed from `apps/admin/lib/auth.ts`: `getAdminGoogleSignInUrl`, `GOOGLE_SIGN_IN_ERROR_MESSAGES` and the now-unused `API_BASE_URL`. Added the Playwright spec and its manifest entry. Deviation from the plan: none beyond deleting `API_BASE_URL`.

## Client decision (2026-11-24)

Client answer (2026-11-24, Q7): remove the admin 'Sign in with Google' button (the repair option is dropped).
