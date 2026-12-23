# TTW-388 — Clean up unused print files and limit print-file uploads

**Epic:** Orders and print operations
**Status:** Complete
**Risk:** High
**Blocked by:** None
**Blocks:** None

## Background

TTW-384 stores each print file once per picture (`print-files/<sha256>.png`, private bucket). A face that is redrawn gets a new object and the old one stays; a deleted design leaves its objects. Nothing removed them, and the upload route had no rate limit (limits recorded in TTW-384, "Changes after the independent review").

## Proposal

- `PrintFileCleanupService` (daily, Africa/Lagos 02:45, scheduler role only, like TTW-235). It lists `print-files/` in the private bucket and deletes an object only when all of these hold: the key is exactly `print-files/<64 hex>.png`; it was last written more than 7 days ago; no `DesignPrintFile` row has its hash; no `OrderItem.designSnapshot` contains its hash. One run handles at most 500 objects, in random order, 100 per database lookup.
- `S3Service.listPrivateObjects(prefix)` (paged, private bucket only, fails closed without it).
- The upload route is rate limited to 60 requests per minute (`@Throttle`), answering 429.

Rejected: deleting the old object at the moment a face is replaced (an order being placed at that instant could still freeze it, and two designs may share one picture); a database column of "last used" (the grace period and the two lookups give the same safety without a migration).

## Invariants

- An object used by a design face or frozen into an order is never deleted.
- A recent object is never deleted (an upload stores the object, then links it).
- Nothing outside `print-files/` and no key of another shape is ever deleted.
- The run changes no database row, opens no transaction around a storage call, and is safe to repeat.

## Known residual risk

An object older than 7 days whose face is replaced in the very instant an order that read the previous row is committed could be deleted before the order is read. It needs a replacement and an order inside a few milliseconds on a picture untouched for a week; the order would then show the face as missing, like any order without a file.

## Test and observability plan

- Unit: `print-file-cleanup.service.spec.ts` (9), `s3.service.spec.ts` (2 new).
- Integration (real Postgres): `test/order-print-files.e2e-spec.ts` "clean-up keeps what a face or an order uses and deletes only the rest".
- The run logs counts only (no key).

## Acceptance criteria

- [x] Unused old print files are deleted.
- [x] Files used by a design face or an order are kept.
- [x] Recent files and unexpected keys are kept.
- [x] Print-file uploads are rate limited.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Public-bucket thumbnails; media assets (TTW-235 handles them).

## Verification evidence

- `pnpm --filter api test`: 259 suites / 4093 tests pass.
- e2e (real Postgres) `test/order-print-files.e2e-spec.ts`: 19 passed, run three times.
- `pnpm --filter api typecheck`, `lint` (0 errors), `pnpm openapi:generate` + `openapi:check`, `playwright:validate`: pass.

- Real MinIO (dev, 2026-12-23): two test objects were written to `tamiym-private`, one linked to a `DesignPrintFile` row; a run with the clock moved 30 days ahead deleted the unused one and kept the linked one (listing, paging-free, delete and the database lookups all real). The same run also deleted 3 other old orphans of the dev bucket, left by earlier tests.

**Not verified:** the rate limit itself (the guard is overridden in unit tests and Redis-backed in the app); the 429 under load.

## Completion summary

Unused print files are removed daily after a 7-day grace period, and uploads are capped at 60 per minute.
