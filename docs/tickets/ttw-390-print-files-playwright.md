# TTW-390 — Browser journey for the print files, and no file asked for a face without a print area

**Epic:** Orders and print operations
**Status:** Complete
**Risk:** Standard
**Blocked by:** None
**Blocks:** None

## Background

TTW-384 and TTW-387 recorded as "not verified" that no Playwright scenario played the print files end to end (customer checkout, frozen file, admin Download and Print buttons).

## Proposal

- New journey `tests/e2e/app/design-print-files.spec.ts` (manifest id `APP-WORKSHOP-PRINT-FILES`): a design created through the API, never opened as an order page (the product page's own upload is cancelled), is put in the cart; the checkout asks `GET /designs/:id/print-files`, makes and sends the front file (`PUT`, 200), and the pay button unlocks; the order is placed (Paystack simulated, like `design-order.spec.ts`); on the admin order page "Download print file (Front)" saves a real PNG read from MinIO and "Print (Front)" loads the picture in the hidden print frame.
- Bug found by the journey, fixed first with a failing unit test: `GET /designs/:id/print-files` listed faces that hold artwork but have no print area, where the app can never draw a file (`toPrintFileDataURL` returns null). The checkout would ask again at every visit. Such faces are no longer listed.

## Acceptance criteria

- [x] The journey passes on the test database with the real API and object store.
- [x] A face without a print area is not listed as missing a print file.
- [x] Required quality gates pass with evidence recorded below.

## Verification evidence

- Unit (written first, failed first): `designs.service.spec.ts` "leaves out a face with artwork but no print area"; `pnpm --filter api test -- src/designs` 280 passed.
- e2e (real Postgres) `test/order-print-files.e2e-spec.ts`: 19 passed (the TTW-387 status test now expects the back, which has no print area, to be absent).
- Playwright (production builds from this worktree, dev servers stopped, test database, MinIO): `design-print-files.spec.ts` passed, then again with `design-order.spec.ts` and `design-product-faces.spec.ts`: 15 passed (setup included). `pnpm playwright:validate` passed.
- First runs failed for test-data reasons only: the seed's tee front has no print area, and `i-text` is not the workshop's text type (`IText`); the journey uses the hoodie and `IText`.

**Not verified:** the journey runs in Chromium only (`chromium-app`), not the viewport matrix or other engines; the system print dialog itself (only that the print frame loads the picture); real AI moderation.

## Completion summary

The print files have a browser journey, and the checkout no longer asks for a file it cannot make.
