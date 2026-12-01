# TTW-298 — Fix the admin product image upload and show what happens to an imported image

**Epic:** 2 — Catalogue administration\
**Status:** Complete\
**Risk:** High\
**Blocked by:** None\
**Blocks:** None

## Background

Reported by the product owner on 2026-12-01, on `/admin/catalog/products/<id>`, card "Catalog media":

1. **Upload file.** Choosing a file shows the alert "Missing or invalid CSRF token".
   `uploadAdminProductImage` (`apps/admin/lib/products.ts:522`) sends the multipart request with a
   bare `fetch` and no `x-csrf-token` header. Every other admin call goes through `apiClient`, which
   adds it (`apps/admin/lib/api.ts:117`). The API's `CsrfGuard` is global, so it refuses the request.
   `csrfHeaders()` (`apps/admin/lib/api.ts:86`) exists and has no caller. The control is also the
   browser's native file input, with no styling.
2. **Import image URL.** The request goes through `apiClient`, so the CSRF header is sent. The API
   creates the media asset as `PENDING`, queues its processing and creates the image row at once
   (`products.service.ts:1120`, `media.service.ts:200`); the existing journey of TTW-165 relies on
   that. The page then clears the field and shows no message, and the row keeps a "…" placeholder
   until a worker has downloaded, scanned and resized the file. The admin cannot tell "queued" from
   "failed": the product detail API returns only a resolved `url`, not the asset status
   (`products.service.ts:93`). The product owner reports that the import "does not work".
   **Cause found (2026-12-01, real URL, API + worker on Node 24):** the asset ends `FAILED` with
   `errorMessage` "Failed to fetch source URL: Invalid IP address: undefined". The SSRF-safe fetcher
   pins the address it checked through an undici `connect.lookup`
   (`apps/api/src/media/safe-remote-fetch.ts`, was line 275) that always answered
   `callback(null, address, family)`. Node 20+ connects with `all: true` (autoSelectFamily) and then
   expects a list, so every import failed. The unit tests mock `undici` whole, so none saw it.

## Proposal

- Send the CSRF header with the upload, through the existing `csrfHeaders()`; no other change to the
  request. No API change.
- Replace the native file input with a `Button` of `@tamiym/ui` that opens a hidden file input, with
  a light hover effect built from theme tokens only, a disabled "Uploading…" state while the
  request runs, and the error shown on the page instead of an `alert()`.
- After "Queue import", say that the import is queued and that the image appears once it has been
  processed; show "No picture yet" (not "Processing…", which would also be shown for a failed
  import) in the row of an image that has no picture yet instead of "…".
- Fix the fetcher: the pinned lookup answers a list when Node asks for `all`, the single address
  otherwise. Same pinned address in both cases, so no new lookup and no SSRF change.
- Two small findings of the security review, fixed at the product owner's request (2026-12-01):
  the `Host` header of a remote import now keeps a non-default port (and the brackets of an IPv6
  literal), and the admin upload route sets Multer's `fileSize` limit (`MEDIA_MAX_BYTES`), so a file
  over the limit is refused with 413 while it is received instead of after it sat in memory.
- Rejected: exposing the media asset status through the product detail API in this ticket (a
  contract change that also touches the shared types).

## Invariants

- The upload still refuses a type other than JPEG, PNG or WebP and a file over the limit, on the
  server (`MEDIA_SUPPORTED_MIME_TYPES`, `MEDIA_MAX_BYTES`); the client check, if any, is a courtesy.
- The CSRF token is read from the existing store (`getCsrfToken`); nothing new is stored or logged.
- The request is sent with `credentials: 'include'` to the same API origin as today.
- The import by URL keeps going through the SSRF-safe fetcher on the server.
- No hard-coded colour or spacing: theme tokens only.

## Implementation plan

1. Branch `claude/ttw-298-fix-admin-product-image-upload` from `main`, in its own worktree.
2. Test first: a Playwright journey `tests/e2e/admin/product-image-upload.comprehensive.spec.ts`
   that creates a product, uploads a PNG and expects the image row; it must fail on the CSRF error.
3. `uploadAdminProductImage`: the CSRF header.
4. The "Upload file" button, its hover effect and states; the messages around the URL import.
5. Reproduce the URL import and record the cause; fix it or ticket it.
6. Gates, security review, independent review.

## Test and observability plan

- Unit/component: the admin app has no unit test setup; this ticket does not add one.
- Integration/e2e: the journey above, on a throwaway database; the existing
  `product-image-variant.comprehensive.spec.ts` must still pass.
- Failure, retry, and concurrency: a file of a refused type (the server error is shown on the page);
  a second upload while one runs (the button is disabled).
- Logs, metrics, traces, and alerts: nothing new; the token is never logged.

## References

- `apps/admin/lib/products.ts:522` — the upload request.
- `apps/admin/lib/api.ts:86`, `:117` — `csrfHeaders`, the header on `apiClient` calls.
- `apps/admin/components/admin-product-merchandising.tsx:732`, `:768` — import field, upload input.
- `apps/api/src/products/products.service.ts:1120`, `:1150` — URL import and upload.
- `apps/api/src/media/media.service.ts:200` — asset created `PENDING`, processing queued.
- `apps/api/src/media/safe-remote-fetch.ts` — the pinned lookup.
- `docs/14-auth-and-session-architecture.md` — double-submit CSRF.

## Acceptance criteria

- [x] Choosing a JPEG, PNG or WebP file adds an image row to the product, with no CSRF error.
- [x] "Upload file" is a button with a light hover effect, a disabled "Uploading…" state, and its
      errors shown on the page.
- [x] After "Queue import", the page says the import is queued; a row with no picture yet says
      "No picture yet".
- [x] The cause of the reported URL-import failure is recorded, and fixed or ticketed.
- [x] Required quality gates and a security review pass, with evidence recorded below.

## Out of scope

- Showing the real processing status or the failure reason of an imported image (needs the product
  detail API to expose it).
- Drag and drop, several files at once, a preview before the upload.
- The customer app and the web site.

## Design review

Standard-to-High risk. Self-review by the author, 2026-12-01; the security and independent reviews
are recorded below.

- Blast radius: the upload request (one header), the "Catalog media" card, and the pinned lookup of
  the remote fetcher, which every URL import and every remote import of the API goes through.
- Interfaces: no endpoint, DTO, schema or OpenAPI change.
- Decisions: reuse `csrfHeaders()`; no `Content-Type` on the multipart request; "No picture yet"
  rather than "Processing…"; the file input stays in the DOM, hidden, with the label "Product image
  file", opened by the button.
- Risks: the fetcher is SSRF-sensitive; the change must keep the single checked address.
- Verdict: go.

## Implementation reviews

Security review, 2026-12-01, fresh read-only subagent (SSRF, CSRF, upload, conformity). It read the
code and the diff and ran nothing; the numbers in this ticket are the author's.

- Blocking: none.
- Important 1 — the ticket ticked its criteria while its evidence sections were empty, and named
  "Processing…" where the code says "No picture yet". Fixed: this section, the evidence below, and
  the wording.
- Minor 2 — the lookup tests did not cover `options` undefined or an IPv6 address. Added (both pass
  at once, they pin behaviour already in the code). Several resolved addresses: only the first is
  pinned and every address was checked public before, unchanged from the old code.
- Minor 3 — the `Host` header dropped the port for a URL with a port (`safe-remote-fetch.ts`).
  Fixed: `parsed.host` is sent. Test first, failed ("Expected `example.com:8443`, received
  `example.com`"); a default port still gives the bare name.
- Minor 4 — `FileInterceptor('file')` in `apps/api/src/admin/admin-products.controller.ts` set no
  `limits`, so Multer buffered the whole file before the 10 MB validator refused it. Fixed:
  `limits: { fileSize: MEDIA_MAX_BYTES }`. Test first, failed (expected 413, received 400):
  `apps/api/src/admin/admin-products-upload.controller.spec.ts`. The other upload routes (designs,
  design assets, avatar) already set a limit.
- Minor 5 — the second e2e test types a real external URL (`https://example.com/…`); with a worker
  running it is downloaded. The test only checks the notice and the placeholder, so it holds.
- Verdicts: SSRF PASS, CSRF PASS, upload PASS, conformity PASS after fix 1. Overall PASS.

## Verification evidence

Branch `claude/ttw-298-fix-admin-product-image-upload`, 2026-12-01. E2E on a throwaway database
`tamiym_workshop_test_ttw298` (dropped afterwards; `REDIS_DB=13`; `migrate deploy`, then
`seed:e2e`; branch built with `pnpm build`), the developer's dev servers stopped for the runs.

- Test first, upload: `pnpm exec playwright test tests/e2e/admin/product-image-upload.comprehensive.spec.ts
--project=setup --project=chromium-admin` failed before the change: `expect(response.ok())`
  received `false` (the upload answered 403), and the page guard reported
  "the server responded with a status of 403 (Forbidden)".
- After the CSRF header and the button: the same command, 2 tests, passes. With
  `product-image-variant`, `product-option-color` and `product-views`: 14 passed.
- URL import, reproduced with a real URL (`https://www.w3.org/Icons/w3c_home.png`, API and worker
  running): before the fetcher fix the media asset ended `status = FAILED`, `errorMessage` =
  "Failed to fetch source URL: Invalid IP address: undefined"; after, a new import ended
  `status = READY`, `scanStatus = CLEAN` (read in the database). Not a committed test: the fetcher
  refuses `localhost`, so an e2e needs a public URL.
- Test first, fetcher: `pnpm --filter api test -- src/media/safe-remote-fetch.spec.ts -t "pinned
lookup"` failed ("Expected `null, [{address, family}]`, received `null, "93.184.216.34", 4`").
  After the fix, `pnpm --filter api test -- src/media`: 10 suites, 86 tests pass.
- `pnpm --filter api typecheck`, `pnpm --filter admin typecheck`: no error. `pnpm --filter api lint`
  and `pnpm --filter admin lint`: 0 errors (warnings, not compared with `main`). `prettier --check`
  clean on the changed files (`apps/admin/app/globals.css` fails it, unchanged by this ticket).
  `pnpm docs:validate`: passes.
- Review follow-ups (Host header, upload limit): `pnpm --filter api test -- src/media src/admin`:
  29 suites, 186 tests pass; `pnpm --filter api typecheck` no error; `pnpm --filter api lint` 0
  errors. The upload-limit test runs the real controller through Nest and Multer with the guards
  replaced and the service mocked: a file with a valid type check (Nest's `FileTypeValidator` reads
  the bytes through an ES module that Jest cannot load) is not exercised there, only the limit.
  After these two API changes the API was rebuilt and `product-image-upload` (2 tests) and
  `product-image-variant` were re-run on a new throwaway database: 13 passed (10 setup, 3 tests); the
  uploaded file ended `READY` in `media_assets`.
- The hover effect was checked on a screenshot of the card (border and light shadow on the button).
- Not run: the full Playwright suite, `pnpm verify`, and the admin e2e in a viewport other than the
  default.

## Completion summary

Shipped 2026-12-01 on `claude/ttw-298-fix-admin-product-image-upload`, merged locally into `main`
(not pushed; no pull request).

- Upload: the request carries the CSRF header; "Upload file" is a button with a light hover effect,
  an "Uploading…" state and its errors on the page. After "Queue import" the page says so, and an
  image without a picture says "No picture yet".
- URL import: the remote fetcher answers the address list Node 20+ asks for, so imports work again;
  its `Host` header keeps a non-default port.
- The admin upload route sets Multer's file size limit (413 instead of buffering).
- Deviations: none from the plan. No API contract change.
- Follow-ups, none ticketed: the admin cannot see the failure reason of an import (the product detail
  API does not expose the media asset status); `apps/admin/app/globals.css` fails `prettier --check`
  (already so).
