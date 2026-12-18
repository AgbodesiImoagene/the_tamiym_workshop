# TTW-282 — Tighten the public site image allow-list

**Epic:** Public site — security  
**Status:** In review (implemented and verified, not committed)  
**Risk:** High  
**Blocked by:** None  
**Blocks:** None

## Background

Before this ticket, `storageRemotePatterns()` in `apps/web/next.config.ts` built the `next/image` allow-list:
`www.figma.com/api/mcp/asset/**`, then `http://localhost` and `http://127.0.0.1` on any port
and path, then the storage host from `NEXT_PUBLIC_S3_PUBLIC_URL ?? S3_PUBLIC_URL` on any
port and path. All of it applies to production builds too.

Reproduced on 2026-11-30 with Next 16.4.6 (`loadConfig` on `apps/web`, production phase,
`S3_PUBLIC_URL=http://localhost:9000/tamiym-assets`, then `hasRemoteMatch`):

- allowed: `http://localhost:3001/v1/health`, `http://127.0.0.1:8080/anything`,
  `http://localhost:9000/private-bucket/x`;
- `fetchExternalImage` on a local storage photo: `400 "url" parameter is not allowed`
  (private address), so local storage photos cannot be optimized. Next also refuses the
  other local addresses above at fetch time today.

What the public site renders with `next/image`, from reading `apps/web`:

- marketing pictures under `/assets/marketing/` (`lib/assets.ts`, `lib/content/registry.ts`);
- the fundraiser design thumbnail, served by the API or an absolute seed address, rendered
  `unoptimized` (`components/public-fundraiser-detail.tsx:278`, TTW-237), so the allow-list
  does not apply to it.

No page shows a product photo from the file storage, and nothing in `apps/web` uses a Figma
address.

## Proposal

Two options were put to the owner. **Chosen on 2026-11-30: B** (pictures come from the
project files, such as the favicon, or from the S3 storage).

- A (not chosen) — allow no remote host: `images.remotePatterns: []`; delete
  `storageRemotePatterns()`. No environment variable, no local-address flag. A screen that
  later shows storage photos adds the TTW-281 rule in its own ticket.
- **B (chosen) — allow the configured storage only.** Same pattern rule as TTW-281 (exact protocol, host,
  port and path from `NEXT_PUBLIC_S3_PUBLIC_URL || S3_PUBLIC_URL`, no query string;
  `dangerouslyAllowLocalIP` only for a loopback storage). `maximumRedirects: 0` in every
  case (owner, 2026-11-30, after review 1). Figma
  and the open `localhost` entries removed. No page uses it today: "a storage photo
  displays" can only be proven by calling `/_next/image`.

## Invariants

- A requested remote address outside the configured storage origin and path is refused by
  `/_next/image`. No redirect is followed, so no other address is reached through one.
- Local marketing pictures and the design thumbnail keep displaying.
- A production build never enables a local-address fetch for a public storage host.

## Implementation plan

1. Failing test `apps/web/__tests__/next-image-config.test.ts`, using Next's
   `hasRemoteMatch`.
2. Change `apps/web/next.config.ts`.
3. Name the variable in `apps/web/README.md`; the `docker/Dockerfile.next` build argument
   comes with TTW-281.
4. Production build and `next dev` on free ports: `/_next/image` refusals, browser check of
   the marketing pages and the fundraiser detail.
5. Web typecheck, lint, tests and build; independent security and implementation review.

Deviations:

- `localPatterns` is left at the Next default (every file of the app, no query string): the
  owner's rule keeps project pictures.
- As in TTW-281: `[::1]` and values holding glob characters are ignored with a warning.
- Unlike TTW-281, no redirect is followed even with a public storage (asked by the owner
  after review 1). The test that expected the Next default of `3` for a public or unset
  storage now expects `0`.
- The precedence is now `NEXT_PUBLIC_S3_PUBLIC_URL || S3_PUBLIC_URL` (was `??`), so an empty
  first variable falls back.
- The server check ran the standalone production build, copied to the session's scratch
  folder, against throwaway storage and API stubs. `next dev` was not exercised.

## Test and observability plan

- Unit/component: refused hosts, ports, paths and local addresses; local pictures allowed.
- Integration/e2e: `/_next/image` answers 400 for refused addresses on a real server; pages
  checked in the browser.
- Failure, retry, and concurrency: option B, an invalid variable must not break the build.
- Logs, metrics, traces, and alerts: option B, one build warning for an ignored value.

## References

- `apps/web/next.config.ts` — the allow-list.
- `apps/web/components/public-fundraiser-detail.tsx:278` — `unoptimized` thumbnail.
- `.github/workflows/release-candidate.yml:81` — image build arguments.
- TTW-281 (`claude/ttw-281-app-storage-photos`, not committed on 2026-11-30) — same rule in
  `apps/app`.

## Acceptance criteria

- [x] `localhost`, `127.0.0.1`, Figma and any other unneeded host, port or path are refused.
- [x] Marketing pictures and the fundraiser thumbnail display.
- [x] A photo under the configured storage address is served by `/_next/image` and displays.
      (No page of the site shows one yet.)
- [x] Web typecheck, lint and tests pass with evidence recorded below.

## Out of scope

- `apps/app` (TTW-281) and `apps/admin`.
- `docker/Dockerfile.next` has no storage build argument on this branch; TTW-281 adds it.
  Until it is merged, the web image cannot receive the address.
- `docs/11-development-setup.md` and `infra/runtime/secrets/README.md`: TTW-281 edits them
  for `apps/app`; the web variable is named in `apps/web/README.md` only.
- `.github/workflows/release-candidate.yml`: passes only `APP_NAME` and `APP_PORT`.
  `NEXT_PUBLIC_API_URL` should be passed (web calls the API with a value fixed at build
  time); `NEXT_PUBLIC_S3_PUBLIC_URL` is needed by `apps/app`, and by web under option B.
  Real values are the owner's.

## Design review

2026-11-30, implementing session (self-review; the independent review comes after coding).

- Blast radius: image configuration of `apps/web` only.
- Security: the image optimizer is a public, server-side fetch; the narrowest list is the
  safest.
- Duplication: option B copies the TTW-281 rule; option A copies nothing.
- Risk: option A, a future `next/image` with a remote address fails until its host is added.
- Verdict: ready. Option B and the plan approved by the user on 2026-11-30.

## Implementation reviews

### 1 — 2026-11-30, independent reviewer (separate agent, read-only), security and implementation

Verdict: **PASS**, no blocking finding; 72/72 tests rerun. Checked against the installed
Next 16.4.6: path case, trailing dot, fake userinfo, `[::1]` and query strings are refused;
the local-address flag is never on for a public host; no abuse of the local-file branch found
(no rewrites or middleware); no `next/image` of `apps/web` needs another remote host.

1. Medium-low: with a public storage, a redirect to another public host is followed. The
   README and the first invariant said more than the code — **wording fixed**. The
   owner then chose `maximumRedirects: 0` in every case (test changed first: 2 failed,
   70 passed; then 72 passed). `apps/app` (TTW-281) still follows redirects with a public
   storage.
2. Low: `S3_PUBLIC_URL` does not pass Turbo's strict environment mode, so a root
   `pnpm build` with only that variable refuses storage photos, without a warning.
   **Accepted** (refuses rather than allows); the documented name passes.
3. Low: an encoded slash (`..%2f`, `..%5c`, `%2e%2e%2f`) passes the folder limit.
   **Accepted limit**: the optimizer sends no storage credentials. Spaces not verified.
4. Low: userinfo, `#…` or a final `?` on an allowed address pass, each with its own cache
   entry. Next behaviour, **accepted**.
5. Low: the local-picture tests only guard against a future restrictive `localPatterns`
   (the raw config has none), and `/_next/image` itself is checked by hand. **Noted**.

Minor, not changed: a `NEXT_PUBLIC_S3_PUBLIC_URL` made of spaces does not fall back, and the
warning prints the whole value.

The reviewer did not run a server, a browser, a build, the full suite, typecheck or lint.

### 2 — 2026-11-30, same reviewer, final tree

Verdict: **PASS**, no blocking finding. `maximumRedirects: 0` is kept by Next's config
loading, applies to remote pictures only, and nothing in `apps/web` needs a redirect; 72/72
tests, prettier and `git diff --check` rerun. Two wording findings on this ticket (the
heading of the earlier quality gates, "same rule" as TTW-281) — fixed. It did not rerun the
full suite, typecheck, lint, build or the server check.

## Verification evidence

All on 2026-11-30, Node 24.22.1, Next 16.4.6.

Before the fix: the reproduction under "Background";
`jest __tests__/next-image-config.test.ts`: 28 failed, 44 passed.

Quality gates before blocking every redirect (`apps/web`; the final code is covered below):

- `pnpm exec jest --ci`: 14 suites, 156 tests passed (72 in `next-image-config.test.ts`).
- `tsc --noEmit` and `eslint .`: exit 0.
- `pnpm --filter web build`: passed with a public and with a local storage address.
- `prettier --check` on the changed files and `git diff --check`: clean.

Standalone production server, storage `http://localhost:9122/tamiym-assets` (stub):

- Baked: one remote pattern (port `9122`, `/tamiym-assets/**`),
  `dangerouslyAllowLocalIP: true`, `maximumRedirects: 0`.
- `/_next/image` 200 for the storage photo and a marketing picture; 400 for another port,
  host name, folder, a query string, the API stub, `localhost:3001`, Figma, placehold.co and
  a public host; 508 for a redirecting storage photo. The stub log shows no request for any
  refused address.
- Browser: the storage photo displays through `/_next/image` (640 px wide), the refused one
  does not load; `/`, `/about`, `/fundraiser` and `/solutions/bulk` have no broken picture;
  on `/fundraiser/demo` (stub API) the design thumbnail and the shared pictures display.

Build with `https://media.example.com/tamiym-assets`:

- Baked: that pattern only, `dangerouslyAllowLocalIP: false`, `maximumRedirects: 3`.
- 400 for `localhost`, `127.0.0.1`, another folder, port, host, a query string and Figma;
  200 for a marketing picture. The allowed address passes the list and answers 500 because
  the example host does not resolve.

After blocking every redirect (2026-11-30):

- `jest __tests__/next-image-config.test.ts`: 2 failed before the change, 72 passed after.
- `tsc --noEmit` and `eslint .`: exit 0.
- `pnpm --filter web build` with the public storage address: passed, baked
  `maximumRedirects: 0` (this replaces the `3` listed above).
- Full web suite on the final code: 14 suites, 156 tests passed.
- The server check was not rerun. It had shown `508` for a redirecting photo with the value
  `0`; a redirect from a public storage was not exercised on a server.

Not verified: `docker build`, a real Spaces or MinIO storage (a stub served the files),
`next dev`.

## Completion summary

The public site now accepts, with `next/image`, its own files and the pictures under the
configured public storage address only, and follows no redirect. No migration.

Operations: set `NEXT_PUBLIC_S3_PUBLIC_URL` in `apps/web/.env.local` for local MinIO, and at
build time for the production image (needs the TTW-281 Dockerfile argument).

Left: commit, merge into local `main`, CI run, the row in the local
`ROADMAP.md`, and the release workflow variables (owner). No PR.
