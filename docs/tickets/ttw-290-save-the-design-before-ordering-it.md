# TTW-290 — Save the design and take its picture before ordering it

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** None

## Background

Found on 2026-11-30 while showing the design on the product page (TTW-289). In the Design Workshop:

- the automatic save (3 s after a change, `WorkshopEditor.tsx`) saves the design and takes no
  picture, so "Order this design" leads to a product page that shows an older drawing;
- "Order this design" (`SavePanel.tsx`) is a plain link and leaving the editor cancels the pending
  automatic save, so a change made less than 3 s before is lost.

Both reproduced in Chromium on `main` (`418350d`): see the evidence.

## Proposal

- "Order this design" ends a text being typed, waits for the fonts, saves the design, takes its
  picture, sends it and only then opens the product page. The link stays, keeps the focus and says
  it is preparing; the name field is locked and the automatic save is held.
- If the save or the picture fails, if a side cannot be loaded, or after 30 s, the customer stays
  in the workshop with a message and what was not saved is saved by the automatic save.
- The picture is taken from the open side. If that side has no artwork and another has some, that
  one is opened first. A tab clicked before the saving starts gives up the order.
- When the artwork did not change since the last picture and the design is approved, nothing is
  written but a new name: saving could change the drawing sent, and a new picture would send the
  design back to review while AI screening is off (TTW-237, TTW-286).
- A change made during the preparation, the status check included, is saved and pictured again
  before leaving (3 tries). A change counts as pictured only if the save sent with the picture
  held it.
- A click with Cmd, Ctrl, Shift or Alt is left to the browser.
- Rejected: a picture at every automatic save (one upload, and one AI screening when it is on, at
  each pause); an API change.

## Invariants

- The automatic save and the "Save" button behave as before, except that the automatic save waits
  while an order is prepared.
- No moderation rule, API or schema changes.
- Ordering an approved design whose artwork did not change does not change its status.

## Implementation plan

1. Branch `claude/ttw-290-save-design-before-ordering` from `main`, in its own worktree.
2. Browser journeys and component tests first, failing for the right reason.
3. `WorkshopEditor.tsx` and `SavePanel.tsx`.
4. Gates, browser journeys, independent review.

## Test and observability plan

- Unit/component: `apps/app/__tests__/workshop/WorkshopEditorOrder.test.tsx`.
- Integration/e2e: `tests/e2e/app/design-order-picture.spec.ts`.
- Failure, retry, and concurrency: save refused, picture refused or not taken, retry, change
  during the preparation, double click.
- Logs, metrics, traces, and alerts: nothing new.

## References

- `apps/app/components/workshop/WorkshopEditor.tsx` — the save and the automatic save.
- `apps/app/components/workshop/SavePanel.tsx` — the order link.
- `apps/api/src/designs/designs.service.ts` (`uploadThumbnail`) — a new picture is moderated.

## Acceptance criteria

- [x] After "Order this design", the saved design and its picture match the canvas.
- [x] A failure keeps the customer in the workshop with a message, and a retry works.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- Leaving the workshop another way (back arrow, menu, closing the tab) still cancels a pending
  automatic save and takes no picture; ordering from the design list then shows the older one.
- Opening the link in a new tab skips the save.
- During the page change itself the tools stay active. A save still in flight after the 30 s limit
  can arrive after a later one. An image still being added at the last check is not saved.
- The link disappears during any save, the automatic one included, as before: the keyboard focus
  on it is then lost.
- A picture already older than the design when it was approved (left by an earlier visit, or by a
  picture upload that failed) is kept: the workshop cannot tell, and a new one would undo the
  approval. A change of product colour, which the design does not store, does not renew it,
  unless something was changed on the open side before: it then counts as an artwork change.
- Undoing a change still counts as a change of the artwork.

## Design review

2026-11-30, recorded by the implementing session before implementation (not independent). The
behaviour was described to the product owner, who asked to verify and fix it.

- Blast radius: the Design Workshop editor and its save panel. No API, schema or contract change.
- Duplication check: reuses the existing save, picture capture and view change.
- Edge cases: text being typed; empty open side; save already running (the link is hidden);
  approved design; change during the preparation; side that fails to load or never answers.
- Risks: ordering now needs the picture upload to work; a failure blocks ordering from the
  workshop (the design list still offers it).
- Verdict: proceed.

## Implementation reviews

Review 1, 2026-11-30, independent agent with no part in the implementation: **FAIL**.

1. Approved design ordered before its fonts arrived: saved with other widths, back to review.
   Fixed: nothing is written for an unchanged approved design; every order waits for the fonts.
2. A side that fails to load left "Preparing" for ever. Fixed: the canvas reports the failure, and
   a 30 s limit.
3. A text typed during the preparation was lost. Fixed: the typing is ended before each check.
4. The automatic save could run beside the order. Fixed: its timer is cleared and held.
5. Older picture kept on a design approved later: out of scope, written above.
6. Approved after a "Save" with the tab open: a new picture was sent. Fixed: changes are counted
   since the last picture, and the status is read again at the order.
7. Empty or renamed name. Fixed: an empty name is not sent; the field is locked.
8. Modified clicks were taken over. Fixed.
9. Focus lost, message not announced, wrong advice in the message. Fixed. Left as they are: the
   tabs look active while saving; the message stays until the next order.

Review 2, 2026-11-30, same agent, whole review repeated: **FAIL**.

1. A change made while the status of an approved design was checked was lost. Fixed: checked again
   after the waits.
2. A change made during a save was counted as pictured, so a failed order or an approved status
   could leave it unsaved. Fixed: the count is read with the design that is sent.
3. The link could be announced after every automatic save. Fixed: a separate announcement. The
   focus lost during an automatic save is written above.
4. Remaining narrow cases: written above. The failure message no longer advises a reload.

Review 3, 2026-11-30, same agent, whole review repeated: **PASS**. It re-ran the app tests (73
suites, 774), `typecheck`, `lint`, `format:check` and `playwright:validate`, not the browser
journeys or the build. Narrow points left, read in the code and not reproduced:

- An undo ordered within milliseconds, in an order that then fails, can stay counted and unsaved.
- A product colour change can count as an artwork change (see "Out of scope"), which sends an
  approved design back to review.
- A colour changed during the capture, or a product photo that does not load, gives a picture
  without the garment; "Save" already does.
- "Save" on an empty side counts that blank picture as current; a later approval keeps it.
- A save refused for its content only says to try again.
- Not tested: a click with Alt, the first two points.

## Verification evidence

2026-11-30, in the worktree, Node 24.22.1. Browser runs: chromium, throwaway database
`tamiym_workshop_test_ttw290` (dropped), built api and app on ports 3011 and 3012 through a
temporary config.

- Reproduced before the change (`design-order-picture.spec.ts`, both failed): after an automatic
  save the picture was unchanged; a text added just before ordering was missing from the saved
  design.
- Component tests first: 11 of 12 in `WorkshopEditorOrder.test.tsx` failed (the one about the
  waiting automatic save passed already). A test for a customer who leaves during the preparation
  was added with the implementation.
- After the change: `pnpm --filter app test` 73 suites, 747 tests passed; `typecheck` and `lint`
  exit 0; `pnpm playwright:validate` passed; api and app build.
- `design-*` and `shared-design*` specs of the app: 36 passed, the two new journeys included.
- After review 1: 17 new tests failed first. Then `pnpm --filter app test` 73 suites, 765 tests
  passed; `typecheck`, `lint` and `format:check` passed; `playwright:validate` passed; `design-*`
  and `shared-design*` 37 passed, with a new journey for an approved design, on a new throwaway
  database (dropped).
- After review 2: 5 new tests failed first. Then `pnpm --filter app test` 73 suites, 774 tests
  passed; `typecheck`, `lint`, `format:check` and `playwright:validate` passed; `design-*` and
  `shared-design*` 37 passed on a new throwaway database (dropped).
- Temporary probe, not committed: ordering twice without a page load shows the new picture (no
  stale browser copy of the same address).
- Not run: `pnpm verify`, the other Playwright specs, Firefox, WebKit, CI.

2026-11-30, GitHub Actions, commit `4af4d88` (TTW-288 to TTW-292 together):

- Branch `claude/ttw-292-show-each-designed-side-on-the-product-page`: `CI` run 46499403080,
  19 of 19 jobs green.
- `main`: `CI` run 46501126120, 19 of 19 jobs green; `Playwright Comprehensive` run 46501126093
  green (299 passed, 3 skipped).

## Completion summary

"Order this design" saves the design and takes its picture before it opens the product page, and
keeps the customer in the workshop with a message when it cannot. No API, schema or contract
change.

Merged into the local `main` and pushed on 2026-11-30; the runs on `main` are green.
