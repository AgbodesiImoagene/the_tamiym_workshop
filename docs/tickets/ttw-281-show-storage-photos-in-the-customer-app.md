# TTW-281 — Show storage product photos in the customer app

**Epic:** Customer app — catalogue  
**Status:** In progress (CI on `main` not green yet)  
**Risk:** High  
**Blocked by:** None  
**Blocks:** None

## Background

Product photo URLs are `MediaDerivative.url` values built from `S3_PUBLIC_URL`
(`apps/api/src/storage/s3.service.ts:96`). The customer app renders them with `next/image`,
but `apps/app/next.config.ts` allows only `www.figma.com` and `placehold.co`. Affected: the
product list, the product page (main photo, thumbnails, related cards), and any other
`next/image` that shows a storage URL. Dev and e2e seeds use `data:` URLs, which hides it.

Reproduced on 2026-11-30 with Next 16.4.6's own functions and the two current patterns:

- `hasRemoteMatch` returns `false` for `http://localhost:9000/tamiym-assets/p/1.webp`. In
  `next dev` the image loader then throws `hostname ... is not configured`.
- A second cause for local storage: Next 16 refuses to fetch a host that resolves to a private
  address. `fetchExternalImage` on the same URL answers `400 "url" parameter is not allowed`
  unless `images.dangerouslyAllowLocalIP` is set. Adding a pattern is therefore not enough
  with MinIO on `localhost`.

Configuration reach:

- `images` is fixed at build time in a standalone build. `docker/Dockerfile.next` declares no
  storage build argument, so the runtime `env_file` of
  `infra/runtime/compose/docker-compose.prod.yml` cannot add the host.
- `apps/app` reads its own `.env.local`; `S3_PUBLIC_URL` is set only in the API's files.

## Proposal

In `apps/app/next.config.ts`, add one remote pattern from
`NEXT_PUBLIC_S3_PUBLIC_URL || S3_PUBLIC_URL` (same variables as `apps/web`):

- exact protocol, hostname and port; path limited to the URL's path (`/tamiym-assets/**`);
  no query string;
- nothing added when the variable is unset, is not `http`/`https`, cannot be parsed, or its
  hostname contains a wildcard (a build warning names the problem);
- `dangerouslyAllowLocalIP` is `true` only when that host is `localhost`, `127.0.0.1` or
  `[::1]`.

Declare `ARG`/`ENV NEXT_PUBLIC_S3_PUBLIC_URL` (empty by default) in `docker/Dockerfile.next`.
Document the variable in `apps/app/README.md`, `docs/11-development-setup.md` and
`infra/runtime/secrets/README.md`.

Rejected:

- Copying `apps/web`'s unconditional `localhost` and `127.0.0.1` patterns: any port and path,
  also in production.
- `unoptimized` on each photo: skips the allow-list, so other hosts would no longer be refused.
- A default MinIO address when the variable is unset: the allowed host should be explicit.

## Invariants

- A requested URL outside the configured origin and path (and the two existing patterns) is
  refused. This covers the requested URL, not a redirect target: unless local addresses can
  be fetched, up to three redirects are followed without a new check against the list
  (private addresses stay refused).
- A build with a public storage host never enables `dangerouslyAllowLocalIP`.
- With no storage variable, the configuration is the same as today.

## Implementation plan

1. Failing test `apps/app/__tests__/lib/next-image-config.test.ts`: load `next.config.ts`
   with controlled variables and check URLs with Next's `hasRemoteMatch`.
2. Change `apps/app/next.config.ts`; the test passes unchanged.
3. Dockerfile build argument and the three documentation notes.
4. Real server check: stub storage on a free port, `next dev` and a production build.
5. Browser check of the three screens with non-`data:` photo URLs (throwaway test database,
   API and app on free ports; the developer's servers on 3000-3003 are not touched).
6. Quality gates, evidence here, independent security and implementation review.

Plan approved by the user on 2026-11-30.

Deviations from the proposal:

- `[::1]` is not supported: brackets are glob syntax in a Next pattern. Such a value is
  ignored with the warning, and the local-address flag covers `localhost` and `127.0.0.1`.
- A path holding glob characters is ignored too, like a hostname holding them.
- Added after review: `maximumRedirects` is `0` while local addresses can be fetched (`3`,
  Next's default, otherwise). The flag covers every remote photo, including the Figma and
  placehold.co ones, and a redirect target is not checked.
- The preview servers cannot read `~/Documents` (macOS protection). The browser check ran on
  a copy of this worktree in the session's scratch folder.

## Test and observability plan

- Unit/component: allowed storage URL; refused host, port, protocol, path and query string;
  unset, invalid, wildcard and `NEXT_PUBLIC_` precedence; local-address flag on and off.
- Integration/e2e: `/_next/image` answers 200 for the configured stub storage and 400 for
  another origin; screens checked in the browser.
- Failure, retry, and concurrency: invalid variable must not break the build.
- Logs, metrics, traces, and alerts: one build-time warning for an ignored value.

## References

- `apps/app/next.config.ts` — current allow-list.
- `apps/web/next.config.ts:4` — `storageRemotePatterns()`.
- `apps/api/.env.example:115` — `S3_PUBLIC_URL`.
- `docker/Dockerfile.next` — build stage without a storage argument.

## Acceptance criteria

- [x] A photo on the configured storage host displays on the product list and the product page
      (main photo, thumbnails, related cards).
- [x] Other hosts, ports and paths stay refused.
- [ ] The production image build can receive the storage address. (Build argument declared;
      `docker build` not run.)
- [x] App typecheck, lint and tests pass with evidence recorded below.
- [x] Documentation names the variable the app needs.

## Out of scope

- `apps/web` (open `localhost` patterns in every build; local-address block with MinIO) and
  `apps/admin`: to be ticketed.
- Passing the real storage address in `.github/workflows/release-candidate.yml` (it passes no
  `NEXT_PUBLIC_API_URL` either) and setting it at deployment: owner/release work.
- The development page still fails as a whole on a photo from an unconfigured host.

## Design review

2026-11-30, implementing session (self-review; the independent review comes after coding).

- Blast radius: image configuration of `apps/app`; one optional build argument in the Next
  image shared by web, app and admin (empty by default, no change when not passed).
- Duplication: mirrors `apps/web` instead of sharing a helper, to keep web unchanged.
- Security: the image optimizer is a server-side fetch. The allow-list stays narrow. The
  local-address relaxation covers every remote photo and a redirect target is not checked, so
  it is tied to a loopback storage host, which no deployment uses, and redirects are then not
  followed (added after the implementation review).
- Edge cases: trailing slash, no path, explicit default port, unset or invalid value.
- Risk: a developer without the variable in `apps/app/.env.local` still sees the error.
- Verdict: ready for approval.

## Implementation reviews

### 1 — 2026-11-30, independent reviewer (separate agent, read-only), security and implementation

Verdict: **PASS**, no blocking finding. Checked against the installed Next 16.4.6: protocol,
port, query string, dot segments, backslashes, `host@evil` and the trailing dot; the
local-address flag only for an exact `localhost` or `127.0.0.1`; the Dockerfile changes
nothing for web and admin without the argument. Optional findings (all low):

1. Redirects followed for any remote photo while the flag is on — **fixed**
   (`maximumRedirects: 0`, test written first).
2. An encoded slash (`tamiym-assets/..%2Fprivate/x`, also `%2e%2e%2f`, `..%5C`) passes the
   folder limit and reaches the storage host unchanged. **Accepted limit**: the optimizer
   sends no storage credentials, so only an already public object could be read. How Spaces
   treats it is not verified.
3. The `S3_PUBLIC_URL` fallback does not pass Turbo's strict environment mode (the reviewer's
   `turbo run build --dry=json`). It works from an `apps/app/.env*` file or a direct `next`
   run. The documented name, `NEXT_PUBLIC_S3_PUBLIC_URL`, is passed. Consequence: CI builds
   run through Turbo allow no storage host, the safe side. Not changed.
4. Tests ignored `images.domains` and `dangerouslyAllowSVG` — **fixed**.

### 2 — 2026-11-30, same reviewer, final tree

Verdict: **PASS**, no blocking finding. `maximumRedirects` valid for Next 16.4.6 and passed
to the fetch; 40/40 tests; README, code comment and review record agree with the code. It did
not rerun the server check, typecheck, lint, build or the full tests. Three wording
corrections to this ticket (a line reference, the scope of the first invariant, the design
review sentence on redirects) — applied.

## Verification evidence

All on 2026-11-30, Node 24.22.1, Next 16.4.6.

Before the fix:

- Next's own functions on the previous configuration: `hasRemoteMatch` `false` for a local
  storage URL; `fetchExternalImage` `400 "url" parameter is not allowed`.
- `jest __tests__/lib/next-image-config.test.ts`: 17 failed, 19 passed.
- Browser, `next dev` without the variable, `/dashboard/products` with photo URLs on
  `http://localhost:9111`: the whole page fails with `hostname "localhost" is not configured`.
- Review fix: the redirect test failed first (expected `0`, received `undefined`).

Quality gates on the final code:

- `pnpm exec jest --ci` (apps/app): 68 suites, 712 tests passed.
- `jest __tests__/lib/next-image-config.test.ts`: 40 passed.
- `tsc --noEmit` and `eslint .` (apps/app): exit 0.
- `pnpm --filter app build`: passed (run before the review fix; the final code was built
  again with `next build` for the server check below).
- `prettier --check` on the changed files and `git diff --check`: clean.

Real servers, stub storage on `localhost:9111`, throwaway database
`tamiym_workshop_ttw281_dev` (`seed:dev`, photo URLs rewritten to the stub, two extra photos
on one product; dropped afterwards), API on 3011, app on 3012:

- Browser, `next dev` with the variable: product list (12 storage photos loaded, 0 broken);
  product page main photo, three thumbnails, selecting the second one, related cards.
- `/_next/image`, `next dev` and standalone production build: 200 `image/png` for the
  configured address; 400 for another port, host name, folder and a public host (query
  string also checked in production).
- A build with `https://media.example.com/tamiym-assets`: `dangerouslyAllowLocalIP: false`,
  and 400 for the local address. The production server got no variable at runtime.
- Final build: baked `dangerouslyAllowLocalIP: true`, `maximumRedirects: 0`; 200 for a
  photo, 508 for a redirecting photo, 400 for another folder.

Not verified: `docker build` of the image, a real Spaces or MinIO storage (a stub served the
files), and the other screens that show storage photos (home, design, cart).

## Completion summary

The customer app now allows product photos from the configured public storage address, and
only from it (besides Figma and placehold.co as before). No migration.

Operations: set `NEXT_PUBLIC_S3_PUBLIC_URL` in `apps/app/.env.local` for local MinIO, and
pass it as a build argument for the production image.

Committed on `claude/ttw-281-app-storage-photos` and merged into the local `main` at the
user's request to commit (2026-11-30). `main` was pushed at the user's request the same day.

CI (run 46385018772 on `main` at `b3ba7a3`): failed. The app container build, the production build, unit tests,
lint, type check, format and Playwright Smoke passed, and so did Playwright Comprehensive
(run 46385018763). The container build passes no storage build argument.

- Documentation: failed on this ticket's row, whose state "In review" is not an allowed one. Fixed
  by setting "In progress".
- API Integration: pass 1 hit its 5-minute step limit after all 82 suites (624 tests) had passed
  (tests alone 306 s; the same step took 230 to 275 s on the two previous runs on `main`). No API
  file changed in this push. With the owner's approval (2026-11-30), the limit of
  both passes in `.github/workflows/ci.yml` went from 5 to 8 minutes; the job limit stays 15 minutes.
  No test changed.

Left: a green CI run on `main`, a real Spaces or MinIO storage, and the follow-ups listed under
"Out of scope". No PR.
