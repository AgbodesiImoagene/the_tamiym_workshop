# TTW-303 — Make the shipping rates of a zone readable in the admin

**Epic:** 8 — Client review delivery\
**Status:** In review\
**Risk:** Standard\
**Blocked by:** None\
**Blocks:** TTW-304 (customer chooses a service level, not yet ticketed: waits for the client)

## Background

On `/admin/shipping/zones/[id]`, changing a rate's priority seems to do nothing, and a rate can look
"cancelled". The quote uses one rate only: the active, in-dates `INTERNAL` rate of the zone whose service
level is `STANDARD` (no caller passes another, `pricing.service.ts` `computeShipping`), with the lowest
`priority` (newest on a tie) (`internal-zone-rate-provider.service.ts`). A rate of another service level
is never used, and the page says nothing about it. "Fee depends on" (TTW-098) exists on edit only,
although the API accepts brackets at creation.

## Proposal

No change to how a quote is computed.

- One shared rule, `quotable-rate.ts` (`quotableRateQuery`), read by the quote and by the admin zone read.
  `GET /admin/shipping-zones/:id` adds `usedForQuotes` on each rate: true for the one rate a quote would use.
- Zone page: "Used for quotes" on that rate; a line on a non-`STANDARD` rate saying it is not offered to
  customers yet; a help text under Priority ("lowest number is used first, among active rates with the same
  service level"); "Fee depends on" and its brackets on the create form, from the same component as the edit
  form (`components/shipping-fee-basis-fields.tsx`).
- Rejected: computing the winner in the browser (a second copy of the rule that could drift).
- Letting the customer choose a service level is a product decision, kept for TTW-304.

## Invariants

- The quote picks the same rate as before for every input.
- The flat fee is charged below the first bracket; a rate without brackets charges its flat fee.
- Only `GET /admin/shipping-zones/:id` gains a field; list and update responses are unchanged.
- UI text in English; theme tokens only.

## Implementation plan

1. Tests first: `quotable-rate.spec.ts` (filter and order of the shared rule; `getZone` marks one rate or none).
2. Extract `quotableRateQuery`; use it in the provider and in `ShippingAdminService.getZone`.
3. Admin: shared `FeeBasisFields`, badge, warning, help text, brackets sent on create.

## Test and observability plan

- Unit: `quotable-rate.spec.ts`, existing `internal-zone-rate-provider` and `shipping-admin` specs.
- Walkthrough in the admin: create a rate with brackets, change priorities, see the badge move.
- No new logs or metrics.

## References

- `apps/api/src/shipping/quotable-rate.ts` — the shared rule.
- `apps/api/src/shipping/shipping-admin.service.ts` — `getZone`.
- `apps/admin/app/admin/shipping/zones/[id]/page.tsx` — the page.

## Acceptance criteria

- [x] `GET /admin/shipping-zones/:id` marks the rate a quote uses (one rate, or none).
- [x] The quote still uses the same rate (provider specs unchanged and green).
- [x] Create form offers "Fee depends on" and sends the brackets.
- [x] Typecheck, lint and related tests pass (evidence below).
- [x] Walkthrough played in the admin (see evidence).

## Out of scope

- Customers choosing a service level → TTW-304, waits for the client's answers.

## Design review

Standard risk, no schema or money change. Blast radius: one admin read and one admin page. The quote
query is rebuilt from the same parts (same where, same order).

## Verification evidence

- `pnpm --filter api exec jest src/shipping src/pricing` → 17 suites, 349 tests passed.
- `pnpm --filter api exec tsc --noEmit`, `pnpm --filter admin typecheck` → no error.
- `pnpm --filter api lint`, `pnpm --filter admin lint` → 0 errors (existing warnings).
- `pnpm openapi:check` → no drift.
- Walkthrough on `http://localhost:3003/admin/shipping/zones/<zone>` (Lagos Mainland): the rate of priority 10
  carried "Used for quotes"; created a STANDARD rate (flat ₦300, priority 5, "By number of items", from 3 items
  ₦250): "Shipping rate added.", the card showed "From 3 items: ₦250", the badge moved to it, the form reset;
  the button stayed disabled while the bracket was empty; deleted that test rate, the badge went back to priority 10.
- `pnpm format:check` → only the local `docs/tickets/ROADMAP.md` (untracked, not touched here).

## Completion summary

Shipped: the "Used for quotes" badge, the priority help text, the non-STANDARD warning, and "Fee depends on"
on the create form. Deviation from the plan: none in scope. One defect found and fixed during the walkthrough
(the bracket block first landed in the "Add coverage area" card). Not played: the non-STANDARD warning on
screen (simple conditional, not exercised with a real EXPRESS rate); no independent review yet; the coverage
diff (`pnpm coverage:diff`) not run. Nothing committed.
