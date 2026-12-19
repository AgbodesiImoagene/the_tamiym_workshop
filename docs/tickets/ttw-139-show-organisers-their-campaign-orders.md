# TTW-139 — Show organisers their campaign orders

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** High\
**Blocked by:** TTW-134; client decision on Q23 and Q25\
**Blocks:** None

## Background

> Check first that the client kept fundraising before launch (Q23, Q25). If it moved, this ticket waits.

From the client review of 2026-10-21 (`revue-client/Tamiym_Workshop_Review_2026-10-21 Client reply to questions.xlsx`, sheet "Findings"). Confirm each point against current `main` before designing: the code may have moved.

- **Row 5.9, Organisers cannot see their campaign's orders** (High, P1, 6–10 h, status "To do"): The API exists (without buyers' personal data); the screen does not.

## Proposal

- Add a screen on `GET /v1/campaigns/{id}/orders`.

## Invariants

- Buyers' personal data stays hidden, and anonymous supporters stay anonymous.

## Implementation plan

1. Start `codex/ttw-139-show-organisers-their-campaign-orders` from current `main`, in its own worktree.
2. Confirm the finding against the current code, and update this ticket if it moved.
3. Record the design review below before implementing, as `AGENTS.md` requires for this risk level.
4. Write the tests first and show them failing for the right reason.
5. Implement the proposal in small steps. Record any deviation here.
6. Run the gates, record exact results below, and obtain the independent review for this risk level.

## Test and observability plan

- Playwright: an organiser sees their orders, and another organiser cannot.
- Logs, metrics, traces, and alerts: nothing new unless the design review asks for it. No tokens, cookies, PII or provider secrets in logs.

## References

- `GET /v1/campaigns/{id}/orders not called` — row 5.9
- `AGENTS.md`, `CLAUDE.md` — workflow and technical rules.
- `docs/tickets/ROADMAP.md` — order, batches and open client decisions.

## Acceptance criteria

- [ ] An organiser can follow their campaign's orders.
- [ ] Every visible control works, in English, with theme tokens only. The journey was played end to end, and Playwright coverage is updated.
- [ ] Required quality gates pass, with evidence recorded below.

## Out of scope

- Other rows of the client review: each has its own ticket in `docs/tickets/ROADMAP.md`.

## Design review

High risk (access control). The API route `GET /campaigns/:id/orders` already existed and redacts buyer data (no user id, email, phone, address or note); ownership is checked in the service (403 for another organiser, 404 unknown). No API change: this ticket adds the screen `apps/app/app/dashboard/fundraiser/[id]/orders` and a `View orders` link on the campaign editor (not shown for DRAFT or REVIEW). Anonymous supporters stay anonymous because nothing identifying is ever returned.

## Implementation reviews

Independent review (separate reviewer, read-only, 2026-12-19): PASS with fixes. Ownership logic judged correct. Fixed: the route returned `shippingBreakdown` (holds the buyer's delivery area) and the variant and pricing snapshots; they are no longer selected, and the unit test now checks for them by name. Second round (same day): response DTO and Swagger schema added (`CampaignOrderResponseDto`, `pnpm openapi:check` passes); every order status has an English label; refunded and cancelled orders no longer count in the paid total (a partly refunded order still counts in full: the list has no refunded amount). Third round (same day): pagination. `GET /campaigns/{id}/orders` now takes `page` (default 1) and `pageSize` (default 20, at most 100) and returns `{ items, total, page, pageSize, summary }`; the order is newest first with the id as tie-break so no order is skipped or repeated; the summary (paid orders, items sold, raised, currency) is computed in the database over the whole campaign and leaves out refunded and cancelled orders, so it no longer depends on the page. The screen has Previous and Next and "Page x of y". Breaking change of the response shape: the only consumer is this screen. Fourth round (same day): real-Postgres test `apps/api/test/campaign-orders-organiser.e2e-spec.ts` with two real organisers and a buyer: 25 orders (20 paid, 3 refunded, 2 unpaid) over two pages of 20 with no order repeated or missing; the summary (20 paid orders, 40 items, 20000 NGN) covers the whole campaign; no buyer email, phone, delivery address or `shippingBreakdown` in any answer; another organiser, a customer and an anonymous caller get 403, 403 and 401; `pageSize=500` and `page=0` give 400; an unknown campaign gives 404. Putting REFUNDED back into the paid statuses makes the test fail. Nothing is left open for this ticket except independent review of this last round.

## Verification evidence

- Unit tests added for the existing service behaviour: `orders.service.spec.ts` "findOrdersByCampaignForOrganizer (TTW-139)": no personal fields selected, other organiser refused with no read, unknown campaign 404.
- App: `apps/app/__tests__/lib/campaign-orders.test.ts` (red then green); `pnpm --filter app typecheck/lint`: clean; `pnpm --filter app test`: 84 suites, 901 tests pass.
- Pagination round: `jest src/fundraising src/orders src/admin src/notifications src/mail` and `pnpm --filter app test` pass; `pnpm openapi:check` passes; app typecheck and lint clean. Playwright rerun after pagination and the new build (`campaign-orders` and `campaign-resume` specs, projects setup, chromium-admin, chromium-app): 14 passed. The pager itself is not exercised by Playwright: the seed has only 2 orders.
- Playwright `tests/e2e/app/campaign-orders.comprehensive.spec.ts` (`--project=setup --project=chromium-app`): 2 passed. The organiser sees order rows and the paid summary and no `@`; a customer account gets 403 from the API and a "could not be loaded" message on the screen.
- Limit: the "another user" case uses the seeded customer account, not a second organiser (none is seeded); the other-organiser rule is covered by the unit test.

## Completion summary

Done: organiser orders screen with summary (paid orders, items sold, raised), list, loading, empty, error and retry states. Left: second seeded organiser for a true cross-organiser e2e; independent review; no pagination (the API returns all orders).
