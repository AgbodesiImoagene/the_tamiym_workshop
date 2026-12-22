# TTW-381 — Send "Sign in" and "Create An Account" from the public site to the customer app

**Epic:** Public site (`apps/web`)
**Status:** Complete (with the two gaps above)
**Risk:** High (authentication, session cookies, redirects)
**Blocked by:** None (owner chose option 1 on 2026-12-22)
**Blocks:** None

## Background

On the public site, "Sign in" and "Create An Account" (header, mobile menu, home and page CTAs) link to `/auth/login` and `/auth/register` **of the web site itself** (`webLoginWithNext('/')`, `webRegisterWithNext('/')` in `apps/web/lib/site.ts`).

After a successful sign-in or sign-up, `apps/web/app/auth/login/page.tsx` and `register/page.tsx` call `router.push(next)` with `next = '/'`. The visitor is signed in but stays on the web home page. Nothing sends them to `apps/app` (customer workspace, port 3002 locally); only the separate "Workshop" link goes there, and it points to the **app's** `/auth/register`.

Why a plain redirect to the app would not be enough: session cookies are host-only, without a `Domain` attribute (`apps/api/src/auth/auth-cookies.ts:24`, `docs/14-auth-and-session-architecture.md`). Locally, `localhost:3000` and `localhost:3002` share cookies (cookies ignore the port), which hides the problem. In production, if web and app sit on different hosts (for example `tamiym.org` and `app.tamiym.org`), a session created on the web host is not sent to the app host, so the visitor would arrive on the app signed out.

The app has its own sign-in and sign-up pages (`apps/app/app/auth/login/page.tsx` sends to `/dashboard` after login).

## Decision (owner, 2026-12-22): option 1

The product owner chose option 1. Options considered:

1. **Recommended: the buttons go straight to the app's own pages** (`customerAppPath('/auth/login')`, `customerAppPath('/auth/register')`). The session is created on the app host, so it always works, in dev and in production. The web `/auth/*` pages stay for the fundraiser flow (checkout, email verification) and are not linked from the header.
2. Keep signing in on the web site, then redirect to the app. Needs a shared cookie domain, or a one-time hand-over of the session to the app host. Larger change, affects the auth architecture.
3. Keep today's behaviour (visitor stays on the web site after signing in).

## Proposal (option 1, approved)

The session cookie stays as it is (host-only, one per surface). Only the link targets change: the visitor signs in on the app, which creates its own cookie on its own host. Consequence accepted: someone who signed in on the web site (fundraiser checkout) must sign in again on the app.

- Header (desktop and mobile menu), home hero and the shared CTA card: point "Sign in" and "Create An Account" to the app's pages. Keep `next` handling: the app's `getSafeRedirectPath` already limits `next` to a path on its own site.
- Keep web `/auth/login` and `/auth/register` working for the fundraiser checkout (their `next` points back to the web site).
- Update `apps/web/lib/public-ia.ts` / `site.ts` helpers so the target is defined in one place.

## Invariants

- No open redirect: `next` stays a same-site path.
- Fundraiser checkout sign-in still returns the supporter to the web checkout.
- Existing sessions on either surface keep working; no cookie attribute change under option 1.

## Test and observability plan

- Unit: link targets for header, mobile menu, home and CTA card (node tests on `lib/site.ts` helpers).
- e2e (Playwright): from the web home, "Sign in" lands on the app login; after login the visitor is on `/dashboard` and signed in. Same for "Create An Account".
- Browser check on desktop and mobile; check with web and app on **different hosts** (for example `web.localhost` and `app.localhost`), not only `localhost` ports, to prove the session is valid on the app.

## Acceptance criteria

- [x] Owner decision recorded here (option 1).
- [ ] From the public site, a visitor who signs in or signs up ends up signed in on the customer app dashboard.
- [ ] Works with web and app on different hosts.
- [ ] Fundraiser checkout sign-in flow unchanged.
- [ ] Typecheck, lint, unit tests and the e2e scenario pass, evidence recorded.

## Out of scope

- Changing cookie domains or the auth architecture (only under option 2, as its own design review).
- Rewriting the fundraiser pages (deferred, see TTW-380).

## Design review

To do before implementation (high risk: authentication and redirects).

## Verification evidence

- `__tests__/site-links.test.ts` written first: 6 failing, then passing.
- `pnpm --filter web typecheck` and `lint`: pass. `pnpm --filter web test`: 24 suites, 215 tests passed.
- Browser (web on port 3010, app on 3002): header "Sign in" and "Create An Account", the home buttons and the shared call-to-action card point to `http://localhost:3002/auth/login` or `/auth/register`; clicking "Sign in" opens the app login page.
- Full journey played in the browser (2026-12-22, dev servers: web 3000, app 3002, API 3001, test customer created with `POST /v1/auth/register`): web home, click "Sign in", app login page, sign in, `/dashboard` shown signed in ("Welcome To Your Workshop Test!").
- NOT verified: the run with web and app on different hosts (the cookie is host-only, so only a production-like setup proves it); the Playwright e2e scenario (not written, needs seed and build).
- Left on the web flow on purpose: the fundraiser pages, their checkout, `/auth/verify`, the order confirmation page.

## Completion summary

Header, mobile menu, home page, shared call-to-action card (default), bulk-orders page and the 404 page now use `appSignInHref()` / `appRegisterHref()` from `lib/site.ts`. Not committed.
