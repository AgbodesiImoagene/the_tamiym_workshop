# TTW-270 — Let customers review the products delivered to them

**Epic:** 8 — Client review delivery\
**Status:** Deferred by the product owner on 2026-11-28; no code written\
**Risk:** High (schema change, authenticated writes, personal data, admin action)\
**Blocked by:** Postponed by the product owner; B5, B6 and approval of the plan\
**Blocks:** None

## Background

The Figma page "Dashboard/Products/Product Info" has a "Reviews" block under the product: for each review a round photo, five stars, the author's full name and a text (placeholder text). Nothing like it exists: no model in `apps/api/prisma/schema.prisma`, no route, no screen. TTW-269 added likes only and names this ticket as its follow-up.

On 2026-11-28 the product owner asked for reviews, then postponed them the same day: they are not to be built now.

Product decisions given on 2026-11-28:

- A review is a star rating plus a text.
- Only a customer whose order containing the product has been delivered can rate it.
- A review is visible at once; an admin can hide it afterwards.

## Business decisions

Answers of the product owner on 2026-11-28:

| #   | Question                                    | Answer                                  |
| --- | ------------------------------------------- | --------------------------------------- |
| B1  | Build reviews now?                          | No: postponed                           |
| B2  | One review per product, or one per order?   | One per customer and product            |
| B3  | Can the author edit or delete their review? | Both; not once an admin has hidden it   |
| B4  | How is the author shown?                    | First name and initial of the last name |

B3 was offered with the condition on hidden reviews. B4 was offered with initials in a circle instead of the photo.

Still open, to ask when the ticket resumes (a recommendation is not a default):

| #   | Question                                                          | Recommendation                                       |
| --- | ----------------------------------------------------------------- | ---------------------------------------------------- |
| B5  | Does a delivered order that was later fully refunded still count? | Yes: the customer received the product               |
| B6  | What happens to the reviews of an erased account?                 | Delete them (count and average change), as for likes |

## Proposal

Not approved. It follows B2 to B4 and the recommendations for B5 and B6. Check it against the code again before resuming: it was written at commit `d56140a`.

### Data

Model `ProductReview` (`product_reviews`): `id`, `userId`, `productId`, `rating`, `body`, `hiddenAt?`, `hiddenByUserId?`, `createdAt`, `updatedAt`.

- `@@unique([userId, productId])`: the database guarantees one review per customer and product.
- `@@index([productId, hiddenAt, createdAt])` for the list and the average.
- Relations to `User` and `Product` with `onDelete: Cascade`. `hiddenByUserId` is a plain id, like `ModerationDecision.actorUserId`.
- SQL `CHECK` constraints, added to the CLI-generated migration before it is committed and listed in `docs/database-only-objects.md`: `rating` between 1 and 5; `body` not blank and at most 1,000 characters.
- Average and count are computed from the rows. No counter on `Product`.

### Customer API

All routes need a session (the body carries personal names, and only the signed-in dashboard shows them). Unknown or non-`ACTIVE` product: 404.

| Call                                 | Answer                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------------- |
| `GET /v1/products/:id/reviews`       | `{ productId, reviewCount, averageRating, reviews[] }`; `limit` (10, max 50), `offset` |
| `GET /v1/products/:id/reviews/me`    | `{ canReview, review }`; `review` has `hidden`, or is `null`                           |
| `POST /v1/products/:id/reviews`      | 201; 403 `REVIEW_NOT_ELIGIBLE`; 409 already reviewed                                   |
| `PUT /v1/products/:id/reviews/me`    | 200; 404 no review; 409 hidden review                                                  |
| `DELETE /v1/products/:id/reviews/me` | 204, also when there is nothing to delete; 409 hidden review                           |

- A listed review is `{ id, rating, body, authorName, createdAt, updatedAt }`. Never a user id, e-mail or order id. Newest first, ties broken by id.
- `averageRating` is `null` without a visible review. `reviewCount`, `averageRating` and the page come from one `RepeatableRead` snapshot.
- Body `{ rating, body }`: `rating` an integer from 1 to 5, `body` a string, trimmed, 1 to 1,000 characters, plain text. Both are read as sent, because the global pipe converts types before validating (`true` would become 1).
- Eligible: an `OrderItem` of the product in an order of the session user whose status is `DELIVERED`. `FULFILLED`/`DELIVERED` are set only by the shipment lifecycle. A partial refund keeps `DELIVERED`; a full refund sets `REFUNDED`, so B5 "yes" also accepts a `REFUNDED` order that has a `DELIVERED` outbound shipment.
- `POST`, `PUT`: 10 per minute per user (`UserThrottlerGuard`).
- `POST` and `PUT` first take a shared lock on the active user row (as `ProductLikesService`), so a write cannot slip past an account erasure.

### Admin API

`ADMIN` role, same guards as the other `admin/*` controllers.

| Call                                        | Answer                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| `GET /v1/admin/product-reviews`             | Page of reviews with product name, author name and e-mail; `visibility` filter |
| `POST /v1/admin/product-reviews/:id/hide`   | The review, hidden; idempotent; 404 unknown                                    |
| `POST /v1/admin/product-reviews/:id/unhide` | The review, visible; idempotent; 404 unknown                                   |

A change writes one audit entry (`admin.product_review.hidden` / `.unhidden`, `DISABLE` / `ENABLE`) in the same transaction, without the review text. A repeat writes none.

### Privacy

Erasure deletes the user's reviews after the user update (the user row stays, so the cascade never runs). The export lists `productId`, `rating`, `body`, dates and `hiddenAt`. Update `docs/privacy/ttw-025-data-inventory.md`.

### Screens

- `apps/app`, product page: a "Reviews" section between the product block and "Related products", as in Figma: average and count (not in Figma), then per review stars, author, text; "Show more". A form (stars and text) for an eligible customer; their own review with edit and delete; a notice when it is hidden. States: loading, error with retry, no review yet, not eligible ("Only customers who have received this product can review it."). Text in English.
- `apps/admin`: tab "Reviews" under Moderation (`/admin/moderation/reviews`): list, filter all/visible/hidden, "Hide" and "Show again", with loading, error and empty states.

### Deliberate decisions

- No `ModerationDecision` row. That domain models a verdict on submitted content with AI screening, customer explanations and appeals (TTW-027). Reviews were decided as visible at once with a manual hide; two columns and the audit log cover it. Reusing it would open appeals, which nobody asked for.
- A hidden review is frozen for its author: otherwise deleting and rewriting would undo the admin's action.
- No AI screening, no e-mail to the author or the admins.

## Invariants

- At most one review per (user, product), enforced by the database; `rating` is 1 to 5, enforced by the database.
- A review is created only by a signed-in customer who is eligible at that moment; no request field names a user or an order.
- A hidden review appears in no customer list, count or average.
- Only an admin changes the hidden state, and the author cannot undo it.
- An erased account keeps no review.
- No customer response carries another person's id, e-mail or order.
- Prices, quotes, orders and likes are unchanged.

## Implementation plan

Two lots on this branch, each reviewable on its own; lot 2 starts after lot 1 passes its review.

**Lot 1 — API**

1. Tests first: unit specs and `apps/api/test/product-reviews.e2e-spec.ts` on a throwaway Postgres database.
2. Model, migration (`prisma migrate dev --create-only`, then the `CHECK` constraints), customer service and controller.
3. Admin routes and audit; privacy erasure and export.
4. Swagger, `pnpm openapi:generate`, `pnpm enums:check`, data inventory, database objects page, ticket index.
5. Independent implementation and security review; fix and repeat until PASS.

**Lot 2 — Screens**

6. Tests first: component tests in `apps/app/__tests__/products/`; a Playwright spec for the admin screen, which has no unit test runner, and its manifest entry.
7. `lib/product-reviews.ts`, a `ProductReviews` component, one insertion in the product page; the admin page and tab.
8. Browser walk: eligible, ineligible, hidden and shown again; desktop and mobile.
9. Independent implementation review.

## Test and observability plan

- Unit/component: eligibility, validation through the real pipe options, author name, erasure order, export; every state of the section.
- Integration/e2e (real Postgres): each route with no session, no CSRF token, wrong role; each order status; another customer's delivered order; partial and full refund; database `CHECK` and unique constraints written directly; hidden review out of list, count and average; erasure and export; audit rows.
- Failure, retry, and concurrency: two simultaneous creates leave one row (one 201, one 409); create against a concurrent erasure; repeated hide/unhide; edit against a concurrent hide.
- Logs, metrics, traces, and alerts: audit events above; existing HTTP metrics and traces. No new alert.

## References

- `apps/api/src/products/product-likes.service.ts:28` — write behind a lock on the active user; `:78` account lock, `:92` one-snapshot read.
- `apps/api/src/privacy/privacy.service.ts:325` — erasure transaction; `:593` export payload.
- `apps/api/src/shipments/shipments.service.ts:408` — the only path that sets `DELIVERED`.
- `apps/api/src/orders/refunds.service.ts:136` — order status after a refund.
- `apps/api/src/common/boolean-fields.decorator.ts` — reading a field as sent.
- `apps/app/app/dashboard/products/[id]/page.tsx:579` — "Related products", before which the section goes.
- `apps/admin/components/moderation-queue-nav.tsx` — Moderation tabs.

## Acceptance criteria

- [ ] A customer with a delivered order containing the product can leave stars and a text, visible at once.
- [ ] A customer without one is refused by the API and told why on the product page.
- [ ] The database refuses a second review and a rating outside 1 to 5.
- [ ] The product page shows the visible reviews, their average and count, with loading, empty, error and not-eligible states.
- [ ] An admin can hide a review and show it again from the admin app; hidden reviews leave the list and the average.
- [ ] Account erasure and export cover reviews.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] Swagger, shared contracts, migration and documentation are updated.

## Out of scope

- Stars on the product list or the public website, review photos, replies, reporting a review, sorting and filtering by stars, review requests by e-mail, AI screening, appeals.
- Review data in structured data for search engines (TTW-073 forbids unsupported ratings).
- Development and e2e seed reviews, unless the browser walk needs them.

## Design review

Reviewer: implementing session (Claude), 2026-11-28. Not independent. Provisional: B5 and B6 are open and the work is deferred; repeat the review when it resumes.

- Blast radius: one new table; new routes in the products and admin areas; additions to erasure and export; one new section of the product page; one admin page and tab. No existing field or route changes.
- Duplication: no review or rating exists. Likes give the pattern (service, lock, snapshot, privacy); moderation was considered and not reused (see Deliberate decisions).
- Interfaces: the two contract tables.
- Edge cases: product archived after a review (404, the review stays); a refund after a review (the review stays); suspended author (review stays visible until hidden); name changed (the current name shows); delete then recreate (allowed only for a visible review); two orders of the same product (one review).
- Security and privacy: global session and CSRF guards; ownership from the session only; strict input types; text rendered as text, never HTML; no identifiers in customer responses; audit without review text; rate limit on writes.
- Performance: list and aggregate use the new index; eligibility starts from the indexed `orders.userId`. `order_items` has no `productId` index and needs none for this query.
- Risks: merge conflicts in `docs/tickets/README.md`, the OpenAPI artefacts and `apps/app` with branches being integrated on 2026-11-28 (`claude/ttw-integration-fixes`); regenerate the artefacts after merging.
- Verdict: not to be implemented now.

## Implementation reviews

None yet.

## Verification evidence

None yet.

## Completion summary

Nothing shipped: no code, migration or contract change. Deferred on 2026-11-28 with the answers B1 to B4. To resume: get the product owner's go-ahead, answer B5 and B6, update and approve the plan.
