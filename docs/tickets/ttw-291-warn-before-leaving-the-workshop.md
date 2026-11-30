# TTW-291 — Warn before leaving the workshop with work that is not saved

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** None

## Background

Left out of TTW-290. Leaving the Design Workshop by another way than "Order this design" cancels
the pending automatic save (3 s after a change, `WorkshopEditor.tsx`), and the automatic save
takes no picture. So a change made just before leaving is lost, and the design list can show an
older picture. A design never saved is lost entirely. Nothing tells the customer.

## Proposal

Decision by the product owner, 2026-11-30: ask before leaving; nothing is sent without consent.

- While the editor holds work that "Save" has not kept (an artwork change since the last picture,
  a text being typed, or a name not saved), leaving asks for confirmation: a link of the app, the
  sign-out button, the browser's back and forward buttons where the browser allows it, and the
  browser's own warning for a reload, a closed tab or another site.
- "Order this design" is not asked: it saves first (TTW-290). Links opened in another tab are not
  asked.
- Rejected: saving while leaving and a picture at each automatic save.

## Invariants

- Nothing is saved or sent by leaving.
- A customer with nothing unsaved is never asked.
- Saving, the automatic save and ordering behave as before.

## Implementation plan

1. Branch `claude/ttw-291-warn-before-leaving-the-workshop` from `main`, in its own worktree.
2. Tests first.
3. `lib/leave-guard.ts`, `lib/use-leave-warning.ts`, the editor, the sidebar sign-out.
4. Gates, browser journeys, independent review.

## Test and observability plan

- Unit/component: `apps/app/__tests__/workshop/WorkshopEditorLeave.test.tsx`.
- Integration/e2e: `tests/e2e/app/design-leave.spec.ts`.
- Failure, retry, and concurrency: picture upload failed; leaving during an order.
- Logs, metrics, traces, and alerts: nothing new.

## References

- `apps/app/components/workshop/WorkshopEditor.tsx` — the save and the change counters.
- `apps/app/components/customer-dashboard-shell.tsx` — the sidebar and the sign-out.

## Acceptance criteria

- [x] Leaving with unsaved work asks first, and "Cancel" keeps the editor and the work.
- [x] Nothing is asked after "Save", nor when nothing changed.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- A browser without the Navigation API leaves without asking on its back button. Chromium also
  stops holding it when it is pressed again right after "Cancel", with no other gesture on the
  page in between: the customer leaves and the work is lost.
- An undone change, or a layer added then deleted, still counts as unsaved.
- When "Save" cannot take or send the picture it shows no error, and leaving still asks.
- A failed renewal of the account that replaces the dashboard by an error screen
  (`app/dashboard/layout.tsx`) does not ask.
- A session that expires sends the customer to the sign-in page without asking.
- Changes made between the first "Save" of a new design and the reload of its edit page.

## Design review

2026-11-30, recorded by the implementing session before implementation (not independent). The
behaviour was chosen by the product owner.

- Blast radius: the editor, one line of the dashboard sign-out, one attribute of the order link.
  No API, schema or contract change.
- Duplication check: nothing in the app asks before leaving; reuses the change counters of
  TTW-290.
- Edge cases: modified clicks, other tab, anchors, same address, external sites (the browser
  asks), text being typed, new design, failed picture upload.
- Risks: the browser's back button can be held only where the Navigation API allows it.
- Verdict: proceed.

## Implementation reviews

Review 1, 2026-11-30, independent agent with no part in the implementation: **FAIL**.

1. A false question after "Save" as soon as a product option was picked: putting the product
   picture back counted as an artwork change (a fault of the TTW-290 counter, made visible here).
   Fixed: the canvas ignores the events of the product layers.
2. The automatic save still waiting could send the work after "Leave". Fixed: its timer is
   cleared when the customer confirms.
3. A false question after an approved design was renamed on the way to its order. Fixed.
4. The narrower points are written under "Out of scope".

Review 2, 2026-11-30, same agent, whole review repeated: **PASS**. It re-ran the app tests (76
suites, 817), `typecheck`, `lint`, `format:check` and `playwright:validate`, not the browser
journeys. Its points, handled after the PASS and not reviewed again:

1. The "after Save" journey did not exercise the false question: the tee has no product layer.
   Fixed: it runs on the hoodie; it fails without the canvas fix and passes with it.
2. Leaving while an order was prepared did not stop it. Fixed: confirming gives the order up.
3. Left: a sign-out that fails after "Leave" has dropped the waiting automatic save, which comes
   back at the next change; a save can still start while a reload or another site loads; an undone
   change still asks, which narrows "nothing unsaved is never asked" (see "Out of scope").

## Verification evidence

2026-11-30, in the worktree, Node 24.22.1.

- Tests first: with a guard that did nothing, 10 of 21 tests of `WorkshopEditorLeave.test.tsx`
  failed; the others describe what must not be asked. Two tests of the sign-out button were added
  with the implementation.
- `pnpm --filter app test`: 75 suites, 813 tests passed; `typecheck` and ESLint clean;
  `format:check` and `playwright:validate` passed; api and app build.
- Playwright, chromium, throwaway database `tamiym_workshop_test_ttw291` (dropped), ports 3011
  and 3012: `design-leave.spec.ts` (back arrow, menu, browser back, reload, after "Save"), 4
  passed; all `design-*`, `shared-design*` and `dashboard-navigation*` specs, 51 passed.
- After review 1: 3 new tests failed first. Then `pnpm --filter app test` 76 suites, 817 tests
  passed; `typecheck`, ESLint, `format:check` and `playwright:validate` passed; the `design-*`,
  `shared-design*` and `dashboard-navigation*` specs 51 passed on a new throwaway database
  (dropped), "nothing after Save" now picking a product option.
- After review 2: the new test of leaving during an order failed first. Then `pnpm --filter app
test` passed (76 suites), `typecheck` and ESLint clean; the "after Save" journey failed with
  the canvas fix removed and passed with it; the `design-*`, `shared-design*` and
  `dashboard-navigation*` specs 51 passed on a new throwaway database (dropped).
- Not run: `pnpm verify`, the other Playwright specs, Firefox, WebKit, CI.

2026-11-30, GitHub Actions, commit `4af4d88` (TTW-288 to TTW-292 together):

- Branch `claude/ttw-292-show-each-designed-side-on-the-product-page`: `CI` run 46499403080,
  19 of 19 jobs green.
- `main`: `CI` run 46501126120, 19 of 19 jobs green; `Playwright Comprehensive` run 46501126093
  green (299 passed, 3 skipped).

## Completion summary

Leaving the Design Workshop with work that "Save" has not kept now asks first; nothing is asked
once saved. No API, schema or contract change.

Merged into the local `main` and pushed on 2026-11-30; the runs on `main` are green.
