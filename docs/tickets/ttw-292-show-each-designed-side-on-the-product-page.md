# TTW-292 — Show each designed side of a design on the product page

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** None

## Background

Reported by the product owner on 2026-11-30: on `/dashboard/products/<product>?designId=<design>`
not every side of the design is visible. A design stores one picture, taken from the side open at
"Save" or at the order (TTW-289, "Out of scope"). The other pictures of the gallery are the blank
catalogue photos.

## Proposal

- The product page draws each side that holds artwork, from the saved design and the product's
  workshop layers, with the workshop canvas, hidden. These pictures lead the gallery in the order
  of the sides, each named by its side, the first one selected.
- While they are drawn, and when any side cannot be drawn, the stored picture shows as before. An
  incomplete design is never shown as the whole one.
- No API or schema change. The cart and the small card keep the stored picture.
- Rejected: one stored picture per side (API, storage and moderation changes).

## Invariants

- Without a design, or with one that cannot be ordered, the gallery is the catalogue's.
- Showing the page writes nothing.
- The cart, the quote and the order do not change.

## Implementation plan

1. Branch `claude/ttw-292-show-each-designed-side-on-the-product-page` from `main`, in its own
   worktree.
2. Tests first.
3. `components/workshop/design-face-pictures.tsx` and the product page.
4. Browser journeys, gates, independent review.

## Test and observability plan

- Unit/component: `apps/app/__tests__/products/product-detail-design-faces.test.tsx`.
- Integration/e2e: `tests/e2e/app/design-order.spec.ts`, `design-product-faces.spec.ts`.
- Failure, retry, and concurrency: workshop not read, side not loaded, newer design.
- Logs, metrics, traces, and alerts: nothing new.

## References

- `apps/app/components/workshop/WorkshopCanvas.tsx` — draws a side.
- `apps/app/app/design/shared/[shareToken]/page.tsx` — draws a saved design read-only.
- `apps/app/app/dashboard/products/[id]/page.tsx` — the gallery.

## Acceptance criteria

- [x] Every side with artwork shows in the product gallery, named, and can be selected.
- [x] The stored picture shows when a side cannot be drawn.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- The sides are drawn on the base product picture. A colour picked in the workshop is not saved
  with the design, so they do not show it (the stored picture could), nor the colour chosen on
  the page.
- When a side cannot be drawn, nothing says why: the stored picture shows.
- A product layer with no image address is skipped without a word, as in the workshop: the side
  can then show the artwork alone.
- A side saved only in the old `layers` format beside a drawn one is left out (the workshop never
  writes it).
- Back on the page within a few minutes of an edit, the cached older design can show for a moment
  before the new one is read. A change of the product layers shows once that cache is gone.

## Design review

2026-11-30, recorded by the implementing session before implementation (not independent). The plan
was approved by the product owner, with the change of one browser expectation of TTW-289: a design
with no stored picture now shows its sides.

- Blast radius: the product page and a new component. No API, schema or contract change.
- Duplication check: reuses `WorkshopCanvas` and the font wait of the workshop.
- Edge cases: no artwork; one side; a side or the workshop that fails; a newer design; private
  customer images (loaded with the session, as in the workshop).
- Risks: one hidden canvas per designed side while the page opens.
- Verdict: proceed.

## Implementation reviews

Review 1, 2026-11-30, independent agent with no part in the implementation: **FAIL**.

1. A product picture that did not load gave a picture of the artwork alone. Fixed: the canvas says
   so, and the side counts as not drawn.
2. A font that failed or took more than 3 s gave a picture in a fallback font. Fixed: a failed
   font keeps the stored picture; no time limit.
3. A side the product no longer offers was left out of a set shown as complete. Fixed.
4. Narrow points: a side listing no object no longer breaks the page; the workshop is read once
   for the page; the order journey names the drawn side and still checks that the private stored
   picture loads; the colour is written above. Left: the two-sides journey does not read the
   pixels; a canvas script that does not load is not caught.

Review 2, 2026-11-30, same agent, whole review repeated: **PASS**. It re-ran the app tests (74
suites, 807), `typecheck`, ESLint, `format:check` and `playwright:validate`, not the build or the
browser journeys. Its narrow points: the slow-font test did not protect the absence of a time
limit (fixed after the PASS, not reviewed again); the guard on a canvas already gone and the
workshop cache have no test; the others are under "Out of scope". The product owner has been told
that the sides use the base product colour.

## Verification evidence

2026-11-30, in the worktree, Node 24.22.1.

- Tests first: 9 of 11 tests of `product-detail-design-faces.test.tsx` failed (7 once a mistake in
  their product data was corrected; the 4 passing describe unchanged cases). One expectation of
  the new file was corrected during the implementation: with one drawn side and a photo, the side
  has its button.
- One browser expectation of TTW-289 changed, as approved: the design with no stored picture now
  shows its front.
- `pnpm --filter app test`: 74 suites, 801 tests passed; `typecheck`, ESLint, `format:check` and
  `playwright:validate` passed; api and app build.
- Playwright, chromium, throwaway database `tamiym_workshop_test_ttw292` (dropped), ports 3011
  and 3012: all `design-*` and `shared-design*` specs, 38 passed, the new two-sides journey
  included.
- Temporary walk on the development data, not committed: both sides of "My Design" show on the
  product page, no page error.
- After review 1: 5 new component tests and 1 canvas test failed first. Then
  `pnpm --filter app test` 74 suites, 807 tests passed; `typecheck`, ESLint, `format:check` and
  `playwright:validate` passed; `design-*` and `shared-design*` 38 passed on a new throwaway
  database (dropped). The walk on the development data was not repeated.
- After review 2: the corrected slow-font test fails with a 3 s limit put back and passes without
  it; `pnpm --filter app test` passed.
- Not run: `pnpm verify`, the other Playwright specs, Firefox, WebKit, CI.

2026-11-30, GitHub Actions, commit `4af4d88` (TTW-288 to TTW-292 together):

- Branch `claude/ttw-292-show-each-designed-side-on-the-product-page`: `CI` run 46499403080,
  19 of 19 jobs green.
- `main`: `CI` run 46501126120, 19 of 19 jobs green; `Playwright Comprehensive` run 46501126093
  green (299 passed, 3 skipped).

## Completion summary

The product page of a saved design shows each side that holds artwork, and the stored picture when
a side cannot be drawn. No API, schema or contract change.

Merged into the local `main` and pushed on 2026-11-30; the runs on `main` are green.
