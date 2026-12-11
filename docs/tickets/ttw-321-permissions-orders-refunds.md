# TTW-321 — Require permissions on admin orders, refunds, shipments and invoices

**Epic:** Admin console
**Status:** Implemented-unverified (code, unit, API integration and Playwright runs pass on branch `claude/ttw-321-orders-permissions`; independent review done (PASS WITH CHANGES, fixes applied); not pushed, CI not run)
**Risk:** Critical (refunds move money)
**Blocked by:** none (TTW-317 is merged into `main`, 2026-12-08)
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

| Place                                                                                                                                                                                                | Without               | Behaviour                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------- |
| Sidebar "Orders" (`components/admin-shell.tsx`)                                                                                                                                                      | `orders.view`         | Entry hidden                                                                                              |
| `/admin/orders`, `/admin/orders/[id]`                                                                                                                                                                | `orders.view`         | "You don't have access" state; the order requests are not sent. Distinct from loading and from API errors |
| Order detail, "Update status" block                                                                                                                                                                  | `orders.manage`       | Hidden                                                                                                    |
| Order detail, refund fields, button, note, "refund blocked" message and the unresolved-refund alert with its "Retry" and "forget" buttons (TTW-329/330; `apps/admin/app/admin/orders/[id]/page.tsx`) | `orders.refund`       | Hidden (the refund history stays visible)                                                                 |
| Order detail, "Actions" card                                                                                                                                                                         | both of the two above | Whole card hidden                                                                                         |
| Shipment panel (`components/admin-order-shipments.tsx`)                                                                                                                                              | `orders.manage`       | Shipments and history stay visible; create form and event buttons hidden                                  |
| Overview `/admin`: "Orders needing intervention" card, "Orders needing action" list                                                                                                                  | `orders.view`         | Both hidden; `GET /admin/orders` not called                                                               |

The admin app has no invoice button today: nothing to hide for invoices.

The sidebar is not filtered yet (TTW-317 left it whole). The first of TTW-321 to TTW-326 to be implemented adds an optional permission code to each navigation item (`AdminNavItem` in `admin-shell.tsx`) and filters on it; if that is this ticket, it does it and sets the code of "Orders" only. The "Refunds and status" hint goes with the entry. The orders list query (`app/admin/orders/page.tsx`) and the Overview orders query use `enabled` with `orders.view`. The Overview figures that come from analytics (order counts, revenue) stay as they are: they belong to TTW-326.

### Money safety analysis (Critical)

- **Authorization only.** No service, state machine, ledger, stock, idempotency or provider code changes. `RefundsService.initiateRefund` has one caller, `POST /admin/orders/:id/refund`.
- **Refused means nothing happens:** the global `PermissionsGuard` runs before the handler, so a 403 writes no `Refund` row, changes no order and calls no provider. Tested.
- **Right removed mid-request:** the right is read once at the start; a request already running finishes. Later retries are refused. A refund left `INITIATED` by a refused retry stays under the captured-value cap, which is unchanged, so another permitted admin cannot over-refund. Nothing is sent twice: Paystack never sees a refused retry. The row then moves to `NEEDS_ATTENTION` through the stale sweeper and is not resolved by the screen, because its key lives in the first browser only; accepted, and a holder of `orders.refund` resolves it by checking the Paystack dashboard.
- **Not affected:** Paystack refund webhooks (settlement) and the system order expiry carry no permission.
- **Database enforcement and concurrency:** unchanged (TTW-013/014 constraints); the existing duplicate and concurrency refund tests must stay green.

### Neighbouring access, not covered here

- `GET /admin/analytics/drilldowns/orders`, `.../refunds` and `GET /admin/analytics/export` return order and refund data: TTW-326 decides their code, which must not give order data to someone without `orders.view`.
- `GET /campaigns/:id/orders` (admin bypass): TTW-325.
- `GET /admin/reconciliation/findings`, `/findings/:id`, `/findings/export` (order and payment references): found by the implementation review, to be decided by TTW-322.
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
6. Existing tests that call these routes as an admin without a role must give the test admin a role (API: `order-print-files`, `admin-refund-from-order`, `auth-role`, `auth-surface`; Playwright: `admin/order-refund`, `orders-workspace`, `order-print-files`, the `sidebar-*` specs and the journeys `admin-late-payment-refund`, `admin-shipment`, `admin-shipment-problem`, `refund-lifecycle.smoke`). The seed admin `manager.e2e@tamiym.test` has the Admin manager role (`scripts/seed-e2e-dummy-data.ts`), so any spec using it on orders now gets 403: use the Super admin account there. This changes fixtures only, never an assertion. The "view only" Playwright test creates its custom role through the roles API, since the seed has none.
7. Admin app gating (table above).
8. Docs: `docs/admin-roles-and-permissions-policy.md` ("phase 1" wording, codes table, default roles, "Not supported yet", "Operations"), the header comment of `admin-route-permissions.ts`, the Actors table of `docs/orders/ttw-041-interim-policy.md` ("Admin" now means an admin holding the matching code), `docs/playwright/prd-test-manifest.json`.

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
  - removing `orders.refund` from a role applies to an already open session, and the same-key retry of an `INITIATED` refund then returns 403 and leaves the row unchanged;
  - a customer and an ADMIN with no role are refused by the global permission guard before the controller guards (guard order is deliberate);
  - the migration: Super admin holds the three codes (`admin-roles.e2e-spec.ts` already compares database and code).
- **Existing suites that must stay green:** refund lifecycle (including duplicate and concurrent cases), shipment, invoice and order print file tests.
- **Admin unit tests:** the visibility rules (view only, manage only, refund only, none, loading), including the unresolved-refund alert hidden without `orders.refund`.
- **Playwright:** a custom role with `orders.view` only sees the order but no status, refund or shipment control; an admin without `orders.view` has no "Orders" entry and gets the no-access state on a direct URL; Super admin flows (`orders-workspace`, `admin-shipment`, `admin-shipment-problem` journeys) unchanged.
- **Gates:** `pnpm typecheck`, `lint`, `test`, API e2e, `openapi:check`, `docs:validate`, `playwright:validate`, one comprehensive independent review.

## Questions for the owner

**Answered 2026-12-07: the owner approved the first five recommendations; question 6 (invoice under `orders.view`) approved 2026-12-11.** So: three separate rights; only Super admin refunds at first; no second-person approval for now (a later ticket if wanted); Admin manager gets no order right; other admins lose order access until the right is added to their role.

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

6. **Voir une facture déclenche sa création (numéro de facture) si elle n'existe pas encore. Est-ce acceptable pour quelqu'un qui peut seulement « voir » ?**
   Recommandation : oui. C'est la même facture que le client peut déjà télécharger, et ça ne bouge ni argent ni stock. Si tu préfères le réserver au droit « traiter », il faudra aussi changer le code pour qu'une facture déjà créée reste lisible par « voir » : ce serait hors de ce ticket.

## Acceptance criteria

- [x] Each route in scope refuses an admin without the permission (403) and accepts one with it.
- [x] The admin app does not offer actions the signed-in admin cannot do.
- [x] Required quality gates pass with evidence recorded below.
- [x] OpenAPI, migration, policy doc and Playwright manifest updated.

## Out of scope

- Permissions of the other domains (TTW-322 to TTW-326).
- Any two-person approval rule not decided by the owner.
- Fixing the admin refund form (see Known issue).

## Known issue found during design (not fixed here)

The admin refund button appears unable to work: `createAdminRefund` (`apps/admin/lib/dashboard.ts`) sends `amount`, `reason` and `idempotencyKey`, but `CreateRefundDto` requires `reasonCode` and the order page has no field for it, so the API should answer 400. Found by reading the code, not reproduced. `tests/e2e/journeys/refund-lifecycle.smoke.spec.ts` mocks the route, so it does not catch it. It needs its own ticket, ideally before this one so that the allowed refund can be played through the screen.

Update 2026-12-08: fixed by TTW-329, now in local `main` (`eca9f4a`, `41d4ba1`). Start this ticket from a `main` that contains it, since both edit the refund block and the order controller.

## Design review

2026-12-11, independent read-only review (general-purpose subagent, charter: route completeness, guard mechanism, money safety, admin gating, test plan). **Verdict: PASS with changes, no blocking defect.** Confirmed against the code: the nine routes are the only ones of the three controllers; each service method has one production caller; the global guard reads the permission per request before the controller guards; "authorization only" holds; seeds already use Super admin.

Applied to this ticket: the stuck-refund consequence of a refused retry and its test; the full list of refund controls to hide (TTW-330 alert, blocked message, note); sidebar and Overview wording; the exact fixtures and seed accounts to audit; docs to update; guard-order test; question 6 on invoice issuing (the ticket's recommendation stands, but the owner has not answered it).

Question 6 answered 2026-12-11: the owner accepts that `orders.view` can open (and so issue) an invoice. Nothing open.

## Implementation reviews

One comprehensive independent review (Critical risk), 2026-12-11, read-only by a fresh subagent (code and `git diff main`, no test run). Verdict: **PASS WITH CHANGES**, no blocking finding.

Confirmed: the nine routes carry the planned codes; the route table matches the decorators and its spec compares it with the discovered routes; the global guards run before the controller guards and the handler, so a refusal writes no `Refund` row and calls no Paystack; the diff holds no service, state or money change; the migration is idempotent and only for Super admin; no code list is hard-coded elsewhere; nothing outside the ticket was changed.

| #   | Finding                                                                                                                                                                                                                                                                                                                                | Severity                 | Outcome                                                                                                                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | The new Playwright spec and `admin-roles.comprehensive.spec.ts` both change the role of the seeded Admin manager; `fullyParallel` could run them at the same time.                                                                                                                                                                     | should-fix               | Fixed: the three TTW-321 journeys now live inside the serial `describe` of `admin-roles.comprehensive.spec.ts`; the old file is deleted and the manifest entry points to the shared file. |
| 2   | "Download orders CSV" on the Overview stayed visible without `orders.view`; its API route `GET /admin/analytics/export?entity=orders` is still open to any admin.                                                                                                                                                                      | should-fix               | UI fixed: the button needs `orders.view`. The API leak stays with TTW-326 (listed below).                                                                                                 |
| 3   | Other order reads still open to any admin: analytics drilldowns and export (TTW-326), `GET /campaigns/:id/orders` (TTW-325), reconciliation findings (`/admin/reconciliation/findings`, `/findings/:id`, `/findings/export`: order and payment references, content not read), `GET /admin/designs*` and `/admin/media*` (print files). | should-fix, out of scope | Recorded under "Neighbouring access". Reconciliation is to be decided by TTW-322.                                                                                                         |
| 4   | No "refused means nothing changes" test for `PATCH /admin/shipments/:id`.                                                                                                                                                                                                                                                              | should-fix               | Fixed: new test refuses the event to view-only and refund-only admins and checks the shipment and its events.                                                                             |
| 5   | The "customer refused" case does not prove the guard order (the role guard would refuse a customer in any order).                                                                                                                                                                                                                      | nit                      | Accepted. The guard order is proven by the refund and shipment tests, where a refused call changes nothing.                                                                               |
| 6   | The same-key retry test uses a refund simulated as `pending`, not a row left `INITIATED`.                                                                                                                                                                                                                                              | nit                      | Recorded as a deviation.                                                                                                                                                                  |
| 7   | The two Overview order cards appear after the permissions load (small layout jump); labels in `admin-permissions.ts` are longer than in the ticket table.                                                                                                                                                                              | nit                      | Accepted.                                                                                                                                                                                 |

Not checked by the reviewer: test runs, `openapi:check`, reconciliation response content, the unchanged Playwright specs line by line.

## Verification evidence

Run 2026-12-11 in the worktree `.claude/worktrees/ttw-321-orders-permissions` (Node 24).

- Tests written first and shown failing: `admin-route-permissions.spec.ts` (1 failed, 6 passed) and `admin-order-permissions.e2e-spec.ts` (21 failed, 18 passed); `order-access.test.ts` failed on the missing module. After the change: route spec 7 passed; `pnpm --filter api test:e2e -- test/admin-order-permissions.e2e-spec.ts test/admin-roles.e2e-spec.ts`: 58 passed (39 new: nine routes x four checks, refused writes change nothing, right removed on an open session and the same-key refund retry returns 403 with the row unchanged).
- Existing integration suites that call these routes: `admin-refund-from-order`, `auth-role`, `auth-surface`, `invoices`, `order-print-files`, `paystack-refund-lifecycle`, `paystack-late-payment-refund`, `refund-single-send`, `refund-provider-ref-uniqueness`: all pass. Two fixtures (`admin-refund-from-order`, `order-print-files`) only gained `adminRoleId: SUPER_ADMIN_ROLE_ID` on the test admin; no assertion changed.
- `pnpm test`: api 229 suites / 3580 tests, admin 12 suites / 146 (7 new), app 80 / 885, web 15 / 108: all passed.
- `pnpm typecheck`: 6 of 6 tasks passed. `pnpm lint`: 0 errors (warnings only: api 14, admin 22, as before). `pnpm openapi:generate` then `openapi:check`, `docs:validate`, `playwright:validate`: passed. `pnpm format:check`: one file flagged, `apps/app/__tests__/lib/products.test.ts`, not touched here.
- Playwright (own database `tamiym_workshop_test_ttw321` and Redis db 14, dropped afterwards; `pnpm build` first): first run 66 passed, 1 failed (an ambiguous text selector in the new spec, fixed in the test), rerun of the new spec 14 passed (3 tests plus setup). The same run passed `order-refund`, `orders-workspace`, `order-print-files`, `sidebar-navigation`, `sidebar-layout`, `admin-roles` and the journeys `admin-shipment`, `admin-shipment-problem`, `admin-late-payment-refund`.

## Not verified

- Implementation review done (PASS WITH CHANGES, findings above); the fixes after it (Playwright regrouping, CSV button, shipment event test) were not reviewed again. No push, so CI has not run; `pnpm coverage:diff` not run (needs a fresh `origin/main`).
- The whole API integration suite was not run, only the suites that touch these routes and the roles suite.
- The migration was applied to the shared test database `tamiym_workshop_test` (needed by the integration tests) but not to the dev database. Until this branch is merged, other branches running `admin-roles.e2e-spec.ts` against that shared test database see Super admin holding three codes their code does not list, and fail.
- The invoice route was not played end to end with a view-only admin (guard tested on a missing order only).

## Completion summary

Added `orders.view`, `orders.manage` and `orders.refund` (labels in `admin-permissions.ts`), put on the nine routes with `@RequirePermission`, listed in `admin-route-permissions.ts`, given to Super admin by a CLI-created data migration. Admin app: Orders sidebar entry (first use of an optional `permission` on a navigation item), orders list and detail no-access state, status block, refund form (with the TTW-329/330 alert), shipment panel, and the two order blocks of the Overview, all hidden by right (`apps/admin/lib/order-access.ts`). Policy docs, OpenAPI and the Playwright manifest updated.

## Deviations from the plan

- The same-key refund retry test runs on a refund simulated as `pending`; the "row left `INITIATED`" case of the plan is not played.
- The Playwright journeys are inside `admin-roles.comprehensive.spec.ts` (not their own file) so that Playwright serialises them with the other tests that change the Admin manager's role.
- Overview, orders list and order detail show a loading text while the permissions load and an explicit message if they cannot be read, never the controls.
- No Playwright test for a refund by a refund-only admin through the screen beyond showing the form: the refund call itself is stubbed by the existing setup (`tests/e2e/setup/paystack-refund-stub.cjs`) and covered by the API suites.
- Not done, as planned: analytics and campaign-order routes (TTW-325, TTW-326), print-file reads (`design-assets`).
