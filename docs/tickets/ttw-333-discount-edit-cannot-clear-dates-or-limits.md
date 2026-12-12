# TTW-333 — Let an admin clear a discount's dates and limits when editing it

**Epic:** Admin console  
**Status:** In review (implemented; screen path in a browser and independent review not done yet)  
**Risk:** Standard  
**Blocked by:** None  
**Blocks:** None (TTW-331 slice 2 edits the same `update` method: see Coordination)

## Background

Found while designing TTW-331. When an admin edits a discount (`PATCH /admin/discounts/:id`) and empties **Starts at**, **Ends at**, **Max redemptions** or **Minimum order amount**, the save succeeds (200) and the old value stays. No error, no sign on screen. The admin believes the discount no longer expires; it still does.

There are three places that each lose the "empty" intent:

1. **Admin screen.** `apps/admin/app/admin/pricing/discounts/page.tsx:222-234` sends `undefined` for an empty field (`fromDateTimeInput` returns `undefined`, `form.x ? Number(..) : undefined`). `undefined` disappears in JSON, so the API cannot tell "empty it" from "do not touch it". The client types in `apps/admin/lib/pricing.ts:93-118` do not allow `null` either.
2. **Controller.** `apps/api/src/admin/admin-discounts.controller.ts:105-123` turns a falsy `startAt`/`endAt` into `undefined`, and `dto.maxRedemptions ?? undefined` / `dto.currency ?? undefined` turn `null` into `undefined`.
3. **Service.** `apps/api/src/discounts/discounts.service.ts:438-440` does `data.startAt ?? undefined` (same for `endAt`, `maxRedemptions`). Prisma skips `undefined`, so even a `null` that reached here would be dropped. `minOrderAmount` is passed through, so a `null` would work there, but nothing upstream ever sends one. The same `?? undefined` exists on creation (`discounts.service.ts:338-340`) but is harmless there: a new row has nothing to clear.

The DTO (`apps/api/src/admin/dto/update-discount.dto.ts`, `PartialType` of the create DTO) already lets `null` through on every field (`@IsOptional()` accepts `null`), including the ones that must never be empty (see below).

## Proposal

Rule for `PATCH`: **field absent = unchanged; `null` = clear (only for fields that may be empty); any other value = set.**

| Field                                     | `null` means                | Why                                                                         |
| ----------------------------------------- | --------------------------- | --------------------------------------------------------------------------- |
| `startAt`, `endAt`                        | clear (no date)             | column is nullable; "no date" is a normal state                             |
| `maxRedemptions`                          | clear (unlimited)           | same                                                                        |
| `minOrderAmount`                          | clear (no minimum)          | same                                                                        |
| `valuePercent`, `valueAmount`, `currency` | **400** "cannot be cleared" | a discount without a value is meaningless; `currency` is required for FIXED |
| `code`                                    | **to decide** (see below)   |                                                                             |

Changes:

- DTO: add an explicit "not null" rule on `valuePercent`, `valueAmount`, `currency` so `null` is a 400 with a clear message (today it is silently ignored).
- Controller: keep `null` as `null` (and absent as `undefined`) for the four clearable fields. An empty string for a date is a 400 (invalid date), not a silent ignore.
- Service `update`: write `startAt: data.startAt`, `endAt`, `maxRedemptions` (no `?? undefined`), so `null` reaches Prisma.
- Admin screen: send `null` for an emptied clearable field **when editing** (keep `undefined` on creation); widen the client types to `T | null`.
- Swagger: mark the four fields `nullable: true` with a description; regenerate (`pnpm openapi:generate`).

Decision (owner, 2026-12-11): **`code` is clearable too** (`null` removes the code). Original question: The column is nullable (`code String? @unique`) and the screen has the same `trim() || undefined` pattern, so clearing a code is silently ignored too. Recommendation: treat it like the other clearable fields (`null` clears the code), but only if you want it in this ticket; otherwise it becomes a follow-up. Not decided here.

Rejected: making an empty form field mean "no change" and adding a separate "Remove" button. More UI for no gain; `null` is the standard PATCH convention.

## Invariants

- Exclusivity rules (`validateActiveDiscountRules`, `syncActiveLocks`) behave exactly as today: clearing a date or limit does not change which discounts are active or which locks exist.
- An omitted field is never modified.
- A discount never ends up without a value or (if FIXED) without a currency.

## Coordination

TTW-331 slice 2 (change log) will edit the same `DiscountsService.update`. This ticket keeps the diff to a few lines in that method (`?? undefined` removed on three lines) so the merge stays trivial.

## Implementation plan

1. Tests that reproduce the bug (service, controller, DTO) and fail. **Done.**
2. DTO: reject `null` on `valuePercent`/`valueAmount`/`currency`; mark clearable fields nullable in Swagger.
3. Controller: keep `null` through.
4. Service `update`: drop `?? undefined` on the three lines.
5. Admin screen + client types: send `null` when emptying on edit; test the payload builder.
6. `pnpm openapi:generate`, then verification commands.

## Test and observability plan

- Unit: service `update` passes `null` to Prisma for the four fields; controller keeps `null`; DTO accepts `null` for clearable fields and rejects it for `valuePercent`/`valueAmount`/`currency`; absent fields stay absent; existing lock tests unchanged.
- Admin: payload builder sends `null` for an emptied field when editing and omits nothing it should send.
- Integration/e2e: play the path in the admin screen (edit a discount that has an end date, empty it, save, reload: the date is gone).
- Logs/metrics: none.

## References

- `apps/api/src/discounts/discounts.service.ts:338-340, 438-440`
- `apps/api/src/admin/admin-discounts.controller.ts:105-123`
- `apps/api/src/admin/dto/update-discount.dto.ts`, `create-discount.dto.ts`
- `apps/admin/app/admin/pricing/discounts/page.tsx:222-234`, `apps/admin/lib/pricing.ts:93-124`
- `docs/tickets/ttw-331-record-who-changed-prices-discounts-stock.md`

## Acceptance criteria

- [ ] Emptying start date, end date, max redemptions or minimum order on an existing discount and saving clears them (verified in the admin screen after reload).
- [ ] `PATCH` with `null` on `valuePercent`, `valueAmount` or `currency` returns 400 with a clear message and changes nothing.
- [ ] A `PATCH` that omits a field leaves it unchanged.
- [ ] Exclusivity tests still pass unchanged.
- [ ] Swagger/OpenAPI regenerated; quality gates pass with evidence below.

## Out of scope

- Change log of who edited a discount → TTW-331.
- `maxRedemptions` lower than `redeemedCount` (separate rule question).

## Deviations from the plan

- `UpdateDiscountDto` no longer extends a plain `PartialType(CreateDiscountDto)`: `PartialType` adds `@IsOptional()` to every field, which re-allows `null` on `valuePercent`/`valueAmount`/`currency`. It now omits those three and redeclares them with `@ValidateIf(value !== undefined)`. The create DTO uses the same rule, so `null` is also a 400 on creation.
- The admin payload is built by a new pure function `apps/admin/lib/discount-form-payload.ts` (test: `__tests__/lib/discount-form-payload.test.ts`).
- Controller: new private `parseDateOrNull`; an empty-string date is a 400. `create` untouched.
- Service diff: three `?? undefined` removed + two type widenings (`code`, `minOrderAmount` accept `null`).

## Design review

Not done separately (small, owner approved the plan).

## Implementation reviews

### Review 1 (`/code-review high`, 2026-12-11) — 5 findings, all fixed

1. **Important** (emptied percent/amount ignored on edit) — first fixed with `validateDiscountFormValue`, then **removed** after the browser walk-through: the page already disables Save when the value is empty, so the case is unreachable from the screen.
2. Blank `code` (`""`) was stored. Fixed in the controller: update trims, blank or `null` → `null`; create: blank → not set. Three tests written first (failed).
3. `currency` Swagger description lost. Fixed: restored on the update DTO.
4. Create schema documented update-only `nullable`. Fixed: the five clearable fields are redeclared in `UpdateDiscountDto` only (create DTO back to plain optional).
5. Added tests: `CreateDiscountDto` rejects `null` on the three value fields.

Not fixed on purpose: the screen's create form still allows an empty value (not this ticket).

### Review 2 (independent subagent, read-only, 2026-12-12) — 1 important, fixed

1. **Important** — the OpenAPI contract was wrong for the five clearable fields of `UpdateDiscountDto`: with `string | null` / `number | null` and no explicit `type`, Swagger emitted `type: object`, so the generated client types became `Record<string, never> | null` (regression from `string`/`number`). `pnpm openapi:check` could not catch it (it compares the file with itself) and the admin client uses hand-written types. I confirmed it in `docs/openapi/openapi.json` before fixing. Fix: explicit `type: String` / `Number` with `nullable: true`; test written first (5 failures: `UpdateDiscountDto Swagger schema`), then green; contract regenerated: `code`, `startAt`, `endAt` → `string | null`, `minOrderAmount`, `maxRedemptions` → `number | null`.
2. Mineur — DTO tests did not check the Swagger schema: covered by the new test.
3. Nit (pre-existing, not changed) — `fromDateTimeInput` throws a `RangeError` on an invalid date string.
4. Confirmed by the reviewer: controller null/undefined handling, blank code, service change, no exclusivity regression, callers, removal of `validateDiscountFormValue`.

Not covered by review 2: it ran nothing. Review 3 not done.

## Verification evidence

### Failing tests before the fix

Command (from `apps/api`, after `pnpm exec prisma generate`, which this fresh worktree needed): `pnpm exec jest src/discounts/discounts.service.spec.ts src/admin/admin-discounts.controller.spec.ts src/admin/dto/update-discount.dto.spec.ts`

Result: 5 failed, 11 passed (all pre-existing tests still pass).

- `DiscountsService › TTW-333 › writes null for startAt, endAt, maxRedemptions and minOrderAmount`: `startAt` received `undefined` (expected `null`). Bug 3 reproduced.
- `AdminDiscountsController.update › keeps null (clear) ...`: `startAt` received `undefined`. Bug 2 reproduced.
- `UpdateDiscountDto › rejects null for valuePercent / valueAmount / currency` (3 tests): the promise resolved with `null` accepted instead of a 400. Fields that must not be cleared are currently silently ignored.

Passing on purpose already (they guard the "omitted = unchanged" rule): omitted fields stay `undefined` in service and controller; invalid date is a 400; `null` is accepted by the DTO for the four clearable fields.

## Completion summary

To do.

### After the fix (2026-12-11)

- `apps/api`: `pnpm exec jest` → 230 suites passed, 1 failed, 3600 tests passed, 1 failed. The failure is `src/openapi/openapi-contract.spec.ts › generates a document containing representative mounted routes`: the generation subprocess dies with `ioredis ... Connection is closed` (no Redis in this environment). Not related to this change; the same generation succeeds through `pnpm openapi:check`. Not re-run with Redis.
- Discount specs (service, controller, DTO): all pass, including the 5 that failed before and the existing lock/exclusivity tests, unchanged.
- `apps/admin`: `pnpm exec jest` → 14 suites, 155 tests passed; `pnpm typecheck` OK; `pnpm lint` 0 errors (22 existing warnings).
- `apps/api`: `pnpm typecheck` OK; `pnpm lint` 0 errors (14 existing warnings).
- `pnpm openapi:generate` run; `pnpm openapi:check` → "OpenAPI contract drift check passed". `@tamiym/types`, `web`, `app` typecheck OK.
- Prettier check on touched files OK.
- **Not verified:** the end-to-end path in the admin screen in a browser (no database/Redis here); lint/tests of `web`, `app`, `ui`.

### After review 1

- `apps/api`: `pnpm typecheck` OK; `pnpm lint` 0 errors; `pnpm exec jest --testPathIgnorePatterns openapi-contract` → 230 suites, 3605 tests passed. (`openapi-contract.spec.ts` still needs Redis here; `pnpm openapi:check` passes.) One earlier full-run failure of `admin-products-upload.controller.spec.ts` was a flake under load: it passes alone and in the second full run.
- `apps/admin`: `pnpm typecheck` OK; `pnpm exec jest` → 158 tests passed; lint 0 errors.
- `pnpm openapi:generate` re-run; `pnpm openapi:check` passes; `@tamiym/types`, `web`, `app` typecheck OK.
- **Still not verified:** the second review of these fixes.

### Browser walk-through (2026-12-12, local API + admin from this branch, dev database)

Throwaway test admin and a test discount (code, 10%, minimum 5000, max 5, start and end dates), both deleted afterwards.

1. Edit the discount in `/admin/pricing/discounts`, empty code, minimum, max redemptions, start and end, keep 10%, click Save → `PATCH /v1/admin/discounts/:id` 200, "Discount updated.".
2. Database after the save: `code`, `minOrderAmount`, `startAt`, `endAt`, `maxRedemptions` all NULL, `valuePercent` still 10. After a page reload the list shows the discount without its code. **The bug is fixed end to end.**
3. Emptying "Percent off": the Save button is already disabled by the page (`disabled` condition on an empty value), so no request is sent. Review finding 1 was therefore not reachable from the screen; `validateDiscountFormValue` and its tests were removed (admin: 155 tests pass, typecheck OK, lint 0 errors).

### Found while walking the path (not caused by this ticket, not fixed)

`POST /v1/admin/discounts` returns 404 "Discount not found" and **creates nothing**: `DiscountsService.create` returns `this.findOne(discount.id)` from inside `$transaction`, but `findOne` reads through `this.prisma`, outside the transaction, so it cannot see the uncommitted row; the 404 rolls everything back. Reproduced in the admin screen ("Create discount" with valid values): 404, zero rows in `discounts`. Needs its own ticket.

### After review 2

- `apps/api`: `pnpm exec jest src/admin src/discounts` → 240 tests passed; `pnpm lint` 0 errors; typecheck 0 errors (api, admin, web, app, `@tamiym/types`).
- `pnpm openapi:generate` re-run; `pnpm openapi:check` passes; `UpdateDiscountDto` schema checked in `docs/openapi/openapi.json`.
