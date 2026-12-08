# TTW-321 — Require permissions on admin orders, refunds, shipments and invoices

**Epic:** Admin console
**Status:** Not started (design written 2026-12-07; owner answers recorded 2026-12-07; design review pending)
**Risk:** Critical (refunds move money)
**Blocked by:** TTW-317 committed and merged into `main`
**Blocks:** None

## Background

TTW-317 added admin roles and permissions, but only for managing admins. The 9 routes below (admin orders, refunds, shipments and invoices) are still marked `ANY_ADMIN` in `apps/api/src/admin/admin-route-permissions.ts`: every admin, whatever their role, can call them.

## Routes in scope

- `GET /admin/orders`
- `GET /admin/orders/:id`
- `PATCH /admin/orders/:id`
- `GET /admin/orders/:id/invoice`
- `POST /admin/orders/:id/refund`
- `GET /admin/orders/:orderId/shipments`
- `POST /admin/orders/:orderId/shipments`
- `GET /admin/shipments/:id`
- `PATCH /admin/shipments/:id`

## Proposal

Written 2026-12-07. It follows the owner answers below.

### Permission codes (three)

| Code            | Label shown on the Roles screen                             | Allows                                                                   |
| --------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| `orders.view`   | See orders, their shipments and invoices                    | Read only. Includes customer name, e-mail, address, phone, print files   |
| `orders.manage` | Move orders forward, cancel unpaid orders, manage shipments | Status change, cancellation of an unpaid order, shipment creation/events |
| `orders.refund` | Refund orders                                               | Start a refund (money leaves the platform)                               |

Each route checks exactly one code, as in TTW-317: no code implies another. A custom role with `orders.manage` or `orders.refund` but without `orders.view` can call its route but cannot reach the screens; the policy doc says so. No change to the guard or to role validation.

### Route decisions

| Route                                   | Code            |
| --------------------------------------- | --------------- |
| `GET /admin/orders`                     | `orders.view`   |
| `GET /admin/orders/:id`                 | `orders.view`   |
| `GET /admin/orders/:id/invoice`         | `orders.view`   |
| `GET /admin/orders/:orderId/shipments`  | `orders.view`   |
| `GET /admin/shipments/:id`              | `orders.view`   |
| `PATCH /admin/orders/:id`               | `orders.manage` |
| `POST /admin/orders/:orderId/shipments` | `orders.manage` |
| `PATCH /admin/shipments/:id`            | `orders.manage` |
| `POST /admin/orders/:id/refund`         | `orders.refund` |

No route stays `ANY_ADMIN`. `GET /admin/orders/:id/invoice` issues the invoice when none exists yet; it stays under `orders.view` because the file is the one the customer can already download and issuing it moves no money or stock.

### System roles and existing admins

| System role   | Gets                                            |
| ------------- | ----------------------------------------------- |
| Super admin   | `orders.view`, `orders.manage`, `orders.refund` |
| Admin manager | nothing (it "touches no money")                 |

- No new system role: the owner creates custom roles (for example "Order handling") on the Roles screen.
- Existing custom roles and Admin managers **lose** order access when this ships; the migration gives them nothing. An ADMIN with no role also loses it (deny by default). The app is not in production.
- Consequence of the no-escalation rule: an Admin manager cannot invite, assign or manage an admin whose role holds any `orders.*` code. Only someone holding those codes (Super admin) can. See question 4.

### Data migration

One new migration created with the Prisma CLI (`prisma migrate dev --create-only --name ttw321_order_permissions`), no schema change, then the data statement, idempotent as in TTW-317:

```sql
INSERT INTO "admin_role_permissions" ("roleId", "permission") VALUES
  ('admin_role_super_admin', 'orders.view'),
  ('admin_role_super_admin', 'orders.manage'),
  ('admin_role_super_admin', 'orders.refund')
ON CONFLICT DO NOTHING;
```

Reversal: delete the rows of `admin_role_permissions` whose `permission` starts with `orders.` (custom roles included).

### Admin app: what to hide

Uses `useMyAdminPermissions()` (`apps/admin/lib/admin-permissions.ts`): nothing is granted while loading or on error.

| Place                                                                               | Without               | Behaviour                                                                                                 |
| ----------------------------------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------- |
| Sidebar "Orders" (`components/admin-shell.tsx`)                                     | `orders.view`         | Entry hidden                                                                                              |
| `/admin/orders`, `/admin/orders/[id]`                                               | `orders.view`         | "You don't have access" state; the order requests are not sent. Distinct from loading and from API errors |
| Order detail, "Update status" block                                                 | `orders.manage`       | Hidden                                                                                                    |
| Order detail, refund amount, reason and button                                      | `orders.refund`       | Hidden (the refund history stays visible)                                                                 |
| Order detail, "Actions" card                                                        | both of the two above | Whole card hidden                                                                                         |
| Shipment panel (`components/admin-order-shipments.tsx`)                             | `orders.manage`       | Shipments and history stay visible; create form and event buttons hidden                                  |
| Overview `/admin`: "Orders needing intervention" card, "Orders needing action" list | `orders.view`         | Both hidden; `GET /admin/orders` not called                                                               |

The admin app has no invoice button today: nothing to hide for invoices.

The sidebar is not filtered yet (TTW-317 left it whole). The first of TTW-321 to TTW-326 to be implemented adds an optional permission code to each navigation item and filters on it; the others only set the code.

### Money safety analysis (Critical)

- **Authorization only.** No service, state machine, ledger, stock, idempotency or provider code changes. `RefundsService.initiateRefund` has one caller, `POST /admin/orders/:id/refund`.
- **Refused means nothing happens:** the global `PermissionsGuard` runs before the handler, so a 403 writes no `Refund` row, changes no order and calls no provider. Tested.
- **Right removed mid-request:** the right is read once at the start; a request already running finishes. Later retries are refused. A refund left `INITIATED` by a refused retry stays under the captured-value cap, which is unchanged, so another permitted admin cannot over-refund.
- **Not affected:** Paystack refund webhooks (settlement) and the system order expiry carry no permission.
- **Database enforcement and concurrency:** unchanged (TTW-013/014 constraints); the existing duplicate and concurrency refund tests must stay green.

### Neighbouring access, not covered here

- `GET /admin/analytics/drilldowns/orders`, `.../refunds` and `GET /admin/analytics/export` return order and refund data: TTW-326 decides their code, which must not give order data to someone without `orders.view`.
- `GET /campaigns/:id/orders` (admin bypass): TTW-325.
- Print files (`GET /design-assets/:id/file|link`) stay readable by any admin who knows the file id (admin bypass in `design-assets.service.ts`, also used to review files). The ids of an order's files come from the order detail, which is now protected. Tightening it needs its own ticket.

## Invariants

- The API is the authority; hiding a control is never the only protection.
- Super admins can do everything they can do today.
- Every route above ends with a permission code or a written reason to stay `ANY_ADMIN`.
- Rules of TTW-317 hold: read per request, no escalation, last role manager kept.
- No change to business behaviour (state machines, money, stock): authorization only. See `docs/orders/ttw-041-interim-policy.md`.

## Implementation plan

Start only after TTW-317 is merged into `main`. TTW-321 to TTW-326 all edit `admin-permissions.ts`, `admin-route-permissions.ts` and the admin shell: implement them **one after the other**, not in parallel.

1. Tests first (see Test plan), shown failing.
2. `apps/api/src/auth/admin-permissions.ts`: add the three codes and labels; update the header comment ("Phase 1 covers admin management only").
3. `@RequirePermission` on each handler (not on the class) of `apps/api/src/admin/admin-orders.controller.ts`, `admin-shipments.controller.ts` and `AdminOrderInvoiceController` in `apps/api/src/invoices/invoices.controller.ts`. Complete the Swagger 401/403 responses where missing (several shipment routes).
4. `apps/api/src/admin/admin-route-permissions.ts`: move the nine routes from `ANY_ADMIN` to their code.
5. CLI-generated migration (above). Run `pnpm openapi:generate` and `openapi:check`.
6. Existing tests that call these routes as an admin without a role must give the test admin a role (for example `apps/api/test/order-print-files.e2e-spec.ts`; check `auth-role` and `auth-surface` too). This changes the fixture only, never an assertion. The Playwright seed admins already have roles (`scripts/seed-e2e-dummy-data.ts`).
7. Admin app gating (table above).
8. Docs: `docs/admin-roles-and-permissions-policy.md` (codes, system roles, "Not supported yet"), the Actors table of `docs/orders/ttw-041-interim-policy.md` ("Admin" now means an admin holding the matching code), `docs/playwright/prd-test-manifest.json`.

Risks of regression: admins other than Super admin lose order screens; Overview shows an error block if its order query is not disabled with the right; sidebar tests.

## Test plan

- **Unit (API):** `admin-route-permissions.spec.ts` fails first with the nine new decisions, then passes.
- **API integration, real Postgres** (new `apps/api/test/admin-order-permissions.e2e-spec.ts`):
  - for each of the nine routes: an admin without the code gets 403; an admin holding only that code passes the guard;
  - an admin with `orders.view` only: 403 on the four write routes; with `orders.manage` only: 403 on refund; with `orders.refund` only: 403 on status and shipments;
  - Admin manager and an ADMIN with no role: 403 on all nine; a customer: 403;
  - Super admin: all nine as before;
  - refused refund: no `Refund` row, order unchanged, no provider call; allowed refund goes through with the provider stubbed;
  - refused status change, shipment creation and shipment event: no order, stock, shipment or audit change;
  - removing `orders.refund` from a role applies to an already open session;
  - the migration: Super admin holds the three codes (`admin-roles.e2e-spec.ts` already compares database and code).
- **Existing suites that must stay green:** refund lifecycle (including duplicate and concurrent cases), shipment, invoice and order print file tests.
- **Admin unit tests:** the visibility rules (view only, manage only, refund only, none, loading).
- **Playwright:** a custom role with `orders.view` only sees the order but no status, refund or shipment control; an admin without `orders.view` has no "Orders" entry and gets the no-access state on a direct URL; Super admin flows (`orders-workspace`, `admin-shipment`, `admin-shipment-problem` journeys) unchanged.
- **Gates:** `pnpm typecheck`, `lint`, `test`, API e2e, `openapi:check`, `docs:validate`, `playwright:validate`, one comprehensive independent review.

## Questions for the owner

**Answered 2026-12-07: the owner approved all five recommendations.** So: three separate rights; only Super admin refunds at first; no second-person approval for now (a later ticket if wanted); Admin manager gets no order right; other admins lose order access until the right is added to their role.

1. **Veux-tu trois droits séparés pour les commandes : « voir », « traiter » (faire avancer, expédier, annuler une commande non payée) et « rembourser » ?**
   Recommandation : oui. Une personne peut ainsi préparer les colis sans pouvoir rendre de l'argent, et une autre peut consulter sans rien modifier.

2. **Qui peut rembourser un client ?**
   Recommandation : au départ, seulement le « Super admin ». Ensuite, tu donnes ce droit à qui tu veux en créant un rôle depuis l'écran des rôles.

3. **Faut-il qu'un remboursement soit validé par une deuxième personne ?**
   Recommandation : pas maintenant. Le droit de rembourser est réservé à peu de personnes. Si tu veux une double validation (toujours, ou au-dessus d'un montant que tu fixes), ce sera un ticket à part, car c'est un nouvel écran et une nouvelle étape.

4. **Le rôle « Admin manager » (qui gère l'équipe) doit-il voir ou traiter les commandes ?**
   Recommandation : non. Conséquence à connaître : il ne pourra plus inviter ni modifier quelqu'un qui a un droit sur les commandes, car personne ne peut donner un droit qu'il n'a pas. Seul le « Super admin » le pourra.

5. **Aujourd'hui, tous les admins voient les commandes. Après ce changement, seuls le « Super admin » et les rôles auxquels tu ajoutes le droit les verront. D'accord ?**
   Recommandation : oui. Le site n'est pas encore en ligne : il suffira d'ajouter le droit aux rôles que tu as créés.

## Acceptance criteria

- [ ] Each route in scope refuses an admin without the permission (403) and accepts one with it.
- [ ] The admin app does not offer actions the signed-in admin cannot do.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] OpenAPI, migration, policy doc and Playwright manifest updated.

## Out of scope

- Permissions of the other domains (TTW-322 to TTW-326).
- Any two-person approval rule not decided by the owner.
- Fixing the admin refund form (see Known issue).

## Known issue found during design (not fixed here)

The admin refund button appears unable to work: `createAdminRefund` (`apps/admin/lib/dashboard.ts`) sends `amount`, `reason` and `idempotencyKey`, but `CreateRefundDto` requires `reasonCode` and the order page has no field for it, so the API should answer 400. Found by reading the code, not reproduced. `tests/e2e/journeys/refund-lifecycle.smoke.spec.ts` mocks the route, so it does not catch it. It needs its own ticket, ideally before this one so that the allowed refund can be played through the screen.

Update 2026-12-08: fixed by TTW-329, now in local `main` (`eca9f4a`, `41d4ba1`). Start this ticket from a `main` that contains it, since both edit the refund block and the order controller.

## Design review

_Pending._

## Implementation reviews

_Pending._

## Verification evidence

_Pending._

## Completion summary

_Pending._
