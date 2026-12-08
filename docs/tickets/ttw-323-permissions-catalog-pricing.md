# TTW-323 — Require permissions on admin catalog, inventory, pricing and discounts

**Epic:** Admin console
**Status:** Not started (design written 2026-12-07, owner decisions recorded 2026-12-07, design review pending)
**Risk:** Critical (prices and stock)
**Blocked by:** TTW-317 committed and merged into `main`
**Blocks:** None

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

| Screen / component                                                                                                 | Needs                                  | Hidden or disabled without it                                      |
| ------------------------------------------------------------------------------------------------------------------ | -------------------------------------- | ------------------------------------------------------------------ |
| `catalog/products`                                                                                                 | `catalog.manage`                       | "New product" entry point                                          |
| `catalog/products/new`                                                                                             | `catalog.manage`                       | Whole form: show a no-permission state                             |
| `catalog/categories`                                                                                               | `catalog.manage`                       | Create, edit, delete                                               |
| `catalog/products/[id]`: `ProductSettingsPanel`                                                                    | `catalog.manage`                       | Save, delete product                                               |
| same page: views, `CreateProductViewForm`, `LayerCard` / `NewLayerCard`, `PrintAreaEditor`, `TemplateEffectsPanel` | `catalog.manage`                       | Add, upload, save, reorder, delete, drag editing of the print area |
| `ProductMerchandisingPanels`: options, values, media, image roles                                                  | `catalog.manage`                       | Add, save, delete, upload, URL import                              |
| `ProductMerchandisingPanels`: `BasePricesSection`, `BasePriceRow`, `VariantPriceRow`, variant "add price"          | `pricing.manage`                       | Add, save, delete                                                  |
| `VariantDeepCard`: variant details and delete                                                                      | `catalog.manage`                       | Save details, delete variant                                       |
| `VariantDeepCard`: inventory block                                                                                 | `inventory.manage`                     | Stock fields and save                                              |
| `VariantDeepCard`: availability checkbox (sent by both saves)                                                      | `catalog.manage` or `inventory.manage` | Disabled with neither                                              |
| `ProductSurchargesPanel`                                                                                           | `pricing.manage`                       | Save, remove                                                       |
| `pricing/discounts`                                                                                                | `pricing.manage`                       | Create form, edit                                                  |
| `pricing/bulk-pricing`                                                                                             | `pricing.manage`                       | Create form, edit, delete                                          |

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

Reversal: delete the rows of `admin_role_permissions` carrying these three codes.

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

**Slice 2: admin app**

7. Gate the screens of the table above with `useMyAdminPermissions`.
8. Playwright journey, `docs/playwright/prd-test-manifest.json`, `docs/admin-roles-and-permissions-policy.md` (permission table, "Not supported yet").

**Coordination.** TTW-321 to TTW-326 all edit `admin-permissions.ts`, `admin-route-permissions.ts`, the policy doc and OpenAPI: implement one at a time. The discounts page loads `GET /admin/campaigns` for its campaign picker: if the campaigns ticket (TTW-325) gates that read, the picker needs an explicit no-permission state.

**Regression risks.** A write route left without a code (caught by `admin-route-permissions.spec.ts` and the table-driven e2e); a code set on the class that closes the reads; limited admins losing access they use today (intended, see System roles).

## Test plan

- **Unit:** `admin-route-permissions.spec.ts` (decorators match the list) and `admin-permissions.spec.ts` (system roles).
- **API e2e, new `apps/api/test/admin-catalog-pricing-permissions.e2e-spec.ts`, real Postgres:**
  - table of the 48 write routes: an admin with no role and an Admin manager get 403;
  - a custom role holding one code passes its own routes (not 403) and gets 403 on the other two groups;
  - Super admin passes all 48;
  - a refused price, discount, bulk tier and stock write leaves the rows unchanged (compare before and after);
  - the 9 reads answer 200 for an admin with no role;
  - a customer session gets 403;
  - removing the code from a role applies on the next request of an open session.
- **Migration:** `admin-roles.e2e-spec.ts` (database and code agree) after `migrate deploy`.
- **Admin unit:** the rule for the availability checkbox (either code) if it is extracted as a helper.
- **Playwright, new `tests/e2e/admin/catalog-pricing-permissions.comprehensive.spec.ts`:** the seeded Admin manager opens a product, categories, discounts and bulk pricing, sees the data and the notice, and finds no action; the Super admin still sees the actions. Existing catalog, product, surcharge and bulk-pricing journeys stay green.
- **Concurrency and idempotency:** no new test. No write logic, state or transaction changes; the guard reads before the handler runs.
- **Gates:** `pnpm lint`, `typecheck`, `test`, `format:check`, `openapi:check`, `playwright:validate`, `docs:validate`, `coverage:ratchet`, `coverage:diff`, `pnpm --filter api test:e2e`.

## Follow-ups (found while designing, not part of this ticket)

- Price, bulk tier, discount, stock and catalog changes write no audit entry; only surcharges do (`product-surcharges.service.ts`). See question 7.
- `InventoryService.updateVariantInventory` reads then writes without a transaction or condition, and lets an admin overwrite `reserved` while orders reserve stock. Critical, needs its own ticket.
- Adding an option deletes unordered variants with their prices and stock (see "Overlaps to know").

## Owner decisions

The owner approved all seven recommendations on 2026-12-07 ("Oui, tout valider"):

1. Three codes: `catalog.manage`, `pricing.manage`, `inventory.manage`.
2. Discounts are covered by `pricing.manage`.
3. Reads stay open to every admin, including stock levels and discount codes.
4. `catalog.manage` is enough for catalog edits that delete prices or stock; the warning or protection is handled separately.
5. No ready-made business role; only Super admin receives the three codes. The consequence for Admin manager is accepted.
6. No two-person approval for price or discount changes for now.
7. Record who changed a price, a discount or the stock, and when, in a separate ticket, before production.

### Questions as asked

1. **Combien de droits différents ?** Je propose trois : « catalogue » (produits, catégories, photos), « prix » (prix, suppléments, tarifs de gros, remises) et « stock ». _Recommandation : ces trois-là._ Cela permet par exemple de confier le stock à quelqu'un sans lui laisser changer les prix.
2. **Les remises vont-elles avec les prix, ou avec un droit à part ?** _Recommandation : avec les prix._ Une remise change ce que le client paie ; un quatrième droit n'est utile que si une personne doit créer des remises sans toucher aux prix.
3. **Tous les admins peuvent-ils continuer à consulter les produits, le stock, les prix et les codes de remise, sans pouvoir les modifier ?** _Recommandation : oui._ Seules les modifications demandent un droit.
4. **Certaines modifications du catalogue effacent des prix et du stock.** Par exemple, ajouter une option « Taille » à un produit supprime les variantes jamais commandées, avec leurs prix et leur stock. Le droit « catalogue » suffit-il pour cela ? _Recommandation : oui_, et traiter à part l'avertissement ou la protection. L'autre choix est d'exiger les trois droits pour ces actions, ce qui bloquerait la personne chargée du seul catalogue.
5. **Faut-il des rôles tout prêts (« Responsable catalogue », « Responsable stock ») ?** _Recommandation : non._ Seul le Super admin reçoit ces droits au départ, et vous créez vos rôles dans l'écran « Roles ». Conséquence : un « Admin manager » ne pourra plus modifier le catalogue, les prix ou le stock, ni donner à quelqu'un un rôle qui le permet.
6. **Faut-il qu'une deuxième personne valide un changement de prix ou une remise ?** _Recommandation : non pour l'instant._ Ce serait un développement à part.
7. **Voulez-vous savoir qui a changé un prix, une remise ou le stock, et quand ?** Aujourd'hui, seuls les suppléments sont enregistrés. _Recommandation : oui, dans un ticket séparé, avant la mise en production._

## Acceptance criteria

- [ ] Each route in scope refuses an admin without the permission (403) and accepts one with it.
- [ ] The admin app does not offer actions the signed-in admin cannot do.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] OpenAPI, migration, policy doc and Playwright manifest updated.

## Out of scope

- Permissions of the other domains (TTW-321 to TTW-326).
- Any two-person approval rule not decided by the owner.

## Design review

_Pending._

## Implementation reviews

_Pending._

## Verification evidence

_Pending._

## Completion summary

_Pending._
