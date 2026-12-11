# Admin roles and permissions (TTW-317)

Status: **Implemented-unverified** (see `docs/00-package-state.md`).

## Model

- A **permission** is a code `area.action` from one typed list: `apps/api/src/auth/admin-permissions.ts`.
- A **role** (`AdminRole`) is a named set of permissions. Each admin has **one** role (`User.adminRoleId`). An ADMIN with no role has no permission (deny by default) but still passes `@Roles(ADMIN)` routes.
- **System roles** (read-only, created by the migration): _Super admin_ (every permission; every pre-existing admin was given it) and _Admin manager_.
- **Custom roles** can be created, edited and deleted in the admin app (Admin team > Roles) by an admin holding `roles.manage`.

## Permissions (admin management, and orders from TTW-321)

| Code               | Allows                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `admins.invite`    | Invite admins by email, list and revoke pending invitations                                                                                      |
| `admins.manage`    | Change an admin's role; delete an admin account (TTW-320)                                                                                        |
| `admins.reset_mfa` | Reset an admin's two-factor authentication                                                                                                       |
| `users.manage`     | Change the role of customers and organisers                                                                                                      |
| `roles.manage`     | Create, edit and delete custom roles                                                                                                             |
| `orders.view`      | See orders, their shipments and invoices (customer name, e-mail, address, phone, print files). Opening an invoice issues it when none exists yet |
| `orders.manage`    | Change an order's status, cancel an unpaid order, create a shipment and add shipment events                                                      |
| `orders.refund`    | Start a refund (money leaves the platform)                                                                                                       |

Default roles: Super admin = every permission (all eight). Admin manager = `admins.invite`, `admins.manage`, `admins.reset_mfa` (invites and assigns roles, cannot edit roles or users, touches no money).

Each order route checks exactly one code and no code implies another: a role with `orders.manage` or `orders.refund` but without `orders.view` can call its route but cannot reach the screens, and the admin app says so on the Roles screen. Admin manager holds no order right, so (rule 2) it cannot invite, assign or manage an admin whose role holds one; only a holder, such as Super admin, can. Roles other than Super admin lose order access when TTW-321 ships until the rights are added to them.

Every other admin route (payouts, catalogue, moderation, settings...) is still guarded by `@Roles(ADMIN)` alone and is declared `ANY_ADMIN` in `apps/api/src/admin/admin-route-permissions.ts`. Moving a domain to permissions is one ticket per domain; money-moving domains are **Critical** (a two-person rule was left to be decided by the owner at that point).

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

`pnpm --filter api admin:create` creates (or re-promotes) a Super admin. Reversal of the migration: set `users."adminRoleId"` to NULL, delete the two system rows, then drop the three schema objects. Reversal of TTW-321: `DELETE FROM "admin_role_permissions" WHERE "permission" LIKE 'orders.%'` (custom roles included).

## Not supported yet

Several roles per admin; per-resource permissions; two-person approval for money actions; permissions on routes outside admin management and orders (TTW-322 to TTW-326 move the rest).
