# TTW-265 — Show a notification when the profile data is saved

**Epic:** Customer app
**Status:** In review (merged and pushed, CI passed; notifications not walked in a browser)
**Risk:** Low
**Blocked by:** None
**Blocks:** None

## Background

On `/dashboard/profile` (and `/dashboard/settings`, same component) saving the personal details, the password or the shipping address shows no confirmation. Errors are only an inline `role="alert"` line, and a failed password change shows nothing (`passwordMutation.mutateAsync` has no catch). `apps/app` already has a reusable notification: `Toaster` (sonner) from `@tamiym/ui`, mounted in `apps/app/app/layout.tsx`, used with `toast` in `components/workshop/SharePanel.tsx`.

## Proposal

Reuse the existing toast. In `apps/app/components/customer-settings-form.tsx` call `toast.success` after each successful save and `toast.error` when a save is refused. Inline errors stay. No new component.

## Invariants

- Inline `role="alert"` errors and existing behaviour of the three forms are unchanged.
- UI text in English.

## Implementation plan

1. Tests first in `apps/app/__tests__/settings/customer-settings-form.test.tsx`.
2. Add the toast calls to the three mutations; catch the password rejection.

## Test and observability plan

- Unit/component: success and error toast for profile, password, address.
- Integration/e2e: manual run on `/dashboard/profile`.

## References

- `apps/app/components/customer-settings-form.tsx` — the three mutations.
- `packages/ui/src/components/ui/sonner.tsx` — the existing Toaster.

## Acceptance criteria

- [x] A toast confirms a saved profile, password and shipping address.
- [x] A toast shows the reason when a save is refused (also for the password).
- [x] Typecheck, lint and tests of `app` pass.

## Out of scope

- Profile picture feedback (`profile-picture-field.tsx`).

## Design review

Low risk: implementation review only.

## Implementation reviews

To do.

## Verification evidence

- `pnpm --filter app test -- customer-settings-form`: 47 passed (6 new tests in "CustomerSettingsForm notifications (TTW-265)", first seen failing).
- `pnpm --filter app typecheck`: OK. `pnpm --filter app lint`: OK.
- Not done: run in the browser (needs a signed-in session); no independent review yet.

2026-11-28, fixes after the independent review (FAIL), branch `claude/ttw-264-review-fixes`:

- A refused password or profile now shows the API's reason (see TTW-264, `ApiClient`).
- Fixed after the re-review: `settings.comprehensive.spec.ts` uses `getByLabel('Previous Password')` /
  `'New Password'`, which also match the show buttons (expected to fail, not confirmed);
  password `autoComplete` attributes.

- `pnpm --filter app test`: 62 suites, 610 tests passed; app typecheck and lint clean.
- 2026-11-28, approved by the product owner: `settings.comprehensive.spec.ts` now matches the password labels exactly. Not run locally; the Comprehensive workflow runs it.
- Not run: Playwright, browser check, CI.
- Independent re-review, 2026-11-28: **PASS** (no critical, high or medium finding). The `settings` e2e failure is confirmed by reading the code.

2026-11-28: merged into `main` and pushed (`377f55c`). On that commit, CI (run 46175322967) and
Playwright Comprehensive (run 46175323016) passed.
The criteria are covered by unit tests. Left: walk the notifications in a browser.

## Completion summary

Also added at the product owner's request: under "Previous Password" (Settings page only; the Profile page's first field is "Create Password"), a button "Forgot your previous password? Email me a reset link" calls the existing public `POST /auth/forgot-password` with the account email and confirms with a toast. The emailed link opens the existing reset page. Tests: 52 passed, typecheck and lint OK.

Added afterwards at the product owner's request: the password fields of the form use the existing `PasswordInput` (show/hide eye): 2 fields on Profile, 3 on Settings. Tests: 49 passed, typecheck and lint OK.

`customer-settings-form.tsx` now shows `toast.success` / `toast.error` for profile, password and address saves. A refused password change no longer fails silently, and the address and password submits catch the rejection. Remaining: browser check, review.
