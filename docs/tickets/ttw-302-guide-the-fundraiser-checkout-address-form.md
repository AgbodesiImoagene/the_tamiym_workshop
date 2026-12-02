# TTW-302 — Guide the fundraiser checkout address form like the customer checkout

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Low\
**Blocked by:** None\
**Blocks:** None

## Background

Follow-up of TTW-301 (review of 2026-12-02). The fundraiser checkout of the public site
(`apps/web/app/fundraiser/[slug]/checkout/page.tsx`) has the same problem: the address fields are free
text (country included), every state and LGA can be chosen, and a customer reaches "We don't deliver to
this address yet" only after "Review authoritative quote". Since TTW-301 the API returns `deliverable`
on `GET /geo/states` and `GET /geo/states/:code/lgas`; the web app ignores it.

## Proposal

Same behaviour as the customer checkout (TTW-301), kept small:

- `apps/web/lib/geo.ts`: `deliverable` on the two types, `isDeliverable`, and two pure helpers for the
  form (`lgaFormPatch`, `cityAfterStateChange`).
- Form order State, LGA, City, Address line 1, Address line 2, Postal code, Country. States and LGAs we
  do not deliver to are disabled with "Not delivered yet". Country is fixed to Nigeria, read-only, and is
  what is saved. An empty city, or one filled from the LGA, follows the LGA (and is cleared on a state
  change). A saved address in a non-delivered area is flagged before the quote, and the quote button is
  disabled.
- Also fixes the leftover of TTW-301 for the same rule: a city filled from the previous LGA no longer
  stays after a state change (in this form; the customer checkout keeps its documented nit).
- Rejected: copying the whole customer form component (the two apps keep separate code on purpose).

## Invariants

- The API still refuses an address outside every zone at quote and order time; this only warns earlier.
- The cart, the quote and the order flow are unchanged.
- A list without `deliverable` (older API) is read as delivered.
- UI text in English; theme tokens only.

## Implementation plan

1. Tests first for the pure helpers (`apps/web/__tests__/geo-selection.test.ts`), failing.
2. Helpers in `apps/web/lib/geo.ts`, then the page.

## Test and observability plan

- Unit: `apps/web/__tests__/geo-selection.test.ts`. The page has no component tests in `apps/web`: it
  is checked by hand in the browser when a public fundraiser exists.
- Logs, metrics, traces, and alerts: unchanged.

## Acceptance criteria

- [ ] A state or LGA with no delivery cover is disabled with "Not delivered yet".
- [ ] The country is Nigeria, read-only, and saved as Nigeria.
- [ ] An empty or LGA-filled city follows the LGA.
- [ ] A saved address in a non-delivered area is flagged before the quote.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- The customer checkout (done in TTW-301); changing zone administration.

## Design review

Self-review by the author, 2026-12-02. Low risk: one page and one helper file, no API change.

## Implementation reviews

Not done yet.

## Verification evidence

- Red first: `pnpm --filter web test -- __tests__/geo-selection.test.ts` failed with "is not a function"
  for `isDeliverable` and `lgaFormPatch`.
- After: `pnpm --filter web test` 14 suites, 101 tests pass; `pnpm --filter web typecheck` and
  `pnpm --filter web lint`: no error; `pnpm docs:validate` passes; the page compiles under the dev server
  (`GET /fundraiser/demo/checkout` answers 200).
- Not verified in the browser: the dev database has no public fundraiser, so the form could not be
  reached with a real campaign. The page wiring has no automated test (`apps/web` has no component tests).

## Completion summary

To be written.
