# TTW-341 — Make Playwright Comprehensive green again on `main`

**Epic:** 0 — Delivery quality  
**Status:** In review  
**Risk:** Low  
**Blocked by:** None  
**Blocks:** None

## Background

"Playwright Comprehensive" fails on `main` (runs 50116852972 at `cac551c`, 50124374452 at `ee67646`)
with three specs, and one flaky test. The last green run listed is at `399595c`.

- `tests/e2e/web/fundraiser-checkout.comprehensive.spec.ts:99` and
  `tests/e2e/app/checkout-shipping-coverage.spec.ts:129` select "Abuja Federal Capital Territory".
  No seeded zone covers it, and since TTW-301 / TTW-302 both checkout forms disable such a state
  (`apps/app/app/dashboard/checkout/page.tsx:547`, `apps/web/app/fundraiser/[slug]/checkout/page.tsx:636`).
- `tests/e2e/admin/shipping-rate-brackets.comprehensive.spec.ts:75` needs an LGA in Yobe.
  `apps/api/scripts/seed-e2e-dummy-data.ts:363` seeds Yobe without any, and CI runs `seed:e2e` only.
- Flaky: `tests/e2e/web/fundraiser-checkout-undeliverable-state.comprehensive.spec.ts:157` reads
  `quotes` once, while the response handler fills it asynchronously.

## Proposal

Approved by the owner on 2026-12-17.

1. Seed (`seed-e2e-dummy-data.ts`): give Yobe one LGA, and cover the Federal Capital Territory with a
   delivery zone of its own and a rate. The admin and web specs then pass unchanged.
2. `checkout-shipping-coverage.spec.ts`: an uncovered state can no longer be picked (TTW-301), so reach
   the refusal the way a customer still can: a throwaway zone covers a dedicated state (Zamfara), the page is
   loaded and the state chosen, the zone is removed, then "Review quote" is pressed. Every current
   assertion stays; add one that the state is then listed as disabled.
3. Undeliverable-state spec: `await expect.poll(() => quotes)` with the same expected value.

Rejected: replacing the refusal step by a "state is disabled" check only, which would stop testing the
server refusal in the browser.

## Invariants

- No test is removed, skipped or weakened.
- The API still refuses an address outside every zone (TTW-086).
- A state we do not deliver to stays disabled in both checkout forms (TTW-301, TTW-302).

## Implementation plan

1. Reproduce on a throwaway database.
2. Apply the approved changes to the seed and the specs.

## Test and observability plan

- Integration/e2e: the four specs above, then the comprehensive suite.

## References

- `.github/workflows/playwright-comprehensive.yml` — CI runs `seed:e2e`.

## Acceptance criteria

- [x] The three failing specs pass on a database built as CI builds it.
- [x] The flaky test reads the quote responses with a retrying assertion.
- [ ] "Playwright Comprehensive" is green on `main` (needs a push).
- [x] Contracts, migrations: none. Seed comments updated.

## Out of scope

- Product changes to the checkout forms.

## Design review

Not required (low risk).

## Implementation reviews

2026-12-17, `/code-review low` on the diff (tests excluded at that level): no findings. Run in the
implementing session, so not a fully independent review.

## Verification evidence

2026-12-17, reproduction before any change: database `tamiym_workshop_test_ttw341` (migrate deploy,
`seed:e2e`), production build, ports 3100-3103 (needs `AUTH_CUSTOMER_ORIGINS` / `AUTH_ADMIN_ORIGINS`),
`--retries=0`, the four specs: 19 passed, 3 failed with the same errors as CI (both State selects "did
not find some options"; "Yobe has LGAs in the test database"). The flaky test passed locally; its cause
is read from the code and the CI log, not reproduced.

After the change, same setup on a fresh database (seed adds: Zamfara, a Yobe LGA "Damaturu", an FCT
zone with a ₦2,500 rate):

- The four specs with setup: 22 passed, twice in a row. `chromium-admin-settings-writes`: 3 passed.
- `pnpm test:e2e:comprehensive`: 398 passed, 16 failed, 1 flaky, 3 did not run (those are the settings
  writes above). None of the four specs failed. This machine has no MinIO, so image uploads answer 500
  (12 design/upload specs and the flaky one). Canonical URL and "Forgot password?" failed because
  `NEXT_PUBLIC_WEB_URL` was not set to the alternate port; with it rebuilt they passed, as did the
  sidebar spec (26 passed with setup). The MinIO specs are not verified locally.
- `pnpm --filter api typecheck`: pass. `pnpm --filter api lint`: 0 errors, 14 warnings.

2026-12-17, GitHub, commit `782b0e2`: CI run 50134061909 passed. Playwright Comprehensive run
50134584523 (manual, on the branch): 414 passed, 1 failed, 3 skipped, 3 did not run. The four specs of
this ticket passed. The failure is `admin/sidebar-layout.comprehensive.spec.ts:135` (the "Overview" link
is out of view on Site settings). This branch also carries TTW-339 and TTW-340, not yet on
`origin/main`; TTW-340 adds a sidebar entry, the likely cause. Outside this ticket.

## Completion summary

The e2e seed now has the data the specs rely on, the coverage journey reaches the server refusal by
removing a zone while the checkout is open, and the flaky assertion retries. No product code changed.
Pushed to the branch, not merged: the run on `main` is the final proof.
