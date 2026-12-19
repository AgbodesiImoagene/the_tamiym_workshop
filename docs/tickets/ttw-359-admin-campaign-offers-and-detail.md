# TTW-359 — Show the offers, images and key facts on the admin campaign page

**Epic:** 3 — Complete customer and fundraiser revenue journeys  
**Status:** Complete  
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

Round 1, 2026-12-19, independent read-only reviewer on commit f9ebb14: PASS with fixes, no blocker. Findings and what was done:

- Swagger said `goalAmount` / `currentAmount` were numbers while Prisma Decimals are sent as strings: red test, then the service sends them as decimal strings, DTO and admin type updated, OpenAPI regenerated.
- The offer carried raw database columns (`campaignId`, `productId`, `designId`, dates): red test (`Object.keys` equals `design, id, prices, product`), then the offer is built explicitly.
- DTO phase example was `ACTIVATE` while the real value is lowercase: DTO now documents the enum `submit | activate | resume`, test mock uses lowercase.
- A price in another currency was shown without warning: only the campaign currency is used, otherwise "No price set".
- The closed dialogs kept a second full-size copy of each image: the big picture is now rendered only while open.
- Fixed with it: backdrop click (dialog has no padding of its own), focus style on Close, distinct accessible names (`Photo of …` versus the product link), dead inner `canViewAnalytics` check.
- A first attempt gave the Classic Tee a THUMBNAIL image in the seed, but that broke the existing customer spec TTW-280 ("tee has no product photo"), so it was reverted and that spec was left untouched. The picture path is covered by the API unit tests (THUMB, first derivative, null) and by the browser check below.

Round 2, same day, on the product owner's request: (a) colours. The new component and the lines added to the page use theme tokens only (`text-foreground`, `text-muted-foreground`, `text-error`, `border-border`, `bg-card`, `bg-muted`, `border-warning`, `backdrop:bg-foreground/60`); no hex or palette colour is left in `campaign-detail-panels.tsx`. The warning token `#d97706` is too light for small text on white, so notes keep the normal text colour with an orange left rule. The older cards of the page (summary tiles, snapshot) still use their own hex values and were not touched. (b) Product link. Checked rather than changed: `GET /admin/products/:id` is `ANY_ADMIN` in `admin-route-permissions.ts`, and the product page only hides its edit controls without `catalog.manage`, so every admin can follow the link (read-only). The design link stays gated by `moderation.manage`, as `GET /admin/designs/:id` requires it. Nothing to gate. Checked in the browser (page, dialog, Escape); admin typecheck and lint clean; the Playwright specs were not rerun for this change since they assert no colours.

Round 3, same day, on the product owner's request, closing what was left open. (a) Playwright with a real picture: the seed gives the Campus Hoodie a THUMBNAIL role on its existing photo (the tee stays photoless, so TTW-280 is untouched); a new test on the campaign in review (`choir-fundraiser-e2e`) checks the product link, price, the picture loaded, the enlarge dialog and Escape, and the Readiness panel. (b) Narrow screen: at 375 px the offer row overflowed (text cut at the right edge). The text block is now full width under the pictures below `sm` and beside them from `sm` up, price aligned left on a phone; checked in the browser at 375 px, no horizontal scroll. (c) Real uploaded media: catalogue uploads are PUBLIC and get an absolute `http(s)` URL from storage, which `productImageSrc` accepts through `designThumbnailSrc`; private uploads keep no URL, so the card shows "No product image". Storage (MinIO) does not run on this machine, so a real upload was not replayed: not verified end to end.

## Verification evidence

- API unit, red first: `pnpm exec jest src/fundraising/campaigns.service.spec.ts -t adminFindOne` showed 3 failing new tests (prices, product status and thumbnail, THUMBNAIL role query) and 2 passing baseline tests; after the change all 86 tests of the file pass.
- `jest src/fundraising src/admin src/orders`: 59 suites, 789 tests pass. API typecheck clean, API lint on the touched folders clean. `pnpm openapi:check` passes after `pnpm openapi:generate`. `pnpm playwright:validate` passes.
- Admin: `pnpm --filter admin typecheck` clean, lint 0 errors. The admin app has no unit tests.
- Playwright on a throwaway database (`tamiym_workshop_test_ttw359`, seeded, then dropped): `campaign-offers.comprehensive.spec.ts` plus the TTW-140/141 specs, 14 passed (setup included). The new spec was written before the page change but was not run red against the old page.
- Browser check on the dev database with the real API: offers show both images (product image from a `data:` URI, design image from the API), prices (₦8,000 and ₦5,000), design status, links to the catalogue and design pages; the product image opens in a dialog, Escape closes it and focus returns to the image. A temporary second offer was added for this and removed afterwards.
- Found while checking in the browser: the product image did not show because the shared thumbnail helper refuses `data:` URIs; fixed in the new component only (`productImageSrc`, `data:image/*;base64` only).
- Round 1 fixes: API unit tests 88 in `campaigns.service.spec.ts` (2 new ones red first, then green); `jest src/fundraising src/admin src/orders` green; API typecheck and lint clean; `openapi:check` passes; admin typecheck clean, lint 0 errors. Playwright on a fresh throwaway database: the three admin specs plus `catalog-products-list`, `product-badge-flags` and the customer `products-cart` specs, 49 passed. The database was dropped afterwards.
- Not verified: a real upload replayed end to end (storage does not run on this machine); the narrow screen was checked at 375 px in round 3.

## Completion summary

Implemented, independently reviewed once, review findings fixed and checked as above.
