# TTW-303 — Make the shipping rates of a zone readable in the admin

**Epic:** 8 — Client review delivery\
**Status:** In review\
**Risk:** Standard\
**Blocked by:** None (TTW-243 and TTW-153 build on it; see "Review fixes")\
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

> TTW-153 later changed two things this ticket built: the mark is now per service level and named `offeredAtCheckout`
> (it replaces `usedForQuotes` and `serviceLevelQuoted`), and the "Not offered to customers yet" warning is gone,
> because customers now choose between every active service level.

## Review fixes (independent review of ac29320, 2026-12-02)

The review found 7 points. Each is handled as follows.

1. **Overlap with TTW-243 (important).** TTW-243 (scoped, blocked by TTW-242) removes the priority from the
   admin. Decision: keep what TTW-303 added, because it is true and useful today, and record in TTW-243 what it
   must remove or keep afterwards ("Already landed by TTW-303"). Only the priority help text is thrown away
   later. TTW-243 stays the root fix for the original confusion, and is the foundation of TTW-153.
2. **Silent disabled button.** The create form now shows the reason (`role="alert"`) when the brackets are not
   valid.
3. **Mocked-only tests.** Added `apps/api/test/shipping-rate-quoted-mark.e2e-spec.ts` (real Postgres): lowest
   priority wins among active, in-date STANDARD rates; inactive, future, expired and EXPRESS rates are never
   marked; a tie goes to the newest rate; the quote provider returns the very rate that is marked; no rate is
   marked when none can be quoted; the zone list and the zone update carry the mark.
4. **Swagger.** The descriptions of the zone read and list now name `usedForQuotes` and `serviceLevelQuoted`.
5. **Playwright.** A third test in `shipping-rate-brackets.comprehensive.spec.ts` creates a rate with brackets from
   the screen, checks the badge and the quote, and checks the EXPRESS warning. The manifest entry is updated.
6. **Hard-coded STANDARD in the admin.** The API now returns `serviceLevelQuoted` per rate; the page reads it
   instead of comparing with `'STANDARD'`.
7. **Mark only on the zone read.** `usedForQuotes` and `serviceLevelQuoted` are now on the zone read, the zone
   list and the zone update (one private helper, `markQuotedRates`).

Test plumbing changed, not weakened: in `shipping-admin-corrections.service.spec.ts` the Prisma mock gained
`shippingRate.findFirst` and the updated zone gained `rates: []`, because `updateZone` now reads the quoted rate.
No assertion was removed or relaxed.

## Second review fixes (independent review of d0561cd, 2026-12-02)

1. **Deactivated zone (important).** No rate is marked "Used for quotes" on a deactivated zone, since the quote
   resolver only reaches active zones (`zone: { isActive: true }`). Unit and real-Postgres tests added.
2. **Field name.** `offeredToCustomers` was true for any STANDARD rate, even a switched-off one. It is renamed
   `serviceLevelQuoted`: true when quotes ask for that rate's service level, nothing more.
3. **One query, best effort.** `markQuotedRates` takes a list of zones and reads the quoted rates in one query
   (the zone list no longer does one query per zone). On a zone update, a failed read marks nothing and logs a
   warning instead of reporting an error for a change that is already saved.
4. **Playwright.** The new test no longer needs the shared state Yobe (it creates no area and reads the marks from
   the admin API), so the file's tests run in parallel again; the `serial` mode is removed.
5. **Existing tests.** The only edit to the two TTW-098 tests is the scope of one locator (the menu of the rate
   being edited); it is recorded here for the owner to confirm.
6. **Docs.** The index keeps "In progress" (its validator has no "In review" state; the ticket file says "In review"), `docs/runbooks/shipping-zone-coverage.md` (badge and warning) and the roadmap risk of
   TTW-153.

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
- After the review fixes: `jest src/shipping src/admin src/pricing` → 36 suites, 448 tests passed; `test:e2e`
  (`shipping-rate-quoted-mark`, `shipping-rate-brackets`, `shipping-zone-*`) → 4 suites, 27 tests passed (real
  Postgres); api and admin typecheck clean; lint 0 errors; `pnpm openapi:generate` then `pnpm openapi:check` passed;
  `docs:validate` and `playwright:validate` passed; `playwright test --list` compiles the new test.
- On screen after the review fixes (dev admin, zone "Lagos Mainland"): choosing "By number of items" and adding an
  empty bracket shows "Fill in every bracket." and keeps "Add shipping rate" disabled; going back to "Flat fee
  only" removes the message. A new EXPRESS rate (₦9,000, priority 1) showed "Not offered to customers yet. Quotes
  only use the STANDARD service level." and took no "Used for quotes" mark, which stayed on the STANDARD rate of
  priority 10; the test rate was deleted afterwards.
- Playwright (production builds, throwaway database `tamiym_workshop_test_ttw303` with its own Redis, dropped
  afterwards): `playwright test tests/e2e/admin/shipping-rate-brackets.comprehensive.spec.ts --project=setup
--project=chromium-admin` → 13 passed, twice in a row, including the new TTW-303 test; the two other admin
  shipping specs (`shipping-zone-area-picker`, `shipping-zone-corrections`) → 15 passed (with setup). Playwright
  found two real consequences of the change, fixed here: (1) the create form now has its own "Fee depends on"
  menu, so the two TTW-098 tests, which looked for that menu on the whole page, matched two menus; only the scope of
  their locator changed (the menu of the rate being edited), no assertion was touched; (2) the new test and the
  TTW-098 test both put a zone on Yobe, so run in parallel a quote could land on either zone; the tests of this
  file now run one by one.
- After the second review fixes: `jest src/shipping src/admin src/pricing` → 36 suites, 451 tests passed; real
  Postgres `test:e2e` (`shipping-rate-quoted-mark`, `shipping-zone-admin`, `shipping-rate-brackets`) → 3 suites,
  23 tests passed (includes the deactivated-zone case); api and admin typecheck clean; lint 0 errors;
  `openapi:generate` then `openapi:check`, `docs:validate`, `playwright:validate` passed. Playwright on production
  builds with a throwaway database (dropped afterwards): the three admin shipping specs
  (`shipping-rate-brackets`, `shipping-zone-corrections`, `shipping-zone-area-picker`, with setup) → 18 passed,
  twice in a row, tests running in parallel again.
- `pnpm format:check` → only the local `docs/tickets/ROADMAP.md` (untracked, not touched here).

## Completion summary

Shipped: the "Used for quotes" badge, the priority help text, the non-STANDARD warning, and "Fee depends on"
on the create form. Deviation from the plan: none in scope. One defect found and fixed during the walkthrough
(the bracket block first landed in the "Add coverage area" card). Not played: the non-STANDARD warning on
screen (simple conditional, not exercised with a real EXPRESS rate); no independent review yet; the coverage
diff (`pnpm coverage:diff`) not run. Nothing committed.
