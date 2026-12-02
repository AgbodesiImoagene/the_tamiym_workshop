# TTW-301 — Guide the checkout address form so a customer cannot pick a state we do not deliver to

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** None

## Background

Reported by the product owner on 2026-12-02 on `/dashboard/checkout`. The address fields are free
text (street, city, country) and the state and LGA lists offer every state, so a customer reaches
"We don't deliver to this address yet" only after "Review quote". The error is the intended answer of
TTW-086 (the client asked to reject addresses outside every zone, Q22). In the dev database a single
zone exists (Adamawa, one LGA), so almost every address is refused. The saved address seen on
2026-12-02 had State Ekiti, LGA Efon, City Abuja, phone +225: the form gave no hint that these do not
go together or that Ekiti is not delivered.

## Proposal

Choices made by the product owner on 2026-12-02: grey out the zones we do not deliver to (not hide
them); fixed country; city tied to the LGA; guided order State > LGA > City > Street.

- API: `GET /geo/states` and `GET /geo/states/:code/lgas` also return `deliverable: boolean`. A state is
  deliverable when an active zone that has an active INTERNAL rate covers all of it or one of its LGAs
  (ADMIN1 or ADMIN2 rule, or a legacy zone area). An LGA is deliverable when its state is covered as a
  whole or the LGA is covered. The lists themselves do not change.
- Form: order State, LGA, City / area, Street. Non-deliverable states and LGAs stay in the list,
  disabled, with "Not delivered yet". Country is fixed to "Nigeria", read-only, with a short note. "City
  / area" is prefilled with the LGA name when empty and stays editable. Short help text under the fields.
- A saved address in a zone that is not deliverable shows the message at once, before the quote.
- Limits, documented: zones defined only by city or postal code (CITY, POSTAL_CODE rules) are not seen
  by this flag; the quote stays the authority.
- Rejected: external address autocomplete (needs a paid third-party service and a key).
- Out of scope: the same form in `apps/web` (fundraiser checkout) → a separate ticket.

## Invariants

- The API still refuses an address outside every zone at quote and order time (TTW-086); this ticket only
  warns earlier.
- `GET /geo/*` still returns every active state and LGA, with the same `code`/`id`/`name`.
- UI text in English; theme tokens only; no hard-coded colours.

## Implementation plan

1. Tests first (API unit for `GeoService`, checkout component), failing.
2. API: `deliverable` in `GeoService` and the two DTOs; `pnpm openapi:generate`.
3. App: form order, disabled options, fixed country, city prefill, saved-address warning.
4. Docs: shipping coverage note; this ticket's evidence.

## Test and observability plan

- Unit: `apps/api/src/geo/geo.service.spec.ts`.
- Component: `apps/app/__tests__/checkout/checkout-page.test.tsx`.
- Integration/e2e: `apps/api/test/geo-reference.e2e-spec.ts` still passes.
- Logs, metrics, traces, and alerts: unchanged.

## Acceptance criteria

- [ ] A state or LGA with no delivery cover is shown disabled with "Not delivered yet" and cannot be chosen.
- [ ] The country is "Nigeria" and cannot be edited.
- [ ] City / area is prefilled from the LGA and can be edited.
- [ ] A saved address in a non-delivered zone is flagged before "Review quote".
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- The fundraiser checkout form in `apps/web`; address autocomplete; changing zone administration.

## Design review

Self-review by the author, 2026-12-02. Blast radius: two read-only geo routes (additive field), one page.
Risk: the flag must follow the same cover the resolver uses (`ShippingDestinationResolver`), otherwise
the form could grey a zone that is delivered. Mitigation: it reads the same rules and areas, only with
active zones and rates; the quote stays authoritative.

## Implementation reviews

2026-12-02, `/code-review` (medium, same session, so not fully independent): 4 findings. Fixed: the
`deliverable` flag now matches state codes, LGA ids and names like the resolver, and offers everything when
a rule cannot be placed (postal code, unknown name), so a delivered area is never blocked; the address is
saved with country Nigeria, as the form shows. Left on purpose: a city filled from an earlier LGA stays
after a state change; no cache on the cover queries.

## Verification evidence

- Red first: `pnpm --filter api test -- src/geo` 8 of 10 failed before the change; the app checkout
  suite had 7 new tests failing before the change.
- After: `pnpm --filter api test -- src/geo` 10 pass; `pnpm --filter app test` 79 suites, 868 tests pass
  (the existing checkout tests were not edited); `pnpm --filter api test:e2e -- test/geo-reference.e2e-spec.ts`
  6 pass (two assertions updated for the new `deliverable` key).
- `pnpm --filter api typecheck`, `pnpm --filter app typecheck`: no error. `pnpm --filter api lint` and
  `pnpm --filter app lint`: 0 errors. `pnpm openapi:check`, `pnpm docs:validate`: pass.
- Browser, 2026-12-02 (API rebuilt and restarted on this branch, account user@mail.com, one dev zone:
  Adamawa / Ganye): saved address Ekiti / Efon shows "We don't deliver to this area yet…" at once and
  "Review quote" is disabled; Lagos and Abuja are greyed "Not delivered yet"; in Adamawa only Ganye is
  selectable; after choosing Ganye the warning disappears and "Review quote" is enabled; Country is
  "Nigeria", read-only.
- After the review fixes: `pnpm --filter api test -- src/geo` 14 pass; `pnpm --filter app test` 869 pass;
  typecheck, lint, e2e `geo-reference` (6), `openapi:check` and `docs:validate` pass.
- Not verified: a full quote and order to an address that is in the delivered zone (the test cart held a
  made-up variant); the Playwright journeys; a mobile layout.

## Completion summary

To be written.
