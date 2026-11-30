# TTW-289 — Show the saved design in the main picture of the product page

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

Reported by the product owner on 2026-11-30: after "Order this design", the large picture of
`/dashboard/products/<product>?designId=<design>` does not show the design.

`apps/app/app/dashboard/products/[id]/page.tsx` fills the gallery with the catalogue photos only.
The design appears as a 56 px thumbnail in the "Ordering your design" card, which is all that
TTW-058 asked for.

## Proposal

- When the design can be ordered and has a picture, it comes first in the gallery, selected by
  default, and the catalogue photos follow it. The small card stays.
- A picture that does not load, large or small, is dropped: the catalogue photos show as before.
  It is tried again once the design has changed.
- Choosing a colour selects the first picture, as before, which is now the design.
- Rejected for now: one picture per product side and per colour (needs the API to store them).

## Invariants

- Without a design, or with one that cannot be ordered (rejected, other product, not found), the
  gallery is the catalogue's, as before.
- The cart, the quote and the order do not change.

## Implementation plan

1. Branch `claude/ttw-289-show-design-on-product-page` from `main`, in its own worktree.
2. Tests first, failing for the right reason.
3. The product page: gallery with the design first.
4. Extend the order journey (`tests/e2e/app/design-order.spec.ts`), gates, review.

## Test and observability plan

- Unit/component: `apps/app/__tests__/products/product-detail-design.test.tsx`.
- Integration/e2e: `tests/e2e/app/design-order.spec.ts`.
- Failure, retry, and concurrency: the picture fails to load.
- Logs, metrics, traces, and alerts: nothing new.

## References

- `apps/app/app/dashboard/products/[id]/page.tsx` — the gallery.
- `apps/app/lib/design-thumbnail.ts` — the address of a design picture.
- `docs/tickets/ttw-058-order-saved-designs-from-the-workshop.md` — the current behaviour.

## Acceptance criteria

- [x] Ordering a saved design shows its picture in the large box, with the photos beside it.
- [x] The gallery is unchanged without an orderable design or when the picture fails.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- The picture is the one taken at the last "Save": it shows one side, in the colour of the
  workshop. Both sides and the chosen colour would need their own ticket.
- The automatic save sends no picture and a failed upload is ignored
  (`WorkshopEditor.tsx`): the large picture can show an older drawing than the one ordered.
  Needs its own ticket.

## Design review

Not required (low risk). The approach was approved by the product owner on 2026-11-30.

## Implementation reviews

2026-11-30, independent review by a separate agent with no part in the implementation: **PASS**,
low findings only. It re-ran the product page tests (85 then), typecheck, lint and Prettier.

1. Fixed: the test mock introduced two lint warnings.
2. Fixed: a failure of the small picture in the strip was not handled.
3. Fixed: a failed picture stayed dropped for the whole visit, even for a newer design.
4. Documented above: the colour change, and the older picture after an automatic save.
5. Partly fixed: tests added for a photo chosen before the design arrived, a failure with no
   photo and an unknown design; one test case renamed. Not done: the e2e tee has no photo, so the
   strip is not played by a committed browser test; the Jest mock ignores `unoptimized`.
6. Fixed: the large picture has one element per picture.

The fixes were made after the PASS and were not reviewed again.

## Verification evidence

2026-11-30, in the worktree, Node 24.22.1.

- Tests first: the 5 tests of the new behaviour in `product-detail-design.test.tsx` failed; the
  guard tests for the unchanged cases passed. Its `next/image` mock now forwards `onError`.
- `pnpm --filter app test`: 72 suites, 744 tests passed; `typecheck` exit 0; `lint` 0 errors,
  2 warnings; `pnpm format:check` and `pnpm playwright:validate` passed; api and app build.
- Playwright, chromium, throwaway database `tamiym_workshop_test_ttw289` (dropped), built servers
  on ports 3011 and 3012 through a temporary config: `setup` and `design-order.spec.ts`, 12
  passed, the extended picture assertions included.
- Temporary walks, not committed: workshop, Save, "Order this design" shows the picture (e2e tee,
  which has no photo); on the development database, the design of "Classic Cotton Tee" leads two
  photos, the buttons switch, and a colour change brings the design back.
- After the review fixes: 3 new tests failed first (strip failure, newer design, one element per
  picture). Then `pnpm --filter app test` 72 suites, 750 tests passed; `typecheck` and `lint` exit
  0 with no warning; `format:check` passed; api and app rebuilt; `setup` and
  `design-order.spec.ts` 12 passed on a new throwaway database (dropped). The walks on the
  development data were not repeated.
- Not run: `pnpm verify`, the other Playwright specs, Firefox, WebKit, CI.

2026-11-30, GitHub Actions, commit `4af4d88` (TTW-288 to TTW-292 together):

- Branch `claude/ttw-292-show-each-designed-side-on-the-product-page`: `CI` run 46499403080,
  19 of 19 jobs green.
- `main`: `CI` run 46501126120, 19 of 19 jobs green; `Playwright Comprehensive` run 46501126093
  green (299 passed, 3 skipped).

## Completion summary

Ordering a saved design shows its picture first and selected in the product gallery, beside the
catalogue photos. No change of the API, the cart, the quote or the order.

Merged into the local `main` and pushed on 2026-11-30; the runs on `main` are green.
