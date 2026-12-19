# TTW-359 — Show the offers, images and key facts on the admin campaign page

**Epic:** 3 — Complete customer and fundraiser revenue journeys  
**Status:** In review  
**Risk:** Standard  
**Blocked by:** None  
**Blocks:** None

## Background

Reported by the product owner on 2026-12-19: on `/admin/campaigns/[id]` the product images are not visible and cannot be clicked, and the right information is not in the right place.

Current behaviour, read from the code:

- The "Products" card in `apps/admin/app/admin/campaigns/[id]/page.tsx` prints only `entry.product.name`: no image, no link, no price, no design, no status.
- `GET /v1/admin/campaigns/:id` (`CampaignsService.adminFindOne`) already returns the design (name, thumbnail, moderation status and notes) of each offer, but not the product image nor the offer selling price.
- The same response carries `description`, `story`, `startDate`, `endDate`, `rejectionReason`, `moderationNotes`, `approvedRevision` and the `readiness` blockers and warnings. The page shows none of them, although these are what an admin needs to decide whether to activate, resume, extend or reject.
- The summary card shows the placeholder sentence "Last updated context comes from the list endpoint and fundraising analytics snapshot.", and "Products in campaign" sits in the fundraising snapshot.
- A review-oriented component already exists (`apps/admin/components/campaign-review-panels.tsx`, used by the moderation page) with design thumbnails and a content panel.

## Proposal

- API: `adminFindOne` also returns, per offer, the selling prices (`currency`, `amount` as a string) and the product status and thumbnail (the THUMB derivative of the product's THUMBNAIL image, same rule as the admin product list). Purely additive, so no existing field changes.
- Page: replace the "Products" card by an "Offers" card placed right under the summary. Each offer shows the product image and the design image (both open larger on click, in a dialog that closes with Escape), the product name linking to its catalogue page, the design name linking to its moderation page with its status, the selling price, and a visible note when the product is inactive or the design is not approved.
- Page: put the facts where a decision is taken. Summary: title, status, dates, goal and raised. Then the description and story, then the readiness blockers and warnings, then the rejection reason or moderation notes when there are some. Remove the placeholder sentence and move "Products in campaign" out of the snapshot.
- Rejected: a new admin screen or a redesign of the action panels on the right (status controls, review actions); they keep their current behaviour.

## Invariants

- Admin permissions are unchanged: same route, same `campaigns.review` / view rules.
- No new field leaks organiser contact data beyond what the endpoint already returned.
- Colours and spacing come from the theme tokens where the surrounding code does; UI text is English.
- A visible image or link always has a working target; empty states and error states are shown.

## Implementation plan

1. Tests first: API unit test for the new offer fields, then the admin Playwright journey. Show them failing.
2. API: extend `adminFindOne`, Swagger response schema, regenerate OpenAPI and shared types.
3. Admin: offers card, image dialog, summary reorganisation, readiness and content panels.
4. Replay in the browser, run gates, record evidence here.

## Test and observability plan

- Unit: `campaigns.service.spec.ts` for `adminFindOne` (prices, product thumbnail, product status).
- Integration/e2e: Playwright `tests/e2e/admin/campaign-offers.comprehensive.spec.ts` (images visible, dialog opens and closes, links reach the product and design pages).
- Logs, metrics, traces: nothing new.

## References

- `apps/admin/app/admin/campaigns/[id]/page.tsx` — the page.
- `apps/api/src/fundraising/campaigns.service.ts` — `adminFindOne`.
- `apps/api/src/products/products.service.ts` — product thumbnail rule.
- `apps/admin/components/campaign-review-panels.tsx` — existing panels.

## Acceptance criteria

- [x] Each offer shows its product image and design image; both open larger on click.
- [x] Product and design names link to their admin pages.
- [x] Offer price and the product and design status are visible.
- [x] Dates, description, story, readiness blockers and rejection or moderation notes are shown in the right place; the placeholder sentence is gone.
- [x] OpenAPI and shared types are regenerated; `pnpm openapi:check` passes.
- [x] Tests, typecheck and lint pass with evidence recorded below.

## Out of scope

- Redesign of the right-hand action panels.
- Variant-level stock or pricing detail → separate ticket if wanted.

## Design review

Self-review before implementation, 2026-12-19. Blast radius: one admin page, one admin read endpoint, one component file; no write path, no schema change. Duplication: the existing `CampaignReviewContent` panel is reused for description and story; the product thumbnail rule is the same as the admin product list. Interfaces: purely additive fields on `GET /v1/admin/campaigns/:id` (`products[].prices`, `products[].product.status`, `products[].product.thumbnailUrl`), now documented by `AdminCampaignDetailResponseDto`. Edge cases: product without image, offer without design, offer without price, inactive product, image served as `data:` URI (catalogue seed data), older API during a rolling deploy (the page tolerates a missing `prices`). Verdict: proceed.

## Implementation reviews

Independent implementation review not done yet (Standard risk requires one before Complete).

## Verification evidence

- API unit, red first: `pnpm exec jest src/fundraising/campaigns.service.spec.ts -t adminFindOne` showed 3 failing new tests (prices, product status and thumbnail, THUMBNAIL role query) and 2 passing baseline tests; after the change all 86 tests of the file pass.
- `jest src/fundraising src/admin src/orders`: 59 suites, 789 tests pass. API typecheck clean, API lint on the touched folders clean. `pnpm openapi:check` passes after `pnpm openapi:generate`. `pnpm playwright:validate` passes.
- Admin: `pnpm --filter admin typecheck` clean, lint 0 errors. The admin app has no unit tests.
- Playwright on a throwaway database (`tamiym_workshop_test_ttw359`, seeded, then dropped): `campaign-offers.comprehensive.spec.ts` plus the TTW-140/141 specs, 14 passed (setup included). The new spec was written before the page change but was not run red against the old page.
- Browser check on the dev database with the real API: offers show both images (product image from a `data:` URI, design image from the API), prices (₦8,000 and ₦5,000), design status, links to the catalogue and design pages; the product image opens in a dialog, Escape closes it and focus returns to the image. A temporary second offer was added for this and removed afterwards.
- Found while checking in the browser: the product image did not show because the shared thumbnail helper refuses `data:` URIs; fixed in the new component only (`productImageSrc`, `data:image/*;base64` only).
- Not verified: the page on a very narrow screen; the product image with a real uploaded (non-seed) media derivative.

## Completion summary

Implemented and checked as above. Waiting for the independent implementation review before moving to Complete.
