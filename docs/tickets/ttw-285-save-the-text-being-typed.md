# TTW-285 — Save the text being typed on the canvas

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** Standard\
**Blocked by:** TTW-284\
**Blocks:** None

## Background

Seen in a browser on 2026-11-30 during TTW-284: a customer who retypes a text directly on the
product and presses Save without clicking elsewhere saves the old text.

- Fabric reports a typed change only when the editing ends.
- `apps/app/components/workshop/WorkshopEditor.tsx` (`handleSave`) sends the `designData` it holds.
  Ending the editing inside `handleSave` is not enough: the new text reaches the state only on the
  next render.

## Proposal

- A manual Save ends the text being typed (`finishTextEditing`, TTW-284) and sends the latest
  design, held in a ref that is updated as soon as a canvas reports a change.
- The auto-save does not end the editing: it must not take the cursor from the customer.

## Invariants

- What a manual Save sends is what the canvas shows.
- The auto-save never interrupts typing.
- The saved design stays inside the server allowlist (TTW-100).

## Implementation plan

1. Branch `claude/ttw-285-save-text-being-typed` from `main` (with TTW-284), in its own worktree.
2. Tests first, failing for the right reason.
3. The fix in `WorkshopEditor.tsx`.
4. Browser journey, gates, evidence below.

## Test and observability plan

- Unit/component: Save during typing sends the typed text for a new and for an existing design; the
  auto-save does not end the editing.
- Integration/e2e: retype on the product, Save without leaving the text, reload.
- Logs, metrics, traces, and alerts: nothing new.

## References

- `apps/app/components/workshop/WorkshopEditor.tsx` — `handleSave`, `handleLayersChange`.

## Acceptance criteria

- [x] Save during typing keeps the text shown, for a new design and for an existing one.
- [x] The auto-save leaves the typing alone.
- [x] Required quality gates pass with evidence recorded below.

## Out of scope

- The other defects listed under "Found, not fixed" in TTW-284.

## Design review

Recorded 2026-11-30, before implementation. The product owner chose the order of work after the
plan above was put to them.

- Blast radius: `WorkshopEditor.tsx` only. No API, schema or contract change.
- Duplication check: reuses `finishTextEditing` from TTW-284.
- Edge cases: a new design (the page moves to the edit route after the save); a locked side (no
  controls, nothing to end); a Save already running.
- Verdict: proceed.

## Implementation reviews

2026-11-30, independent review by a separate agent: **PASS**, no blocking finding. With the real
Fabric (in jsdom) it checked that the typed text is sent, that the server validator accepts the
document, that the thumbnail is taken after the editing ends and that the auto-save leaves the
focus; the new tests fail when the fix is removed, and no assertion of the changed test was
weakened. It re-ran the app tests (72 suites, 734), `typecheck`, `lint`, `format:check`,
`docs:validate` and `playwright:validate`; not Playwright, the build or CI.

Remarks, not fixed:

- After a Save during typing on an existing design, ending the editing schedules an auto-save that
  sends the same design again 3 s later.
- Rare: typing, then moving another layer from the list, then retyping the original text and saving
  sends the intermediate text (it did before this ticket too).
- `finishTextEditing` is called outside the `try` of `handleSave`; the parameter `withThumbnail`
  now also means "manual save".
- Server, present before this ticket, read in the code and not run: `DesignsService.update`
  records a new automatic moderation outcome on every save of `designData`, without
  `stricterStatus`, so a later save can replace a flagged or rejected status.

## Verification evidence

2026-11-30, in the worktree, Node 24.22.1.

- Tests first: before the fix, the two Save tests of `WorkshopEditorSaveTyping.test.tsx` failed
  (new and existing design). The auto-save test passed before and after: it pins existing
  behaviour.
- Existing test changed, with the product owner's approval: in `WorkshopEditorViewSave.test.tsx`
  (TTW-284) the fake canvas invented a typed text on every request, so the new request made by Save
  broke it. It now reports one typed text, once, on the front; the assertions are unchanged.
- `pnpm --filter app test`: 72 suites, 734 tests passed; `pnpm --filter app typecheck` and `lint`
  exit 0; the app builds. `pnpm format:check`, `pnpm docs:validate` and `pnpm playwright:validate`
  passed.
- Playwright (chromium, a throwaway database seeded with `seed:e2e`, built API and app on ports
  3011 and 3012 through a temporary config, dropped afterwards): sign-in setups and 24 Design
  Workshop and shared design journeys passed (34 of 34), including the new one that saves a new and
  an existing design while typing.
- Not run: `pnpm verify`, the API suites, the other Playwright specs, Firefox and WebKit, CI. The
  new journey carries no `@smoke` or `@comprehensive` tag: only the "Playwright Matrix" plays it.

2026-11-30, GitHub Actions, commit `418350d` (TTW-283 to TTW-286 together):

- Branch `claude/ttw-286-keep-moderation-on-resave`: `CI` run 46436743844, 19 of 19 jobs green.
- `main`: `CI` run 46440877765, 19 of 19 jobs green; `Playwright Comprehensive` run 46440877809
  green.
- The new typing journey carries neither `@smoke` nor `@comprehensive`: the "Playwright
  Matrix" has not played it on this commit.

## Completion summary

A manual Save now keeps the text being typed on the canvas, for a new and for an existing design;
the auto-save does not interrupt typing. Production code change limited to `WorkshopEditor.tsx`.

Merged into the local `main` and pushed on 2026-11-30; the runs on `main` are green.
