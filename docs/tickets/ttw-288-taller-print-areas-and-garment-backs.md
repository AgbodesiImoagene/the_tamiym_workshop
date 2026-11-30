# TTW-288 — Give the development garments a back and a taller print area

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

Asked by the product owner on 2026-11-30, on `/dashboard/design/new/<product>`: can the side that
receives the design be changed (the back of the garment), and can the editing surface be taller,
80% of the garment.

- The workshop already switches sides: `ViewTabs` shows a thumbnail per designable view when a
  product has at least two (`apps/app/components/workshop/ViewTabs.tsx`).
- The development catalogue (TTW-276) writes a front view only
  (`apps/api/scripts/dev-seed/seed-catalogue.ts`), so the switch never appears there.
- Its print area is 0.24 of the square canvas, about 47% of the body of a T-shirt
  (`printAreaOf` in `apps/api/scripts/dev-seed/garment-picture.ts`).

## Proposal

- Development data only. No change of the apps, the API or the schema: a real product gets its
  views and print areas in the admin.
- Every garment but the cap gets a back view with its own drawing.
- A taller print area (`x 0.36, y 0.32, width 0.28, height 0.412`, 80% from the shoulders to the
  hem) on the smooth sides: the front of the two T-shirts and every back. The other fronts keep
  their area, which a pocket, a placket or a collar limits. The width does not change.
- `seed:dev` still only creates what is missing. The existing development database is updated once
  by a script that is not committed.

## Invariants

- The front view stays the default one, keeps its identifiers, and its picture stays the product
  thumbnail and the first image.
- Every print area lies on the garment in its picture.
- A second `seed:dev` run writes nothing; a product that exists is never changed.

## Implementation plan

1. Branch `claude/ttw-288-bigger-print-area-and-back-views` from `main`, in its own worktree.
2. Tests first, failing for the right reason.
3. `garment-picture.ts`: sides, back drawings, print area per side.
4. `seed-catalogue.ts`: one function writes a side, used for the front and the back.
5. Update the development database, walk the journey, gates, independent review.

## Test and observability plan

- Unit/component: `scripts/dev-seed/garment-picture.spec.ts`, `seed-catalogue.spec.ts`.
- Integration/e2e: none (Playwright uses `seed:e2e`).
- Failure, retry, and concurrency: a second run writes nothing.
- Logs, metrics, traces, and alerts: nothing new.

## References

- `apps/api/scripts/dev-seed/garment-picture.ts` — drawings and print areas.
- `apps/api/scripts/dev-seed/seed-catalogue.ts` — what the development catalogue holds.

## Acceptance criteria

- [x] A development garment (not a cap) offers Front and Back in the Design Workshop.
- [x] The smooth sides have a print area of 80% of the garment height.
- [x] A design with artwork on both sides saves and reopens.
- [x] Required quality gates pass with evidence recorded below.
- [x] `docs/11-development-setup.md` describes the two views.

## Out of scope

- The print areas of real products, which depend on what the printer can print.

## Design review

Not required (low risk). The plan was approved by the product owner on 2026-11-30.

## Implementation reviews

2026-11-30, independent review by a separate agent with no part in the implementation: **PASS**,
with non-blocking findings. It re-ran the `dev-seed` tests (123 then), the api typecheck, ESLint
and Prettier on the touched files and `docs:validate`.

1. Fixed, as decided by the product owner on 2026-11-30 (see below): on the long sleeve (front and back) and on the backs of
   the hoodie and the sweatshirt, the bottom of the tall area (246.8 of 400 drawing units) covers
   the hem line (244) by 2.8 units. `y` moved from 0.33 to 0.32, which clears it and keeps 80%.
2. Fixed: a new test pins the identifiers, order, derivative keys and print area of the front.
   Replacing the front area by the back one now makes it fail.
3. Fixed: the changed thumbnail test no longer proved "one row per product"; a new test counts one
   row per side for images, views, print areas, layers and media assets.
4. Fixed: the setup guide says what a database filled earlier does not get.
5. Fixed: the comment about the hood of the hoodie back.

The fixes, the move included, were made after the PASS and were not reviewed again.

## Verification evidence

2026-11-30, in the worktree, Node 24.22.1.

- Tests first: before the change, 16 tests of `scripts/dev-seed` failed (no back, old print
  areas), 107 passed.
- Two existing tests of `seed-catalogue.spec.ts` changed, both approved by the product owner: the
  thumbnail and front view test now targets the front side (the one-row-per-product guarantee it
  gave is now in a new test, see the review); "creates a deleted
  product again" expects 44 media assets instead of 24. The picture mock now includes the side.
- `pnpm --filter api test -- dev-seed`: 4 suites, 123 tests passed; 125 after the review fixes.
- `pnpm --filter api typecheck` exit 0; `lint` 0 errors, 14 warnings; `pnpm format:check` and
  `pnpm docs:validate` passed.
- Development database, one-off script (not committed, `assertDevDatabase`, no deletion): dry run
  and apply both reported 8 front areas and 20 backs; a second apply changed nothing.
- Browser, customer app on the development servers: Classic Cotton Tee shows the taller area and
  Front/Back; a text on each side saved and both reopened after a reload (this left the design
  "My Design" in the development database). Hoodie, polo and cap fronts keep their area; the cap
  has no back; the product page shows the front first, then the back. Console: one 401 message.
- After the review fixes: typecheck, lint (0 errors, 14 warnings), `format:check` and
  `docs:validate` passed again. The browser walk was not repeated (tests, guide and a comment only).
- Move of the area (review finding 1): a new test, "between the collar and the hem seam", failed
  on the 7 tall sides (246.8, expected under 244) and passes with `y: 0.32`. Then
  `pnpm --filter api test -- dev-seed` 4 suites, 132 tests passed; typecheck, lint (0 errors, 14
  warnings) and `format:check` passed.
- Development database, second one-off script (not committed, same guard, no deletion): only the
  areas still at `y: 0.33`; dry run and apply 8 fronts and 20 backs, a further apply none.
- Browser: on the long sleeve front and the sweatshirt back the area ends above the hem seam.
- Not run: `pnpm verify`, the other API tests, Playwright, CI.

2026-11-30, GitHub Actions, commit `4af4d88` (TTW-288 to TTW-292 together):

- Branch `claude/ttw-292-show-each-designed-side-on-the-product-page`: `CI` run 46499403080,
  19 of 19 jobs green.
- `main`: `CI` run 46501126120, 19 of 19 jobs green; `Playwright Comprehensive` run 46501126093
  green (299 passed, 3 skipped).

## Completion summary

The development catalogue gives every garment but the cap a back view, and a print area of 80% of
the garment height on the front of the two T-shirts and on every back. The existing development
database was updated in place. No change of the apps, the API or the schema.

Merged into the local `main` and pushed on 2026-11-30; the runs on `main` are green.
