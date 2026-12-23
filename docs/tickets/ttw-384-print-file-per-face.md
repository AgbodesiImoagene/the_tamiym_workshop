# TTW-384 — Give each design face a print file (design only, cropped to the print area)

**Epic:** Orders and print operations
**Status:** Complete
**Risk:** High
**Blocked by:** None
**Blocks:** None

## Background

A design stores one picture: `Design.thumbnailUrl`, the "garment + design" view of the active face, taken on save (`apps/app/components/workshop/WorkshopEditor.tsx`, `captureThumbnail`). On the admin order page, the print shop only sees a layout drawn from the frozen layers (`apps/admin/components/order-print-files.tsx`) and the original uploaded images. There is no ready-to-print file for text or for the cropped design. Desi (client) recommends two files per product: the full preview, and a file with only the design, cropped to the print area.

## Proposal

- The customer app renders, for every face that holds artwork, a transparent PNG with only the design layers (template layers hidden), cropped to the print area, and uploads it. The rendering reuses the hidden drawings of the product page (`useDesignFacePictures`), so the files always show the saved design.
- The API stores it in the private bucket under `print-files/<sha256>.png` (content-addressed, so an object never changes) and records one `DesignPrintFile` row per design and face, verified from its bytes.
- When an order is placed, the hash of each face's file is written into the frozen `designSnapshot`, so a later edit of the design (which writes a new object under a new hash) never changes what the print shop prints. No copy and no network call inside the order transaction.
- The admin order page shows each face's print file with "Download print file" and "Print" (direct print from the site through a hidden iframe).

Decisions from the product owner: all faces; admin order page only; frozen at order time; downloadable and printable from the site.

## Invariants

- The thumbnail and its moderation behaviour are unchanged.
- A print file never becomes public and never lifts a REJECTED/pending moderation status.
- The frozen order copy is written once and never updated.
- A failed print file upload never blocks saving a design or placing an order; the admin sees "missing".

## Deviations from the first plan

- Content-addressed storage replaces "copy to a frozen key at order time": freezing is the hash in the snapshot, with no storage call in the transaction.
- The upload is made by the product page (all faces, from the saved design), not by the workshop editor's save: the editor draws only the active face.
- No separate AI moderation of the print file: it holds only the design's own texts (screened on save) and uploads (screened as media). The upload never changes the design's moderation status.
- Known follow-ups (not done): deleting print-file objects of erased accounts (TTW-120 must keep the ones an order references) and garbage-collecting objects no row points to.

## Changes after the independent review (2026-12-23)

The review (high effort, on commit `5bae71b`) found four defects that are fixed in `df1e3c2`:

1. **A print file could show an older design than the frozen layers.** The row now stores a `fingerprint` (SHA-256 of the face's layers as the order copy keeps them, plus the print area). `buildDesignSnapshot` freezes a file only when its fingerprint matches the face being ordered; otherwise the face has no file and the admin sees "missing". The upload also carries `designUpdatedAt` (the save the picture was drawn from) and the API answers 409 when a newer save exists.
2. **The 8 MB limit rejected the 3000 px PNGs the app exports.** The API limit is now 25 MB (`PRINT_FILE_MAX_BYTES`); the app tries 4000 (about 300 dpi up to 34 cm), then 3000, 2000 and 1200 px and sends nothing rather than a file that would be refused.
3. **Any PNG could become the print file, unscreened.** The upload is now moderated from its bytes like a thumbnail (a flat 1024 px WebP stands in, no link leaves the system). It can only tighten the design's moderation status, never lift it, and a REJECTED picture is not stored. The shared code was moved to `recordPictureModeration` and is also used by `uploadThumbnail`.
4. **Orders could be placed before the files were sent.** On the product page, "Add to cart" and "Proceed To Checkout" stay disabled (with "Preparing your print files…") while the sides are drawn and their files sent, for at most 20 s, and never when a send fails.

Limit that remains: files are produced only by the product page of a design. An order for a design whose current save was never drawn there (another route to the cart, a campaign product, a shared design) is frozen without a print file, and the admin sees "No print file was recorded for this side." Making the other routes produce the file is a separate change.

## Implementation plan

1. Prisma model `DesignPrintFile` + generated migration.
2. API upload/read for designs (owner), tests first.
3. Freeze at order time + admin read route, tests first.
4. App: design-only export and upload.
5. Admin: Download and Print buttons.
6. OpenAPI, shared types, docs, gates.

## Test and observability plan

- Unit/component: API service specs, app export test, admin component test (Print calls the iframe `print`).
- Integration/e2e: order copies the file; editing the design afterwards leaves the order file unchanged; admin can read, customer cannot.
- Failure, retry, and concurrency: re-upload replaces; double order-copy is idempotent.
- Logs: no file bytes or storage keys beyond ids in logs.

## References

- `apps/api/src/designs/designs.service.ts` — `uploadThumbnail`, `openThumbnail`.
- `apps/api/src/orders/order-item-design-snapshot.ts` — `buildDesignSnapshot`, `toAdminPrintFiles`.
- `apps/admin/components/order-print-files.tsx` — current admin print view.

## Acceptance criteria

- [x] Each face with a design produces a transparent PNG of the design only, cropped to the print area. Seen in a real browser: stored file 3000 × 2571, 96.5 % transparent, no product layer, cut at the print area.
- [x] The admin order page offers Download and Print per face (component tests; not played in a browser, see below).
- [x] Editing the design after the order does not change the order's print file (e2e on Postgres, and a stale file is no longer frozen).
- [x] Required quality gates pass with evidence recorded below.
- [x] Contracts, migrations and documentation are updated.

## Out of scope

- Customer-side download of the print file.
- Server-side rendering of designs.

## Design review

Recorded afterwards (the ticket was implemented before this section was filled): blast radius is the design upload route, the order freeze (`snapshotDesigns`), one admin read route and two screens. Duplication check: moderation and storage reuse the thumbnail code. Interfaces: new `PUT /designs/:id/print-files/:viewKey` (owner), new `GET /admin/orders/items/:itemId/print-files/:viewKey` (`orders.view`), `printFile` / `printFilePath` on the admin order item. Edge cases: no print area, a face without artwork, a replaced file, a stale file, a double order of the same design. Verdict: acceptable with the changes listed above, which came from the implementation review.

## Implementation reviews

1. Review of `5bae71b` (`/code-review high`, 2026-12-23): 7 findings, 4 important (stale file, size limit, unscreened file, upload race), 3 nits (unbounded storage growth, missing design/implementation review record, no Playwright scenario).
   - Fixed in `df1e3c2`: the four important findings (see "Changes after the independent review").
   - Review record: this section and the one above.
   - Not fixed, ticketed here: no throttle or garbage collection of unused print-file objects (listed as a follow-up already); no Playwright scenario (see Verification evidence).
2. Security points checked in the fixes: the upload stays owner-only; the file is verified from its bytes and re-encoded; storage is the private bucket under the file's own hash; a hash read from a snapshot is checked as SHA-256 before it becomes a key; the admin route needs `orders.view` and answers the same 404 for every failure.

## Verification evidence

First run, 2026-12-23, branch `claude/ttw-384-print-file-per-face` (before the review):

- `pnpm --filter api typecheck`, `app typecheck`, `admin typecheck`, `@tamiym/types typecheck`: exit 0.
- `pnpm --filter admin test`: 272 passed (30 suites).
- `pnpm openapi:check`, `pnpm playwright:validate`: exit 0.
- New tests written first and seen failing: snapshot spec, `uploadPrintFile` specs, `OrdersService` freeze spec, canvas controls, product page, admin actions.

After the review fixes (`df1e3c2`):

- New tests written first and seen failing (8 app tests, 3 API tests at first run), then passing: fingerprint freeze (`order-item-design-snapshot.spec.ts`, `orders.service.spec.ts`), 409 on an older save, moderation of the print file, `PRINT_FILE_MAX_BYTES`, size fallback, waiting for the upload (`product-detail-design-faces.test.tsx`, `print-file-wait.test.tsx`, `WorkshopCanvasControls.test.tsx`).
- `pnpm --filter api test`: 258 suites, 4078 tests passed. `pnpm --filter api lint`: 0 errors (14 existing warnings). `pnpm --filter api typecheck`: exit 0.
- `pnpm --filter app test`: 90 suites, 972 tests passed. `pnpm --filter app lint`: 0 errors. `pnpm --filter app typecheck`: exit 0.
- `pnpm --filter admin typecheck`, `pnpm --filter @tamiym/types typecheck`: exit 0.
- `pnpm --filter api test:e2e -- test/order-print-files.e2e-spec.ts` (real Postgres, `tamiym_workshop_test` migrated with `20261223100744_design_print_file_fingerprint`): 17 passed, including "does not freeze a print file that was drawn from an older version of the face" and the 409 on an older save.
- Migration generated with `prisma migrate dev` (`20261223100744_design_print_file_fingerprint`, one nullable column).
- `pnpm openapi:generate` then `pnpm openapi:check`: passed.
- `pnpm playwright:validate`: passed.
- Real browser, dev servers (app on :3002, API on :3001, MinIO): a design with a text layer saved in the workshop, its product page opened; `PUT /v1/designs/<id>/print-files/front` answered 200; the row holds a 64-character fingerprint; the stored object is a 3000 × 2571 PNG, 96.5 % transparent, showing only the text and cut at the print area.
- `pnpm docs:validate`: fails on `docs/tickets/README.md:170` (unknown state "Done" for TTW-259), not touched by this ticket.
- `pnpm format:check`: files flagged earlier were not from this ticket.

Not verified:

- The admin "Download print file" and "Print" buttons in a browser, and the real print dialog (component tests only; the admin session was not available).
- A Playwright scenario for the new controls: the Playwright ports (3000-3003) are used by the developer's dev servers, so a run would have hit the dev database. To do before the next release, with the dev servers stopped: seed one `DesignPrintFile` row (with its fingerprint) in `seed:e2e`, then extend `tests/e2e/admin/order-print-files.comprehensive.spec.ts` and `docs/playwright/prd-test-manifest.json`.
- Real AI moderation of the picture (screening was off in the dev environment: the design stayed PENDING).

## Completion summary

Each face of a design gets a print file (design only, transparent, cropped to the print area) made by the product page, screened, stored privately by hash and frozen into the order only while it matches the face that is ordered. The admin order page offers Download and Print per face. Deviations: content-addressed storage instead of a copy at order time; a fingerprint and a design-version check added after the review; the product page holds the purchase buttons while files are sent. Remaining: the Playwright scenario and the browser check of the admin buttons (above), garbage collection of unused files, and producing the file from routes other than the product page.
