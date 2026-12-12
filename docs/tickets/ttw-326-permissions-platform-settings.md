# TTW-326 — Require permissions on admin settings, notifications, analytics and user lists

**Epic:** Admin console
**Status:** Implemented-unverified (code, unit, API integration and the new Playwright spec pass in the worktree `ttw-326-settings`, branch `claude/ttw-326-permissions-platform-settings`, not committed; older admin Playwright failures explained except one, see Verification evidence; no independent review yet)
**Risk:** High (site settings, personal data, exports). `PATCH /admin/site-settings` drives VAT and payout automation: review it with the Critical care of `AGENTS.md` (explicit allow/refuse tests against real Postgres).
**Blocked by:** none (TTW-317 is merged into `main`, 2026-12-08)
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

| Route                                                   | Decision                                                                                                                                                                                                                               |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /admin/analytics/overview`                         | `analytics.view`                                                                                                                                                                                                                       |
| `GET /admin/analytics/payouts`                          | `analytics.view`                                                                                                                                                                                                                       |
| `GET /admin/analytics/money-metrics`                    | `analytics.view`                                                                                                                                                                                                                       |
| `GET /admin/analytics/campaigns/:campaignId/snapshot`   | `analytics.view`                                                                                                                                                                                                                       |
| `GET /admin/analytics/drilldowns/orders`                | `analytics.view`                                                                                                                                                                                                                       |
| `GET /admin/analytics/drilldowns/settlements`           | `analytics.view`                                                                                                                                                                                                                       |
| `GET /admin/analytics/drilldowns/refunds`               | `analytics.view`                                                                                                                                                                                                                       |
| `GET /admin/analytics/drilldowns/payouts`               | `analytics.view`                                                                                                                                                                                                                       |
| `GET /admin/analytics/drilldowns/reconciliation`        | `analytics.view`                                                                                                                                                                                                                       |
| `GET /admin/analytics/export`                           | `analytics.export`                                                                                                                                                                                                                     |
| `GET /admin/notification-routes`                        | `notifications.manage`                                                                                                                                                                                                                 |
| `GET /admin/notification-routes/events`                 | `notifications.manage`                                                                                                                                                                                                                 |
| `GET /admin/notification-routes/:id`                    | `notifications.manage`                                                                                                                                                                                                                 |
| `POST /admin/notification-routes`                       | `notifications.manage`                                                                                                                                                                                                                 |
| `PATCH /admin/notification-routes/:id`                  | `notifications.manage`                                                                                                                                                                                                                 |
| `DELETE /admin/notification-routes/:id`                 | `notifications.manage`                                                                                                                                                                                                                 |
| `GET /admin/notification-dead-letters`                  | `notifications.manage`                                                                                                                                                                                                                 |
| `GET /admin/notification-dead-letters/:id`              | `notifications.manage`                                                                                                                                                                                                                 |
| `POST /admin/notification-dead-letters/:id/acknowledge` | `notifications.manage`                                                                                                                                                                                                                 |
| `POST /admin/notification-dead-letters/:id/replay`      | `notifications.manage`                                                                                                                                                                                                                 |
| `POST /admin/notification-dead-letters/replay/bulk`     | `notifications.manage`                                                                                                                                                                                                                 |
| `POST /admin/notifications/email/broadcast`             | `notifications.broadcast` (dry run included)                                                                                                                                                                                           |
| `GET /admin/site-settings`                              | `settings.manage`                                                                                                                                                                                                                      |
| `PATCH /admin/site-settings`                            | `settings.manage`, and also `payouts.approve` (TTW-322 Q7, owner 2026-12-11) when the request changes `payoutMode`, `payoutCadenceDays`, `payoutSettlementHoldDays` or `minimumPayoutAmount`: see "Payout fields of the site settings" |
| `GET /admin/users`                                      | `users.view`                                                                                                                                                                                                                           |
| `GET /admin/users/page`                                 | `users.view`                                                                                                                                                                                                                           |
| `GET /admin/users/admins`                               | `admins.view`                                                                                                                                                                                                                          |
| `GET /admin/me/permissions`                             | `ANY_ADMIN`: returns only the caller's own permissions; the UI needs it to decide what to show, including for an admin with no role.                                                                                                   |
| `GET /admin/roles`                                      | `ANY_ADMIN`: role names, permission codes and counts, no personal data; needed by every screen that shows or judges a role (`useAdminRoles`).                                                                                          |
| `GET /admin/roles/permissions`                          | `ANY_ADMIN`: static catalogue of codes and descriptions.                                                                                                                                                                               |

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

**Existing test to change (owner agreed 2026-12-11, done at implementation):** `apps/api/test/admin-roles.e2e-spec.ts` (about line 248) asserts that an admin with no role gets 200 on `GET /v1/admin/users`, as an example of a route "still on `@Roles(ADMIN)` alone". This ticket makes that 403 on purpose. Keep the assertion's intent by pointing it at a route that stays `ANY_ADMIN` (`GET /v1/admin/roles`) and assert the new 403 separately.

**Fixtures:** an API e2e admin created without `adminRoleId` now gets 403 on the guarded routes. Give such a fixture the Super admin role in its setup only, without touching its assertions. The specs that currently call these routes by path are `admin-roles`, `admin-delete-admin` and `admin-team-lists`. The Playwright fixture `adminManagerPage` (`tests/e2e/fixtures/test.ts`) can serve as the refused admin.

### Cross-ticket points for the design review

- TTW-321 asks that order data (order and refund drill-downs, CSV export) not reach someone without `orders.view`; TTW-322 asks that payout and reconciliation figures not be wider than `payouts.view` / `reconciliation.view`. This design keeps `analytics.view` / `analytics.export` alone (a route takes one code). Super admin is unaffected; it only matters when someone builds a custom role.
- TTW-322 Q7 (owner, 2026-12-11) overrides the single-permission answer of Q3 for the payout fields only: see "Payout fields of the site settings". Payout and reconciliation analytics stay under `analytics.view`.

### Payout fields of the site settings (TTW-322 Q7)

Those four fields drive the payout scheduler: with `settings.manage` alone, an admin could switch to `AUTO_EXECUTE` (when `PAYOUT_AUTO_EXECUTE_ENABLED`) and money would move with nobody authorised. `autoRetryFailedPayouts` is read by nothing today and stays under `settings.manage`.

- **Rule:** in `AdminSiteSettingsController.update`, an admin without `payouts.approve` may not set any of the four fields to a value different from the stored one (403, same message as `PermissionsGuard`, code logged only, checked before any write). The settings form sends every field on save, so resending an unchanged value must still pass, otherwise nobody without `payouts.approve` could change the VAT rate.
- **No race:** for such an admin the four fields are removed from the data written, so the update never touches them; there is no window between the check and the write.
- **First creation** (no row yet): the same comparison runs against the defaults (`MANUAL`, 7, 7, none).
- **Implementation:** read the caller's permissions through `AdminPermissionsService.forUser` (read per request, as the guard does). `payouts.approve` is defined by TTW-322, so this change lands after TTW-322 in the sequence.
- **Admin app:** the four payout fields are read-only, with a short explanation, for an admin without `payouts.approve`; the rest of the form stays editable with `settings.manage`.
- **Tests:** `settings.manage` without `payouts.approve` gets 403 on a changed `payoutMode`, `payoutCadenceDays`, `payoutSettlementHoldDays` and `minimumPayoutAmount` (row unchanged), gets 200 when the same body only changes `vatRate` and repeats the stored payout values, and 403 for `AUTO_EXECUTE`; `settings.manage` plus `payouts.approve` and Super admin pass; `payouts.approve` without `settings.manage` gets 403. Playwright: that admin sees the payout fields read-only.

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

**[Complément (Q3) le 2026-12-11 par la décision TTW-322 Q7 : les champs de versement exigent aussi le droit « approuver les versements ».]**

Chaque question a une recommandation. « Super admin seulement » veut dire : vous pouvez ensuite donner le droit à d'autres en créant un rôle dans Admin team > Roles.

1. **Qui voit les chiffres (ventes, argent, soldes des campagnes) ?**
   Recommandation : un droit « voir les chiffres », donné au Super admin seulement. Sans lui, la page d'accueil et la fiche campagne n'affichent aucun montant de synthèse.
2. **Qui peut télécharger les fichiers CSV ? Ils contiennent les noms et emails des clients ou des organisateurs.**
   Recommandation : un droit à part, différent de « voir les chiffres », Super admin seulement. 3. **Qui peut voir et modifier les réglages du site (TVA, règles de versement aux organisateurs, informations légales des factures) ?**
   Recommandation : un seul droit pour tout l'écran, Super admin seulement. Un droit séparé pour les règles de versement n'est utile que si une personne « finance » doit les changer sans toucher à la TVA.
3. **Les alertes internes (qui est prévenu d'une commande, d'un paiement...) et les emails en échec à renvoyer : un seul droit ?**
   Recommandation : oui, un seul droit, Super admin seulement. Celui qui l'a choisit les adresses qui reçoivent les alertes.
4. **L'envoi d'un email groupé aux clients et organisateurs doit-il être un droit séparé ?**
   Recommandation : oui, Super admin seulement. Une erreur part chez des centaines de personnes et ne se rattrape pas.
5. **Qui voit la liste des clients et organisateurs (noms, emails) ?**
   Recommandation : un droit « voir les utilisateurs », séparé du droit de changer leur rôle, Super admin seulement.
6. **Tout admin doit-il voir la liste de l'équipe admin (emails, dernière connexion, double authentification activée ou non) ?**
   Recommandation : non. Seuls le Super admin et l'Admin manager.
7. **L'Admin manager doit-il pouvoir inviter ou gérer des admins qui ont des droits « métier » (chiffres, commandes, versements...) ?** La règle actuelle l'interdit : personne ne donne un droit qu'il n'a pas. Dès que ces droits existent, l'Admin manager ne pourra plus gérer ces personnes. Cette question concerne aussi les tickets TTW-321 à TTW-325.
   Recommandation : garder la règle ; c'est le Super admin qui attribue les rôles métier.

## Acceptance criteria

- [x] Each route in scope refuses an admin without the permission (403) and accepts one with it (`admin-platform-permissions.e2e-spec.ts`).
- [x] The admin app does not offer actions the signed-in admin cannot do (unit-tested and checked by the new Playwright spec).
- [ ] Required quality gates pass with evidence recorded below (all green except two failures that already exist outside this change, see Verification evidence).
- [x] OpenAPI, migration, policy doc and Playwright manifest updated.

## Out of scope

- Permissions of the other domains (TTW-321 to TTW-325).
- Changing what the routes return (masking, fewer CSV columns), business roles such as Finance or Support, and auditing notification route changes.
- Any two-person approval rule not decided by the owner.

## Design review

Done by the author against the code of the 30 routes and the sibling tickets (TTW-321 to TTW-325). The owner answered the eight questions on 2026-12-07 (all as recommended) and TTW-322 Q7 on 2026-12-11. No independent review yet.

## Implementation reviews

_Pending._

## Verification evidence

Run in the worktree, Node 24, 2026-12-12:

- `pnpm typecheck`: 6/6 tasks successful. `pnpm lint`: 0 errors (warnings that were already there).
- `pnpm --filter api test -- src/admin src/auth src/analytics`: 65 suites, 668 tests passed (includes `admin-permissions.spec.ts`, `admin-route-permissions.spec.ts`, and the new payout-field cases of `admin-site-settings.controller.spec.ts`, shown failing before the change).
- `pnpm --filter api test:e2e` on `admin-platform-permissions`, `admin-roles`, `admin-team-lists`, `admin-delete-admin`: 4 suites, 136 tests passed. The new spec was shown failing first (27 routes answered 200 to refused admins).
- `pnpm --filter admin test`: 19 suites, 197 tests passed (includes `platform-access.test.ts`).
- `pnpm --filter api test:coverage`: 235 suites, 3694 tests passed. `pnpm coverage:ratchet` passed (lines 87.29%, floor 56%). `pnpm coverage:diff` passed (82.60%, floor 80%).
- `pnpm openapi:check`, `pnpm migrations:check`, `pnpm playwright:validate`: passed.
- Not green, outside this change: `pnpm format:check` fails on `apps/app/__tests__/lib/products.test.ts` (a file this ticket does not touch); `pnpm docs:validate` fails on `docs/tickets/README.md:255: Unknown ticket state "Superseded"`.
- Playwright (built apps, `--project=chromium-admin`, 2026-12-12): the new `platform-permissions.comprehensive.spec.ts` passes (4 tests), with `admin-roles.comprehensive.spec.ts` (28 tests together). A first run showed one regression of mine, fixed: the wording of the `analytics.export` description contained "names" and made `getByLabel('Name')` ambiguous in the roles spec.
- Compared with a build of `main` (`32085b1`): `admin-team-redesign` (invite dialog), `catalog-settings` (categories form, 3 viewports) and `sidebar-layout` (design thumbnails blocked, `ERR_BLOCKED_BY_ORB`) fail the same way without this change.
- The three others that failed on this branch were read, not re-run on `main` (its login was rate-limited, 429): `moderation-workspace` fails on the same blocked design thumbnails (`ERR_BLOCKED_BY_ORB`) as `sidebar-layout`, which fails identically on `main`; `shipping-rate-brackets` fails when the customer places its order (`400 ADDRESS_LGA_REQUIRED`, test data, no admin route involved); `catalog-products-list` does not find the empty-filter message (a product list the ticket does not touch, in a shared database that other runs fill). None calls a route or screen changed here, but the `catalog-products-list` cause is not proven.
- **Not verified:** the results of `admin-mfa.smoke`, `sidebar-navigation`, `admin-users`, `admin-settings-writes` and the failed-emails journey were not recorded. Admin screens were not looked at by eye. `pnpm audit:prod` not run.

## Completion summary

Done as designed: 7 codes (`analytics.view`, `analytics.export`, `notifications.manage`, `notifications.broadcast`, `settings.manage`, `users.view`, `admins.view`), 27 routes guarded, 3 left open with their reason, migration `20261212174832_ttw326_platform_permissions` (applied to the shared test database), Super admin gets all seven, Admin manager gets `admins.view`. Payout fields of `PATCH /admin/site-settings` also need `payouts.approve` (TTW-322 Q7): refused when changed, accepted when resent unchanged, never written for an admin without it.

Differences from the plan:

- The shared menu mechanism already existed (TTW-321); it now accepts a list of codes (any one shows the entry). The no-access state is a new generic `PageAccessGate`.
- The existing assertion in `admin-roles.e2e-spec.ts` (an admin with no role gets 200 on `GET /v1/admin/users`) now points at `GET /v1/admin/roles`; the refusal of the user list is asserted in the new spec. The owner agreed on 2026-12-12.
- The unit test "never lets Admin manager edit roles or users" lists `admins.view` too (owner answer Q7).
- `admin-site-settings.controller.spec.ts` got the new dependency provided, as a holder of `payouts.approve`, so its VAT and AUTO_EXECUTE cases are unchanged.
- The overview, the campaign pages and the notifications page switch their queries off (`enabled`) and hide what the admin cannot see instead of showing zeros.

Left for later: audit entries for notification route changes; `GET /admin/users` has no caller in the admin app.
