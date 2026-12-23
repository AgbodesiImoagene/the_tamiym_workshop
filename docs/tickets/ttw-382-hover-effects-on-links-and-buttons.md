# TTW-382 — Add hover effects to links and buttons (web and customer app)

**Epic:** Customer app and public site — Figma alignment
**Status:** In review
**Risk:** Low
**Blocked by:** None
**Blocks:** None

## Background

The shared `Button` from `@tamiym/ui` already has hover styles, but many links and buttons in `apps/web` and `apps/app` are plain `<Link>`, `<a>` or `<button>` elements styled by hand, with no `hover:` class: green call-to-action buttons, outline buttons, underlined text links, navigation links, footer links and social icons. A scan found 117 such elements (41 in `apps/web`, 76 in `apps/app`). Hovering them gives no feedback.

## Proposal

Add a hover state to each of those elements, in the same visual language everywhere, with theme tokens (no new raw hex colours):

- Green call-to-action (`bg-accent`): `hover:bg-accent-500`.
- Dark blue filled button: `hover:bg-tamiym-blue/90`.
- Outline button: light tint (`hover:bg-black/5`, or `hover:bg-tamiym-blue/5` for blue outlines, `hover:bg-red-50` for red).
- Underlined text link: `hover:opacity-80`. Navigation link: `hover:text-primary-600`. Footer link: `hover:underline`.
- Icon buttons and social icons: soft background tint.
- Buttons use `enabled:hover:` so a disabled button does not react.
- Add `transition` where the element has none.

Out of scope: `apps/admin`, keyboard focus styles, the shared `Button` (already done).

## Invariants

- No behaviour, layout or text change; only classes are added.
- Existing tests keep passing, none is changed.

## Test and observability plan

- Unit: a source scan in each app (`__tests__/hover-effects.test.ts`) fails when a `Link`, `a` or `button` with a `className` has no hover style, apart from a short, justified allowlist. Written first, failing.
- Browser: hover a sample of each kind on web and app and read the computed style.

## Acceptance criteria

- [ ] The scan passes in `apps/web` and `apps/app`.
- [ ] Hovering green, blue, outline, text, nav and footer controls visibly changes them; a disabled button does not.
- [ ] Typecheck, lint and tests pass, evidence below.

## Out of scope

- `apps/admin`; focus-visible styling; redesign of the controls.

## Design review

Self-review: style-only, no shared package change, no contract change. Verdict: go.

## Verification evidence

- `__tests__/hover-effects.test.ts` (web and app) written first: failing with 46 elements listed in web, then passing.
- `pnpm --filter web typecheck` and `--filter app typecheck`: exit 0. Lint: 0 errors (1 existing warning in `apps/app`: unused `useMemo`).
- `pnpm --filter web test`: 25 suites, 216 tests passed. `pnpm --filter app test`: 88 suites, 938 tests passed.
- Browser (web on port 3010, from this branch), real pointer hover: header "Create An Account" goes from `rgb(69,255,112)` to `rgb(46,230,92)`; nav link goes from dark blue `rgb(0,67,133)` to `rgb(24,122,204)`; footer link gets an underline; social icon gets a light background.
- App (port 3012): the generated CSS contains the new `hover:` and `enabled:hover:` rules. NOT played by hand: app screens behind sign-in (cart, checkout, orders, fundraiser, workshop tools).

## Follow-up: underline on hover (2026-12-23)

The product owner saw no line under links on hover: the first pass mostly changed colour or background. Plain text links (header navigation and "Sign in", auth page links, checkout link) now get `hover:underline underline-offset-4`; the scan test in both apps fails when a plain text link has none. Browser (web, port 3010): hovering "Bulk orders" in the header underlines it and lightens it; the other links stay unchanged. Web: 25 suites, 217 tests pass; app: hover scan passes; typecheck exit 0 in both; lint 0 errors.

## Finding fixed on the way

`apps/web/app/globals.css` had an unlayered `a { color: inherit; text-decoration: none }`. It beat every Tailwind utility on links, so `text-tamiym-blue` and `underline` on web links were ignored, and a text-colour hover could not work. Moved into `@layer base` (the app already did this, TTW-293). Visible side effect on the web site: links whose classes asked for a colour or underline now show it (for example the header navigation is now Tamiym blue instead of black).

## Completion summary

107 hover styles added by rule (green CTA, blue and outline buttons, text links, nav and footer links, icon buttons) and 10 by hand, in `apps/web` and `apps/app`; one allowlisted wrapper. Not committed.
