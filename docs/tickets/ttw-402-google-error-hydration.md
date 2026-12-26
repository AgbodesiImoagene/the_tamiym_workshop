# TTW-402 — Show the Google sign-in error without a hydration mismatch

**Epic:** 2 — Authentication
**Status:** In progress
**Risk:** Low
**Blocked by:** None
**Blocks:** None

## Background

`apps/app/app/auth/login/page.tsx` and `register/page.tsx` read `?error=` from `window.location`
in a `useState` initialiser. The server renders no message, the browser's first render does, so
React reports "Hydration failed" and rebuilds the tree. Seen on
`/auth/login?error=google_unavailable`.

## Proposal

One shared hook reads the code with `useSyncExternalStore` (no message on the server and during
hydration, then the message). Rejected: `useSearchParams`, which needs a Suspense boundary.

## Invariants

- Same messages; the `error` parameter is still removed from the address bar.
- A new submit still clears the message.

## Implementation plan

1. Failing hydration test for both pages.
2. Shared hook in `apps/app/lib/`, used by both pages.

## Test and observability plan

- Unit/component: server render, then hydrate with `?error=`; no recoverable error.
- Integration/e2e: manual check in the browser.

## References

- `apps/app/lib/auth.ts` — `GOOGLE_SIGN_IN_ERROR_MESSAGES`.

## Acceptance criteria

- [x] Both pages show the message with no hydration error.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Google configuration (local env files only).

## Design review

Not required (low risk).

## Implementation reviews

- 2026-12-26, `/code-review low` in the authoring session (one pass on the diff, tests not
  reviewed): no finding. This is not an independent review, which is still to do.

## Verification evidence

- `pnpm --filter app test -- google-error-hydration` before the fix: 2 failed (hydration error).
- `pnpm --filter app test -- google-error-hydration login-page register-page` after: 18 passed.
- `pnpm --filter app typecheck`: passes. `pnpm --filter app lint`: 0 errors, 1 warning that
  predates this ticket (`dashboard/fundraiser/page.tsx`).
- `prettier --check` on the touched files: passes.
- Browser, dev server: `/auth/login?error=google_unavailable` and
  `/auth/register?error=google_denied` show the message, no console error.

## Completion summary

Both pages use `useGoogleSignInError` (`apps/app/lib/use-google-sign-in-error.ts`). No Playwright
change: what the person sees is the same.
