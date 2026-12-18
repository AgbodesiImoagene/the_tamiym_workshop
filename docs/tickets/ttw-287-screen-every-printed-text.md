# TTW-287 — Screen every text the print shop prints

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** High\
**Blocked by:** None (TTW-286 is in `main`, commit `418350d`)\
**Blocks:** None

## Background

Raised on 2026-11-30 by the security review of TTW-286, as an older bypass left out of its scope.

The AI screening and the print copy of an order each choose the texts of a design with their own
rules:

| Rule                | Screening (`designs.service.ts:210`)           | Print copy (`order-item-design-snapshot.ts:258-320`)           |
| ------------------- | ---------------------------------------------- | -------------------------------------------------------------- |
| Text type           | exactly `i-text`, `textbox`, `text`, `IText`   | `layerKindOf`: any case, non-letters ignored (`ITEXT`, `Text`) |
| Legacy `layers`     | read only when `fabricJson.objects` is missing | read when `fabricJson` has nothing to print                    |
| Hidden layer        | screened                                       | not printed                                                    |
| `text` not a string | no fallback unless `null` or missing           | falls back to `content`                                        |

The save-time check accepts every spelling `layerKindOf` accepts
(`design-content.validator.ts:185`, `:390`). So with AI screening on, a text spelled `Textbox`, or
placed in `layers` beside an empty `fabricJson.objects`, can be printed without having been
screened, and the design can end `APPROVED`.

The first case was reproduced by the TTW-286 review with a fake database; the second was read in
the code. Both were reproduced against PostgreSQL before the fix: the design ended `APPROVED` when
another, readable text sat beside the unread one. With the unread text alone, nothing was screened
and the design stayed `PENDING`, which can still be ordered (Q28).

The `content` fallback row is not reachable over HTTP: the save-time check refuses a `text` that is
not a string. Only data stored before that check could look so.

## Proposal

One selection rule, used by both readers.

- `order-item-design-snapshot.ts` exports a pure function that returns the texts of a design
  document, built on the same per-view selection as the print copy.
- `DesignsService.moderateDesign` screens exactly those texts (blank ones skipped, joined with
  `|` as today). The private extraction and its silent `catch` are removed.
- Every side of the document is screened, including a side the product does not have today: the
  product's sides can change between the screening and the order.
- TTW-286 race rule: a save that makes a different set of texts printable (for example unhiding a
  layer) while a person decides counts as a content change, so a stricter screening is not dropped
  (`design-review-decision.ts`). What counts as "same content" for a standing verdict is unchanged (see the deviation in the implementation plan).

Rejected: screening every text of both lists, hidden ones included. It is stricter, but does not
match "the texts the print copy keeps", and flags words that are neither printed nor shown.

Consequence to accept: a hidden text, or a legacy list shadowed by a printable `fabricJson`, is no
longer screened while it stays unprintable. It is screened by the save that makes it printable. It
remains readable in the raw `designData` that a share link returns, although no screen draws it.

## Invariants

- For every document the save-time check accepts, each non-blank text of the print copy, for any
  set of product sides, is in the screened text.
- For the sides of the document, the screened text holds nothing the print copy would drop.
- A verdict in force is lifted by no new path. One TTW-286 rule is narrowed (it can only
  tighten): when a save changes which texts are printed and their screening is stricter than the
  current status, it is recorded even though no text or image changed.
- With AI screening off, nothing leaves the system (TTW-252). One effect differs: an approval given
  while a save that shows or hides words is in flight is replaced by `PENDING`, as already happens
  for any other content change.

## Implementation plan

1. Write failing tests: unit (spellings, `objects: []` + `layers`, parity with
   `buildDesignSnapshot`), the race rule, and an e2e against PostgreSQL.
2. Export the shared selection; use it in `moderateDesign`; adjust the race rule.
3. Update `docs/moderation/ttw-027-interim-policy.md`.
4. Gates, security review, independent implementation review.

Deviation (2026-11-30, after the first reviews): the race rule alone was not enough. The
stricter-screening test now also comes before the "verdict stands" shortcut, so a `FLAGGED` design,
which can still be ordered, becomes `REJECTED` when a save prints a rejected text.

## Test and observability plan

- Unit/component: `designs.service.spec.ts` (what `moderate` receives from `create`, `update`,
  `uploadThumbnail`), a parity spec between the screened texts and `buildDesignSnapshot`,
  `design-review-decision.spec.ts`.
- Integration/e2e: new spec, real PostgreSQL and HTTP, AI replaced by a stub that rejects one word:
  `Textbox`, `ITEXT`, and empty `objects` beside `layers`, on create and on update. Throwaway
  database.
- Failure, retry, and concurrency: a malformed view must not drop the texts of the other views; an
  admin decision during the screening of an unhide.
- Logs, metrics, traces, and alerts: unchanged.

## References

- `apps/api/src/designs/designs.service.ts:210-249` — screening extraction.
- `apps/api/src/orders/order-item-design-snapshot.ts:258-320` — print selection.
- `apps/api/src/designs/design-content.validator.ts:160-189` — accepted spellings.
- `apps/api/src/designs/design-review-decision.ts:61-72` — race rule.
- `apps/api/src/designs/design-content-compare.ts` — "same content".

## Acceptance criteria

- [x] Tests fail before the fix, for the expected reason.
- [x] The screening receives exactly the texts the print copy keeps, for every accepted spelling
      (every side of the document, see "Proposal").
- [x] A banned word in any of the cases above is not `APPROVED`, against PostgreSQL.
- [x] Unit and e2e tests of this change pass on a throwaway database.
- [ ] Required quality gates pass with evidence recorded below: all pass except that neither full
      e2e run was fully green (one unrelated test each time, see below). CI has not run.
- [x] Moderation policy updated.

## Out of scope

- Designs already approved under the old extraction are not screened again (the product is not in
  production).
- Text drawn inside an uploaded image or the thumbnail.
- Campaign text screening.

Raised by the reviews, older than this change, read in the code and not reproduced. No ticket yet:

- Showing words on a `REJECTED` design records nothing and keeps its pending appeal; an appeal is
  not tied to a revision, so approving it approves the current document.
- An admin decision is not tied to a revision either: a save made between the review and the click
  is approved unseen (`designs.service.ts`, `updateModeration`).
- The design name is never screened, a rename keeps the status, and the share page shows it.
- Standard and campaign orders check the design and copy it in two reads without locking the design
  row (`orders.service.ts`): a save committing in between could be printed.
- All texts go to the AI as one string, without size limit: padding, a failed call or words split
  between layers were not tested.
- The share page receives per-character `styles`, which the print copy drops.

## Design review

2026-11-30, written by the implementer before implementation.

- Blast radius: the text sent to the AI by `create`, `update` and `uploadThumbnail`; the TTW-286
  race rule. No schema, API contract or front change.
- Duplication: removes the second copy of the selection rule.
- Risks: a change to the print selection now changes the screening too (wanted; covered by the
  parity spec). Hidden text, see "Consequence to accept".
- Verdict: approved by the product owner on 2026-11-30, before implementation, including the
  hidden-text consequence and the screening of every side.
- Not yet approved by the product owner: the deviation in "Implementation plan" (a `FLAGGED` design
  becomes `REJECTED` when a save prints a rejected text), which narrows a TTW-286 rule.

## Implementation reviews

2026-11-30, first security review (separate agent): **FAIL**. A `FLAGGED` design ignored the
rejection of a text made printable (partly introduced here: hidden texts used to be screened at the
first save). Low: an approval given during a show or hide save is replaced by `PENDING` when
screening is off.

2026-11-30, first independent review (separate agent): **FAIL**, same blocking finding. Non-blocking:
the same race, policy wording, missing cases, a weak assertion.

Fixes: the stricter-screening test now precedes the "verdict stands" shortcut; unit and e2e cases;
the assertion expects `PENDING`; policy and ticket updated. The race with screening off is kept on
purpose (fail-safe, like any content change) and pinned by a unit case.

2026-11-30, second security review: **PASS**. Remaining, low: when the AI call fails, a flagged
design records nothing and those words are not screened again until another change. Added to the
policy.

2026-11-30, second independent review: **PASS**. Non-blocking: owner confirmation of the narrowed
rule (open), the `REJECTED` appeal case (listed above), one missing unit case (added after the
review), and which e2e cases reproduce the original bypass (stated below).

Changed after the second reviews: one unit case and two sentences of the policy. No production code.

## Verification evidence

2026-11-30, local machine, Node 24, PostgreSQL 17, throwaway database
`tamiym_workshop_test_ttw287`, Redis database 7.

Before the fix:

- `designs.service.spec.ts` and `design-review-decision.spec.ts`: 17 failed, 121 passed.
- `design-moderation-printed-text.e2e-spec.ts` (13 cases then): 13 failed. The 10 spelling and
  `layers` cases (create and update) are the reproduction of the bypass: status `APPROVED`,
  expected `REJECTED`. The 3 others failed because hidden words were still read.
- With the extraction fixed but not the race rule: 2 unit cases and the e2e race case failed.
- With the race rule but not the shortcut fix (the reviews' finding): 6 unit cases and the 3 e2e
  flag cases failed (`FLAGGED`, expected `REJECTED`).

After:

- `jest src/designs src/orders/order-item-design-snapshot`: 11 suites, 291 passed (one decision case
  added later: `design-review-decision.spec.ts`, 44 passed).
- New e2e spec with the other design moderation, appeal and order specs: 6 suites, 66 passed.
- `pnpm --filter api test:coverage`: 203 suites, 3236 passed; ratchet passed (lines 86.86%); diff
  coverage against `main` 14 of 14 changed lines.
- `pnpm format:check`, `pnpm docs:validate`, `pnpm openapi:check`, `pnpm --filter api typecheck`
  passed; api `lint` 0 errors, 14 warnings, none in a file of this change.
- Full API e2e, database recreated and seeded with `seed:e2e`: 84 suites, 670 of 671 passed. The
  failure, `address-deactivated-lga` (404 instead of 201), passed in the earlier full run. The
  earlier run (before the review fixes) was 667 of 668, failing `admin-product-surcharges`
  ("concurrent writes"), which passed in the second. Both files then passed alone twice, 23 of 23.
  Neither touches designs or moderation; the cause of the two failures was not investigated.
- Not run: Playwright, `pnpm verify` as a whole, CI.

## Completion summary

The screening and the print copy share one selection (`printableTextsOf`,
`order-item-design-snapshot.ts`). The private extraction and its silent `catch` are gone. A save
that changes which texts are printed counts a stricter screening over a standing flag and over a
decision taken meanwhile. No schema, API contract or front change.

Left to do: owner confirmation of the narrowed TTW-286 rule, commit, merge into `main`, CI.
