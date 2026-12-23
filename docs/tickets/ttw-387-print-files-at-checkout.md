# TTW-387 — Make the missing print files at checkout, whatever way the customer came

**Epic:** Orders and print operations
**Status:** Complete
**Risk:** High
**Blocked by:** None
**Blocks:** None

## Background

TTW-384 freezes the print file of each face into an order, but only the product page of a design makes and sends those files. A design added to the cart from another route, or an order placed seconds after the page drew, is frozen without a file and the print shop sees "No print file was recorded for this side." (limit recorded in TTW-384, "Changes after the independent review").

Only the owner can order a design (`design-order-eligibility.ts`, "design does not belong to you"), so every order passes through the cart and the checkout of `apps/app`.

## Proposal

- API: `GET /designs/:id/print-files` (owner) lists the faces that hold artwork and whether each stored file is `current`, meaning its fingerprint equals the fingerprint of the saved face and print area (same function as the freeze, `faceFingerprintOf`).
- App: `PrintFilesPreparer` runs for every distinct design of the cart on `/dashboard/checkout`. It reads the design and the status, draws only the faces that are not current (`useDesignFacePictures(design, only)`), and sends them (`useUploadPrintFiles`). "Place order and pay" stays disabled with "Preparing your print files…" while it works, for at most 20 s, and any error counts as done.
- A design that is already prepared costs two small requests and no drawing.

Rejected: drawing every face at every checkout (a heavy canvas and an up-to-25 MB upload each visit); blocking the order on a failed file (an order without a file is still a valid order).

## Invariants

- The upload route and its checks (owner, version, moderation, fingerprint) are unchanged.
- A failed or slow preparation never keeps a customer from paying for more than 20 s.
- Nothing is sent for a face that is already current.

## Implementation plan

1. Tests first: API `printFileStatus` (unit and e2e), app preparer and checkout.
2. API route and service; OpenAPI.
3. App: status client, `only` option, preparer, checkout wiring.
4. Gates, browser check, ticket.

## Test and observability plan

- Unit/component: `designs.service.spec.ts`, `print-files-preparer.test.tsx`, `checkout-page.test.tsx`.
- Integration/e2e: `test/order-print-files.e2e-spec.ts` (real Postgres).
- Failure: status unreadable, design unreadable, every file current.

## Acceptance criteria

- [x] An order placed from the checkout freezes a print file for every face with artwork, even for a design never opened on its product page.
- [x] A design whose files are current is not drawn or sent again.
- [x] The pay button waits for the files, never longer than 20 s.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Fundraiser (supporter) checkout on `apps/web`: fundraising is postponed, and supporters do not own the designs.
- Cleaning up unused print-file objects → TTW-388.

## Design review

Self-review (high risk, small surface): the new route is read-only and owner-only; the preparer reuses the audited upload route and the fingerprint function, so the freeze rule is the same one the server applies. Concurrency: two tabs preparing the same design send the same bytes, which the API stores once (same hash).

## Verification evidence

- API unit: `pnpm --filter api test` 258 suites / 4082 tests pass (4 new `printFileStatus` tests, proven failing first).
- API e2e (real Postgres): `test/order-print-files.e2e-spec.ts` 18 passed, including "tells the owner which faces still need a print file, and nobody else" (200 for the owner, 403 for another customer, 401 without a session).
- App: `pnpm --filter app test` 91 suites / 981 tests pass (5 new preparer tests, 4 new checkout tests); typecheck clean; lint 0 errors.
- `pnpm --filter api typecheck`, `lint` (0 errors), `pnpm openapi:generate` + `openapi:check`, `playwright:validate`: pass.
- Real browser (dev servers, local `main`): a design created through the API and never opened on its product page was put in the cart; opening `/dashboard/checkout` made `GET /designs/:id`, `GET /designs/:id/print-files`, then `PUT /designs/:id/print-files/front` (2 s). The DB row has a 64-character fingerprint and a 4000 x 3428 px file (141 KB). Reloading the page made only the two reads and no upload. The throwaway design was deleted afterwards.

**Not verified:** no Playwright scenario (ports 3000-3003 belong to the dev servers, and a run would hit the dev database); the pay button's disabled state while preparing is covered by a component test with a mocked preparer, not by a timed browser run; real AI moderation (screening is off in dev).

Orders placed from the checkout now freeze a print file for each face with artwork, whichever route the design took to the cart. A design that is already prepared costs two small reads and no drawing. Cleaning up unused objects is TTW-388.
