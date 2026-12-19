# TTW-355 — Paginate the admin campaign, moderation and payout-run lists

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Standard\
**Blocked by:** TTW-354 (shared pagination; not yet committed, this work sits on top of it)\
**Blocks:** None

## Background

Audit of `apps/admin` (2026-12-19): these lists load every row at once.

- Campaigns (`GET /admin/campaigns`) and the moderation campaigns page.
- Moderation designs (`GET /admin/designs`) and media (`GET /admin/media`).
- Payout runs (`GET /admin/payout-runs`, default 50 rows, no paging in the screen).

Three screens also read these lists for something else: the campaign detail page and the payout run detail page looked their row up in the full list (the payout run page would have broken past 50 runs); the moderation page and the overview computed counts from the list; the discounts and manual-payout dropdowns need every campaign.

## Proposal

Use the TTW-354 contract (`PageQueryDto`, `paginate`, `Pagination`) for all of them.

- `GET /admin/campaigns` takes `status`, `queue` (review, blocked, live), `attention` and `q`; the filters that ran in the browser now run on the server.
- `GET /admin/campaigns/queue-counts` gives the three moderation counts; `GET /admin/campaigns/options` gives id, title and status (not paged, capped at 500, no relations) for dropdowns.
- `GET /admin/designs`, `GET /admin/media`, `GET /admin/payout-runs` become paged (`status` filter). New `GET /admin/payout-runs/:id` (`payouts.view`).
- Screens: campaign detail reads `GET /admin/campaigns/:id`; payout run detail reads `GET /admin/payout-runs/:id`; the overview reads five campaigns (`attention=true&limit=5`) and the counts; dropdowns read `/options`.
- Admin helpers `useUrlPage`, `useLocalPage`, `useClampPage` (`apps/admin/lib/use-page.ts`): URL page where filters are already in the URL (campaigns, payout runs), local page elsewhere (moderation); both bring a page past the end back in range.
- Decision (user, 2026-12-19): dropdowns use a light `/options` route, not a searchable picker.
- Existing unit tests that asserted the old unpaged calls (`campaigns.service.spec.ts`, `media.service.spec.ts`, `admin-media.controller.spec.ts`) were updated to the new contract with the same intent (design context included, status filter passed on); no assertion was weakened.

## Invariants

- Same order rule as TTW-354: newest first with `id` last, so no page repeats or skips a row.
- "Blocked" means: the campaign is FLAGGED or REJECTED, or one of its designs is not APPROVED (same rule as before, now in SQL).
- "Needs attention" means REVIEW, PAUSED or DISABLED (same as the overview before).
- Permissions are unchanged; the new routes are `ANY_ADMIN` (campaign queue counts and options, like the list) and `payouts.view` (run by id), recorded in `admin-route-permissions.ts`.

## Implementation plan

1. Ticket; tests first for the API.
2. API: campaigns, designs, media, payout runs.
3. Front: helpers, pages, dropdowns.
4. OpenAPI, quality gates, browser check.

## Test and observability plan

- Unit: existing specs adapted; route-permission spec covers the new routes.
- Integration/e2e (`test/admin-queues-pagination.e2e-spec.ts`): campaigns walk with one `createdAt`, status/queue/attention filters, counts and options, 400 on bad input; designs and media walk (total equals rows seen, no duplicates); payout runs paged, by id (200, 404), `preview` not shadowed by `:id`.
- Logs, metrics, traces: none added.

## References

- `apps/api/src/fundraising/campaigns.service.ts` `findAllForAdmin`, `adminQueueCounts`, `adminOptions`.
- `apps/admin/lib/use-page.ts`, `apps/admin/lib/dashboard.ts`.

## Acceptance criteria

- [x] Campaigns, moderation campaigns, designs, media and payout runs are paged on the server, with `Pagination` under each.
- [x] Filters and search work across all pages and return to page 1.
- [x] Moderation cards and overview counts come from the server, not from the page on screen.
- [x] Campaign and payout run detail pages no longer depend on a list.
- [x] Dropdowns (discounts, manual payouts) still list every campaign.
- [ ] Independent implementation review.
- [ ] Playwright run of the admin specs.

## Out of scope

- Products, categories, bulk pricing, roles → TTW-357.
- Customer app → TTW-356.
- Existing `/page` endpoints → TTW-358.
- Notifications routes: a small configuration list, left as is.
- Debounce of the search box (one request per keystroke, as before for the list reload).

## Design review

Self-review by the implementing session, 2026-12-19. Blast radius: the five list routes and their consumers (checked with grep: admin pages only; the independent review then found four Playwright specs still reading the old array through `admin.get('admin/campaigns')` and `apiGet(page,'/campaigns')`, fixed after the review). Duplication check: reuses TTW-354 module. Edge cases: page past the end, one `createdAt`, route order (`queue-counts`, `options`, `preview` before `:id`). Verdict: go.

## Implementation reviews

Not done yet: an independent review is still required before this ticket is complete.

## Verification evidence

- `pnpm --filter api test -- src/admin src/media src/fundraising src/payouts src/designs src/common src/orders`: 91 suites, 1216 tests pass.
- `pnpm --filter api test:e2e` on `admin-queues-pagination`, `admin-orders-pagination`, `admin-money-permissions`, `admin-order-permissions`, `auth-role`: 5 suites, 151 tests pass (queues spec: 11 tests).
- typecheck api, admin, ui: no error. lint api and admin: 0 errors (existing warnings). `pnpm openapi:check`, `docs:validate`, `playwright:validate`: pass.
- Browser (dev DB, API rebuilt and restarted): Campaigns "1–2 of 2 campaigns"; moderation campaigns "1–1 of 1 campaign" with cards 1, 0, 1; designs "1–5 of 5"; media "1–7 of 7"; payout runs (no run in the dev DB, empty state shown); overview shows 6 orders and 1 campaign in review; campaign detail opens from `GET /admin/campaigns/:id`; manual payout dropdown lists the active campaign. A real second page was not seen (too few rows), it is covered by the e2e test.
- Not run: Playwright admin specs.

## Completion summary

To record.
