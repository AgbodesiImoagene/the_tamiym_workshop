# TTW-242 — Make the places of a shipping zone unambiguous

**Epic:** 8 — Client review delivery\
**Status:** Implemented, awaiting independent review\
**Risk:** High\
**Blocked by:** None\
**Blocks:** None

## Background

Raised by the user on 2026-11-21 while explaining shipping zones to the client (TTW-086, TTW-098, `docs/runbooks/shipping-zone-coverage.md`). Zones are created by the client's own team in the admin; states and LGAs already exist in the database (`prisma db seed`).

Today, which zone an address falls into depends on a `priority` number, and nothing keeps two admins from contradicting each other:

- A state rule (`ADMIN1`) matches every address in that state, whatever its LGA (`shipping-destination-resolver.service.ts`, `case ShippingRuleMatchType.ADMIN1`). So a state in a zone already covers all its LGAs.
- An LGA rule (`ADMIN2`) can be put in another zone than its state. It then wins, but nothing on screen says so.
- Through the areas route the priority is 100 for an LGA and 200 for a state (`shipping-admin.service.ts`, around line 332). Through the rule form the priority defaults to 100 for both (`apps/admin/app/admin/shipping/zones/[id]/page.tsx`, `useState('100')`), so a state and an LGA tie, and the oldest rule wins (`orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }]`).
- The same state or LGA can be in two active zones. Only `@@unique([zoneId, countryCode, matchType, matchValue, matchContext])` exists, which is per zone.

The risk: another admin puts a place in a second zone, the price of that place changes silently, and nobody can tell why.

Confirm each point against current `main` before designing: the code may have moved.

## Proposal

Decision by the user, 2026-11-21: keep the possibility of a different price for an LGA inside a state, but make it visible and impossible to do by accident.

1. **One place, one zone.** A state (`ADMIN1`) or an LGA (`ADMIN2`) can be in at most one **active** zone. A second one is refused with 409 and a stable code (for example `SHIPPING_PLACE_ALREADY_IN_ZONE`) that names the zone. Enforced by the database as well as the service (partial unique index on active rules and areas, or an equivalent the design review chooses; a rule on an inactive zone does not count). Concurrent writes must not both succeed.
2. **A fixed order instead of a priority.** The LGA wins over its state, always. The match order is decided by the kind of place (most specific first), not by an editable number. The resolver stops sorting zone rules by `priority`.
3. **The admin no longer sees or edits a priority for zone rules.** Remove the field from the rule form and the rule list, and from the rule DTOs (the project is not in production, so no compatibility layer). The column stays unless the design review finds a reason to drop it.
4. **Exceptions are visible, and computed, never typed.** On the zone screen, an LGA whose state is in another zone carries a label such as "Exception: the state of Lagos is in zone Lagos". On the zone that holds the state, a line says "1 LGA has a different price (Lagos Island, zone Île de Lagos)". Derived from the data, so it cannot go stale.
5. **Adding an exception asks for a confirmation.** Adding an LGA to a zone other than its state's shows "This LGA will have a different price from the rest of its state. Confirm?". The API refuses it unless the request carries an explicit acknowledgement (same pattern as `SHIPPING_COVERAGE_WOULD_BE_LOST` in `shipping-admin.service.ts`).
6. **Existing data.** The project is not in production. A migration or script lists any place already in two active zones and the design review decides whether to refuse the migration or deactivate the duplicate, never to pick one silently.
7. Update `docs/pricing-strategy.md` (shipping step) and `docs/runbooks/shipping-zone-coverage.md` (how to make an exception, what the labels mean).

Rejected alternatives:

- No exception at all (an LGA is always in its state's zone): simpler, but the client then cannot price one LGA differently.
- A free-text note typed by the admin: it goes stale as soon as someone moves the LGA.
- Keeping the priority and warning on ties: it still lets two admins contradict each other.

## Probe results (2026-12-02)

After the user noticed that the same state and LGAs can be put in a second zone with no warning, 16 probes were run against real Postgres (production `AppModule`, synthetic states, LGAs and zones). Each recorded what the code does today. All 16 behaved as listed. The probe file was removed from the repository, because it describes the current behaviour and would break when this ticket lands; its cases are the starting point of the tests below.

Confirmed, and already covered by the proposal above:

- **P1** The same state goes into a second active zone with no warning and no refusal.
- **P2** With a state in two zones, the **older** zone silently wins (same priority 200, oldest rule first).
- **P5** An LGA exception added through the **rule form** (priority 100 for both kinds) loses to the older state rule: the exception is silently ignored. Through the areas route (state 200, LGA 100) it works (**P4**).
- **P9** Two admins adding the same state to two zones at the same time both succeed (no database constraint).
- **P14** An editable priority lets any admin override another zone (priority 0) with no trace.

New blind spots, **not** in the proposal above (to add to this ticket, or to split off):

- **P3, P12, P13 — the price moves with no warning when a zone changes.** Deleting the older zone, removing its area, or **reactivating** an old zone moves the price of the place to the other zone silently. The coverage-loss guard (TTW-097) only warns when a state would lose delivery, not when it changes zone. Proposal point 1 says "a rule on an inactive zone does not count", so **reactivating a zone must be refused (409 naming the zone) when one of its places is held by another active zone**, and deleting or deactivating a zone should list the places that will move.
- **P6 — the resolver ignores rates.** A zone that matches but has no active rate (all switched off) hides a second zone that could quote: the address is refused ("we don't deliver") although a zone with a rate covers it. With one place, one zone this shrinks to the existing refusal, but the zone screen should say "no active rate: customers here are refused".
- **P7 — a hidden second path.** Deleting a rule but not its area leaves a legacy area (`ShippingZoneArea`) that the resolver still uses (`LEGACY_NIGERIA_AREA`): customers can still order, while the zone screen shows no rule and the coverage guard (rules only) does not count it. Rule and area should be kept together, or the legacy fallback removed.
- **P8 — duplicate zone names.** Two zones can have the same name, so a message that names a zone ("already in zone Lagos") would be ambiguous. Make names unique (case-insensitive).
- **P10, P11 — CITY and postal rules.** A CITY rule without a state matches that city name in **every** state; a CITY rule (priority 100) beats a state rule (200) of another zone. The uniqueness rule must also cover CITY, `POSTAL_CODE` and `POSTAL_PREFIX` rules, or they must require a state.
- **P16 — a state with an area but no rate** looks configured to an admin (the area exists) while every order is refused.
- **The admin screen says nothing.** `apps/admin/app/admin/shipping/zones/[id]/page.tsx` has no message about a place held by another zone: the area picker should label such states and LGAs "In zone X" and disable them.

Checked and safe: **P15** two LGAs with the same name in two states never mix up (Nigerian rules carry the parent state, and the areas route sets it).

## Invariants

- An address matches at most one active zone, so the same address always gets the same fee.
- An LGA in a zone different from its state's is always an acknowledged, visible exception.
- Deactivating a zone, a state or an LGA keeps the existing refusals (`SHIPPING_ADDRESS_NOT_COVERED`, `ADDRESS_STATE_NOT_DELIVERABLE`) and the coverage-loss guard.
- Orders already placed keep the shipping fee they were created with.
- Schema changes go through `prisma migrate dev`, never hand-written.

## Implementation plan

1. Start `codex/ttw-242-make-shipping-zone-places-unambiguous` from current `main`, in its own worktree.
2. Confirm the finding against the current code, and update this ticket if it moved.
3. Record the design review below before implementing (schema and admin privileges, risk High).
4. Write the tests first and show them failing for the right reason.
5. Implement in small steps: database constraint and migration, service refusals, resolver order, DTOs, admin screen labels and confirmation. Record any deviation here.
6. Update Swagger and regenerate contracts with `pnpm openapi:generate`.
7. Run the gates, record exact results below, and obtain the independent review for this risk level, with a security review for the admin routes.

## Test and observability plan

- Unit: the resolver picks the LGA zone over the state zone without any priority; a state and an LGA created through either route never tie.
- Integration/e2e, real Postgres: a second active zone for the same state or LGA is refused; two concurrent creations leave exactly one; an exception without acknowledgement is refused and with it accepted; deactivating a zone frees its places; the coverage-loss guard still works.
- Admin: the exception label and the confirmation appear; the priority field is gone from the rule form; a Playwright journey creates a state zone, then an LGA exception.
- Logs, metrics, traces, and alerts: audit entry for every rule or area change as today; no addresses or personal data in logs.

## References

- `apps/api/src/shipping/shipping-destination-resolver.service.ts` — rule matching and order.
- `apps/api/src/shipping/shipping-admin.service.ts` — areas, rules, priority 100/200, coverage-loss guard.
- `apps/api/prisma/schema.prisma` — `ShippingZoneRule`, `ShippingZoneArea`.
- `apps/admin/app/admin/shipping/zones/[id]/page.tsx` — rule form and zone screen.
- `docs/runbooks/shipping-zone-coverage.md` — admin handover.
- `AGENTS.md`, `CLAUDE.md` — workflow and technical rules.
- `docs/tickets/ROADMAP.md` — order, batches and open client decisions.

## Acceptance criteria

- [x] A state or LGA cannot be in two active zones, from the API or the admin, even under concurrent requests.
- [x] The LGA wins over its state without any priority setting.
- [x] An LGA exception is labelled on both zone screens and needs a confirmation to create.
- [x] Items 8 to 14 above (reactivation refused, price changes listed, zone without rate ignored, no legacy area, unique names, city/postal need a state, "In zone X" labels).
- [x] The priority field is gone from the zone rule form, DTOs and list.
- [x] Swagger, shared contracts, migrations and docs are updated where applicable.
- [x] Required quality gates pass, with evidence recorded below.

## Out of scope

- Priority between several rates of one zone → TTW-243.
- Rules by city or postal code (`CITY`, `POSTAL_CODE`, `POSTAL_PREFIX`): the design review checks whether the admin offers them and records what to do; they are not changed here unless they break the invariant above.
- Creating states and LGAs: they come from `prisma db seed`. Checking that the production release runs that seed is a separate point to verify.

## Probe confirmation and additions (2026-12-02, approved by the user the same day)

All 16 probes (real Postgres, current `main`) were re-run and pass, so each finding is confirmed: same state or LGA in two active zones with no warning (P1, P9 under concurrency), oldest zone wins silently (P2), the price moves when a zone is deleted, retired or reactivated (P3, P12, P13), an exception made through the rule form is ignored because both priorities are 100 (P5), the priority is editable (P14), a zone without an active rate hides a working zone (P6), a legacy area keeps delivering after its rule is deleted (P7), duplicate zone names (P8), a `CITY` rule without a state matches everywhere (P10, P11).

Existing dev data (`tamiym_workshop_dev`): one LGA is in two active zones ("Une zone teste" and "Lagos Mainland"). No duplicate zone names. The migration must list it and stop; it must not choose.

Additions to the scope above (items 8 to 14, approved by the user on 2026-12-02):

8. **Reactivating a zone is refused** with 409 (`SHIPPING_PLACE_ALREADY_IN_ZONE`, naming the zone) when one of its places is held by another active zone.
9. **Deleting or deactivating a zone lists the places that will change zone** (and the zone that takes over), using the same acknowledgement as `SHIPPING_COVERAGE_WOULD_BE_LOST`.
10. **A zone without an active rate** no longer hides another zone: the resolver ignores zones with no active, in-window rate (decision to confirm: ignore, or refuse to save such a zone's places).
11. **The legacy area path**: a rule and its area are always created and deleted together in one transaction, and the resolver's `LEGACY_NIGERIA_AREA` fallback is removed (alternative: keep it). Recommended: remove.
12. **Zone names are unique, case-insensitive** (409 with a stable code).
13. **The uniqueness covers `CITY`, `POSTAL_CODE` and `POSTAL_PREFIX`**: the admin form offers them today, so either they require a state and are unique per (state, value), or the admin stops offering them. Recommended: require a state, unique per place.
14. **The zone screen** labels each state and LGA "In zone X" and disables those already held by another active zone.

Technical proposal (a partial unique index cannot look at the zone's `isActive` in another table): add a nullable `activePlaceKey` column on `ShippingZoneRule` with `@unique`, filled only while the rule and its zone are both active, and a `nameKey` (lower-case) column with `@unique` on `ShippingZone`. Both columns go through `prisma migrate dev`, and the service keeps them in step. A concurrent second write fails on the unique constraint (P2002) and becomes a 409. If the user prefers a real partial index, it needs a hand-edited migration (`--create-only`).

## Design review

Risk High (schema, admin privileges, pricing). Decisions, recorded before the code:

- **Database constraint.** A partial unique index cannot look at the zone's `isActive` (another table) and `prisma migrate dev` cannot generate one. So `ShippingZoneRule.activePlaceKey` (nullable, `@unique`) holds the place key (`country|kind|value|context`, normalised) only while the rule AND its zone are active; `ShippingZone.nameKey` (nullable, `@unique`) holds the lower-cased name. Both come from `prisma migrate dev` (`20261202145427_ttw242_one_place_one_zone`), nothing hand-written. Postgres treats NULLs as distinct, so inactive rules do not collide. The service keeps the key in step on every write; the resolver does not read it.
- **Concurrency.** The service checks first (friendly 409 naming the zone), then writes; two requests that both pass the check are stopped by the unique index (P2002, transaction rolled back), and the loser is turned into the same 409. Every rule/area write locks the zone row (`SELECT … FOR UPDATE`) so a rule written while its zone is being switched off cannot keep a stale key.
- **Existing data.** No data migration inside the migration (a hand-edited migration is not allowed). `pnpm --filter api shipping:backfill-place-keys` (dry run, `-- --apply` to write) fills the two columns, and lists any place held by two active zones or any duplicate name, writes nothing and exits 1 in that case. In dev data it finds one: an LGA in "Une zone teste" and "Lagos Mainland".
- **Match order.** Fixed by the kind of place: postal code, longer postal prefix, postal prefix, city, LGA, state. No priority; the `priority` column of zone rules stays in the table (unused, omitted from API responses and DTOs). The priority of rates is untouched (TTW-243).
- **Exceptions.** Confirmed with `acknowledgePriceChange=true` (a second flag next to `acknowledgeCoverageLoss`), in both directions (adding an LGA whose state is elsewhere; adding a state while its LGAs are in other zones). Removing, switching off or deleting something that holds an exception lists the LGAs that fall back to their state's zone (`SHIPPING_PLACES_WOULD_CHANGE_ZONE`).
- **CITY / POSTAL rules** require a state (`matchContext`), are unique per (state, value), and the resolver now requires the state to match for postal rules too. They are more specific than an LGA by the fixed order and need no confirmation (recorded as a possible follow-up).
- **Legacy area.** The resolver fallback is removed; `createArea`/`deleteRule` keep the rule and area together.
- **Zone without an active rate.** The resolver ignores it (rate active and inside its dates, any provider), so the `NO_RATE` log now appears only when a zone has rates that cannot quote.
- **Security.** Routes stay under `JwtAuthGuard` + `RolesGuard` (ADMIN). No new route. 409 bodies carry zone and place names only, no personal data; audit entries are unchanged.

## Implementation reviews

Pending: an independent review (fresh session or `/code-review`, with a security look at the admin routes) has not been run yet. Points worth a reviewer's attention: the `FOR UPDATE` zone lock plus the global coverage advisory lock (order of locks: coverage lock first, then zone row, in `updateRule`/`updateZone`); `rethrowRace` after a P2002; the migration applied to the shared test database.

## Verification evidence

Run from the worktree on 2026-12-02 (shared `tamiym_workshop_test` database migrated with `migrate deploy`; Playwright on a throwaway `…_ttw242` database, ports 4001/4003, `REDIS_DB=9`, dropped afterwards).

- Probes before the change: the 16 probes of "Probe results" all passed on `main`, i.e. the problem was real. They were not committed.
- Unit tests first, red then green: `shipping-place-key.spec.ts` (module missing) and `shipping-destination-resolver.service.spec.ts` (6 of 7 red) before the code. The real-Postgres suite `apps/api/test/shipping-zone-one-place.e2e-spec.ts` (26 tests: sequential and concurrent duplicates, 2 and 10 simultaneous creations, exceptions both ways, reactivation, deactivation/deletion lists, names, city/postal, no legacy area, rate-less zone) was written after the schema and passed on its first run; it was not run red against the old code, the probes record the old behaviour instead.
- `pnpm --filter api test`: 209 suites, 3317 tests pass.
- API e2e (real Postgres): `shipping-zone-one-place` 26/26; the existing shipping, pricing, order, checkout and address suites pass (253 tests, after the three e2e files below were updated; 3 address-default tests failed once while another run was using the same database, and passed alone).
- Playwright (`tests/e2e/admin/shipping-zone-one-place.comprehensive.spec.ts`, 3 tests): state labelled "In zone X", whole state cannot be added, LGA exception announced then confirmed, label on both zones, "1 LGA has a different price", removal asks first, LGA of another zone disabled, API 409 names the zone. Whole `tests/e2e/admin/` folder: 122 passed, 1 failed: `admin-mfa.smoke` got 429 from the login rate limit when everything ran in one go (not related to shipping, not re-run).
- `tsc --noEmit` api, admin, app, web: clean. `pnpm --filter api lint`, `pnpm --filter admin lint`: 0 errors (warnings were there before). `pnpm --filter @tamiym/types typecheck`, `pnpm playwright:validate`, prettier on the changed docs and tests: clean.
- `pnpm openapi:generate` run; `docs/openapi/openapi.json` and `packages/types/src/openapi.generated.ts` updated.
- Backfill script tried on a copy of the dev database: lists the duplicate and writes nothing (exit 1); after the duplicate was fixed in the copy, `--apply` wrote the keys and a second run reported 0 changes.

## Deviations from the proposal

- **No rule form exists in the admin.** The ticket (and the probe notes) said the rule form defaults the priority to 100; the `useState('100')` is the **rate** form. Rules are only created through areas, so the screen change is: no "Priority" on the rule list. The rate priority stays.
- **States are labelled, not disabled.** A state held by another zone stays selectable in the picker (an LGA exception starts from it); "Add coverage area" is disabled for the whole state and a note says why. LGAs held by another active zone are disabled.
- **Existing tests changed because the behaviour changed on purpose**: unit specs and three API e2e files (`shipping-rule-deactivated-state/-lga`, `address-country-and-text-hardening`) used `priority` as the field to edit (now refused as an unknown field), so they edit `isActive` instead; the unit mocks gained the new calls; the Playwright area picker spec accepts the "— In zone …" suffix on Lagos, which the seeded zone holds. `shipping-destination-resolver.service.spec.ts` lost the "legacy area fallback" test (replaced by one that checks there is no fallback). No test was skipped or weakened otherwise.
- The e2e seed gained the state Ebonyi with two LGAs (`seed-e2e-dummy-data.ts`) for the Playwright journey.
- **Not applied to the shared dev database.** Run `pnpm --filter api exec prisma migrate deploy`, then `pnpm --filter api shipping:backfill-place-keys`: it will stop on the "Lagos Mainland" / "Une zone teste" LGA until one of them is removed in the admin screen.

## Review fixes (2026-12-02, `/code-review high`, 7 findings, all fixed)

- Admin dialog: a coverage warning that follows a confirmed price warning no longer shows the old price text.
- Resolver and coverage guard share one rate filter (`quotableZoneRateFilter`), so they cannot disagree.
- Coverage guard: a state whose zone goes is reported lost even if an LGA exception still delivers (keys `LA` and `LA#lga`); this was a limit before TTW-242 that exceptions make visible.
- `rethrowRace` only re-checks places that carry a key, so an inactive duplicate is no longer reported as held by another zone.
- `acknowledgePriceChange` is documented and read only on the zone, area and rule routes, not on rate routes.
- Start-up check (`ShippingPlaceKeysCheck`) logs an error when active rules or zones have no key yet.
- Tests added: 3 in `shipping-zone-one-place.e2e-spec.ts`, 3 for the start-up check, one resolver assertion. Mutation check for the tests-first remark: with the key writes replaced by `null` in the service, 13 of the 29 integration tests fail; restored, 29 pass.
- Not re-run after these fixes: Playwright (only a dialog text change on the admin page; typecheck and lint clean).

## What is left

- Independent review (see above), then commit and release steps by the user (nothing committed or pushed).
- Possible follow-up: confirmation for city/postal rules that override a state (today they win silently by the fixed order, only unique per place).

## Completion summary

One place is now in at most one active zone, enforced by unique keys in the database and checked in the service with a 409 that names the zone; the LGA always wins over its state without any priority; exceptions are confirmed, labelled on both zone screens and listed when they would change; reactivation, deactivation and deletion warn or refuse; zone names are unique; city and postal rules need a state; the legacy area path is gone. Pending: independent review and the dev database migration plus backfill.
