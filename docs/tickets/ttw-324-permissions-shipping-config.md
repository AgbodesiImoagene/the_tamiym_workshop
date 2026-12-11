# TTW-324 — Require permissions on admin shipping zones, rates and rules

**Epic:** Admin console
**Status:** Not started (design written 2026-12-07; waiting for the owner answers and a design review)
**Risk:** High (shipping prices)
**Blocked by:** TTW-317 committed and merged into `main`; owner answers to the questions below
**Blocks:** None

## Background

TTW-317 added admin roles and permissions, but only for managing admins. The 19 routes below (shipping zones, rates, rules and geo reference data) are still marked `ANY_ADMIN` in `apps/api/src/admin/admin-route-permissions.ts`: every admin, whatever their role, can call them.

## Routes in scope

- `GET /admin/geo/states`
- `GET /admin/geo/states/:code/lgas`
- `DELETE /admin/shipping-rates/:id`
- `PATCH /admin/shipping-rates/:id`
- `DELETE /admin/shipping-rules/:id`
- `PATCH /admin/shipping-rules/:id`
- `GET /admin/shipping-zones`
- `POST /admin/shipping-zones`
- `DELETE /admin/shipping-zones/:id`
- `GET /admin/shipping-zones/:id`
- `PATCH /admin/shipping-zones/:id`
- `GET /admin/shipping-zones/:zoneId/areas`
- `POST /admin/shipping-zones/:zoneId/areas`
- `DELETE /admin/shipping-zones/:zoneId/areas/:areaId`
- `GET /admin/shipping-zones/:zoneId/rates`
- `POST /admin/shipping-zones/:zoneId/rates`
- `GET /admin/shipping-zones/:zoneId/rules`
- `POST /admin/shipping-zones/:zoneId/rules`
- `GET /admin/shipping-zones/page`

## Proposal

Written on the recommended answers to the owner questions below.

### Permission code

One new code in `ADMIN_PERMISSIONS`:

| Code              | Description shown in the Roles screen                     |
| ----------------- | --------------------------------------------------------- |
| `shipping.manage` | Create, change and delete shipping zones, areas and rates |

There is no `shipping.view`: reading stays open to any admin. Rates are not split from coverage, because adding or removing a state or LGA also changes the price a customer pays (TTW-242).

### Code of every route

All routes are in `apps/api/src/admin/admin-shipping.controller.ts`.

| Route                                                | Decision          |
| ---------------------------------------------------- | ----------------- |
| `POST /admin/shipping-zones`                         | `shipping.manage` |
| `PATCH /admin/shipping-zones/:id`                    | `shipping.manage` |
| `DELETE /admin/shipping-zones/:id`                   | `shipping.manage` |
| `POST /admin/shipping-zones/:zoneId/areas`           | `shipping.manage` |
| `DELETE /admin/shipping-zones/:zoneId/areas/:areaId` | `shipping.manage` |
| `POST /admin/shipping-zones/:zoneId/rules`           | `shipping.manage` |
| `PATCH /admin/shipping-rules/:id`                    | `shipping.manage` |
| `DELETE /admin/shipping-rules/:id`                   | `shipping.manage` |
| `POST /admin/shipping-zones/:zoneId/rates`           | `shipping.manage` |
| `PATCH /admin/shipping-rates/:id`                    | `shipping.manage` |
| `DELETE /admin/shipping-rates/:id`                   | `shipping.manage` |
| `GET /admin/shipping-zones`                          | `ANY_ADMIN` (R1)  |
| `GET /admin/shipping-zones/page`                     | `ANY_ADMIN` (R1)  |
| `GET /admin/shipping-zones/:id`                      | `ANY_ADMIN` (R1)  |
| `GET /admin/shipping-zones/:zoneId/areas`            | `ANY_ADMIN` (R1)  |
| `GET /admin/shipping-zones/:zoneId/rules`            | `ANY_ADMIN` (R1)  |
| `GET /admin/shipping-zones/:zoneId/rates`            | `ANY_ADMIN` (R1)  |
| `GET /admin/geo/states`                              | `ANY_ADMIN` (R2)  |
| `GET /admin/geo/states/:code/lgas`                   | `ANY_ADMIN` (R2)  |

- **R1:** read-only delivery configuration with no personal data; customers already see the resulting fees at checkout, and an admin handling an order may need to look them up.
- **R2:** public reference data. Every signed-in user already reads the same states and LGAs through `GET /geo/...`; the admin version only adds deactivated entries (TTW-199). It stays open even if the owner restricts R1, because other admin screens may need it.

`@RequirePermission('shipping.manage')` goes on each of the 11 handlers, not on the class (the class also holds the reads). A new write route added later without a decision already fails `admin-route-permissions.spec.ts`.

### System roles

- **Super admin:** receives `shipping.manage` (automatic in code through `ADMIN_PERMISSION_CODES`, plus one data migration row).
- **Admin manager:** does not receive it (it manages admins and touches no money).
- **No new system role.** Anyone with `roles.manage` can create a custom role holding `shipping.manage`.
- Effect: an admin on Admin manager, on a custom role or with no role loses the ability to change shipping until given a role with the code. Anti-escalation follows by itself (TTW-317 rule 2): an Admin manager can no longer assign or invite into a role they do not fully hold, including one with `shipping.manage`.

### Admin app

The menu entry **Shipping**, both pages and all lists stay visible. Without `shipping.manage` (`useMyAdminPermissions().can`):

| Screen                                   | Hidden                                                                                                                                          | Shown instead                                         |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `app/admin/shipping/zones/page.tsx`      | "Create zone" card; the "Operational note" card (it describes how to edit)                                                                      | One line: "You can view shipping but not change it."  |
| `app/admin/shipping/zones/[id]/page.tsx` | "Edit zone" card (save, delete); "Add coverage area" card; "Add shipping rate" card; area "Remove"; rule "Delete"; rate edit and delete buttons | The same line; summary, areas, rules, rates unchanged |

Nothing is granted while permissions load or when that request fails (existing hook behaviour), so controls appear only once confirmed; the read-only line is shown only when the permissions loaded and lack the code, not during loading. On a failed permissions request, show an error with a retry (`refetch`) instead of the read-only line. `geo` queries on the detail page only feed the "Add coverage area" card and may be disabled without the code. A 403 received on a write (role changed while the page was open) is already surfaced through the existing error message; also refetch permissions so the controls disappear.

The Roles screen needs no change: it lists permissions from `GET /admin/roles/permissions`.

## Invariants

- The API is the authority; hiding a control is never the only protection.
- Super admins can do everything they can do today.
- Every route above ends with a permission code or a written reason to stay `ANY_ADMIN`.
- Rules of TTW-317 hold: read per request, no escalation, last role manager kept.
- No change to business behaviour (state machines, money, stock): authorization only. See `apps/api/src/admin/admin-route-permissions.ts`.

## Implementation plan

Branch `claude/ttw-324-permissions-shipping` from `main` once TTW-317 is merged. TTW-321 to TTW-326 all edit `admin-permissions.ts`, `admin-route-permissions.ts`, the policy doc and add a migration, so implement them **one after another**, not in parallel.

1. **Tests first** (see Test plan), shown failing.
2. **Existing test setup.** These specs call shipping routes with an admin that has no role, so their writes would now answer 403. Give that admin `SUPER_ADMIN_ROLE_ID` in the setup only; no assertion changes: `address-country-and-text-hardening`, `body-boolean-validation`, `shipping-rule-deactivated-lga`, `shipping-rule-deactivated-state`, `shipping-zone-admin-corrections` (`apps/api/test/*.e2e-spec.ts`). `admin-geo-deactivated` only reads and should pass unchanged. Check the whole e2e suite for others.
3. `apps/api/src/auth/admin-permissions.ts`: add `shipping.manage`.
4. Migration: `pnpm --filter api exec prisma migrate dev --create-only --name ttw324_shipping_permission` (no schema change), then add in the generated file one idempotent `INSERT INTO "admin_role_permissions" ... ('admin_role_super_admin', 'shipping.manage') ON CONFLICT DO NOTHING`. Reversal: delete the rows whose `permission` is `shipping.manage`.
5. `admin-shipping.controller.ts`: `@RequirePermission('shipping.manage')` on the 11 writes, each with a 403 `@ApiResponse`.
6. `admin-route-permissions.ts`: move the 11 entries to the code; add the R1/R2 reasons as a comment on the 8 that stay `ANY_ADMIN`.
7. `pnpm openapi:generate`.
8. Admin app: gate the controls listed above in the two pages.
9. Docs: `docs/admin-roles-and-permissions-policy.md` (table of codes, default roles, "every other admin route" and "Not supported yet" wording), `docs/playwright/prd-test-manifest.json`.

No change to `ShippingAdminService`, DTOs, quotes or order pricing.

**Rollback:** revert the commit and delete the `shipping.manage` rows; no business data is touched.

## Test plan

**Unit (API)**

- `admin-route-permissions.spec.ts` (existing) goes red when the list is updated before the controller, green after.
- `admin-permissions.spec.ts` (existing): Super admin holds every code. Add: Admin manager does not hold `shipping.manage`.

**API e2e** — new `apps/api/test/admin-shipping-permissions.e2e-spec.ts` (real Postgres):

- For each of the 11 writes, with an Admin manager and with a role-less admin: 403, and the database is unchanged (zone, area, rule, rate counts and values). Use valid ids and bodies so that only the permission can refuse.
- For each of the 11 writes with a custom role holding only `shipping.manage`, and with Super admin: success.
- The 8 reads answer 200 to an Admin manager and to a role-less admin.
- A customer session still gets 403 on a read and a write.
- Removing the permission from the role refuses the next request of the same open session (read per request).
- `?acknowledgeCoverageLoss=true` / `acknowledgePriceChange=true` do not bypass the refusal.
- `admin-roles.e2e-spec.ts` (existing) proves that database and code agree after the migration.

**Playwright** — new `tests/e2e/admin/shipping-permissions.comprehensive.spec.ts`, using the existing `adminManagerPage` fixture (no new seed data):

- Admin manager opens the zone list and a zone created through `fixtures/admin-api.ts`: lists are visible, the read-only line is shown, and none of the hidden controls exist; a direct write with that session answers 403.
- Super admin sees the controls: covered by the existing `shipping-zone-*` and `shipping-rate-brackets` specs, which must stay green.
- The test removes the zone it created.

**Gates:** `pnpm verify`, `pnpm openapi:check`, `pnpm --filter api test:e2e`, `pnpm playwright:validate`, the admin shipping Playwright specs. Independent implementation review plus security review (high risk).

## Questions for the owner

1. **Faut-il séparer « voir » et « modifier » la livraison, et réserver aussi la consultation ?**
   Recommandation : non. Tout admin peut consulter les zones et les tarifs (les clients voient déjà ces prix au paiement) ; seule la modification demande une permission. Si vous voulez cacher la consultation, on ajoute une deuxième permission `shipping.view` sur les 6 lectures de zones, et le menu « Shipping » disparaît pour ceux qui ne l'ont pas.
2. **Une seule permission pour tout modifier, ou une à part pour les tarifs ?**
   Recommandation : une seule. Changer les États ou les communes d'une zone change aussi le prix payé : séparer les deux ne protégerait pas vraiment les prix.
3. **Qui peut modifier la livraison dès la mise en place ?**
   Recommandation : seulement le « Super admin ». L'« Admin manager » gère les comptes admin et ne touche pas à l'argent. Si une personne doit s'occuper de la livraison, vous lui créez un rôle sur mesure dans l'écran « Roles ». Aucun nouveau rôle tout fait.

## Acceptance criteria

- [ ] Each route given a permission refuses an admin without it (403) and accepts one with it; each route left `ANY_ADMIN` has its written reason.
- [ ] The admin app does not offer actions the signed-in admin cannot do.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] OpenAPI, migration, policy doc and Playwright manifest updated.

## Out of scope

- Permissions of the other domains (TTW-321 to TTW-326).
- Any two-person approval rule not decided by the owner.

## Follow-ups noticed (not in this ticket)

- The shipping audit entries (`shipping.*` in `shipping-admin.service.ts`) cover updates and deletions only: creating a zone, area, rule or rate (a new price) is not audited. Ticket separately if wanted. (The actor of audited changes comes from the request context in `AuditService`.)

## Design review

_Pending (required before implementation: high risk)._

## Implementation reviews

_Pending._

## Verification evidence

_Pending._

## Completion summary

_Pending._
