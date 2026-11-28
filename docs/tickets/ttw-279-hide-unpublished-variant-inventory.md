# TTW-279 — Hide the stock of unpublished products from the public inventory read

**Epic:** 8 — Client review delivery\
**Status:** Complete\
**Risk:** High\
**Blocked by:** None\
**Blocks:** None

## Background

`GET /v1/inventory/variant/:variantId` is public and did not look at the product status
(`apps/api/src/inventory/inventory.service.ts`). An anonymous call on a variant of a DRAFT or
ARCHIVED product answered 200 with the product id, name and slug, the variant name, SKU and
stock. Found by the independent review of TTW-273. Same family as TTW-273 and TTW-275.

## Proposal

The public read answers 404 `Variant not found` unless the product is `ACTIVE`, the same
answer as an unknown id. The admin update keeps returning the stock of any product. Plan
approved by the product owner on 2026-11-28. Rejected: closing the route to the public.

## Invariants

- No public answer of this route reveals anything about an unpublished product.
- The admin stock update works for DRAFT and ARCHIVED products and returns the same shape.
- The response shape is unchanged (`product` has `id`, `name`, `slug` only).

## Implementation plan

1. Integration test against Postgres, seen failing (200 instead of 404).
2. Public `getByVariantId` filters on the status; a private read serves the admin update.
3. Swagger and OpenAPI.

Deviations: the product fixture of `inventory.service.spec.ts` gained `status: 'ACTIVE'`,
because the read now looks at it. No assertion was changed.

## Test and observability plan

- Unit: `inventory.service.spec.ts`, DRAFT and ARCHIVED answer not found.
- Integration: `test/variant-inventory-visibility.e2e-spec.ts`.
- Failure, retry, and concurrency: read only; nothing new.
- Logs, metrics, traces, and alerts: nothing new.

## References

- `apps/api/src/inventory/inventory.controller.ts` — the public route.
- Callers: no app reads this route; `tests/e2e/journeys/inventory-lifecycle.smoke.spec.ts`
  reads it for an ACTIVE seeded product. `apps/admin` only calls the admin `PATCH`.

## Acceptance criteria

- [x] Anonymous read of a DRAFT or ARCHIVED variant answers 404 with no product data.
- [x] Anonymous read of an ACTIVE variant is unchanged.
- [x] The admin update of an unpublished product still returns its stock.
- [x] Required quality gates pass with evidence recorded below (CI and coverage passed on `main`).
- [x] Swagger and OpenAPI updated.

## Out of scope

- Variants with `isAvailable: false` on an ACTIVE product still answer.
- The share link that returns the name of a withdrawn product (noted in TTW-273).

## Design review

Implementing session, 2026-11-28, before the change. Blast radius: one read used publicly and
by the admin update. No schema change. Risk: breaking the admin response, covered by a test.
Verdict: proceed.

## Implementation reviews

Independent security review, 2026-11-28 (separate read-only reviewer): **PASS**, no critical,
high or medium finding. It reran both e2e specs (9 passed) on its own throwaway database, the
API unit tests (3047 passed), typecheck and `openapi:check`. Weak points, not fixed: an
anonymous read of an ACTIVE product still gets `stockOnHand`, `reserved` and the threshold
(candidate ticket); the admin update is tested for DRAFT only, at service level.

## Verification evidence

2026-11-28, throwaway database `tamiym_workshop_test_ttw279`:

- Before the fix, `variant-inventory-visibility.e2e-spec.ts`: DRAFT and ARCHIVED failed
  (200 instead of 404). A third failure was a bug of the new test (two products with the
  same slug), fixed.
- After: that spec and `inventory-lifecycle.e2e-spec.ts`, 2 suites, 9 tests passed.
- `pnpm --filter api test`: 196 suites, 3047 tests passed. API typecheck clean; ESLint on
  the touched files clean; `pnpm format:check`, `pnpm openapi:check` passed.
- Not run: coverage, Playwright, CI.
- Incident: the first e2e run used Redis database 13, which held 7 keys of unknown origin;
  the e2e teardown flushed it.

2026-11-28: merged into `main` and pushed (`377f55c`). On that commit, CI (run 46175322967) and
Playwright Comprehensive (run 46175323016) passed.
Statements above saying that push or CI are left are out of date.

## Completion summary

Not complete: commit and CI are left.
