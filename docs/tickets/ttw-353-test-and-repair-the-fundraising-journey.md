# TTW-353 — Test and repair the fundraising and campaign journey end to end

**Epic:** 3 — Complete customer and fundraiser revenue journeys  
**Status:** In progress  
**Risk:** Standard  
**Blocked by:** None (Paystack keys are not set up: payments are simulated locally)  
**Blocks:** None

## Background

The fundraising code exists in the API, the customer app, the admin console and the public web site, but the whole journey (organiser creates a campaign, admin moderates it, supporters buy, money lands in the campaign balance, payout) has not been replayed by hand on the dev database. The product owner wants it to work for real, except actions that need live Paystack keys.

## Proposal

Replay the journey in a browser on `tamiym_workshop_dev`, log every defect below, fix local defects (UI, validation, unwired buttons, missing states) test first, and list bigger ones (money, schema) as separate tickets. Payments are simulated with a locally signed `charge.success` webhook; no product code changes for that.

## Invariants

- Money, ledger and inventory rules are unchanged (critical-risk areas are reported, not patched here).
- No Paystack secret is committed; the local test key lives only in the ignored `.env.local`.

## Implementation plan

1. Ticket and branch.
2. Start the four servers on the dev database.
3. Replay organiser (app), moderation and payouts (admin), supporter checkout (web), then the simulated webhook.
4. Fix local bugs test first; record the rest.
5. Update Playwright coverage for repaired flows, run gates.

## Test and observability plan

- Unit/component: per fixed bug.
- Integration/e2e: Playwright specs for repaired flows.
- Failure, retry, and concurrency: none new (no money code touched).
- Logs, metrics, traces, and alerts: none.

## Acceptance criteria

- [ ] An organiser can create, complete and submit a campaign in the app.
- [ ] An admin can approve or refuse it in the console and see it in the campaigns list.
- [ ] A supporter can reach checkout on the public campaign page.
- [ ] A simulated paid order shows in the organiser's campaign orders and balance.
- [ ] Required quality gates pass, evidence recorded below.

## Out of scope

- Real Paystack payments and transfers (no keys yet).
- Money/schema defects found: separate tickets.

## Bug journal

Replayed on 2026-12-19 on `tamiym_workshop_dev` (API, web, app, admin), with a throw-away admin (MFA enrolled through the e2e TOTP helper) and the dev seed organiser. Paystack replaced by a locally signed `charge.success` webhook.

**What worked end to end:** create draft, save basics, add offer (min price check), submit for review; admin moderation queue, design approval, readiness blockers explained one by one (design must be approved, organiser phone, verified payout bank), activation; admin campaigns list and detail; public campaign page; cart; sign-in; delivery address; authoritative quote; order created (201); simulated `charge.success` settled the order (PAID), campaign raised ₦16,000, one `PAYMENT_SETTLED` ledger entry, admin shows 1 paid order.

| #   | Step                                       | Observed                                                                                                                                                                                     | Outcome                                                                                                    |
| --- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1   | App, payout bank select                    | `/banks` returns 302 banks, some with the same code (50572, 50739, 100025…): React "two children with the same key" errors (up to 58 issues)                                                 | Fixed: `uniqueBanksByCode` (`apps/app/lib/fundraising.ts`), unit test `__tests__/lib/unique-banks.test.ts` |
| 2   | App, submit for review                     | The response is the short campaign DTO (no offers); the page put it in the cache, so Offers showed "No offers yet." right after submit                                                       | Fixed: refetch the owner detail after submit; checked in the browser (offer still listed, status REVIEW)   |
| 3   | App, Save basics                           | Saved (rev +1) but no confirmation                                                                                                                                                           | Fixed: "Basics saved." status; e2e `saving the basics confirms it to the organiser (TTW-353)`              |
| 4   | Web checkout, quote                        | Subtotal 16 000 + shipping 50 shown, total 16 000: the order has `roundingAdjustment` −50 (interim rounding policy) but the page shows no rounding line                                      | Not fixed: display gap, to ticket                                                                          |
| 5   | Web checkout, cart card                    | Shows "Variant seed-dev… · qty 2" (raw id) instead of the product name                                                                                                                       | Not fixed: to ticket                                                                                       |
| 6   | Web campaign page                          | Banner says purchases happen "after you sign in"; checkout does require sign-in, so copy is right, but `Checkout` also silently adds the current selection (2 items after one "Add to cart") | Not fixed: to confirm with product owner                                                                   |
| 7   | App, campaign page when ACTIVE             | Title still "Explicit-save DRAFT workspace"; no orders, sales, pause, resume or end controls for the organiser                                                                               | Known gaps: TTW-139 (orders), TTW-140 (resume), TTW-141 (end); not built                                   |
| 8   | Admin campaign detail                      | Status list has no ACTIVE, so a paused campaign cannot be resumed                                                                                                                            | Known gap: TTW-140                                                                                         |
| 9   | Admin, eligible balance after a paid order | ₦0 (payout eligibility rules); not investigated further, no transfer can run without Paystack                                                                                                | Open: check against `docs/payouts/ttw-042-interim-policy.md`                                               |
| 10  | Seed data                                  | Express (₦10) cheaper than Standard (₦50); design thumbnail 404 (no object storage locally); design view key `ee-front`                                                                      | Dev data, not code                                                                                         |
| 11  | Sessions                                   | Signing in on one surface (app or admin) ends the other surface's session in the same browser                                                                                                | By design (TTW-020, `setSurfaceAuthCookies`), not a bug                                                    |

Not exercised: real Paystack initiation (400 "Invalid key" as expected), transfers, payout runs with money, pause/end flows, the donation flow.

## Design review

Standard risk: scope is test and local repair only; reviewer and verdict to record before any non-trivial fix.

## Implementation reviews

None yet.

## Verification evidence

- `pnpm --filter app typecheck`, `pnpm --filter app lint`: no output errors.
- `pnpm --filter app test`: 83 suites, 899 tests passed (includes `__tests__/lib/unique-banks.test.ts`, written first and seen failing: function missing).
- `prettier --check` on the touched files: clean.
- `pnpm build`: exit 0 (4 cached, 5 total, 1m31s).
- `pnpm exec playwright test tests/e2e/app/campaign-authoring.comprehensive.spec.ts --project=setup --project=chromium-app`: 20 passed, 3 skipped (the existing "preview and submit modals" test skips when no draft is seeded). New test: `saving the basics confirms it to the organiser (TTW-353)`.
- Browser replay: fixes 2 and 3 checked by hand on the dev database (offer still listed after submit; "Basics saved." shown).
- Not covered by a automated test: fix 2 (offers after submit) needs a submittable campaign (approved design, payout bank, phone); verified by hand only.

## Completion summary

In progress (not committed). Three local bugs fixed (bank list duplicates, offers lost after submit, no save confirmation). The journey works end to end up to the Paystack call. Follow-ups to ticket: items 4, 5, 6, 9 of the bug journal; organiser orders view (TTW-139) is the most important missing piece for organisers.

Dev database left with: throw-away admin `ttw353-admin@dev.tamiym.test`, campaigns "Campus Outreach Drive" (ACTIVE, one simulated paid order) and "Second Drive" (REVIEW), a verified payout profile and a phone number on the dev organiser.
