# TTW-283 — Show the whole product in the Design Workshop

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** None

## Background

Reported by the product owner on 2026-11-30: on `/dashboard/design/new/<product>` only the surface
that accepts artwork is visible, not the whole product.

- `apps/app/components/workshop/WorkshopCanvas.tsx` (`buildClipPath`) sets `canvas.clipPath` to the
  print area, so the product picture and the customer's layers are both clipped to it. This was
  decided on 2026-11-21 (TTW-105, "only the print area must be visible"). The product owner replaced
  that decision on 2026-11-30: the whole product must be visible.
- Found on the way: **a design cannot be saved on a product that has a print area.** Fabric writes
  the canvas clip path into `canvas.toObject()`, the editor saves it in `fabricJson`, and
  `apps/api/src/designs/design-content.validator.ts` (`FABRIC_JSON_FIELDS`) refuses `clipPath`.
  Observed on the development product "Classic Cotton Tee": the intercepted `POST /v1/designs` body
  (request blocked in the browser, nothing sent) held `version`, `objects` and `clipPath` for the
  front view. The browser journeys miss it because their products have no print area.

## Proposal

- No clip on the canvas. Each customer layer gets its own clip path (a rectangle on the print area,
  `absolutePositioned`, `excludeFromExport`), when it is added, loaded or restored by undo/redo.
- In the editor, a dashed outline shows the print area. It is an HTML overlay that ignores the
  pointer, so it is in neither the saved design nor the thumbnail. Read-only canvases have none.
- Rejected: stripping `clipPath` from the saved JSON while keeping the canvas clip (it fixes saving
  only); accepting `clipPath` on the server (it widens the TTW-100 allowlist for no reason).

## Invariants

- Customer artwork stays visible only inside the print area.
- The saved design holds no `clipPath`; the server allowlist does not change.
- Layer positions, sizes and the order's print files do not change.
- Template layers are never clipped, saved, deleted or reordered.

## Implementation plan

1. Branch `claude/ttw-283-show-whole-product` from `main`, in its own worktree.
2. Tests first, failing for the right reason (see the test plan).
3. `WorkshopCanvas.tsx`: per-layer clip path and the print-area outline.
4. Give the e2e Campus Hoodie a print area and extend its browser journey.
5. Gates, independent review, evidence below.

## Test and observability plan

- Unit/component: no canvas clip; each added, loaded and restored layer is clipped to the print
  area; the product picture is not clipped; the outline appears only on an editable canvas with a
  print area; real Fabric leaves an excluded clip path out of `toObject`.
- Integration/e2e: on a product with a print area the picture fills the canvas and a design with a
  text saves.
- Logs, metrics, traces, and alerts: nothing new.

## References

- `apps/app/components/workshop/WorkshopCanvas.tsx` — the clip.
- `apps/api/src/designs/design-content.validator.ts` — the allowlist that refused the save.
- `docs/tickets/ttw-105-align-workshop-layout-with-figma.md` — the decision this ticket replaces.

## Acceptance criteria

- [x] The whole product picture is visible in the Design Workshop and on the shared design page.
- [x] Artwork shows only inside the print area, and the editor outlines that area.
- [x] A design saves and reopens on a product that has a print area.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- The canvas is a fixed 600 px: it is cut on the right of a narrow window.
- A product picture that is not square is stretched on the square canvas.

## Design review

Recorded 2026-11-30, before implementation. The plan was approved by the product owner.

- Blast radius: `WorkshopCanvas.tsx`, used by the editor and by the shared design page; the e2e
  seed. No API, schema or contract change.
- Duplication check: one canvas component serves both pages; nothing else clips the artwork.
- Edge cases: a view with no print area (no clip, no outline); layers saved earlier (their clip is
  not stored, it is applied on load); an undo or redo (new objects, clipped again).
- Risks: the thumbnail now shows the whole product; a product colour tint now shows on the whole
  picture, background included; the existing test "anchors the print-area clip at its top-left
  corner" needs a layer in its setup (same assertion), accepted with the plan.
- Verdict: proceed.

## Implementation reviews

2026-11-30, `/code-review medium`, run inside the implementation session: **not an independent
review**, which is still to do.

- Fixed: the print-area rectangle was computed twice (outline and clip). It is now one memoised
  box.
- Not changed, all present before this ticket:
  1. Switching to another product side crashes the editor (`Failed to execute 'removeChild' on
'Node'`): the canvas is keyed by `viewKey` but Fabric moved the node. Reproduced in the browser
     with the code of `main` and with this change. Needs its own ticket.
  2. Several template layers are stacked in reverse `zIndex` order (read in the code, not run).
  3. A colour TINT effect applies to every opaque pixel of its layer, so an opaque background would
     be tinted, and it is now visible (read in the code; the development products have no effect).
  4. A design stored before server validation with a canvas `clipPath` on a side that is not
     reopened could still be refused on save (read in the code; no such data is known).

2026-11-30, independent review by a separate agent with no part in the implementation: **PASS**,
no blocking finding. It re-ran the app tests (69 suites, 721), `typecheck`, `lint`, the api
typecheck, `format:check`, `docs:validate` and `playwright:validate`; it did not run Playwright,
the build or CI. Its three remarks were then handled: two outdated comments, a read-only canvas
test for the shared design page, and the ticket status.

## Verification evidence

2026-11-30, in the worktree, Node 24.22.1.

- Tests first: before the change, the 6 tests of `WorkshopCanvasPrintArea.test.tsx` that describe
  the new behaviour failed (canvas clip present, no layer clip, `clipPath` in the saved JSON, no
  outline); 112 other workshop tests passed.
- Existing test changed, as accepted with the plan: "anchors the print-area clip at its top-left
  corner" now renders one saved layer (and the mock gained `util.enlivenObjects`). Its assertion is
  unchanged.
- After the review fix: `pnpm --filter app test` 69 suites, 721 tests passed;
  `pnpm --filter app typecheck` and `lint` exit 0; `pnpm format:check`, `pnpm docs:validate`,
  `pnpm playwright:validate` passed; the app builds.
- `pnpm --filter api typecheck` exit 0; `pnpm --filter api lint` 0 errors, 14 warnings.
- After the independent review remarks: `pnpm --filter app test` 69 suites, 722 tests passed.
- Playwright (chromium, throwaway database `tamiym_workshop_test_ttw283`, built API and app on
  ports 3011 and 3012 through a temporary config, dropped afterwards): `setup`, `design-*` and
  `shared-design*` of the app, 31 passed, including the new print-area journey. This run was before
  the review fix, which is covered by the unit tests only.
- Visual walkthrough (temporary spec, not committed) with the development tee drawing: the whole
  garment shows, an image and a long text are cut at the dashed outline, and the design saves with
  its thumbnail and reopens.
- Not run: `pnpm verify`, the full API e2e suite, the other Playwright specs that use the seeded
  hoodie, Firefox and WebKit, CI.

2026-11-30, GitHub Actions, commit `418350d` (TTW-283 to TTW-286 together):

- Branch `claude/ttw-286-keep-moderation-on-resave`: `CI` run 46436743844, 19 of 19 jobs green.
- `main`: `CI` run 46440877765, 19 of 19 jobs green; `Playwright Comprehensive` run 46440877809
  green.
- Journeys tagged neither `@smoke` nor `@comprehensive` (the new Design Workshop ones) are
  played by the "Playwright Matrix" only, which has not run on this commit.

## Completion summary

The Design Workshop and the shared design page show the whole product. Each customer layer is
clipped to the print area, which the editor outlines with dashes. A design can be saved again on a
product that has a print area. No API, schema or contract change; the e2e seed gives the Campus
Hoodie a print area. The saved thumbnail now shows the whole product.

Merged into the local `main` and pushed on 2026-11-30; the runs on `main` are green. Follow-up (TTW-284): the crash when
switching product sides.
