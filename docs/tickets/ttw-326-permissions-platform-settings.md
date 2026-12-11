# TTW-326 — Require permissions on admin settings, notifications, analytics and user lists

**Epic:** Admin console
**Status:** Not started (design written and owner answers received 2026-12-07; waiting for the design review)
**Risk:** High (site settings, personal data, exports). `PATCH /admin/site-settings` drives VAT and payout automation: review it with the Critical care of `AGENTS.md` (explicit allow/refuse tests against real Postgres).
**Blocked by:** TTW-317 committed and merged into `main`
**Blocks:** None

## Background

TTW-317 added admin roles and permissions, but only for managing admins. The 30 routes below (site settings, notifications, analytics, user lists and the role/permission reads) are still marked `ANY_ADMIN` in `apps/api/src/admin/admin-route-permissions.ts`: every admin, whatever their role, can call them.

## Routes in scope

- `GET /admin/analytics/campaigns/:campaignId/snapshot`
- `GET /admin/analytics/drilldowns/orders`
- `GET /admin/analytics/drilldowns/payouts`
- `GET /admin/analytics/drilldowns/reconciliation`
- `GET /admin/analytics/drilldowns/refunds`
- `GET /admin/analytics/drilldowns/settlements`
- `GET /admin/analytics/export`
- `GET /admin/analytics/money-metrics`
- `GET /admin/analytics/overview`
- `GET /admin/analytics/payouts`
- `GET /admin/me/permissions`
- `GET /admin/notification-dead-letters`
- `GET /admin/notification-dead-letters/:id`
- `POST /admin/notification-dead-letters/:id/acknowledge`
- `POST /admin/notification-dead-letters/:id/replay`
- `POST /admin/notification-dead-letters/replay/bulk`
- `GET /admin/notification-routes`
- `POST /admin/notification-routes`
- `DELETE /admin/notification-routes/:id`
- `GET /admin/notification-routes/:id`
- `PATCH /admin/notification-routes/:id`
- `GET /admin/notification-routes/events`
- `POST /admin/notifications/email/broadcast`
- `GET /admin/roles`
- `GET /admin/roles/permissions`
- `GET /admin/site-settings`
- `PATCH /admin/site-settings`
- `GET /admin/users`
- `GET /admin/users/page`
- `GET /admin/users/admins`

`GET /admin/me/permissions` and the `GET /admin/roles*` reads were deliberately left open to any admin by TTW-317 (the UI needs them); the design confirms or changes that.

## Proposal

Follows the owner answers to "Questions for the owner" (Q1 to Q8, all as recommended).

### What is exposed today (read in the code)

- **Customer personal data:** `GET /admin/users` and `/page` return name, email, role and status. `GET /admin/analytics/export` returns up to 10,000 rows (`analytics-contract.ts`) with the email, first and last name of buyers (orders) or organisers (campaigns); it is audited (`admin.analytics.export`). A broadcast dry run returns 5 recipient emails.
- **Staff data:** `GET /admin/users/admins` returns admin emails, last sign-in and whether two-factor authentication is set up.
- **Secrets and redirection:** notification routes return recipient emails, phone numbers and the Slack webhook URL, and whoever edits them chooses who receives business alerts. Reading them is therefore as sensitive as writing them.
- **Money policy:** `PATCH /admin/site-settings` changes VAT, payout mode (including `AUTO_EXECUTE` when the environment allows it), cadence, hold days, minimum payout, auto-retry and the seller identity on invoices.
- **No customer data:** analytics figures and drill-downs return ids, amounts and statuses. Dead letters are already masked and redacted by `NotificationDeadLetterService`.

### New permission codes (7)

| Code                      | Description shown in the role editor (English)                     |
| ------------------------- | ------------------------------------------------------------------ |
| `analytics.view`          | View sales, money and campaign figures                             |
| `analytics.export`        | Download order and campaign CSV files (contain names and emails)   |
| `notifications.manage`    | Manage admin alert routes and failed notifications                 |
| `notifications.broadcast` | Send an email to many customers and organisers                     |
| `settings.manage`         | View and change site settings (VAT, payout rules, invoice details) |
| `users.view`              | View the list of customers and organisers                          |
| `admins.view`             | View the admin team (emails, last sign-in, two-factor status)      |

`users.manage` (TTW-317) is unchanged. No code implies another: a role that should change user roles needs both `users.view` and `users.manage`.

### Route decisions (30 routes)

| Route                                                   | Decision                                                                                                                                      |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/analytics/overview`                         | `analytics.view`                                                                                                                              |
| `GET /admin/analytics/payouts`                          | `analytics.view`                                                                                                                              |
| `GET /admin/analytics/money-metrics`                    | `analytics.view`                                                                                                                              |
| `GET /admin/analytics/campaigns/:campaignId/snapshot`   | `analytics.view`                                                                                                                              |
| `GET /admin/analytics/drilldowns/orders`                | `analytics.view`                                                                                                                              |
| `GET /admin/analytics/drilldowns/settlements`           | `analytics.view`                                                                                                                              |
| `GET /admin/analytics/drilldowns/refunds`               | `analytics.view`                                                                                                                              |
| `GET /admin/analytics/drilldowns/payouts`               | `analytics.view`                                                                                                                              |
| `GET /admin/analytics/drilldowns/reconciliation`        | `analytics.view`                                                                                                                              |
| `GET /admin/analytics/export`                           | `analytics.export`                                                                                                                            |
| `GET /admin/notification-routes`                        | `notifications.manage`                                                                                                                        |
| `GET /admin/notification-routes/events`                 | `notifications.manage`                                                                                                                        |
| `GET /admin/notification-routes/:id`                    | `notifications.manage`                                                                                                                        |
| `POST /admin/notification-routes`                       | `notifications.manage`                                                                                                                        |
| `PATCH /admin/notification-routes/:id`                  | `notifications.manage`                                                                                                                        |
| `DELETE /admin/notification-routes/:id`                 | `notifications.manage`                                                                                                                        |
| `GET /admin/notification-dead-letters`                  | `notifications.manage`                                                                                                                        |
| `GET /admin/notification-dead-letters/:id`              | `notifications.manage`                                                                                                                        |
| `POST /admin/notification-dead-letters/:id/acknowledge` | `notifications.manage`                                                                                                                        |
| `POST /admin/notification-dead-letters/:id/replay`      | `notifications.manage`                                                                                                                        |
| `POST /admin/notification-dead-letters/replay/bulk`     | `notifications.manage`                                                                                                                        |
| `POST /admin/notifications/email/broadcast`             | `notifications.broadcast` (dry run included)                                                                                                  |
| `GET /admin/site-settings`                              | `settings.manage`                                                                                                                             |
| `PATCH /admin/site-settings`                            | `settings.manage`                                                                                                                             |
| `GET /admin/users`                                      | `users.view`                                                                                                                                  |
| `GET /admin/users/page`                                 | `users.view`                                                                                                                                  |
| `GET /admin/users/admins`                               | `admins.view`                                                                                                                                 |
| `GET /admin/me/permissions`                             | `ANY_ADMIN`: returns only the caller's own permissions; the UI needs it to decide what to show, including for an admin with no role.          |
| `GET /admin/roles`                                      | `ANY_ADMIN`: role names, permission codes and counts, no personal data; needed by every screen that shows or judges a role (`useAdminRoles`). |
| `GET /admin/roles/permissions`                          | `ANY_ADMIN`: static catalogue of codes and descriptions.                                                                                      |

Money read overlap with TTW-322: the payout and reconciliation drill-downs stay under `analytics.view` (read-only summaries), not under the reconciliation permission.

### System roles

- **Super admin:** the 7 new codes.
- **Admin manager:** `admins.view` only (without it the role can no longer do its job). It loses today's implicit access to settings, notifications, analytics and customer lists.
- Custom roles and admins without a role receive nothing: deny by default. The project is not in production, so there is no data to backfill beyond the two system roles.
- Consequence of the no-escalation rule (Q8): Admin manager cannot invite, assign, change or delete an admin whose role holds a permission it lacks.

### Admin app

The API stays the authority. Gating applies to menu entries, page access, queries and controls. A query the admin may not run is disabled (`enabled: can(...)`), not merely hidden: page-level `useQuery` calls run even when their section is not rendered. While permissions load, show a skeleton (never a flash of "no access"); on error, offer retry.

| Place                                                                  | Rule                                                                                                       |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Menu "Notifications"                                                   | `notifications.manage` or `notifications.broadcast`                                                        |
| Menu "Users"                                                           | `users.view`                                                                                               |
| Menu "Admin team"                                                      | `admins.view`, `admins.invite` or `roles.manage`                                                           |
| Menu "Settings"                                                        | `settings.manage`                                                                                          |
| Menu "Overview" (`/admin`)                                             | Always shown (landing page after sign-in)                                                                  |
| `/admin` period and exports card                                       | Figures and period filter: `analytics.view`; CSV buttons: `analytics.export`; card hidden with neither     |
| `/admin` money, payout and overview figures                            | `analytics.view`; otherwise hidden, never shown as zero                                                    |
| `/admin` order and campaign lists and queue cards                      | Follow the codes of TTW-321, TTW-325 and TTW-322 (owned by those tickets)                                  |
| `/admin/campaigns/[id]` snapshot card and "Last payout"                | `analytics.view`; hide the whole card (it currently renders `?? 0`, which would show a false zero balance) |
| `/admin/moderation/campaigns/[id]` snapshot block                      | `analytics.view`                                                                                           |
| `/admin/notifications` route list, forms, link to failed notifications | `notifications.manage`                                                                                     |
| `/admin/notifications` broadcast form                                  | `notifications.broadcast`                                                                                  |
| `/admin/notifications/failed`                                          | `notifications.manage`                                                                                     |
| `/admin/users`                                                         | `users.view`; role change controls keep `users.manage`                                                     |
| `/admin/team` admin list and details drawer                            | `admins.view`; invitations keep `admins.invite`                                                            |
| `/admin/team/roles`                                                    | Unchanged (read open, editing needs `roles.manage`)                                                        |
| `/admin/settings/site`                                                 | `settings.manage`                                                                                          |

Direct URL without the permission: the page shows an English "You don't have access to this page" state with a link to the overview.

**Shared with TTW-321 to TTW-325:** the menu filtering (an optional list of permission codes, any of which is enough, on `AdminNavItem` in `components/admin-shell.tsx`) and the no-access state are built once, by whichever ticket is implemented first; the others reuse them.

### Data migration

One new migration (`prisma migrate dev --create-only`, then the data `INSERT`s, as in `20261205131513_ttw317_admin_roles`) adding to `admin_role_permissions` the 7 codes for `admin_role_super_admin` and `admins.view` for `admin_role_admin_manager`, with `ON CONFLICT DO NOTHING`. No schema change. Reversal: delete the rows with these 7 codes.

## Invariants

- The API is the authority; hiding a control is never the only protection.
- Super admins can do everything they can do today.
- Every route above ends with a permission code or a written reason to stay `ANY_ADMIN`.
- Rules of TTW-317 hold: read per request, no escalation, last role manager kept.
- No change to business behaviour (state machines, money, stock): authorization only. See `docs/admin-roles-and-permissions-policy.md`.

## Implementation plan

Branch `codex/ttw-326-permissions-platform-settings` from `main` once TTW-317 is there. The six permission tickets edit the same files (`admin-permissions.ts`, `admin-route-permissions.ts`, `admin-shell.tsx`, policy doc): implement them one after the other, not in parallel branches.

1. Tests first (see Test plan), shown failing.
2. `apps/api/src/auth/admin-permissions.ts`: add the 7 codes and descriptions; add `admins.view` to Admin manager.
3. Migration described above.
4. `@RequirePermission` on `analytics.controller.ts`, `admin-notification-routes.controller.ts`, `admin-notification-dead-letters.controller.ts`, `admin-notifications.controller.ts`, `admin-site-settings.controller.ts`, `admin-users.controller.ts` (the three list routes only), with a 403 Swagger response on each. Class-level decorator only where every handler has the same code.
5. `admin-route-permissions.ts`: 27 entries move to codes, 3 stay `ANY_ADMIN`.
6. `pnpm openapi:generate`.
7. Admin app: shared menu and no-access gating (reuse if already built), then the rows of the "Admin app" table, using `useMyAdminPermissions`.
8. Check that the role editor shows the 7 new codes with no further change, and that the e2e seed admin holds Super admin.
9. Update `docs/admin-roles-and-permissions-policy.md` (permission table, default roles, "Every other admin route" paragraph) and the Playwright manifest.

**Existing test to change, needs the owner's agreement:** `apps/api/test/admin-roles.e2e-spec.ts` (about line 248) asserts that an admin with no role gets 200 on `GET /v1/admin/users`, as an example of a route "still on `@Roles(ADMIN)` alone". This ticket makes that 403 on purpose. Keep the assertion's intent by pointing it at a route that stays `ANY_ADMIN` (`GET /v1/admin/roles`) and assert the new 403 separately.

**Fixtures:** an API e2e admin created without `adminRoleId` now gets 403 on the guarded routes. Give such a fixture the Super admin role in its setup only, without touching its assertions. The specs that currently call these routes by path are `admin-roles`, `admin-delete-admin` and `admin-team-lists`. The Playwright fixture `adminManagerPage` (`tests/e2e/fixtures/test.ts`) can serve as the refused admin.

### Cross-ticket points for the design review

- TTW-321 asks that order data (order and refund drill-downs, CSV export) not reach someone without `orders.view`; TTW-322 asks that payout and reconciliation figures not be wider than `payouts.view` / `reconciliation.view`. This design keeps `analytics.view` / `analytics.export` alone (a route takes one code). Super admin is unaffected; it only matters when someone builds a custom role.
- TTW-322 asks that changing payout settings also require `payouts.approve`. Not adopted: the owner chose one permission for the whole settings screen (Q3).

### Test plan

- `admin-route-permissions.spec.ts`: the list and the decorators agree (fails first once the list is updated).
- API e2e (real Postgres), new `test/admin-permissions-platform.e2e-spec.ts`: for each of the 27 guarded routes, 403 for an admin holding every other code and not 403 for an admin holding only its code (table-driven); the 3 open routes answer 200 to an admin with no role.
- Refused writes leave no effect: site settings row unchanged; no notification route created or deleted; no outbox row after a refused broadcast or replay; no `admin.analytics.export` audit row after a refused export.
- Super admin passes on every route; Admin manager gets 200 on `/admin/users/admins` and 403 on the six other new codes; a role change applies to an open session.
- `admin-roles.e2e-spec.ts` database/code agreement for system roles.
- Admin unit tests: menu filtering for the cases none, one code, all codes; loading and error states.
- Playwright, new `tests/e2e/admin/admin-permissions-platform.comprehensive.spec.ts`: an Admin manager does not see Users, Notifications or Settings, sees no figures or CSV buttons on the overview, gets the no-access state on a direct URL and can still use Admin team; a custom role with only `notifications.broadcast` sees the broadcast form and not the routes. Existing Super admin specs (sidebar, users, site settings, failed emails journey) must stay green unchanged.
- Gates: `pnpm verify`, `pnpm openapi:check`, `pnpm docs:validate`, `pnpm playwright:validate`.

### Follow-ups noticed, not part of this ticket

- Creating, changing or deleting a notification route writes no audit entry.
- `GET /admin/users` has no caller in the admin app (`searchAdminUsers` is unused): candidate for removal.

## Questions for the owner

**Réponses (2026-12-07) :** les huit recommandations ci-dessous sont validées telles quelles.

Chaque question a une recommandation. « Super admin seulement » veut dire : vous pouvez ensuite donner le droit à d'autres en créant un rôle dans Admin team > Roles.

1. **Qui voit les chiffres (ventes, argent, soldes des campagnes) ?**
   Recommandation : un droit « voir les chiffres », donné au Super admin seulement. Sans lui, la page d'accueil et la fiche campagne n'affichent aucun montant de synthèse.
2. **Qui peut télécharger les fichiers CSV ? Ils contiennent les noms et emails des clients ou des organisateurs.**
   Recommandation : un droit à part, différent de « voir les chiffres », Super admin seulement.
3. **Qui peut voir et modifier les réglages du site (TVA, règles de versement aux organisateurs, informations légales des factures) ?**
   Recommandation : un seul droit pour tout l'écran, Super admin seulement. Un droit séparé pour les règles de versement n'est utile que si une personne « finance » doit les changer sans toucher à la TVA.
4. **Les alertes internes (qui est prévenu d'une commande, d'un paiement...) et les emails en échec à renvoyer : un seul droit ?**
   Recommandation : oui, un seul droit, Super admin seulement. Celui qui l'a choisit les adresses qui reçoivent les alertes.
5. **L'envoi d'un email groupé aux clients et organisateurs doit-il être un droit séparé ?**
   Recommandation : oui, Super admin seulement. Une erreur part chez des centaines de personnes et ne se rattrape pas.
6. **Qui voit la liste des clients et organisateurs (noms, emails) ?**
   Recommandation : un droit « voir les utilisateurs », séparé du droit de changer leur rôle, Super admin seulement.
7. **Tout admin doit-il voir la liste de l'équipe admin (emails, dernière connexion, double authentification activée ou non) ?**
   Recommandation : non. Seuls le Super admin et l'Admin manager.
8. **L'Admin manager doit-il pouvoir inviter ou gérer des admins qui ont des droits « métier » (chiffres, commandes, versements...) ?** La règle actuelle l'interdit : personne ne donne un droit qu'il n'a pas. Dès que ces droits existent, l'Admin manager ne pourra plus gérer ces personnes. Cette question concerne aussi les tickets TTW-321 à TTW-325.
   Recommandation : garder la règle ; c'est le Super admin qui attribue les rôles métier.

## Acceptance criteria

- [ ] Each route in scope refuses an admin without the permission (403) and accepts one with it.
- [ ] The admin app does not offer actions the signed-in admin cannot do.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] OpenAPI, migration, policy doc and Playwright manifest updated.

## Out of scope

- Permissions of the other domains (TTW-321 to TTW-325).
- Changing what the routes return (masking, fewer CSV columns), business roles such as Finance or Support, and auditing notification route changes.
- Any two-person approval rule not decided by the owner.

## Design review

_Pending._

## Implementation reviews

_Pending._

## Verification evidence

_Pending._

## Completion summary

_Pending._
