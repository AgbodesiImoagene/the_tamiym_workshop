# TTW-284 — Switch product sides without a crash

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Standard\
**Blocked by:** TTW-283\
**Blocks:** None

## Background

Found on 2026-11-30 while verifying TTW-283, and reproduced in a browser with the code of `main`
before it: on a product with two designable views, opening the other side raises
`Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node.`

- `apps/app/components/workshop/WorkshopCanvas.tsx` renders `<canvas key={viewKey}>`. Fabric
  replaces that element with its own wrapper `div` and moves the canvas inside it
  (`CanvasDOMManager`). When the key changes, React removes the canvas from a parent that no longer
  holds it, before the effect cleanup gives the element back.
- Related, read in the code: `apps/app/components/workshop/WorkshopEditor.tsx`
  (`handleLayersChange`) builds a view that the saved design does not hold without a
  `productViewId` (a side added to the product after the design was saved). The server then records
  no design view for it (`DesignsService.upsertDesignViews`).

## Proposal

- Key a `div` that React owns around the canvas, instead of the canvas Fabric moves.
- Give every view written by the editor the `productViewId` of the product view with that key.

## Invariants

- Each side keeps its own layers; switching sides neither copies nor loses any.
- Undo and redo act on the open side only, and start again after a switch (current behaviour).
- The saved design stays inside the server allowlist (TTW-100).

## Implementation plan

1. Branch `claude/ttw-284-switch-product-sides` from `main` (with TTW-283), in its own worktree.
2. Tests first, failing for the right reason.
3. The two fixes.
   Deviation: a third defect found by a browser probe and fixed here. A text retyped on the canvas
   was lost on a side change, because Fabric reports it only when the editing ends; the editor now
   ends it (`finishTextEditing`) before changing side.
4. A second side for the e2e Campus Hoodie and a browser journey.
5. Gates, independent review, evidence below.

## Test and observability plan

- Unit/component: the canvas survives several view changes with a fake Fabric that moves the node
  as the real one does; slow and failed loads erase nothing; a view absent from a saved design is
  saved with its `productViewId`.
- Integration/e2e: on a two-sided product, add a text on each side, switch back and forth, undo and
  redo, save, reopen.
- Logs, metrics, traces, and alerts: nothing new.

## References

- `apps/app/components/workshop/WorkshopCanvas.tsx` — the keyed canvas.
- `apps/app/components/workshop/WorkshopEditor.tsx` — `handleLayersChange`, `handleViewChange`.

## Acceptance criteria

- [x] A customer can switch between product sides any number of times without an error.
- [x] The layers of each side are kept, saved and found again when the design is reopened.
- [x] A side the saved design did not hold is saved against its product view.
- [x] A saved layer that cannot be loaded is not erased: the side is locked and says so.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Template layer stacking order and colour tint on the product picture (noted in TTW-283).

## Design review

Recorded 2026-11-30, before implementation. The product owner chose the order of work (review and
commit of TTW-283, then this ticket) after the plan above was put to them.

- Blast radius: `WorkshopCanvas.tsx` (editor and shared design page), `WorkshopEditor.tsx`, the e2e
  seed. No API, schema or contract change.
- Duplication check: one canvas component and one place where the editor writes a view.
- Edge cases: switching while layers or a font are still loading (the old canvas is ignored);
  switching while a text is being typed; a design saved without one of the sides.
- Verdict: proceed.

## Implementation reviews

2026-11-30, first independent review by a separate agent: **FAIL**. Both blockers were reproduced
by it with the real Fabric and slowed loads, then by two new tests that failed before the fix:

- B1: the product picture of the side just left, arriving late, was reported as that old canvas's
  layers through the new side's callbacks: the open side was emptied.
- B2: the picture of a side was reported (with no layers) while its layers were still loading;
  leaving then lost them.

Fix, in `WorkshopCanvas.tsx`: a canvas reports nothing once it is no longer the current one or
while its first load runs, and a template picture that arrives after a view change is dropped.

Non-blocking remark, recorded under "Found, not fixed": the thumbnail is the open side.

2026-11-30, second review: **FAIL**. B1 and B2 confirmed fixed. B3: Fabric drops without an error a
layer it cannot load (an image that does not download when a side is opened again); the rest was
reported and saved over it. Reproduced by the reviewer with a simulated download failure, then by
new tests that failed before the fix. The product owner chose to fix it here: the view reports
nothing, gets no history or controls, shows what did load, locked, with the message "Some artwork
could not be loaded. Reload the page to try again." Accepted limit: while an image stays
unavailable, that side cannot be edited.

2026-11-30, third review: **PASS**, no blocking finding. B1, B2 and B3 confirmed fixed with the
real Fabric; the unit tests fail when any of the guards is removed. It re-ran the app tests (71
suites, 731), `typecheck`, `lint`, the api typecheck, `format:check`, `docs:validate` and
`playwright:validate`; not Playwright, the build or CI. Its remarks are listed under "Found, not
fixed" and in the evidence below.

## Verification evidence

2026-11-30, in the worktree, Node 24.22.1.

- Tests first: before the fixes, `WorkshopCanvasViewSwitch.test.tsx` failed with `NotFoundError:
The node to be removed is not a child of this node`, and `WorkshopEditorViewSave.test.tsx` failed
  on the missing `productViewId`. The two tests for the typed text, added after the probe, failed
  before its fix (`finishTextEditing is not a function`; the typed text absent from what is saved).
- `pnpm --filter app test`: 71 suites, 726 tests passed. `pnpm --filter app typecheck` and `lint`
  exit 0; the app builds.
- `pnpm --filter api typecheck` exit 0, `lint` 0 errors and 14 warnings; `pnpm format:check`,
  `pnpm docs:validate`, `pnpm playwright:validate` passed.
- Playwright (chromium, throwaway database `tamiym_workshop_test_ttw284`, built API and app on
  ports 3011 and 3012 through a temporary config, dropped afterwards): 57 passed (10 of them sign-in setups)
  and 3 failed. All 22 Design Workshop and shared design journeys passed, including the
  new two-sided one and the TTW-283 print-area one.
- After the review fix: `pnpm --filter app test` 71 suites, 728 tests; `typecheck` and `lint` exit
  0; the app builds; the sign-in setups and the 22 Design Workshop and shared design journeys
  passed again (32 of 32). The other journeys of the first run were not replayed.
- After the B3 fix: `pnpm --filter app test` 71 suites, 731 tests; `typecheck` and `lint` exit 0;
  the app builds; sign-in setups and 23 Design Workshop and shared design journeys passed (33 of
  33), including a new one that cuts the image download in the browser, then restores it.
- The 3 failures (`checkout-delivery-instructions`, `checkout-order-note`,
  `email-verification-banner`) go through the admin app or the public site, which in this setup
  were the developer's dev servers on another database. Not verified here.
- CI coverage, read in the workflows: a push runs `@smoke` only, and a push to `main` also runs
  `@comprehensive`. `design-workshop.layers.spec.ts` and `design-workshop.layout.spec.ts` carry
  neither tag, so their new journeys run only in the "Playwright Matrix" (nightly or manual).
- Not run: `pnpm verify`, the full API e2e suite, the admin and web Playwright projects, Firefox
  and WebKit, CI.

2026-11-30, GitHub Actions, commit `418350d` (TTW-283 to TTW-286 together):

- Branch `claude/ttw-286-keep-moderation-on-resave`: `CI` run 46436743844, 19 of 19 jobs green.
- `main`: `CI` run 46440877765, 19 of 19 jobs green; `Playwright Comprehensive` run 46440877809
  green.
- The new two-sided and unavailable-artwork journeys carry neither `@smoke` nor
  `@comprehensive`: the "Playwright Matrix" has not played them on this commit.

## Completion summary

A customer can switch between product sides without a crash; each side keeps its layers, a text
being typed on the canvas is kept, and a side added to the product after a design was saved is
recorded against its product view. A slow load no longer erases layers, and a side with a layer
that cannot be loaded is locked with a message instead of being saved without it. No API, schema
or contract change; the e2e Campus Hoodie has a second side.

Merged into the local `main` and pushed on 2026-11-30; the runs on `main` are green.

Found, not fixed: pressing Save while a text is being typed on the canvas saves the old text (same
cause, seen in the browser; present before this ticket).
Also found, not fixed: the thumbnail saved with a design shows the side that is open, so saving
from the back gives a picture of the back (reachable now that sides can be switched).

From the third review, not fixed:

- An image upload still running when the side changes is added to the new side, at the position
  computed for the old one, or ignored if the new side is still loading.
- "Reload the page" on a design never saved loses the work; saving or switching sides first does
  not, and the message does not say so.
- The public shared page shows the same message when an image cannot be loaded.
