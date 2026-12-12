# TTW-323 — Require permissions on admin catalog, inventory, pricing and discounts

**Epic:** Admin console
**Status:** Implemented-unverified (implemented 2026-12-11, independent implementation review PASS WITH CHANGES, nothing committed yet)
**Risk:** Critical (prices and stock)
**Blocked by:** none (TTW-317 is merged into `main`, 2026-12-08)
**Blocks:** Production use of admin price editing, together with TTW-331 (audit trail)

## Background

TTW-317 added admin roles and permissions, but only for managing admins. The 57 routes below (products, categories, inventory, bulk pricing and discounts) are still marked `ANY_ADMIN` in `apps/api/src/admin/admin-route-permissions.ts`: every admin, whatever their role, can call them.

## Routes in scope

- `GET /admin/bulk-pricing`
- `POST /admin/bulk-pricing`
- `DELETE /admin/bulk-pricing/:id`
- `PATCH /admin/bulk-pricing/:id`
- `GET /admin/categories`
- `POST /admin/categories`
- `DELETE /admin/categories/:id`
- `PATCH /admin/categories/:id`
- `GET /admin/discounts`
- `POST /admin/discounts`
- `GET /admin/discounts/:id`
- `PATCH /admin/discounts/:id`
- `PATCH /admin/inventory/variant/:variantId`
- `GET /admin/products`
- `POST /admin/products`
- `DELETE /admin/products/:id`
- `GET /admin/products/:id`
- `PATCH /admin/products/:id`
- `DELETE /admin/products/:productId/image-roles/:roleId`
- `PATCH /admin/products/:productId/image-roles/:roleId`
- `POST /admin/products/:productId/images`
- `DELETE /admin/products/:productId/images/:imageId`
- `PATCH /admin/products/:productId/images/:imageId`
- `POST /admin/products/:productId/images/:imageId/roles`
- `POST /admin/products/:productId/images/upload`
- `GET /admin/products/:productId/options`
- `POST /admin/products/:productId/options`
- `DELETE /admin/products/:productId/options/:optionId`
- `PATCH /admin/products/:productId/options/:optionId`
- `POST /admin/products/:productId/options/:optionId/values`
- `DELETE /admin/products/:productId/options/:optionId/values/:valueId`
- `PATCH /admin/products/:productId/options/:optionId/values/:valueId`
- `DELETE /admin/products/:productId/options/:optionId/values/:valueId/upcharges/:currency`
- `PUT /admin/products/:productId/options/:optionId/values/:valueId/upcharges/:currency`
- `POST /admin/products/:productId/prices`
- `DELETE /admin/products/:productId/prices/:priceId`
- `PATCH /admin/products/:productId/prices/:priceId`
- `GET /admin/products/:productId/surcharges`
- `GET /admin/products/:productId/variants`
- `DELETE /admin/products/:productId/variants/:variantId`
- `PATCH /admin/products/:productId/variants/:variantId`
- `POST /admin/products/:productId/variants/:variantId/prices`
- `DELETE /admin/products/:productId/variants/:variantId/prices/:priceId`
- `PATCH /admin/products/:productId/variants/:variantId/prices/:priceId`
- `POST /admin/products/:productId/views`
- `DELETE /admin/products/:productId/views/:viewId`
- `PATCH /admin/products/:productId/views/:viewId`
- `POST /admin/products/:productId/views/:viewId/effects`
- `DELETE /admin/products/:productId/views/:viewId/effects/:effectId`
- `PATCH /admin/products/:productId/views/:viewId/effects/:effectId`
- `POST /admin/products/:productId/views/:viewId/layers`
- `DELETE /admin/products/:productId/views/:viewId/layers/:layerId`
- `PATCH /admin/products/:productId/views/:viewId/layers/:layerId`
- `PATCH /admin/products/:productId/views/:viewId/print-area`
- `POST /admin/products/:productId/views/:viewId/print-area`
- `DELETE /admin/products/:productId/views/:viewId/surcharges/:currency`
- `PUT /admin/products/:productId/views/:viewId/surcharges/:currency`

## Proposal

Everything below follows the owner decisions of 2026-12-07 (see "Owner decisions").

### Permission codes

| Code               | Description in `ADMIN_PERMISSIONS` (shown on the Roles page) | Allows                                                                                                                              |
| ------------------ | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `catalog.manage`   | Create, edit and delete products and categories              | Products, categories, options, variants, images, views, print areas, template layers and effects, product status (publish, archive) |
| `pricing.manage`   | Change prices, surcharges, bulk pricing and discounts        | Base and variant prices, option and view surcharges, bulk tiers, discounts                                                          |
| `inventory.manage` | Change stock                                                 | Stock on hand, reserved, low-stock threshold, stock tracking, availability                                                          |

No `*.view` code: see "Reads" below.

### Code of every route (57)

**`catalog.manage` (32)**

- `POST /admin/categories`
- `PATCH /admin/categories/:id`
- `DELETE /admin/categories/:id`
- `POST /admin/products`
- `PATCH /admin/products/:id`
- `DELETE /admin/products/:id`
- `POST /admin/products/:productId/options`
- `PATCH /admin/products/:productId/options/:optionId`
- `DELETE /admin/products/:productId/options/:optionId`
- `POST /admin/products/:productId/options/:optionId/values`
- `PATCH /admin/products/:productId/options/:optionId/values/:valueId`
- `DELETE /admin/products/:productId/options/:optionId/values/:valueId`
- `PATCH /admin/products/:productId/variants/:variantId`
- `DELETE /admin/products/:productId/variants/:variantId`
- `POST /admin/products/:productId/images`
- `POST /admin/products/:productId/images/upload`
- `PATCH /admin/products/:productId/images/:imageId`
- `DELETE /admin/products/:productId/images/:imageId`
- `POST /admin/products/:productId/images/:imageId/roles`
- `PATCH /admin/products/:productId/image-roles/:roleId`
- `DELETE /admin/products/:productId/image-roles/:roleId`
- `POST /admin/products/:productId/views`
- `PATCH /admin/products/:productId/views/:viewId`
- `DELETE /admin/products/:productId/views/:viewId`
- `POST /admin/products/:productId/views/:viewId/print-area`
- `PATCH /admin/products/:productId/views/:viewId/print-area`
- `POST /admin/products/:productId/views/:viewId/layers`
- `PATCH /admin/products/:productId/views/:viewId/layers/:layerId`
- `DELETE /admin/products/:productId/views/:viewId/layers/:layerId`
- `POST /admin/products/:productId/views/:viewId/effects`
- `PATCH /admin/products/:productId/views/:viewId/effects/:effectId`
- `DELETE /admin/products/:productId/views/:viewId/effects/:effectId`

**`pricing.manage` (15)**

- `POST /admin/products/:productId/prices`
- `PATCH /admin/products/:productId/prices/:priceId`
- `DELETE /admin/products/:productId/prices/:priceId`
- `POST /admin/products/:productId/variants/:variantId/prices`
- `PATCH /admin/products/:productId/variants/:variantId/prices/:priceId`
- `DELETE /admin/products/:productId/variants/:variantId/prices/:priceId`
- `PUT /admin/products/:productId/options/:optionId/values/:valueId/upcharges/:currency`
- `DELETE /admin/products/:productId/options/:optionId/values/:valueId/upcharges/:currency`
- `PUT /admin/products/:productId/views/:viewId/surcharges/:currency`
- `DELETE /admin/products/:productId/views/:viewId/surcharges/:currency`
- `POST /admin/bulk-pricing`
- `PATCH /admin/bulk-pricing/:id`
- `DELETE /admin/bulk-pricing/:id`
- `POST /admin/discounts`
- `PATCH /admin/discounts/:id`

**`inventory.manage` (1)**

- `PATCH /admin/inventory/variant/:variantId`

**Reads: stay `ANY_ADMIN` (9)**

- `GET /admin/categories`
- `GET /admin/products`
- `GET /admin/products/:id`
- `GET /admin/products/:productId/options`
- `GET /admin/products/:productId/variants`
- `GET /admin/products/:productId/surcharges`
- `GET /admin/bulk-pricing`
- `GET /admin/discounts`
- `GET /admin/discounts/:id`

Written reason (question 3): these change nothing and hold no personal data. Each of the three write permissions needs them (the pricing screens load products and variants), and `RequirePermission` accepts one code only, so gating them would need extra codes or a guard change. Discount codes and stock levels stay visible to every admin.

### Overlaps to know (current behaviour, not changed here)

- **Variant availability** (`isAvailable`) is writable by two routes: the variant update (`catalog.manage`) and the inventory update (`inventory.manage`). Both are kept: either holder can take a variant off sale.
- **Catalog edits can delete prices and stock.** Creating, updating or deleting an option or option value regenerates variants (`products.service.ts`, `regenerateVariants`). Stale variants with no order are deleted, and the database cascades to their variant prices, stock row, variant bulk tiers and variant discount links. Adding a new option makes every existing variant stale. Deleting a variant, product, view or option value also removes the prices or surcharges attached to it. Under this proposal `catalog.manage` alone is enough (question 4).
- **New variants start sellable, at base price, with no stock limit.** `regenerateVariants` creates variants with `isAvailable: true` and no stock row (`products.service.ts:1958-1964`). A variant without a stock row is not tracked and stays sellable (`inventory-lifecycle.service.ts:49-50`, `pricing.service.ts:958`), and without a variant price it falls back to the base price. So a holder of `catalog.manage` alone can put a new variant on sale at base price with unlimited stock. Owner decision 4 accepts what `catalog.manage` can do; this consequence is new. TTW-332 now covers it (section "New variants start sellable at the base price with unlimited stock"; TTW-332 records option N1 as chosen: new variants start unavailable; N2 and N3 are the alternatives it lists). Frozen by a characterization test here, to be updated when that fix lands.
- **Catalog fields feed shipping.** Weight and package dimensions of products and variants are written under `catalog.manage` and used to compute the shipping quote (`pricing.service.ts:631`, `:1064`). `catalog.manage` is therefore not money-free.
- **A designable view or option value added without a surcharge costs nothing extra.** Same family as the point above.

### Not closed by this ticket

After this ticket, these routes still change what a customer pays and are not covered by the three codes. They belong to other tickets:

- `PATCH /admin/site-settings` (`vatRate`, `pricesIncludeVat`, `vatAppliesToShipping`, `currency`): TTW-326.
- Shipping rates and rules (`/admin/shipping-rates`, `/admin/shipping-rules`, zone rates and rules): TTW-324.
- Campaign offer prices (`/campaigns/:id/offers`, `@Roles(ORGANIZER, ADMIN)`): an admin can only change offers of their own draft campaign (`campaigns.service.ts:962`); low risk, TTW-325.

The acceptance criteria therefore speak of the 57 routes, not of "all prices". Reads also show every discount code to every admin, including one with no role; the owner accepted it (decision 3) and the policy document must say so plainly.

### System roles

| Role          | New codes                                              |
| ------------- | ------------------------------------------------------ |
| Super admin   | `catalog.manage`, `pricing.manage`, `inventory.manage` |
| Admin manager | none (it touches no money)                             |

No new system role: business roles are custom roles created on the Roles page (question 5). Consequences:

- Admins holding Admin manager, a custom role or no role can no longer change catalog, prices or stock until their role includes the code. Every admin that existed at TTW-317 was given Super admin.
- By the TTW-317 no-escalation rule, an Admin manager cannot invite or assign a role holding any of the three codes. Only someone who holds them can.

### Admin app

Menu entries **Catalog** and **Pricing** stay visible (reads are open). Without the code, action buttons are not rendered, fields are disabled, and one line explains it (for example "You can view products but not change them."). While permissions load or fail to load, nothing is granted (`useMyAdminPermissions`).

| Screen / component                                                                                                                                                                     | Needs                                  | Hidden or disabled without it                                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `catalog/products`                                                                                                                                                                     | `catalog.manage`                       | "New product" and "New category" entry points                                                                                      |
| `catalog/products/new`                                                                                                                                                                 | `catalog.manage`                       | Whole form: show a no-permission state                                                                                             |
| `catalog/categories`                                                                                                                                                                   | `catalog.manage`                       | Create, edit, delete                                                                                                               |
| `catalog/products/[id]`: `ProductSettingsPanel`                                                                                                                                        | `catalog.manage`                       | Save, delete product                                                                                                               |
| same page: `ViewWorkshopPanel` (view save and delete, layer reorder, create, delete), `CreateProductViewForm`, `LayerCard` / `NewLayerCard`, `PrintAreaEditor`, `TemplateEffectsPanel` | `catalog.manage`                       | Add, upload, save, reorder, delete, drag editing of the print area                                                                 |
| `ProductMerchandisingPanels`: options, values, media, image roles                                                                                                                      | `catalog.manage`                       | Add, save, delete, upload, URL import                                                                                              |
| `ProductMerchandisingPanels`: `BasePricesSection`, `BasePriceRow`, `VariantPriceRow`, variant "add price"                                                                              | `pricing.manage`                       | Add, save, delete                                                                                                                  |
| `VariantDeepCard`: variant details (name, SKU, weight, dimensions) and delete                                                                                                          | `catalog.manage`                       | Fields disabled; save details and delete variant hidden                                                                            |
| `VariantDeepCard`: inventory block                                                                                                                                                     | `inventory.manage`                     | Stock fields and save                                                                                                              |
| `VariantDeepCard`: availability checkbox (both saves send `isAvailable`)                                                                                                               | `catalog.manage` or `inventory.manage` | Disabled with neither. With only `inventory.manage` it is saved by "Save inventory"; with only `catalog.manage`, by "Save details" |
| `ProductSurchargesPanel`                                                                                                                                                               | `pricing.manage`                       | Save, remove                                                                                                                       |
| `pricing/discounts`                                                                                                                                                                    | `pricing.manage`                       | One form serves both viewing and editing: fields disabled, Save and New hidden (details stay readable, decision 3)                 |
| `pricing/bulk-pricing`                                                                                                                                                                 | `pricing.manage`                       | Same: fields disabled, Save, Delete and New hidden                                                                                 |

Three states of the permission check, for every gated screen: **loading** shows a skeleton; **error** shows "Could not check your permissions" with a retry (`refetch` exists), never the read-only line; **no permission** shows the "You can view but not change" line. The rules live in a tested helper, `apps/admin/lib/catalog-access.ts` (`canManageCatalog`, `canManagePricing`, `canManageStock`, `canToggleAvailability`), like `lib/order-access.ts` and `lib/payout-access.ts`.

Between slice 1 and slice 2 a limited admin sees controls that answer 403 (the screens use `alert(e.message)`). Accepted: nobody holds a limited role yet.

The Roles page needs no change: it lists `ADMIN_PERMISSIONS` from the API.

### Data migration

No schema change. Generate an empty migration with the Prisma CLI (`pnpm --filter api exec prisma migrate dev --create-only --name ttw323_catalog_pricing_permissions`), then add the data statement, as TTW-317 did:

```sql
INSERT INTO "admin_role_permissions" ("roleId", "permission") VALUES
  ('admin_role_super_admin', 'catalog.manage'),
  ('admin_role_super_admin', 'pricing.manage'),
  ('admin_role_super_admin', 'inventory.manage')
ON CONFLICT DO NOTHING;
```

The timestamp must sort after `20261211130036_ttw322_payout_reconciliation_permissions`. The file header states idempotency and reversal, as TTW-322 does. Reversal: `DELETE FROM "admin_role_permissions" WHERE "permission" IN ('catalog.manage','pricing.manage','inventory.manage')`; it also removes the rights from custom roles.

## Invariants

- The API is the authority; hiding a control is never the only protection.
- Super admins can do everything they can do today.
- Every route above ends with a permission code or a written reason to stay `ANY_ADMIN`.
- Rules of TTW-317 hold: read per request, no escalation, last role manager kept.
- No change to business behaviour (state machines, money, stock): authorization only. See `.cursor/rules/financial-integrity.mdc`.

## Implementation plan

Two slices, each a reviewable diff. Slice 1 is small and security-relevant; slice 2 is large in UI lines but has no authority. Both close this ticket.

**Slice 1: API (Critical review)**

1. Write the tests of the test plan and show the new e2e spec failing (200 where 403 is expected).
2. Give the Super admin role to the admin fixtures of the existing specs that call these routes: `admin-product-surcharges`, `bulk-pricing-quantity-limits`, `bulk-pricing-variant-owner`, `product-badge-flags`, `product-colour-options`, `workshop-unpublished-product` (`apps/api/test/*.e2e-spec.ts`; none sets `adminRoleId` today). Fixture change only: no assertion is touched.
3. Add the three codes to `apps/api/src/auth/admin-permissions.ts`.
4. Add `@RequirePermission` **per handler** (not per class: reads stay open) on `admin-products`, `admin-categories`, `admin-discounts`, `admin-bulk-pricing` and `admin-inventory` controllers, with a documented 403 `@ApiResponse` on each.
5. Update the 48 write entries of `admin-route-permissions.ts`.
6. Add the data migration; `pnpm openapi:generate`.
7. Update `docs/admin-roles-and-permissions-policy.md` (permission table, "Super admin = all" count, the Operations reversal line, "Admin manager touches no money", the paragraph saying catalogue routes are still `ANY_ADMIN`) and the stale comments at the top of `admin-permissions.ts` and `admin-route-permissions.ts`.

**Slice 2: admin app**

8. Gate the screens of the table above with `useMyAdminPermissions`.
9. Playwright journey and `docs/playwright/prd-test-manifest.json`.
10. Open discount codes and "Not supported yet" in `docs/admin-roles-and-permissions-policy.md`.

**Coordination.** TTW-328 (stock edit: `inventory.service.ts` and its DTO) and TTW-332 (`products.service.ts`) edit files this ticket touches; TTW-331 (audit trail) adds entries on the same write paths. Here handlers change only by their decorator, so conflicts should be small. TTW-321 to TTW-326 all edit `admin-permissions.ts`, `admin-route-permissions.ts`, the policy doc and OpenAPI: implement one at a time. The discounts page loads `GET /admin/campaigns` for its campaign picker: if the campaigns ticket (TTW-325) gates that read, the picker needs an explicit no-permission state.

**Regression risks.** A write route left without a code (caught by `admin-route-permissions.spec.ts` and the table-driven e2e); a code set on the class that closes the reads; limited admins losing access they use today (intended, see System roles).

## Test plan

- **Unit:** `admin-route-permissions.spec.ts` (decorators match the list) plus a new pinned case "guards the catalog, pricing and inventory routes (TTW-323)" listing the 32 / 15 / 1 routes and the 9 `ANY_ADMIN` reads, written from this ticket and not from the map (as TTW-321 and TTW-322 did); and `admin-permissions.spec.ts` (system roles).
- **API e2e, new `apps/api/test/admin-catalog-pricing-permissions.e2e-spec.ts`, real Postgres:**
  - two kinds of case, kept apart: the table of the 48 write routes uses fake ids and "passes" means `status !== 403` (as `admin-money-permissions.e2e-spec.ts` does); the unchanged-rows case uses real seeded rows;
  - table of the 48 write routes: an admin with no role and an Admin manager get 403;
  - a deliberately invalid body on `POST /admin/products` and on the multipart `images/upload` gets 403, not 400 (the guard runs before validation and the file interceptor);
  - an unauthenticated request gets 401;
  - characterization: an admin holding only `catalog.manage` adds an option value, and the new variant's availability, stock row and price fallback are asserted as they are today (see Overlaps). TTW-332 will flip this test (new variants unavailable), so it must update it in the same change;
  - a custom role holding one code passes its own routes (not 403) and gets 403 on the other two groups;
  - Super admin passes all 48;
  - a refused price, discount, bulk tier and stock write leaves the rows unchanged (compare before and after);
  - the 9 reads answer 200 for an admin with no role;
  - a customer session gets 403;
  - removing the code from a role applies on the next request of an open session.
- **Migration:** `admin-roles.e2e-spec.ts` (database and code agree) after `migrate deploy`.
- **Admin unit, required:** `apps/admin/__tests__/lib/catalog-access.test.ts` for the helper (the three codes, availability = catalog or inventory, loading and error grant nothing).
- **Playwright, new `tests/e2e/admin/catalog-pricing-permissions.comprehensive.spec.ts`:** the seeded Admin manager opens a product, categories, discounts and bulk pricing, sees the data and the notice, and finds no action; the Super admin still sees the actions. Existing catalog, product, surcharge and bulk-pricing journeys stay green.
- **Concurrency and idempotency: waived, on purpose.** `financial-integrity.mdc` asks for duplicate and concurrent tests when money or stock logic changes. Here no write logic, state or transaction changes, and the guard only reads. Accepted race: a request that passed the guard completes even if the role changes a moment later. The real stock concurrency problem is TTW-328.
- **Gates:** `pnpm lint`, `typecheck`, `test`, `pnpm --filter admin test`, `format:check`, `migrations:check`, `openapi:check`, `playwright:validate`, `docs:validate`, `pnpm --filter api test:coverage` then `coverage:ratchet` and `coverage:diff` (it needs the coverage file), `pnpm --filter api test:e2e`.

## Follow-ups (found while designing, not part of this ticket)

- Audit trail of price, bulk tier, discount and stock changes: TTW-331.
- `InventoryService.updateVariantInventory` reads then writes without a transaction and lets an admin overwrite `reserved`: TTW-328.
- Adding an option deletes unordered variants with their prices and stock, TTW-332. New variants start sellable with no stock limit: covered by TTW-332 (option N1, new variants start unavailable).

## Owner decisions

The owner approved all seven recommendations on 2026-12-07 ("Oui, tout valider"):

1. Three codes: `catalog.manage`, `pricing.manage`, `inventory.manage`.
2. Discounts are covered by `pricing.manage`.
3. Reads stay open to every admin, including stock levels and discount codes.
4. `catalog.manage` is enough for catalog edits that delete prices or stock; the warning or protection is handled separately.
5. No ready-made business role; only Super admin receives the three codes. The consequence for Admin manager is accepted.
6. No two-person approval for price or discount changes for now.
7. Record who changed a price, a discount or the stock, and when, in a separate ticket, before production.

Added 2026-12-11, after the design review: the owner accepts that `catalog.manage` alone can create sellable variants with no stock limit at base price (finding F1, see Overlaps), until it is fixed. TTW-332 covers it; if TTW-332's choice changes, only the characterization test of this ticket needs updating. TTW-323 is not blocked by it.

### Questions as asked

1. **Combien de droits différents ?** Je propose trois : « catalogue » (produits, catégories, photos), « prix » (prix, suppléments, tarifs de gros, remises) et « stock ». _Recommandation : ces trois-là._ Cela permet par exemple de confier le stock à quelqu'un sans lui laisser changer les prix.
2. **Les remises vont-elles avec les prix, ou avec un droit à part ?** _Recommandation : avec les prix._ Une remise change ce que le client paie ; un quatrième droit n'est utile que si une personne doit créer des remises sans toucher aux prix.
3. **Tous les admins peuvent-ils continuer à consulter les produits, le stock, les prix et les codes de remise, sans pouvoir les modifier ?** _Recommandation : oui._ Seules les modifications demandent un droit.
4. **Certaines modifications du catalogue effacent des prix et du stock.** Par exemple, ajouter une option « Taille » à un produit supprime les variantes jamais commandées, avec leurs prix et leur stock. Le droit « catalogue » suffit-il pour cela ? _Recommandation : oui_, et traiter à part l'avertissement ou la protection. L'autre choix est d'exiger les trois droits pour ces actions, ce qui bloquerait la personne chargée du seul catalogue.
5. **Faut-il des rôles tout prêts (« Responsable catalogue », « Responsable stock ») ?** _Recommandation : non._ Seul le Super admin reçoit ces droits au départ, et vous créez vos rôles dans l'écran « Roles ». Conséquence : un « Admin manager » ne pourra plus modifier le catalogue, les prix ou le stock, ni donner à quelqu'un un rôle qui le permet.
6. **Faut-il qu'une deuxième personne valide un changement de prix ou une remise ?** _Recommandation : non pour l'instant._ Ce serait un développement à part.
7. **Voulez-vous savoir qui a changé un prix, une remise ou le stock, et quand ?** Aujourd'hui, seuls les suppléments sont enregistrés. _Recommandation : oui, dans un ticket séparé, avant la mise en production._

## Acceptance criteria

- [ ] Each of the 57 routes in scope is classified; each write route refuses an admin without the permission (403) and accepts one with it.
- [ ] The admin app does not offer actions the signed-in admin cannot do.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] OpenAPI, migration, policy doc and Playwright manifest updated.

## Out of scope

- Permissions of the other domains (TTW-321 to TTW-326).
- Any two-person approval rule not decided by the owner.

## Design review

**2026-12-11, independent read-only reviewer (subagent): PASS WITH CHANGES.** Verified with file and line evidence: the 57 routes are each classified once and the 32 / 15 / 1 / 9 split matches the controllers; no catalog DTO carries a price or stock field (only `isAvailable` overlaps); the cascades are real; the guard supports per-handler codes and runs before validation; the TTW-317 rules are untouched; the migration is idempotent; the six e2e specs listed are the only ones calling these routes and none sets `adminRoleId`; no other path writes prices, discounts or stock except order-time reservations (`inventory-lifecycle.service.ts`) and seed scripts.

| #   | Severity | Finding                                                              | Applied in                                      |
| --- | -------- | -------------------------------------------------------------------- | ----------------------------------------------- |
| F1  | High     | `catalog.manage` can create sellable, unlimited-stock variants       | Overlaps, characterization test, TTW-332        |
| F2  | High     | `catalog.manage` changes shipping through weight and dimensions      | Overlaps                                        |
| F3  | High     | Pricing is not closed: VAT settings, shipping rates, campaign offers | "Not closed by this ticket", acceptance wording |
| F4  | Medium   | Classification test cannot catch systematic errors                   | Pinned spec case                                |
| F5  | Medium   | e2e under-specified                                                  | Test plan                                       |
| F6  | Medium   | Gate list incomplete                                                 | Gates line                                      |
| F7  | Medium   | Admin helper test required; error state wrongly read-only            | Admin app, Test plan                            |
| F8  | Medium   | UI table gaps                                                        | UI table                                        |
| F9  | Medium   | Docs list too short                                                  | Plan step 9, migration                          |
| F10 | Medium   | Concurrency waiver not explicit                                      | Test plan                                       |
| F11 | Low      | Missing cross-references                                             | Blocks, Coordination, Follow-ups                |
| F12 | Low      | Open reads expose discount codes                                     | "Not closed by this ticket"                     |

I spot-checked F1 and F2 against the code (`products.service.ts:1958-1964`, `inventory-lifecycle.service.ts:49-50`, `pricing.service.ts:958`, `:631`); the other claims were not re-verified. F1 was then accepted by the owner (see Owner decisions); TTW-332's section on it was added on 2026-12-11, after this review.

**Third (final) pass, 2026-12-11, same reviewer: PASS WITH CHANGES** (wording on TTW-332's choice, test flip, review log; all applied). **Second pass, same day: PASS WITH CHANGES.** F2 to F12 resolved; route counts and tables consistent. Remaining points, all applied: F1 pointed to a ticket that did not contain it (wording corrected; TTW-332 then added it to its scope); table formatting (reformatted); documentation and code-comment updates moved to slice 1 so each slice leaves the docs true; campaign offers confirmed in TTW-325's scope.

## Implementation reviews

Independent implementation review (Critical level, read-only subagent), 2026-12-11: **PASS WITH CHANGES**, no Critical or High finding. It checked the 48 write routes and 9 reads against the table, the migration, the e2e spec, every admin screen, the policy doc and the generated contracts.

- M1 (Medium) — the new e2e spec failed on 3 runs out of 8 for the reviewer (`expected 403, got 404`, once `expected 200, got 404`); the unmodified TTW-322 spec `admin-money-permissions.e2e-spec.ts` shows the same symptom (3 of 6). Cause not found (the guard reads the database on every request). My own full API e2e run and the Playwright run did not hit it. **Known shared test flake, to diagnose in its own ticket; not caused by this ticket's code.**
- M2 — ticket evidence missing: done below.
- M3 — Playwright journeys were added to `tests/e2e/admin/admin-roles.comprehensive.spec.ts` (manifest id `ADMIN-CATALOG-PERMISSIONS`) instead of the planned new file, because they change the seeded Admin manager's role and Playwright only serialises tests inside one file. Stock and availability controls are covered by the unit tests of `catalog-access` only, not by a browser journey.
- L1 — the read-open e2e checks "neither 401 nor 403" on placeholder ids rather than a 200 on a real row. Accepted.
- L2 — an admin holding only `pricing.manage` or `inventory.manage` sees the catalog part read-only without the one-line explanation (the notice is hidden when any of the three rights is held); the options/photos card says it needs the catalog permission. Accepted, cosmetic.
- L3 — out of scope, already on the branch: `pnpm docs:validate` fails on `docs/tickets/README.md:255` ("Superseded"); `pnpm format:check` flags `apps/app/__tests__/lib/products.test.ts` (TTW-307).

## Deviations from the plan

- The migration is hand-written, data only (3 `INSERT ... ON CONFLICT DO NOTHING`), like TTW-321 and TTW-322, instead of CLI-generated, to avoid `migrate dev` on the shared dev database. Idempotent; reversal in the header and the policy doc.
- While the permission check or the product loads, the screens show plain text rather than a skeleton.
- Concurrency tests waived on purpose: authorization only, the guard is read-only.

## Verification evidence

Run 2026-12-11 in the worktree, Node 24:

- `pnpm lint` exit 0; `pnpm typecheck` exit 0; `pnpm test` exit 0 (api 3589 unit tests passed; admin 161 passed).
- `pnpm migrations:check` exit 0; `pnpm openapi:check` exit 0; `pnpm playwright:validate` passed.
- `pnpm format:check` exit 1, only on `apps/app/__tests__/lib/products.test.ts` (not touched by this ticket).
- `pnpm --filter api test:e2e` (shared `tamiym_workshop_test`): 94 of 95 suites, 1183 of 1184 tests passed. The one failure, `admin-invitations.e2e-spec.ts` "rate-limits the route in its own bucket, per IP" (`socket hang up`), passes on its own (22/22). `admin-catalog-pricing-permissions.e2e-spec.ts` (264 tests) passed in that run.
- `pnpm --filter api test:coverage` passed; `pnpm coverage:ratchet` passed (lines 87.40%, floor 56.00%); `pnpm coverage:diff` passed (974/1160 changed lines, 83.97%, floor 80%).
- Playwright (`admin-roles.comprehensive.spec.ts`, projects setup + chromium-admin, throwaway database `tamiym_workshop_test_ttw323`, `REDIS_DB=14`, dropped afterwards): 24 passed, including the three TTW-323 journeys (Super admin keeps controls; Admin manager gets the read-only notice and no editing controls on product, products list and discounts; a pricing-only role adds price controls and no Save product, without signing in again).
- `pnpm docs:validate`: fails on `docs/tickets/README.md:255`, before this ticket.

Not verified: no manual browser walkthrough of stock and availability controls; the e2e flake of M1 was not diagnosed.

## Completion summary

Three codes (`catalog.manage`, `pricing.manage`, `inventory.manage`) now guard the 48 write routes of products, categories, discounts, bulk pricing and inventory; the 9 reads stay open to any admin (owner decision). Super admin gets the codes through a data migration; other roles lose write access until granted. The admin app hides or disables every control the API would refuse and never shows a failed permission check as read-only. Remaining: commit (not requested), diagnose the shared e2e flake, TTW-331/332/333 follow-ups.
