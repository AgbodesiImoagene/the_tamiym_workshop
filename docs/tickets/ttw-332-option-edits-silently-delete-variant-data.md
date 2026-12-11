# TTW-332 — Stop option and value edits from silently deleting variant data

**Epic:** Catalog — admin product merchandising  
**Status:** In progress (design settled; two independent design reviews done, all blockers written into the ticket; reproduction tests written and failing as expected; slice 1 (API) implemented and tested, slices 2 (admin screen) and 3 (Playwright) not started; not merged, not committed)  
**Risk:** High (destroys prices, stock and discount links; no migration, but data loss)  
**Blocked by:** None (owner decision received, see "Decision obtained"). Not blocked by TTW-323: on 2026-12-07 the owner decided that the catalog permission is enough to authorise these edits and that the warning or protection is handled separately, which is this ticket.  
**Blocks:** None

## Background

Every option or option-value write in the admin product screen ends with `regenerateVariants(productId)` (`apps/api/src/products/products.service.ts:1806`). Calls: `createOption` (:972), `updateOption` (:1013), `deleteOption` (:1028), `createOptionValue` (:1057), `updateOptionValue` (:1090), `deleteOptionValue` (:1106).

`regenerateVariants` rebuilds the option × value matrix and matches existing variants by a key made of option and value **ids**. A variant that no longer matches is "stale". `cleanupStaleVariants` (:1763) then **deletes** a stale variant unless it has an `OrderItem`; if it has one, it is only set `isAvailable=false`. The database cascades from `product_variants` (`apps/api/prisma/schema.prisma`) to:

| Child of the variant                    | `onDelete`                                    | Line  |
| --------------------------------------- | --------------------------------------------- | ----- |
| `VariantOptionValue`                    | Cascade                                       | :1212 |
| `InventoryItem` (stock, reservations)   | Cascade                                       | :1227 |
| `VariantPrice`                          | Cascade                                       | :1295 |
| `ProductImage` (variant-specific shots) | Cascade                                       | :1336 |
| `ProductViewPricing`                    | Cascade                                       | :1421 |
| `OrganizerPricingPolicy`                | Cascade                                       | :2514 |
| `DiscountVariant` (discount links)      | Cascade                                       | :2591 |
| `BulkPricing` (bulk tiers)              | Cascade                                       | :2638 |
| `InventoryMovement`                     | **Restrict**                                  | :1249 |
| `OrderItem`                             | none (no cascade, hence the protection above) | :2014 |

Behaviour, **read from the code and not yet reproduced** (see test plan):

1. **Adding a new option** (`createOption`): the new option has no values yet, so `totalCombos` is 0 and nothing is created, but every existing variant lacks an entry for the new option and is stale (`indexExistingVariants`, :1741–1745). Result: **every variant without an order is deleted at once**, with its prices, stock, bulk tiers, images and discount links. Adding the first value afterwards creates brand-new empty variants (new ids, new SKUs). Nothing from before comes back.
2. **Deleting an option** (`deleteOption`): the option row is deleted first (cascade removes the matching `VariantOptionValue` rows), then variants that now differ only by the removed option collide on the same key. `indexExistingVariants` keeps the **first one it meets** and marks the others stale. `product.variants` is loaded with no `orderBy` (:1823), so which variant survives, with its prices and stock, is arbitrary.
3. **Deleting an option value** (`deleteOptionValue`): the value row is deleted, cascade removes its join rows, every variant using it is an orphan and is deleted (when it has no order). This one is expected by the admin, but the loss of prices, stock and tiers is not shown.
4. **Updating** an option or a value (`updateOption`, `updateOptionValue`) keeps ids, so keys are unchanged and nothing should be deleted (only names are refreshed). To confirm by test; the brief treated it as destructive, the code suggests it is not.
5. **Adding a value** to an existing option creates new empty variants and deletes nothing.
6. The delete runs after the option or value row is already deleted, in a separate step, with no preview. A variant with an `InventoryMovement` and no order item would make `deleteMany` fail on the `Restrict` relation (error instead of cascade): to confirm by test, because it is a different failure (HTTP 500 with the option already gone).

The orders protection only covers variants that were **ordered**. A product with no sales yet (the normal case during setup) has no protection at all.

### What the admin screen warns today

`apps/admin/components/admin-product-merchandising.tsx`:

- Option card description (:613): "Saving changes regenerates SKUs and variant rows automatically." No mention of deletion.
- **Add option** (:594, button :653): no confirmation at all. This is the most destructive action (case 1) and the only one with no dialog.
- **Delete option** (:564–571): confirm dialog, "This will delete the entire option and all its values." Says nothing about variants, prices or stock.
- **Delete option value** (:388–395): confirm dialog, "Variants will regenerate after deletion." Says nothing about loss.
- **Add value** (:445) and the value/option **update** buttons: no confirmation (harmless according to the code).
- A line shows the new combination count and the 1000 maximum (:495), not what will be removed.
- The API returns nothing about what was removed (`deleteOption` returns void, `createOption` returns the option only).

## Proposal

Design only, not decided. Three ways to lay it out. They are not exclusive: the recommended path combines A (the cheap safety net) with a limited form of C.

**A. Warning with the exact list of what will be lost (chosen; final shape in "Implementation plan" and the independent design reviews).** The existing write routes compute the plan inside one locked transaction and, when data would be lost and no valid `confirmPlanHash` query parameter is sent, roll back and answer 409 `VARIANT_DATA_LOSS` with the plan. There is **no separate preview endpoint** (an earlier draft had one; superseded because a preview and a later write leave a race window). The admin dialog is built from the 409.

**B. Refusal.** The API refuses (409 with the list) any change that would delete variants holding prices, stock, tiers or discount links, until the admin removes or exports those things first or sets an explicit `acknowledgeDataLoss` flag. Cost: small on the API, but the admin cannot add an option to a configured product at all without manual cleanup, which is hard for a non-technical admin. Safest, least convenient.

**C. Carry values over.** When adding a new option, keep existing variants by attaching them to a chosen value of the new option (for example a "Default" value created with the option, or the first value the admin adds), instead of deleting them. Prices, stock, tiers and links are kept. For deleting an option, let the admin choose which value's variants survive (and pick deterministically, never "first one met"). Cost: highest (changes the matching logic, needs a migration story for the SKU, and a rule for what happens to the variants that do not survive). Best result for the admin, largest change, and the "which variant survives on collision" rule needs an explicit owner choice.

### Recommendation

Do A now, and fix the arbitrary survivor (case 2) in the same ticket because it is a correctness bug independent of the choice: order by `createdAt`/`id`, or better, prefer the variant that has a price or stock, and say which one survives in the warning. Keep C (carry-over on "add option") as a follow-up ticket if the owner finds the warning too heavy; do not do B, it blocks the daily work.

## Second question for the owner (new variants)

> Quand on ajoute une option ou une valeur, le système crée de nouvelles déclinaisons. Aujourd'hui elles sont aussitôt vendables, au prix de base du produit et avec un stock illimité, tant que personne n'a saisi leur prix ni leur stock. Que doit-il se passer ?
>
> - **N1.** Elles démarrent « indisponibles » : l'admin les active quand prix et stock sont prêts.
> - **N2.** Elles démarrent disponibles mais avec un stock de 0 (« en rupture ») jusqu'à ce que l'admin saisisse le stock.
> - **N3.** On garde le comportement actuel, car certains produits sont faits à la demande, sans stock.
>
> Ma recommandation : **N1**. C'est la plus sûre et la plus simple. Si certains produits doivent vraiment rester vendables sans stock, on en fera un réglage par produit dans un ticket à part.

**Answer (owner, 2026-12-11): N1.** New variants created by regeneration start with `isAvailable: false`. The admin enables each one when its price and stock are ready. N2 and N3 are rejected for this ticket; a per-product "sellable by default" setting, if ever needed for made-to-order products, is a separate ticket.

## Decision obtained (owner, 2026-12-11)

- **Approach A**: a warning that lists exactly what will be lost, before the admin confirms. No refusal (B), no carry-over (C) in this ticket; C stays a possible follow-up if the warning proves too heavy.
- **Survivor rule on a collision** (deleting an option makes two or more variants identical): keep the one that already has a price or stock; if several do, or none does, keep the oldest (`createdAt`, then `id` as a last tiebreaker). The warning says which variant is kept and which are removed.
- **Ordered variant wins first (owner, 2026-12-11):** among colliding variants, one that has an order is kept in priority, before the price/stock rule applies. Order of the rule: (1) has an order, (2) has a price or stock, (3) oldest `createdAt`, then smallest `id`. If several have orders, the same rule applies among them; the others are disabled and retired (see "Second independent review"), never deleted.
- "Has a price or stock" means at least one `VariantPrice`, or an `InventoryItem` with quantity or reservations above zero. A variant with an order is still never deleted (it is disabled), whatever the rule says.

## Decision to obtain (answered, kept for the record)

Question for the owner (plain French, to relay by the parent session):

> Quand on ajoute une option (par exemple « Taille ») à un produit qui a déjà des déclinaisons, le système supprime toutes les déclinaisons qui n'ont jamais été commandées, avec leurs prix, leur stock, leurs prix dégressifs et leurs remises. Même chose, en plus ciblé, quand on supprime une option ou une valeur. Aujourd'hui l'écran ne prévient pas, sauf un message vague pour la suppression. Que voulez-vous ? (A) un avertissement qui liste précisément ce qui sera perdu, avant de confirmer ; (B) un refus tant qu'il reste des prix ou du stock sur ces déclinaisons ; (C) garder les déclinaisons existantes en les rattachant à une valeur de la nouvelle option. Ma recommandation : A tout de suite, et C plus tard seulement si l'avertissement gêne.

Second small choice, only if A is chosen: when deleting an option makes two variants collide, which one is kept? Recommendation: the one that already has a price or stock; if both do, the older one, and the warning says so.

## New variants start sellable at the base price with unlimited stock

_Added 2026-12-11 at the request of the TTW-323 design session; TTW-323's owner accepted this risk "until TTW-332 fixes it"._

**Verified in the code (reading only, not yet run):**

- `regenerateVariants` creates each new variant with `isAvailable: true` and no `InventoryItem` row (`products.service.ts:1958-1964`).
- An absent stock row means "stock not tracked": reservation skips the variant (`inventory/inventory-lifecycle.service.ts:49-50`, `if (!inv?.trackInventory) continue`), and availability is true (`pricing/pricing.service.ts:958`, `if (!inv || !inv.trackInventory) return true`).
- With no `VariantPrice`, the variant falls back to the product base price.
- Result: adding an option or a value (or adding an option, which recreates every variant, see Background case 1) makes brand-new variants **immediately sellable, at the base price, with unlimited stock**. This is the same moment where the old variants, with their real prices and stock, have just been deleted, so the loss and the exposure happen together.

**Decision: this ticket fixes it** (same function, same moment, same test file). A fix that only adds the warning would leave every regeneration creating sellable unlimited-stock variants. Not a separate ticket.

**Business choice for the owner** (plain French question in "Decision to obtain"): what should a new variant be before the admin sets its price and stock?

- **N1 (recommended): unavailable.** New variants start with `isAvailable: false`. The admin sees them in the variants table and enables each one when its price and stock are ready. Nothing can be sold by accident. Cost: after adding a value, the admin must enable the new variants; the combination count and the table already show them.
- **N2: available but sold out.** New variants get a stock row with `stockOnHand: 0` and tracking on. They show as "out of stock" until the admin adds stock. Same safety for stock, but they still sell at the base price as soon as stock is set, even if the admin forgot the price.
- **N3: keep today's behaviour** for made-to-order products that never track stock (accepted risk stays). Only if the owner confirms that some products must stay untracked and sellable by default; then the choice must be per product, which is a bigger change and needs its own ticket.

**N1 is chosen, so the plan and tests add:**

- `regenerateVariants` creates variants with `isAvailable: false` (`products.service.ts:1963`); variants that are kept (name refresh, survivor of a collision) are never changed by this rule.
- Admin variants table shows the "unavailable" or "out of stock" state and a clear way to enable it (check the existing control before adding any).
- Tests: (1) adding a value creates variants that cannot be added to a cart or ordered until enabled / stocked (API e2e on the pricing/availability path and the order path, not only the DB row); (2) existing variants keep their state; (3) the warning dialog from the design review does not list the new variants as "lost".
- Invariant added: **a variant created by regeneration is never sellable before the admin has set what it sells for and how much of it exists.**

## Invariants

- A variant with an `OrderItem` **or an `InventoryMovement`** (named predicate `hasOrderOrHistory`) is never deleted, only disabled. The same predicate is used in cleanup, in survivor ranking and in the plan.
- A variant created by regeneration starts unavailable (N1) and is never sellable before the admin has made it so (see "New variants start sellable at the base price with unlimited stock").
- A confirmed change must delete exactly what the warning listed: the confirmation hash covers a canonical fingerprint of the content (prices with amounts, stock, reserved, tiers, discounts, images, order/movement flags, plus option-level data), not only ids.
- No admin can lose any of the following without having been shown it first: variant prices, stock, `reserved`, bulk tiers, discount links, images, special pricing rows, **size upcharges and workshop template effects of the deleted option or value**, or active campaign offers made unsellable.
- Which variant survives a key collision is deterministic and **stable over time**: every stale variant with `hasOrderOrHistory` is **retired** (disabled, zero `VariantOptionValue` rows), whatever made it stale, and never takes part in matching or ranking again.
- Bulk enabling never makes a variant sellable at the base price with unlimited stock without an explicit, server-validated acknowledgement.
- The option or value write and the variant regeneration are **one transaction**: either the whole change applies or none of it (including the 1000-variant limit).
- `reserved > 0` counts as data in the plan and the warning (it is hand-editable, so it does not imply an order; see TTW-328).

## Implementation plan

1. Write the reproducing tests first (done: `apps/api/test/product-option-variant-loss.e2e-spec.ts`, 6 fail, 3 pass).
2. Extract the matching and cleanup logic into a pure `planVariantChanges` that works from a hypothetical option set and returns `{create, rename, keep, delete, disable, retire}` plus the option-level data (upcharges, template effects) without writing; `regenerateVariants` executes that plan.
3. Define `hasOrderOrHistory` once; implement the survivor rule (order/history, then price or stock, then oldest `createdAt`, then `id`), exclude already-retired variants from candidates, retire every stale `hasOrderOrHistory` variant (orphan, collision loser, removed combination, last option deleted) by removing its `VariantOptionValue` rows and disabling it; keep retired variants in the SKU set; block enabling a variant with no option rows.
4. One transaction for the option/value write and the regeneration: `SELECT … FOR UPDATE` on the product row first, `lock_timeout`, explicit `{ timeout, maxWait }`, batched creates and renames; move the P2002 mapping and the colour-option checks inside it.
5. `confirmPlanHash` as a **query parameter** on the six routes. If data would be lost and the hash is missing or differs, roll back and return 409 `{ code: 'VARIANT_DATA_LOSS', planHash, plan, totals }` (detail capped at 200 entries, hash over everything). No-op edits never return it. Swagger 409 schema, DTOs, `pnpm openapi:generate`, catalog permission from TTW-323 when it exists. Audit entry `catalog.variants.regenerated` (counts and ids, no PII) written with the transaction client; one structured log; metrics 409 versus confirmed.
6. New variants created with `isAvailable: false` (`products.service.ts:1963`).
7. Admin: dialogs for Add option, Delete option, Delete value built from the 409 plan (variants kept/deleted/disabled with their data, option-level data, active campaign offers); the client sends the hash as a query parameter (extend `apiClient.delete`/helpers, branch on `body.code`); after any regeneration a notice "N new variants were created unavailable" (from `variantsCreated`) with a bulk action **"Enable all new variants"** (see below).
8. Update the existing Playwright specs that add options (`product-option-color.comprehensive.spec.ts`, `product-image-variant.comprehensive.spec.ts`) and add a step that enables a variant and sets price and stock. No interim catalog policy doc exists under `docs/products` or `docs/catalog`: nothing to update unless one is found.

### Bulk "Enable all new variants" (owner, 2026-12-11: yes)

After a regeneration that created variants, the admin screen offers one action that enables the new variants. Final rules (second review): the request carries an explicit `variantIds` list, revalidated by the server (belongs to the product, still unavailable, not `hasOrderOrHistory`, not retired); by default only variants that have a price and a tracked stock row are enabled; the others need `acknowledgeUnpriced: true` after a dialog that names how many have no own price (they would sell at the base price) and no stock row (unlimited). Catalog permission and audit entry `catalog.variants.bulk-enabled`.

## Test and observability plan

- **Reproduction:** `apps/api/test/product-option-variant-loss.e2e-spec.ts` (written). When the 409 contract lands, the tests that delete a value or an option first call the route, read the plan from the 409, then confirm with the hash; tighten them: stock-history test also asserts the variant is disabled and the option really deleted; survivor tests set `createdAt` explicitly; the ordered-survivor test asserts what happens to the non-survivor that holds data.
- **Acceptance tests to add:** 409 returned and nothing written without hash; confirmed hash applies exactly the plan; **price changed between 409 and confirmation gives a new 409**; option-level data (upcharges, template effects) listed and hashed; hand-set `reserved` with no order is never deleted; survivor stable across two regenerations with a price edit in between; 1000-variant limit leaves nothing written; about 1000 variants completes inside the transaction timeout; concurrent double confirm applies once; variant images; no-op rename never returns the 409; bulk enable touches only the new variants; enabled variant can be ordered, unavailable one gets `VARIANT_NOT_AVAILABLE`.
- **Added by the second review:** orphan-then-delete-option does not flip the survivor; retired variant regenerated three times is never deleted and never re-planned; order with a retired variant still renders; enabling a variant with no option rows returns 400; bulk enable default (priced and stocked only), with `acknowledgeUnpriced`, and with a stale or foreign id; `variantsCreated` returned by the creating routes; fingerprint ignores `updatedAt` and normalises decimals; `reserved` change gives a new 409; deleting the last option.
- **Unit:** the pure plan function (create, rename, delete, disable, retire, collision, ranking table: ordered, history, price only, stock only, both, none, equal dates, several ordered).
- **Admin component:** dialogs show the plan, loading, error, empty and retry states; Confirm disabled while the request runs; new-variants notice and bulk action.
- **Playwright:** add option to a product with prices and stock, see the list, cancel (nothing lost), confirm (lost as listed); enable a variant and set price and stock; bulk enable.
- **Logs and metrics:** as in plan step 5.

## References

- `apps/api/src/products/products.service.ts:972,1013,1028,1057,1090,1106` — callers of `regenerateVariants`.
- `apps/api/src/products/products.service.ts:1722–1757` — `indexExistingVariants` (stale / first-one-wins).
- `apps/api/src/products/products.service.ts:1763–1793` — `cleanupStaleVariants` (delete or disable).
- `apps/api/src/products/products.service.ts:1806–2010` — `regenerateVariants`.
- `apps/api/prisma/schema.prisma:1170–1204,1212,1227,1249,1295,1336,1421,2014,2514,2591,2638` — variant model and `onDelete` rules.
- `apps/admin/components/admin-product-merchandising.tsx:388–395,564–571,594,613` — current warnings.
- `docs/tickets/ttw-323-permissions-catalog-pricing.md` — permission for these edits (owner decision of 2026-12-07).
- `docs/tickets/ttw-328-admin-stock-edit-keeps-reservations.md` — related stock/reservation protection.

## Acceptance criteria

- [x] Reproducing tests exist and fail before the fix for the right reason (6 fail, 3 pass, see Verification evidence).
- [x] Owner choices recorded: approach A, survivor rule, N1, bulk enable.
- [ ] Without a valid `confirmPlanHash`, an edit that would lose data returns 409 `VARIANT_DATA_LOSS` and **nothing is written**; no-op edits (rename, reorder) never return it.
- [ ] The warning lists variants kept, deleted and disabled with their data (prices, stock, reserved, tiers, discounts, images), option-level data (upcharges, template effects) and active campaign offers made unsellable.
- [ ] The confirmation hash covers the content, not only ids: a change made after the 409 gives a new 409.
- [ ] The option or value write and the regeneration are one transaction with a product lock: the 1000-variant limit leaves nothing written; two concurrent confirms apply once; about 1000 variants complete inside the timeout.
- [ ] A variant with an order, an inventory movement or a hand-set `reserved` is never deleted. Every stale one is retired; the survivor of a collision is deterministic and stable over time (orphan-then-delete-option case).
- [ ] New variants start unavailable (N1) and cannot be ordered until enabled; the creating routes return `variantsCreated`; the admin sees "N new variants were created unavailable".
- [ ] "Enable all new variants" follows the safety rules (explicit ids, priced and stocked by default, acknowledgement otherwise); audit entry written.
- [ ] Audit entry `catalog.variants.regenerated` in the same transaction, one structured log, metrics 409 versus confirmed.
- [ ] Contracts (Swagger, `openapi.json`, shared types) and the Playwright specs that add options (`product-option-color.comprehensive.spec.ts`, `product-image-variant.comprehensive.spec.ts`) updated; new steps for add-option warning and bulk enable.
- [ ] Order with TTW-323 decided and written in the completion summary.
- [ ] Required quality gates pass with evidence recorded below.

## Order with TTW-323

TTW-323 adds the "catalog" permission to these six routes. Until it is merged they are open to any admin (`admin-route-permissions.ts:110-121`), so any admin could confirm a plan that wipes prices and stock. Neither ticket needs the other to work (no production users yet), but the recommended order is **TTW-323 first, then TTW-332**: the confirmation then also requires the catalog permission. If TTW-332 goes first, it ships with the same "any admin" access as today.

## Out of scope

- Deleting a single variant from the variants table (`deleteAdminProductVariant`) → separate review if needed.
- Audit trail for price changes (handled by another ticket).
- Manual stock edits (TTW-328).
- Carry-over of values on "add option" if the owner picks A only → follow-up ticket.

## Design review

**Reviewer:** Claude (the session that wrote the ticket, so **not independent**). **Date:** 2026-12-11. High risk requires an independent design review before code: this one is a first pass that finds the points below; a fresh session or reviewer should confirm it before implementation starts. **Method:** reading code only, nothing run.

### Blast radius

- `regenerateVariants` and `cleanupStaleVariants` are private and called only from the six option/value methods of `products.service.ts` (checked: no other caller in `apps/api/src`). Changes stay inside the products module, its controller/DTOs, the shared types and `apps/admin/components/admin-product-merchandising.tsx`.
- Rows removed by the cascade: all tables listed in "Background". Checked every `variantId` relation in `schema.prisma`: only `OrderItem` (no `onDelete`) and `InventoryMovement` (`Restrict`) block a delete. Nothing else (cart, campaign, design) points at a variant, so the preview list can be complete.
- No migration is needed for approach A.
- ~~Reservations always come from an order item~~ **Wrong** (superseded by the independent review, blocker 2): `reserved` is hand-editable, so `reserved > 0` is treated as data and the predicate `hasOrderOrHistory` is used.

### Duplication check

- TTW-331 (audit trail for price, discount, stock changes): a variant deletion by cascade is also a loss of price/stock rows. It should write **one** audit entry per confirmed regeneration that deletes data (variant ids, counts), using the transaction client. Coordinate the entry shape with TTW-331 instead of inventing one here.
- TTW-328 (stock edits keep reservations): independent, no shared code.
- TTW-323 (permissions): the new endpoint or flow uses the catalog permission, nothing new.

### Findings (to fix in the design before coding)

1. **Preview and write must be one atomic step, not two requests.** A separate preview endpoint plus a later write leaves a window where another admin changes the product. Better design: the existing write routes run the change and the regeneration in **one transaction**, compute the plan first, and if the plan deletes data and the request carries no valid confirmation, **roll back and answer 409 `VARIANT_DATA_LOSS` with the plan** (list of variants kept, deleted, disabled, and what each holds). The admin dialog is built from that answer. Confirming resends the request with `confirmPlanHash` (hash of the sorted deleted/disabled variant ids and the survivor choices); the server recomputes inside the transaction and refuses (409 again) if the hash differs. Not in production, so making this a required behaviour breaks no live client; existing tests that add options to configured products must send the hash.
2. **Today the writes are not atomic.** `deleteOption` and `deleteOptionValue` delete the row first, then regenerate in another transaction; `createOptionValue` can throw "exceed 1000" (:1873) after the value is already saved, leaving a value with no variants and stale ones. The one-transaction design above fixes this too: add a test that the 1000 limit leaves nothing written.
3. **No lock between concurrent edits** (regeneration reads outside the transaction, :1808). Two admins adding values at once can create duplicate variants or hit the unique SKU. Lock the product row (`SELECT … FOR UPDATE`) at the start of the transaction.
4. **The preview must be computed by the real code.** Extract a pure `planVariantChanges(product, options)` returning `{create, rename, keep, delete, disable}`; the executor uses that same plan. A test asserts executed rows equal the plan.
5. **Survivor rule (owner's choice) needs exact definition**, written in the plan function and tested: candidates = variants that collide; score "has data" = at least one `VariantPrice` or `InventoryItem` with `stockOnHand > 0` or `reserved > 0`; among equals, oldest `createdAt`, then smallest `id`. Edge cases: (a) **decided by the owner on 2026-12-11**: an ordered variant is kept in priority (see "Decision obtained"), so no ordered variant is left disabled next to a duplicate unless several are ordered. (b) A variant holding only bulk tiers, discount links or images (no price, no stock) can lose to an older one; the warning still lists these.
6. **What the warning lists** per variant: name, SKU, prices (currency, amount), stock on hand and reserved, number of bulk tiers, discount links (names), images, special pricing rows; plus the status (kept, deleted, disabled because ordered). Group by action so the admin reads "will be deleted (n)", "will be disabled (n)", "kept (n)".
7. **Variant-specific images:** the cascade deletes the `ProductImage` row of a variant. Check in the media code whether the stored file is orphaned or still referenced; list it in the warning either way.
8. **`InventoryMovement` with `Restrict`** (superseded: such a variant is "retired" as defined in the second review) (variant with stock history but no order): today an unhandled database error after the option is gone. Decision for the plan: treat a variant with any movement as "has history" and disable it instead of deleting it, same as an ordered one. To confirm with the reproduction test (case 6) first.
9. **Large product** (up to 1000 variants): the list in the 409 body can be big. Cap the detailed list (for example 200 rows) and always return the totals; the hash still covers all ids.
10. **Admin UI:** Add option must open the dialog **only when the plan deletes or disables data** (no dialog for a new product with no variant data). Same for Delete option and Delete value. Keep loading, error and retry states; the Confirm button is disabled while the request runs. English copy only. Replace the vague texts at :388–395 and :564–571.

### Interfaces

- Six existing routes (`POST/PATCH/DELETE` options and values) get an optional **query parameter** `confirmPlanHash` (a DELETE cannot carry a body), and a new 409 response schema `VariantDataLossResponse`. Swagger, DTOs, `openapi.json`, `packages/types` regenerated in the same change (`pnpm openapi:generate`).
- No new table, no new permission.

### Risks

- Moving the delete of the option row into the regeneration transaction changes behaviour for every option edit: cover with the existing `products.service.spec.ts` cases (:705, :831) plus real-database e2e.
- A hash mismatch loop if the plan depends on non-deterministic order: the plan must be sorted by `id`.

### Test plan

As in "Test and observability plan", plus: 409 returned and **nothing written** when no hash; confirmed hash applies exactly the plan; changed data between warning and confirm gives 409 again; concurrent double confirm applies once; 1000-variant limit leaves no partial write; survivor rule table (ordered, price only, stock only, both, none, equal dates, several ordered).

### Verdict

**Conditional pass.** Direction approved by the owner (A + survivor rule). Findings 1 to 5 and 8 change the design and are now part of the plan; findings 7 and 8 need a quick confirmation by the reproduction test (5(a) is settled by the owner). The independent review (next section) returned CHANGES REQUIRED; read it as the authority where it differs from this section.

## Independent design review (fresh read-only reviewer, 2026-12-11)

**Verdict: CHANGES REQUIRED** (5 blockers). Reviewer re-verified the ticket against the code; the author's own review above is superseded where they differ. Blockers 1 and 2 were spot-checked by the author (schema `OptionValueUpcharge` and `OptionValueTemplateEffect` cascade; `InventoryItem.reserved` is hand-editable in `inventory.service.ts:97-109`). **Blockers 1 to 5 are now written into Background, Invariants, Implementation plan and Test plan above (done 2026-12-11). A second pass by a reviewer is still needed to move this to PASS.**

### Blockers and resolutions

1. **Option and value deletes also cascade non-variant data.** `OptionValueUpcharge` (`schema.prisma:1143,1156`) and `OptionValueTemplateEffect` (`:1524,1527`, workshop tint rules) are children of the option and the value. _Resolution:_ the plan, the warning and the hash also list, per deleted option or value, its upcharges and template effects. Add tests for each. The "Background" table must list children of `ProductOption` and `ProductOptionValue` too.
2. **"`reserved > 0` implies an order" is false** (admins can set `reserved` by hand). _Resolution:_ one named predicate `hasOrderOrHistory = OrderItem exists OR InventoryMovement exists`, used in cleanup, survivor ranking and the plan. Such a variant is never deleted, only disabled. `reserved > 0` counts as data in the plan and the warning. Test: variant with a hand-set `reserved` and no order. (Replaces design-review finding 8's wording and the "reservations always come from an order" statement above.)
3. **The survivor rule can flip later and disable the live variant** (ordered variants that were disabled keep their stale option rows, so they still carry the colliding key and are re-ranked on every regeneration). _Resolution:_ candidates for a collision exclude variants already retired. Retire a non-surviving ordered variant by removing its `VariantOptionValue` rows (no migration) so it can never collide again; it stays in the database, disabled, for order history. State that the survivor's own `isAvailable` is left as it is. Test: regenerate twice with a price edit in between, the survivor stays the same.
4. **The confirmation hash covers ids only**, so data added to a listed variant between the 409 and the confirmation would be lost unseen. _Resolution:_ hash a canonical fingerprint, sorted by id: per affected variant its id, action, survivor id, prices with amounts, `stockOnHand`, `reserved`, tier ids, discount ids, image ids, order and movement flags, plus the option-level data of blocker 1, bound to the operation (product id, route, option/value id, normalised body). Test: change a price after the 409, confirm, expect a new 409.
5. **DELETE with a body does not work** (`apps/admin/lib/api.ts:406`, `delete<T>(endpoint)` has no body; fragile through proxies) **and 409 is already used** on these routes for duplicate option code and second colour option. _Resolution:_ carry `confirmPlanHash` as a **query parameter** on all six routes; the error body is `{ code: 'VARIANT_DATA_LOSS', planHash, plan, totals }`, documented as a new Swagger 409 schema; the client branches on `body.code`. No-op edits (rename, reorder) never return this 409. Define "plan holds data" precisely (any price, stock, reserved, tier, discount, image, upcharge, template effect, or a disabled ordered variant). **Tests that change when the contract lands:** the survivor tests and the delete-value test in `product-option-variant-loss.e2e-spec.ts` must first call the route, read the plan from the 409, then confirm; the header comment of the file says so.

### Should-fix (accepted into the plan)

6. **Transaction size.** One `update` per renamed variant and one `create` per new variant (`products.service.ts:1941-1946,1958`), default interactive timeout 5 s, up to 1000 variants. Pass explicit `{ timeout, maxWait }`, batch creates (`createManyAndReturn` or client-side ids) and renames; compute the plan from a hypothetical option set **before** any write instead of "write, compute, roll back"; perf test at about 1000 variants.
7. **Lock.** `SELECT … FOR UPDATE` on the product row first, before any read; orders take `FOR SHARE` on it (`product-orderability.ts`), so it serialises against ordering. Add `lock_timeout`. Move `writeOption`'s P2002 mapping and the colour-option checks inside the transaction. Variant, price, inventory and discount endpoints take no lock: the fingerprint of blocker 4 covers that race.
8. **N1 side effects.** (a) A product whose variants all start unavailable drops out of `available` listings and fails campaign readiness (`products.service.ts:167,265`, `pricing.service.ts:477,956`, `campaign-readiness.service.ts:41`): the warning must also list **active campaign offers on the product**. (b) The admin can enable a variant (`admin-product-merchandising.tsx:1278`, `saveCatalog` :1187, `saveInv` :1210; inventory row is created on first save) but only one at a time; adding a value with no loss shows no dialog. Add a notice "N new variants were created unavailable" after any regeneration, and propose a bulk "enable new variants" action (to confirm with the owner, not decided). (c) Playwright step: enable a variant, set price and stock. (d) Confirm the order path rejects an unavailable variant (`VARIANT_NOT_AVAILABLE`).
9. **Test gaps** become acceptance tests: 409 flow, concurrency, 1000-variant rollback, variant images, option-level data. Tighten the existing tests: stock-history test also asserts the variant is disabled and the option was really deleted; survivor tests set `createdAt` explicitly instead of relying on insertion order; the ordered-survivor test asserts what happens to the non-survivor that holds data.
10. **Audit.** `AuditService.log` accepts a transaction client (`audit/audit.service.ts:9`): write the entry in the same transaction. No TTW-331 shape is available to wait for: this ticket picks the action name and payload (`catalog.variants.regenerated`, with counts and ids, no PII) and TTW-331 aligns with it. One structured log with counts; metrics for 409 count versus confirmed count.
11. **Permissions order.** The six routes are `ANY_ADMIN` until TTW-323 (`admin-route-permissions.ts:110-121`). State explicitly in the ticket whether TTW-332 ships before or after TTW-323; until then any admin can confirm a data-wiping plan.

### Nits (accepted)

12. No interim catalog policy doc exists under `docs/products` or `docs/catalog`: drop plan step 7's doc update unless one is found. 13. Cap the detailed list in the 409 body at 200 entries and say so in the body; hash over the full fingerprint. 14. A survivor's SKU still encodes deleted option values: mention in the warning copy. 15. This section is the record of the independent review.

### Confirmed by the reviewer

`regenerateVariants` has only the six callers; `product.variants` has no `orderBy` (arbitrary survivor); the option row write and the variant deletes are in separate transactions; adding an option makes every variant stale; the 1000 limit throws after the write. Playwright specs `product-option-color.comprehensive.spec.ts` and `product-image-variant.comprehensive.spec.ts` add options to products with no data and must not 409; recheck once the dialog and unavailable-by-default land.

## Second independent review (fresh read-only reviewer, 2026-12-11)

**Verdict: CHANGES REQUIRED** (2 blockers). Original blockers 1, 2, 4 and 5 confirmed resolved, 3 only partly. The corrections below are written into the Invariants, plan, tests and Acceptance criteria by the author; the reviewer said it would move to PASS once they were folded in, but that has not been re-checked by a reviewer.

- **B1: retire every stale variant that has an order or history, not only collision losers.** An ordered variant orphaned earlier by a value deletion is only disabled and keeps its rows for the other options; if the admin later deletes the option it was missing, it would suddenly cover all options, collide with the live variants and win the "ordered first" rule, retiring the live one. **Rule:** whenever a variant with `hasOrderOrHistory` becomes stale for any reason (orphan, collision loser, removed combination, last option deleted), it is **retired**: all its `VariantOptionValue` rows are removed and it is disabled. A retired variant is "disabled, ordered or history, zero option rows"; it never takes part in matching again and is never deleted. Tests: (a) delete value V1 of option A leaving an ordered orphan, then delete option A: the orphan must not become the survivor; (b) regenerate three times with a retired ordered variant: never deleted, never listed in the plan again. Deleting the last option (`options.length === 0`) keeps its dedicated branch: no survivor, ordered/history variants are retired, the others deleted, the plan lists them.
- **B2: the bulk action cannot rely on "created by the last regeneration"** (no column records it; no migration wanted; the audit entry must not be a dependency). **Rule:** the request carries an explicit `variantIds` list (not capped); the server revalidates each id: it belongs to the product, `isAvailable = false`, not `hasOrderOrHistory`, still has option rows (not retired). The dialog shows the exact list and counts. The routes that create variants return `variantsCreated: { count, ids }` (Swagger and shared types updated) so the client can show the notice "N new variants were created unavailable" and pre-fill the list.
- **Bulk enable is not a way around N1.** By default it enables only variants that have a `VariantPrice` and a tracked `InventoryItem`. Enabling the others needs an explicit `acknowledgeUnpriced: true` in the request, validated by the server, after a dialog naming the counts without price and without stock. Catalog permission (TTW-323) and a dedicated audit entry `catalog.variants.bulk-enabled` (ids, count). Test for both paths.
- **Side effects of a retired variant:** order snapshots (`variantSnapshot`, `optionPresentationSnapshot`, `variantDisplaySnapshot`) are stored on the order and stay correct; the order photo choice (`orders.service.ts:1196-1234`) reads `VariantOptionValue` and degrades to the variant's own images: test that an order containing a retired variant still renders. The admin cannot enable a variant with no option rows (400 with a clear message); the table shows it as "Retired (kept for order history)". The SKU set used by `buildVariantSku` keeps including retired variants (`sku` is unique). The "plan holds data" definition excludes already-retired variants, so they never trigger a 409; only a delete, a disable that changes `isAvailable`, a retire that changes rows, or option-level data counts.
- **Fingerprint determinism:** decimals as normalised strings (`10` equals `10.00`), arrays sorted by id, JSON metadata with sorted keys, no `createdAt`/`updatedAt`. `reserved` changing between the 409 and the confirmation legitimately gives a new 409 (test it). The hash is recomputed server-side only and is not an authorisation: the catalog permission is still required on confirm.
- **Order inside the transaction:** product row lock, then plan computation, then hash check, then writes.

## Implementation reviews

None yet.

## Implementation progress (2026-12-11)

**Slice 1, API: done** (branch `claude/ttw-332-option-edits-variant-data`, not committed). **Slice 2, admin screen and bulk enable endpoint: done, browser journey being verified. Slice 3, Playwright: spec written (`tests/e2e/admin/product-option-variant-loss.comprehensive.spec.ts`), run result in Verification evidence.**

Done in slice 1:

- `apps/api/src/products/variant-regeneration.ts` (new, pure): `planVariantChanges`, survivor rule (order/history, then price or stock, then oldest, then id), retire of every stale ordered/history variant, `planNeedsConfirmation`, canonical fingerprint and SHA-256 hash.
- `products.service.ts`: the six option/value methods run through `runOptionChange`: one transaction (`timeout` 60 s), `SELECT … FOR UPDATE` on the product row first, option-level data (upcharges, template effects) read before a delete, then regeneration. 409 `VARIANT_DATA_LOSS` with `planHash`, `totals`, `plan` (detail capped at 200) when data would be lost and `confirmPlanHash` is missing or different, with a rollback. New variants start `isAvailable: false`. Create routes return `variantsCreated: { count, ids }`. Audit entry `catalog.variants.regenerated` in the same transaction and one structured log.
- `admin-products.controller.ts`: `confirmPlanHash` query parameter on the six routes, Swagger 409 documented; `pnpm openapi:generate` run (`docs/openapi/openapi.json`, `packages/types/src/openapi.generated.ts`), `pnpm openapi:check` passes.
- Existing unit specs only got new mock members (`$queryRaw`, `findMany` for the new reads) and the `AuditService` provider; no assertion was changed or removed.
- `product-option-variant-loss.e2e-spec.ts`: tests that assumed the old "write without confirmation" contract (ordered survivor, ordered variant on add option, stock-history test) now go through the 409 then the confirmation, as the second review required; the stock-history test also asserts the option was really deleted and the variant disabled.

Done in slice 2:

- API: `POST /admin/products/:productId/variants/enable` (`EnableVariantsDto`, `ProductsService.enableVariants`): product row lock, every id revalidated (belongs to the product, unavailable, option rows present, no order, no movement, no reservation) else 400 `VARIANTS_NOT_ELIGIBLE`; variants without an own price or without a tracked stock row are not enabled unless `acknowledgeUnpriced: true`, else 409 `VARIANTS_NOT_READY` with `readyIds` and `notReady` and nothing written; audit entry `catalog.variants.bulk-enabled`. Enabling a retired variant (no option rows) is refused with 400 from the variant route and from the inventory route (`inventory.service.ts`, small guard: **TTW-328 also edits `updateVariantInventory`, expect a trivial merge conflict**). Swagger and generated contract updated.
- Admin client (`apps/admin/lib/products.ts`): `confirmPlanHash` as a query parameter on create/delete option and delete value, `readVariantDataLoss`, `readVariantsNotReady`, `enableAdminVariants`, `variantsCreated` typed.
- Admin screen: new `apps/admin/components/product-variant-loss.tsx` with `VariantDataLossDialog` (deleted variants with price/stock/reserved/tiers/discounts/images/print-side prices/organizer rules, retired variants, collisions explanation, lost surcharges and template effects, "and N more" beyond the 200 cap, Cancel / Confirm and apply) and `NewVariantsNotice` ("N new variants were created unavailable", dialog listing which are ready and which have no own price or no tracked stock, "Enable the N ready" and "Enable all N, including M not ready"). Wired into Add option, Delete option and Delete option value in `admin-product-merchandising.tsx`; the confirm dialogs and the section description no longer say that variants "regenerate" silently; a retired variant shows "Retired (kept for order history)".

**Deviations and what remains from the plan:**

- Active campaign offers are not yet in the warning (needs a query on campaign offers). Counts of deleted/retired/created variants and option-level data only.
- Renames are still one `UPDATE` per variant; creates are batched. No 1000-variant performance test yet.
- No test yet for two concurrent confirmations, the 1000-variant rollback, variant images, or `reserved` changing between the 409 and the confirmation.
- Admin component unit tests: the admin app has no unit test setup; the journey is covered by the Playwright spec only.
- Decision pending for the owner: order with TTW-323 (see "Order with TTW-323"); the admin still lets any admin confirm until TTW-323 lands.

## Verification evidence

**Reproduction tests before the fix, 2026-12-11** (`pnpm test:e2e -- test/product-option-variant-loss.e2e-spec.ts`): 6 failed, 3 passed (loss of data on add option and on value delete, arbitrary survivor, ordered variant not preferred, HTTP 500 on stock-history variant, new variants available).

**After slice 1, 2026-12-11** (worktree, real Postgres `tamiym_workshop_test`, shared by every session; no seed run):

- `pnpm test:e2e -- test/product-option-variant-loss.e2e-spec.ts`: **17 passed, 17 total** (the 9 reproduction tests, now green, and 8 new ones: 409 body and nothing written, confirmed hash applies the plan, stale hash refused after a price change, upcharges listed as option-level data, hand-set `reserved` never deleted, empty variant removed with no confirmation, `variantsCreated` and unavailable, retired variant does not flip the survivor, retired variant never deleted over repeated regenerations).
- Neighbouring e2e: `product-colour-options`, `products`, `admin-product-surcharges`, `inventory-lifecycle`, `variant-inventory-visibility`, `bulk-pricing-variant-owner`, `order-inactive-product`: **8 suites, 110 tests passed** with the reproduction file.
- `pnpm test -- src/products src/admin`: **43 suites, 521 tests passed** (includes the new pure unit spec `variant-regeneration.spec.ts`).
- `pnpm exec tsc --noEmit` (api): no error. `pnpm exec eslint src/products src/admin/admin-products.controller.ts test/product-option-variant-loss.e2e-spec.ts`: no finding. `pnpm --filter admin typecheck`: passes. `pnpm openapi:check`: passes.
- **Not run:** `pnpm verify` (coverage ratchet and diff, audit, build), the whole e2e suite, the Playwright specs that add options (`tests/e2e/admin/product-option-color.comprehensive.spec.ts`, `product-image-variant.comprehensive.spec.ts`), the web/app typechecks.

## Completion summary

Not started.

### Verification evidence, slices 2 and 3 (2026-12-11)

- `pnpm build` (all apps): passed. Admin `tsc --noEmit`: clean. Admin eslint: 0 errors (2 old warnings in the same file, not from this change). `pnpm openapi:check`: passed. `pnpm playwright:validate`: passed.
- Playwright (chromium-admin, real API + real admin build), new spec `product-option-variant-loss.comprehensive.spec.ts`: **passed**. It plays: add option with two values, notice "2 new variants were created unavailable", price on one variant, add a second option, API 409, dialog lists the price, Cancel (reload: price still there, option absent), Confirm (request with `confirmPlanHash`, 201), add a value, notice again, "Enable all 2, including 2 not ready" (200), notice gone.
- Bugs found by this run and fixed: the notice did not see variants created by a value edit because the variants list was not reloaded (now invalidated from the options section); the warning showed `5000 NGN` instead of the admin currency format.
- Neighbouring specs `product-option-color`, `product-image-variant`, `product-badge-flags`: passed. `catalog-products-list` "search, status and category filters": **fails, not caused by this ticket**. It expects no archived product, but the shared test database contains archived products left by other e2e suites ("Vis Product archived…", "Inactive Product…"). To fix in a separate ticket (create its own data or reset the database).
- `pnpm docs:validate`: fails on `docs/tickets/README.md:255: Unknown ticket state "Superseded"`, not from this ticket (written by the TTW-133/225 update).
