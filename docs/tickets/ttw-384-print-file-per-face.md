# TTW-384 — Give each design face a print file (design only, cropped to the print area)

**Epic:** Orders and print operations
**Status:** In progress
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

- [ ] Each face with a design produces a transparent PNG of the design only, cropped to the print area.
- [ ] The admin order page offers Download and Print per face.
- [ ] Editing the design after the order does not change the order's print file.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] Contracts, migrations and documentation are updated.

## Out of scope

- Customer-side download of the print file.
- Server-side rendering of designs.

## Design review

To record before implementation.

## Implementation reviews

To record.

## Verification evidence

Run on 2026-12-23, branch `claude/ttw-384-print-file-per-face`:

- `pnpm --filter api typecheck`, `app typecheck`, `admin typecheck`, `@tamiym/types typecheck`: exit 0.
- `pnpm --filter api test`: 4067 passed, 2 failed (admin route permission list lacked the new route); fixed in `admin-route-permissions.ts`, `pnpm --filter api test -- src/admin`: 281 passed.
- `pnpm --filter app test`: pass. `pnpm --filter admin test`: 272 passed (30 suites).
- `pnpm --filter api test:e2e -- test/order-print-files.e2e-spec.ts` (real Postgres): 16 passed, including the 4 new TTW-384 tests.
- `pnpm openapi:check`, `pnpm playwright:validate`: exit 0.
- `pnpm docs:validate`: fails on `docs/tickets/README.md:170` (unknown state "Done" for TTW-259), not touched by this ticket.
- `pnpm format:check`: 4 files flagged, none from this ticket (TTW-383 admin files, ROADMAP.md).
- New tests written first and seen failing: snapshot spec, `uploadPrintFile` specs, `OrdersService` freeze spec, canvas controls, product page, admin actions.

Not verified: the real Fabric canvas export (crop and transparency) in a browser; the real storage write/read of the PNG (e2e storage may be offline); the real print dialog; no Playwright scenario added yet.

## Completion summary

To record.
