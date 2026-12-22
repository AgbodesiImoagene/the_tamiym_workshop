# TTW-380 — Polish the public site (sign-in link, customer wording, error pages, theme colours)

**Epic:** Public site (`apps/web`)
**Status:** Complete (with the gaps above)
**Risk:** Standard
**Blocked by:** None
**Blocks:** None

## Background

A review of `apps/web` (typecheck, lint and 192 unit tests all green) found these gaps:

- `components/marketing-header.tsx`: on desktop the header only offers "Create An Account". "Sign in" exists only in the mobile menu.
- `app/page.tsx`: the hero button is a plain `<a>` (full page reload) instead of `Link`. The hero title is fixed at `3.2rem` with no mobile size.
- `app/auth/login/page.tsx`: developer-flavoured wording ("future order tracking", "customer workspace").
- `app/verify-email/page.tsx`: the token field is not explained as a fallback to the e-mail link.
- Error and success banners on the auth pages use raw `red-*` / `emerald-*` colours instead of the theme tokens (`text-error`, `accent-*`).
- No `app/error.tsx`, `app/global-error.tsx` or `app/loading.tsx`: a failure shows the default Next.js screen.
- `public/` still holds the default Next.js SVGs; the password "Show/Hide" buttons on login and register have no accessible name.

## Proposal

Fix the above with small, style-and-wording changes. No API, schema or contract change. Added: a small `AuthAlert` component (web only) used by the five auth pages, plus the three Next.js boundary files.

Deliberately left alone (fundraisers are on hold, TTW-360): `/orders/[id]/confirm`, `/auth/verify`, the fundraiser checkout and `public-fundraiser-detail.tsx`. See "Deferred work".

## Invariants

- Auth flows, redirects (`next` handling) and form validation are unchanged.
- No test is removed, weakened or skipped; texts the existing e2e specs rely on stay (`Sign in` button, `Verification token` label, `Back to sign in`, `Sign in instead`).

## Test and observability plan

- Unit: `__tests__/auth-alert.test.tsx` (roles, token classes), `__tests__/theme-colours.test.ts` (no `red-*`/`emerald-*` left in the five auth pages).
- e2e: `tests/e2e/web/marketing-navigation.comprehensive.spec.ts` gains a desktop "Sign in" header link check (not run here: needs migrate, seed and build).
- Browser check on 375 px and desktop.

## Acceptance criteria

- [ ] Desktop header shows "Sign in" (link to `/auth/login`).
- [ ] Home hero button uses `Link`; title has a smaller size on mobile.
- [ ] Login and verify-email wording no longer mentions tracking/workspace, and explains the token fallback.
- [ ] Auth pages use theme tokens for error and success banners.
- [ ] `app/error.tsx`, `app/global-error.tsx`, `app/loading.tsx` exist and have a retry button.
- [ ] Default Next.js SVGs removed from `public/`; password toggles have an accessible name and state.
- [ ] Footer: Instagram and YouTube icons are complete, Visa is readable on the navy background, PayPal is removed (Paystack is the only provider). Social links stay `#` (owner decision: leave as is).
- [ ] Typecheck, lint and tests pass, evidence below.

## Out of scope

- Fundraiser pages and checkout (see Deferred work).
- A contact page (only `mailto:info@tamiym.org` today): needs a product decision.

## Deferred work (do not forget)

When fundraisers come back (switch `NEXT_PUBLIC_FUNDRAISING_ENABLED`, TTW-360):

- Rewrite the wording of `/orders/[id]/confirm` for customers. Keep the rules it carries: only the server confirms payment (the Paystack return URL proves nothing), the cart is kept when payment fails. Existing tests stay unchanged.
- Fix the wording of `/auth/verify`.
- Replace raw `red-*` / `emerald-*` colours in the fundraiser checkout, the confirmation page and `components/public-fundraiser-detail.tsx`.
- Decide where a fundraiser supporter signs in: on the web site (as today, session cookie created on the web host) or on the customer app (see TTW-381: the header buttons now go to the app, so the web site would no longer create sessions for ordinary visitors). The web site reads the session only in the fundraiser checkout, the order confirmation page and `/auth/verify`.
- Consider splitting `app/fundraiser/[slug]/checkout/page.tsx` (935 lines, about 25 `useState`, error handling duplicated between quote and place-order).

## Design review

Self-review, 2026-12-22: blast radius limited to `apps/web` presentation; no shared package change; no duplication (no alert component in `@tamiym/ui` for this use); risk of regression is low and covered by existing e2e texts kept as is. Verdict: go.

## Verification evidence

- `pnpm --filter web typecheck`: pass (no output).
- `pnpm --filter web lint`: pass, 0 errors.
- `pnpm --filter web test`: 22 suites, 207 tests passed (192 before + `auth-alert.test.tsx` and `theme-colours.test.ts`, written first and failing 13/13 before the change).
- Browser check (Next dev on port 3010, desktop 1280 and mobile 375): header shows "Sign in" (`/auth/login?next=%2F`) on desktop and the mobile menu is unchanged; home hero title fits at 375 px; login shows the new wording and an error banner with theme colours (API was not running, so the message was "Failed to fetch").
- Error and loading pages exercised in the browser (2026-12-22, with temporary routes, since removed): a page that throws shows "Something went wrong" with a "Try again" button (`app/error.tsx`); a slow server page opened by client navigation shows "Loading…" (`app/loading.tsx`) until it renders.
- NOT run: Playwright e2e (needs migrate, seed and build); the new header assertion in `marketing-navigation.comprehensive.spec.ts` is unexecuted. `app/global-error.tsx` (only used when the root layout itself fails) was not exercised. Mobile rendering of the footer was not checked.

### Footer logos (reopened)

- `__tests__/footer-assets.test.ts` written first: 3 failing, then 3 passing.
- `pnpm --filter web typecheck` and `lint`: pass. `pnpm --filter web test`: 23 suites, 209 tests passed.
- Browser check (port 3010, `/about`): Instagram lens and dot, YouTube play triangle, Visa in white, no PayPal.

## Completion summary

Desktop header "Sign in" link; hero `Link` and mobile title size; login and verify-email wording; `AuthAlert` component on the five auth pages (theme tokens); `error.tsx`, `global-error.tsx`, `loading.tsx`; default Next.js SVGs removed; password toggles named. Deviation: TTW-379 was already taken by another session, so this work is TTW-380. Not committed. Follow-up: raw API error text such as "Failed to fetch" is shown to the visitor when the API is down (not changed). Deferred fundraiser work is listed above and in the local ROADMAP.
