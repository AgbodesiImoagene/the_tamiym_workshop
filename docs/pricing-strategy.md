# Pricing Strategy

## Purpose

This document explains the current pricing pipeline, the rounding policy, the data model constraints that exist today, and the main pricing gaps that should be treated as explicit follow-up work.

Primary implementation references:

- `apps/api/src/pricing/pricing.service.ts`
- `apps/api/src/pricing/currency-rounding.ts`
- `apps/api/src/pricing/pricing.types.ts`
- `apps/api/prisma/schema.prisma`

## Pricing Scope

The current pricing implementation supports two checkout modes:

- standard checkout
- campaign checkout

Shared pricing responsibilities:

- base prices from product or variant pricing
- option value upcharges
- shipping lookup by geo area
- VAT calculation
- order and line-item snapshots

Mode-specific behavior:

- standard checkout applies bulk pricing and buyer-paid view surcharge
- campaign checkout uses campaign product prices and may compute organizer cost basis separately

## Which products can be quoted and ordered

Only an `ACTIVE` product (TTW-275). A `DRAFT` or `ARCHIVED` one is refused with
400 `PRODUCT_NOT_AVAILABLE`:

- By standard and campaign quotes, and by both kinds of order creation. A cart
  with one such line is refused whole
- Order creation reads the status again inside its transaction, with a shared
  lock on the product rows, so a product cannot leave `ACTIVE` between the quote
  and the order
- The message is the one of an unavailable variant: it names neither the product
  nor its status
- An order created before the product left `ACTIVE` is unchanged: it stays
  payable until it expires, and a retry with the same idempotency key returns it

A variant that no longer exists is refused with 400 `VARIANT_NOT_FOUND`, and one that is
switched off with 400 `VARIANT_NOT_AVAILABLE` (TTW-299). Both, like `PRODUCT_NOT_AVAILABLE`,
carry the `variantId` so the checkout can name the cart line. The message stays generic.

## Current Pricing Pipeline

At a high level, the current pipeline is:

1. load site settings and currency (the `default` row is created by migration with 7.5% inclusive VAT; if it is missing, the quote fails with 503 rather than pricing at 0% VAT, TTW-084)
2. validate shipping address ownership
3. compute each line item
4. aggregate subtotal and discount
5. compute shipping fee from the zone and rate that match the address. If no active zone matches, or the zone has no active rate, the quote and the order fail with 400 `SHIPPING_ADDRESS_NOT_COVERED` instead of a ₦0 fee (TTW-086). An explicit ₦0 rate set by an admin is still valid. Admins must enter every zone they deliver to: see `docs/runbooks/shipping-zone-coverage.md`

   **Which zone an address falls in (TTW-242).** One place, one zone: a state or an LGA (and a city or postal rule, which needs a state) can be in at most one **active** zone, so an address never depends on which zone is older. The database enforces it (a unique key on active rules), also for two admins saving at the same time; the API answers 409 `SHIPPING_PLACE_ALREADY_IN_ZONE` and names the zone that holds the place. The match order is fixed by the kind of place, most specific first: postal code, longer postal prefix, city, LGA, state. There is no priority on zone rules (the priority of a **rate** stays: it only decides between two active rates of the same service level). An LGA in a different zone than its state is an exception: the API refuses it with 409 `SHIPPING_EXCEPTION_NEEDS_CONFIRMATION` (listing the LGAs) unless the request carries `acknowledgePriceChange=true`, and the admin screen labels it on both zones. Removing, deactivating or deleting what holds an exception answers 409 `SHIPPING_PLACES_WOULD_CHANGE_ZONE` (the LGAs that fall back to their state's zone) until confirmed the same way. Reactivating a zone whose place was taken meanwhile is refused. A zone with no active rate inside its dates is ignored when the address is matched, so it cannot hide a zone that can quote. The old "legacy area" fallback is gone: an area is always created and deleted together with its rule. Zone names are unique, capitals ignored (409 `SHIPPING_ZONE_NAME_TAKEN`).

   **Delivery options (TTW-153).** A zone offers one rate per service level: among its active rates inside their dates, for each service level, the one with the lowest priority (the newest on a tie). The quote lists them as `shippingOptions` (service level, fee, delivery days, `isSelected`). The customer chooses one by sending `serviceLevel`; left out, the quote uses `STANDARD` when the zone offers it, else the cheapest option. A level the zone does not offer is refused with 409 `SHIPPING_SERVICE_LEVEL_NOT_OFFERED`; nothing is created. The server always prices the chosen level itself, never a fee sent by the browser, and the order freezes the chosen level in its `shippingBreakdown`. An option whose fee cannot be computed (a weight rate with an unknown product weight) is not listed, and refuses the quote only when it is the one in use. Service level names are saved in capitals. An admin stops offering a level by switching its rate off.
   The fee of a rate is its flat fee, unless an admin gave the rate brackets (TTW-098). A rate measures its brackets in total items (`QUANTITY`) or total weight in grams (`WEIGHT_GRAMS`), never both. The highest bracket whose minimum the order reaches (inclusive) sets the fee; an order below the first bracket pays the flat fee. A rate without brackets behaves as before. A weight rate refuses the quote with 400 `SHIPPING_WEIGHT_UNKNOWN` when any product in the order has no weight, instead of guessing. The bracket applied (basis, minimum, measured value) is frozen in the order's `shippingBreakdown` with `rateSource: ZONE_BRACKET_RATE`; orders without it keep `ZONE_FLAT_RATE`.

6. compute VAT
7. compute total
8. round order total to display granularity

This behavior is described inline in `PricingService` as:

- base price
- option upcharge
- bulk adjustment for standard orders only
- view surcharge
- discounts
- unit and line totals
- shipping
- VAT
- rounding

## Money Sources By Pricing Type

### Product and variant base prices

Base unit price is resolved in this order:

1. `VariantPrice`
2. `ProductPrice`

One row per currency is enforced for both:

- `ProductPrice @@unique([productId, currency])`
- `VariantPrice @@unique([variantId, currency])`

### Campaign prices

Campaign prices are read from:

- `CampaignProductPrice`

Campaign checkout resolves price by matching:

- `campaignId`
- derived `productId` from the selected variant
- optional `designId`

The resulting campaign product price becomes the buyer `unitBasePrice`.

Important limitation:

- campaign prices are not variant-aware today

### Option value upcharges

Option value upcharges are stored in:

- `OptionValueUpcharge`

Uniqueness exists per option value and currency:

- `@@unique([optionValueId, currency])`

Admins write them through (TTW-094), all under `/v1/admin/products/:productId` and `ADMIN` only:

- `PUT options/:optionId/values/:valueId/upcharges/:currency` with `{ "amount": 500 }` creates or replaces the upcharge. Repeating it is safe.
- `DELETE` on the same path removes it, and succeeds when there is nothing to remove.
- `GET surcharges` lists every size upcharge and product-level view surcharge of the product.

The amount is at least 0, has at most 2 decimals and fits `Decimal(10, 2)`. The value must belong to that option and product, otherwise the API answers 404. Each change writes an audit entry (`catalog.option_value_upcharge.set` or `.delete`) with the amount before and after. A change applies to new quotes and orders only: an order keeps the price it was created with.

### Bulk pricing

Bulk pricing is stored in:

- `BulkPricing`

Uniqueness today:

- `@@unique([productId, variantId, currency, minQuantity])`

What this prevents:

- duplicate tiers with the same `minQuantity`

Variant ownership (TTW-272):

- A tier with a `variantId` must name a variant of its own `productId`
- The admin API answers 400 `Variant does not belong to this product.`, also for an unknown variant
- PostgreSQL enforces it with the foreign key `(variantId, productId) → product_variants(id, productId)`; deleting the variant or the product still deletes the tier
- Because the Prisma relation uses both columns, reading `ProductVariant.bulkPricing` (as the quote does) filters on the product as well as the variant
- The key cascades on update: changing `product_variants.productId` would move the variant's tiers with it. No application code changes that column
- The migration fails if a foreign row already exists; `inventory-pricing-conflicts.sql` lists them. After a failed deployment, clean the rows, then run `prisma migrate resolve --rolled-back 20261125163210_ttw272_bulk_tier_variant_owner` before deploying again

Overlap enforcement:

- API rejects overlapping quantity ranges via `BulkPricingService.assertNoOverlap`
- PostgreSQL also rejects overlaps via `EXCLUDE USING gist` on `(productId, coalesced variantId, currency, int4range)` (TTW-024)
- A tier with an empty `maxQuantity` is open-ended and stored as an unbounded range, so it overlaps every higher quantity (TTW-005)
- `minQuantity` and `maxQuantity` cannot exceed 2147483646, the largest value that range can hold. The admin API rejects anything higher with a 400 (TTW-163)
- The columns and constraint behind this are listed in `database-only-objects.md`

Which tier a standard quote applies (TTW-271):

- A variant with tiers of its own uses only those. When none covers the quantity, the base price applies, with no fallback to the product tiers
- A variant without tiers of its own uses the product-level tiers (`variantId` empty), never another variant's
- Product-level tiers read the **total quantity of the product** in the cart, across sizes, colours and lines (TTW-095): 20 S + 20 M + 20 L get the 60-piece tier. Two products in one cart stay separate. The tier price replaces the base price; size and view surcharges are added after it
- A variant's own tiers still read the quantity of that variant's order line
- A variant's price difference stays on top of a product tier (TTW-240): unit price = tier price + (variant price − product price) + size upcharge + view surcharge. Example: product ₦5,000, tier 20+ = ₦4,500, black variant ₦5,500 → ₦5,000 at 20 pieces. The difference may be negative
- A variant's own tiers set the price alone, with no difference added. A product with no product price (variant prices only) has nothing to compare with: the tier replaces the base price
- A quote whose unit price would be zero or less is refused with 400 `BULK_TIER_PRICE_NOT_POSITIVE`
- Campaign orders ignore bulk tiers

### Product view pricing

View surcharge rules are stored in:

- `ProductViewPricing`

Uniqueness includes currency:

- `@@unique([productId, variantId, productViewId, currency])`

That index does not stop two rows with no variant, because Postgres treats `NULL` values as distinct. A partial unique index does (TTW-094, listed in `database-only-objects.md`): at most one row per product, view and currency when `variantId` is `NULL`.

Admins write the product-level surcharge (the row with no variant, which applies to every variant) through (TTW-094):

- `PUT views/:viewId/surcharges/:currency` with `{ "amount": 1000 }` creates or replaces it. Repeating it is safe, including two requests at once.
- `DELETE` on the same path removes the product-level row only, and succeeds when there is nothing to remove.

Rules that already applied and are unchanged:

- The first view of a design is free. The surcharge is charged for the other views, in `DesignView` id order.
- Variant-level rows (`variantId` set) are still read by pricing, but these routes never create, change or delete them. Editing them needs its own ticket.
- The more specific row wins (TTW-220). For a given product, view and currency, a variant's own row sets that variant's surcharge and replaces the product-level row for it, even when its amount is `0`. A variant with no row of its own uses the product-level row. This never depends on row order. Products with only one kind of row quote as before. The admin screens only show and edit the product-level row, so a variant row that overrides it is not visible there.
- A change applies to new quotes and orders only.

## Discounts

### Discount model

Discounts are stored in `Discount` and attached through join tables:

- `DiscountProduct`
- `DiscountVariant`
- `DiscountCampaign`

Discount resolution in `PricingService` (`discount-engine.ts`, TTW-096):

- **Standard quotes** read the active, in-date discounts of scope `VARIANT` (linked variants in the cart), `PRODUCT` (linked products in the cart) and `ORDER` with no links (sitewide). **Campaign quotes** read the one active `CAMPAIGN` discount of the campaign and **fail closed** when more than one is in effect (TTW-024). `BULK` discounts are never applied.
- **Cascade.** Variant, then product, then order; each level applies to the unit price left by the previous one. Percentages and FIXED amounts are **per unit** at every scope (an ORDER-scope FIXED discount is therefore an amount off each unit). A FIXED amount is capped at the price left and must match the quote currency.
- **Minimum order amount** is checked against the merchandise subtotal before any discount.
- **Codes.** A discount with a code applies only when the quote or order request carries `discountCode` (trimmed, case-insensitive, one code per request). A discount without a code applies by itself. A coded discount that cannot apply refuses the request with 400 and a stable code: `DISCOUNT_CODE_INVALID` (unknown, inactive, outside its dates or not applicable to the cart, with the same answer), `DISCOUNT_MINIMUM_NOT_MET` or `DISCOUNT_EXHAUSTED`. An automatic discount that cannot apply is skipped. This also holds for campaign discounts: a campaign discount that has a code now needs it.
- **Usage limit.** The quote reads `redeemedCount < maxRedemptions` as an advisory check. The order counts the use when it is created, in its transaction, with one conditional `UPDATE` (no pre-read): no row updated refuses the order with `DISCOUNT_EXHAUSTED`. When an unpaid order is cancelled or expires, each `OrderDiscount` is claimed once through `releasedAt` and the use is given back.
- The quote returns `appliedDiscounts` (id and amount of each) and the order stores one `OrderDiscount` per discount; the line keeps the total unit discount in its price snapshot.

Enforced at discount create/update (admin, `DiscountsService.validateActiveDiscountRules` + `discount_active_locks`):

- **One active discount per subject** (sitewide, or per campaign/product/variant). Subject is determined by scope and link tables.
- **FIXED requires currency.** For FIXED, only one active discount per (subject, currency).
- **PERCENTAGE and FIXED cannot both be active** for the same subject (DB trigger on locks).
- Concurrent ACTIVE writes collide on `@@unique([subjectKind, subjectId, currencyKey])`.

OrderDiscount usage:

- when an order is created (standard or campaign), one `OrderDiscount` row per applied discount is created with `orderId`, `discountId`, `currency`, and `amountApplied` for audit and reporting, in the same transaction as the order. Before TTW-096 standard orders stored none.

## Campaign-Specific Economics

Campaign checkout distinguishes between:

- buyer price
- organizer cost basis

In campaign mode:

- `unitBasePrice` comes from `CampaignProductPrice`
- `organizerCostBasis` is separately derived from the underlying blank cost and applicable organizer-borne surcharge

This is useful for:

- organizer reporting
- payout calculations
- auditing the gap between selling price and underlying cost

Current limitation:

- organizer price floor is not enforced yet

Recommended rule:

- reject a campaign price if it is below the maximum effective organizer cost basis across eligible variants

## Current Rounding Policy

Implementation lives in:

- `apps/api/src/pricing/currency-rounding.ts`

Current configuration supports:

- `minorUnitsPerMajor`
- `roundingMode`
- `displayGranularity`

Supported rounding modes:

- `HALF_UP`
- `HALF_EVEN`
- `CEILING`
- `FLOOR`

Current `NGN` config:

- `minorUnitsPerMajor = 100`
- `roundingMode = HALF_EVEN`
- `displayGranularity = 100`

This means:

- line and intermediate money values are rounded to kobo precision
- final displayed order total is rounded to the nearest `100 NGN`

## Where Rounding Is Applied Today

### Rounded to minor units

The current implementation rounds to minor units at meaningful money boundaries, including:

- subtotal aggregation
- discount aggregation
- VAT amount
- organizer cost basis
- option upcharge sum
- bulk adjustment
- unit-before-discount
- unit final price
- line total
- campaign discount amount
- view surcharge total

### Rounded to display granularity

Only the final order total is rounded to display granularity:

- `totalAmount = roundToDisplayGranularity(totalBeforeDisplayRounding, currency)`

## Is The Current Rounding Good Enough?

For current NGN-only v1 checkout, the implementation is acceptable with caveats.

Strengths:

- rounding is centralized
- policy is configurable per currency entry
- float noise is reduced for fractional steps
- rounding happens at meaningful money boundaries instead of after every arithmetic operator

Caveats:

- arithmetic still uses JavaScript `number`, not exact decimal arithmetic (acceptable for interim NGN v1 with minor-unit rounding at money boundaries; revisit if policy complexity grows)
- display-granularity rounding can make `totalAmount` differ from the direct sum of persisted components
- **TTW-024:** orders now persist `vatAmount`, `roundingAdjustment`, VAT basis/rate flags, and `pricingPolicyVersion`; legacy rows leave these null (unreproducible)

Order total invariant (new orders):

- `subtotalAmount` = merchandise **before** discounts
- `discountAmount` = sum of unit discounts × quantity
- `subtotalAmount - discountAmount` = sum of line totals
- `totalAmount = totalBeforeDisplayRounding + roundingAdjustment`

Campaign discount resolution:

- fail-closed when more than one active campaign discount matches
- never silently picks an unordered `findFirst` row

Database enforcement (TTW-024):

- `bulk_pricing` quantity ranges: `EXCLUDE USING gist` (concurrent overlap rejected)
- `discount_active_locks`: unique subject locks + PCT/FIXED compatibility trigger
- conflict inventory: `apps/api/scripts/inventory-pricing-conflicts.sql`

Recommended follow-up (owner-gated / later tickets):

1. signed legal VAT / receipt / accounting matrix and immutable effective-dated tax policy versions
2. quote-drift confirmation UX before order/payment creation
3. exact decimal/minor-unit arithmetic if complexity increases beyond NGN interim policy
4. overlapping discount **effective-window** exclusion (today: one ACTIVE lock per subject, stricter than date-windowed app checks)

## Currency Strategy

The system is currently schema-driven for currency:

- `CurrencyCode` is an enum
- most price-bearing models store a `currency`

For the current Nigeria-only release, this is appropriate.

If multi-currency support is later introduced, separate:

- currency metadata
- pricing display policy

Intrinsic currency metadata:

- code
- symbol
- minor units per major unit

Business display policy:

- display granularity
- rounding mode
- optional merchandising endings

Merchandising endings such as `.99` should be treated as pricing-policy behavior, not intrinsic currency behavior.

## Documentation Requirements For Future Changes

Any change to pricing behavior must update:

- Swagger docs for affected endpoints and DTOs
- inline code documentation for non-trivial logic
- this document
- `docs/fundraising-campaign-management.md`
- tests covering:
  - standard quote calculation
  - campaign quote calculation
  - rounding behavior
  - overlap rejection for tiers or discounts
