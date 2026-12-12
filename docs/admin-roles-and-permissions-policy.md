# Admin roles and permissions (TTW-317)

Status: **Implemented-unverified** (see `docs/00-package-state.md`).

## Model

- A **permission** is a code `area.action` from one typed list: `apps/api/src/auth/admin-permissions.ts`.
- A **role** (`AdminRole`) is a named set of permissions. Each admin has **one** role (`User.adminRoleId`). An ADMIN with no role has no permission (deny by default) but still passes `@Roles(ADMIN)` routes.
- **System roles** (read-only, created by the migration): _Super admin_ (every permission; every pre-existing admin was given it) and _Admin manager_.
- **Custom roles** can be created, edited and deleted in the admin app (Admin team > Roles) by an admin holding `roles.manage`.

## Permissions (admin management, orders from TTW-321, payouts and reconciliation from TTW-322, catalog, pricing and stock from TTW-323, activity journal from TTW-334)

| Code                     | Allows                                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admins.invite`          | Invite admins by email, list and revoke pending invitations                                                                                                                        |
| `admins.manage`          | Change an admin's role; delete an admin account (TTW-320)                                                                                                                          |
| `admins.reset_mfa`       | Reset an admin's two-factor authentication                                                                                                                                         |
| `users.manage`           | Change the role of customers and organisers                                                                                                                                        |
| `roles.manage`           | Create, edit and delete custom roles                                                                                                                                               |
| `orders.view`            | See orders, their shipments and invoices (customer name, e-mail, address, phone, print files). Opening an invoice issues it when none exists yet                                   |
| `orders.manage`          | Change an order's status, cancel an unpaid order, create a shipment and add shipment events                                                                                        |
| `orders.refund`          | Start a refund (money leaves the platform)                                                                                                                                         |
| `payouts.view`           | See payout runs and the preview of eligible balances                                                                                                                               |
| `payouts.prepare`        | Prepare a payment without sending it: create a payout run, request a manual adjustment                                                                                             |
| `payouts.approve`        | Release or authorise money: approve, execute and retry payouts, approve a manual adjustment, verify or suspend a bank account, change a campaign payout policy                     |
| `reconciliation.view`    | See and export reconciliation runs and findings                                                                                                                                    |
| `reconciliation.manage`  | Start a reconciliation check, acknowledge a finding, request a repair                                                                                                              |
| `reconciliation.approve` | Approve (and so apply) a repair requested by someone else                                                                                                                          |
| `audit.view`             | Read the admin activity journal: who changed what, when, with the values before and after (TTW-334)                                                                                |
| `catalog.manage`         | Create, edit and delete products, categories, options, variants, photos and the design workshop setup of a product. Also changes weight and package size, which feed shipping fees |
| `pricing.manage`         | Change base and variant prices, option and view surcharges, bulk pricing tiers and discounts                                                                                       |
| `inventory.manage`       | Change stock on hand, reserved stock, the low-stock threshold, stock tracking and availability                                                                                     |

Default roles: Super admin = every permission (all seventeen). Admin manager = `admins.invite`, `admins.manage`, `admins.reset_mfa` (invites and assigns roles, cannot edit roles or users, touches no money).

Each order route checks exactly one code and no code implies another: a role with `orders.manage` or `orders.refund` but without `orders.view` can call its route but cannot reach the screens, and the admin app says so on the Roles screen. Admin manager holds no order right, so (rule 2) it cannot invite, assign or manage an admin whose role holds one; only a holder, such as Super admin, can. Roles other than Super admin lose order access when TTW-321 ships until the rights are added to them.

**Money rules (TTW-322).** The six money codes do not imply each other (a useful finance role also holds `payouts.view`). Permission never replaces a two-person check: the admin who requested a manual adjustment or a reconciliation repair cannot approve it, and, since TTW-322, the admin who created a payout run cannot approve it (`PAYOUT_RUN_SELF_APPROVAL`, 403), even holding both codes. A run created by the scheduler, or whose requester account was deleted, has no requester and needs one approver. Scheduled payout runs record no admin as requester or approver (the audit actor is empty, source `CRON`). The routes `/banks` and `/payout-profiles` stay open to any admin: they are organiser self-service routes and the permission guard would refuse every organiser. Roles other than Super admin lose payout and reconciliation access when TTW-322 ships until the rights are added to them. Reversal: `DELETE FROM "admin_role_permissions" WHERE "permission" LIKE 'payouts.%' OR "permission" LIKE 'reconciliation.%'`.

**Activity journal rule (TTW-334).** `audit.view` opens `GET /admin/audit-logs` and the "Activity journal" screen, nothing else. It is given to the Super admin only; the owner adds it to custom roles from the Roles screen. The Admin manager does not hold it. The journal shows only events of the families `admin`, `catalog`, `shipping`, `discount`, `inventory`, `campaign`, `organizer`, `notification` and `refund`: sign-ins and sessions (`auth.*`), privacy requests, provider webhooks and system events stay in the log but cannot be read through it (`apps/api/src/audit/audit-journal.ts`; a unit test forces a decision for any new family). Passwords, tokens and bank numbers are masked again when read; the IP address and device are never returned. Reversal: `DELETE FROM "admin_role_permissions" WHERE "permission" = 'audit.view'`, and drop the index `audit_logs_occurredAt_id_idx`.

**Audited admin changes (TTW-331).** Every change below writes exactly one journal entry, **in the same database transaction as the change**: if the entry cannot be written, the change is not made (HTTP 500, nothing changed). A save that changes nothing writes no entry and no row. Amounts are written as 2-decimal strings. One lock per table and parent (`pg_advisory_xact_lock`) keeps two admins apart, so the `before` of an entry is the `after` of the previous one.

| Change                                                                                                           | Event name                                                                                | Object (`entityType`)                                              |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Product price: set, edit, delete                                                                                 | `catalog.product_price.set` / `.update` / `.delete`                                       | `ProductPrice`                                                     |
| Variant price: set, edit, delete                                                                                 | `catalog.variant_price.set` / `.update` / `.delete`                                       | `VariantPrice`                                                     |
| Quantity tier: create, edit, delete                                                                              | `catalog.bulk_tier.create` / `.update` / `.delete`                                        | `BulkPricing`                                                      |
| Size surcharge and print-side surcharge: set, delete                                                             | `catalog.option_value_upcharge.set` / `.delete`, `catalog.view_surcharge.set` / `.delete` | `OptionValueUpcharge`, `ProductViewPricing`                        |
| Discount: create, edit, switch on or off                                                                         | `discount.create`, `discount.update`, `discount.status_change`                            | `Discount`                                                         |
| Variant shown or hidden (variant edit, or retired by an option change)                                           | `catalog.variant.availability`                                                            | `ProductVariant`                                                   |
| Offer price set by an organiser (add, change, remove an offer)                                                   | `campaign.offer_price.set` / `.delete`                                                    | `CampaignProductPrice` (actor: organiser)                          |
| Deleting a variant, a product, an option or an option value that took prices, tiers, stock or surcharges with it | `catalog.variant.delete_cascade` (with what disappeared)                                  | `ProductVariant`, `Product`, `ProductOption`, `ProductOptionValue` |

Not audited yet: manual stock edits (waits for TTW-328, which rewrites that method). Reservations and `redeemedCount` change with orders, not by an admin, and are not entries (stock reservations already have `InventoryMovement` rows). `AUDIT_LOG_RETENTION_DAYS` (empty = keep for ever) is documented in `apps/api/.env.example` and not read by any code yet. Variants that disappear when an option changes are recorded only when they held data (a price, tier, stock row, discount link, view price or organiser rule).

**Catalog, pricing and stock rules (TTW-323).** The three codes do not imply each other. They cover the 48 write routes of `/admin/products`, `/admin/categories`, `/admin/bulk-pricing`, `/admin/discounts` and `/admin/inventory`. The nine reads of those controllers stay open to **every** admin, including one with no role, on purpose (owner decision, 2026-12-07): a role can see stock levels, draft products and **every discount code**, and a discount code works like a password for the customer who knows it. Overlaps that follow from the current behaviour: `isAvailable` is writable under `catalog.manage` (variant update) and under `inventory.manage` (stock update); weight and package size are written under `catalog.manage` and feed shipping fees; creating, changing or deleting an option or option value regenerates variants, and a variant with no order that disappears takes its prices, stock and discount links with it, so `catalog.manage` alone can remove prices and stock (TTW-332 adds protection) and, until TTW-332 ships, can create variants that are sellable at the base price with no stock limit. Not covered by these codes and still open to any admin: site settings such as VAT (TTW-326), shipping rates and rules (TTW-324), campaign offer prices (TTW-325). Admin manager holds none of the three codes, so (rule 2) it cannot invite, assign or manage an admin whose role holds one. Roles other than Super admin lose catalog, price and stock write access when TTW-323 ships until the rights are added to them. Reversal: `DELETE FROM "admin_role_permissions" WHERE "permission" IN ('catalog.manage', 'pricing.manage', 'inventory.manage')`.

Every other admin route (moderation, settings, shipping, campaigns...) is still guarded by `@Roles(ADMIN)` alone and is declared `ANY_ADMIN` in `apps/api/src/admin/admin-route-permissions.ts`. Moving a domain to permissions is one ticket per domain; money-moving domains are **Critical** (a two-person rule was left to be decided by the owner at that point).

## Rules (invariants)

1. **Read per request.** Permissions come from the database on every request (no cache, not in the JWT): a role change applies to open sessions at once.
2. **No escalation.** Nobody grants or assigns what they do not hold: creating or adding a permission to a role, inviting with a role, assigning a role. Nor does anyone act on something more powerful than themself: changing or deleting an admin, resetting their two-factor authentication, editing or deleting a role, revoking or replacing a pending invitation all require every permission of the role concerned.
3. **Last role manager.** A change that would leave no active admin holding `roles.manage` is refused with 409 (editing a role, assigning another role, deleting an admin account). All such changes take one Postgres advisory lock (`ADMIN_ROLE_CHANGE_LOCK_KEY`) before counting, so two concurrent changes cannot both pass. Invitation creation, revocation and acceptance take the same lock, always before touching the invitation row.
4. **Admin accounts cannot be erased** through the privacy flow (`PRIVACY_ADMIN_ACCOUNT`, 403): another admin deletes the account from the Admin team page, where rules 2 and 3 apply. A deleted account keeps no admin role.
5. **Role names** are unique whatever their case.
6. **System roles** cannot be edited or deleted. A role in use (by an admin or a pending invitation) cannot be deleted.
7. **Audit.** `admin.role.created|updated|deleted` and `admin.user.admin_role_assigned` record actor, target, before and after. Permission refusals log the permission code only (no PII).
8. **The API is the authority.** The admin app hides what the admin cannot do, but never relies on it.
9. **Route coverage.** `admin-route-permissions.spec.ts` lists every `@Roles(ADMIN)` route with its permission or `ANY_ADMIN`; it fails when a route has no decision or the decorator and the list disagree.

## Adding a permission

Add it to `ADMIN_PERMISSIONS`, add a CLI-generated migration that inserts it for the system roles that should hold it (the test `admin-roles.e2e-spec.ts` fails when the database and the code disagree), decorate the routes, update the route list and this document.

## Operations

`pnpm --filter api admin:create` creates (or re-promotes) a Super admin. Reversal of the migration: set `users."adminRoleId"` to NULL, delete the two system rows, then drop the three schema objects. Reversal of TTW-321: `DELETE FROM "admin_role_permissions" WHERE "permission" LIKE 'orders.%'` (custom roles included). Reversal of TTW-323: see the catalog, pricing and stock rules above.

## Not supported yet

Several roles per admin; per-resource permissions; a two-person rule for money actions other than the manual adjustment, the reconciliation repair and the payout run; permissions on routes outside admin management, orders, payouts, reconciliation, catalog, pricing and stock (TTW-324 to TTW-326 move the rest); an audit trail of price, discount and stock changes (TTW-331); two-person approval of price or discount changes (owner decision: not for now).
