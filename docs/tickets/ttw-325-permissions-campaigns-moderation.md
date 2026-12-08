# TTW-325 — Require permissions on admin campaigns, moderation, media, designs and organiser applications

**Epic:** Admin console
**Status:** Not started (design written 2026-12-07; owner decisions recorded 2026-12-07; design review pending)
**Risk:** High
**Blocked by:** TTW-317 committed and merged into `main`; design review
**Blocks:** None

## Background

TTW-317 added admin roles and permissions, but only for managing admins. The 28 routes below (campaigns, moderation, media, designs and organiser applications) are still marked `ANY_ADMIN` in `apps/api/src/admin/admin-route-permissions.ts`: every admin, whatever their role, can call them.

## Routes in scope

- `GET /admin/campaigns`
- `GET /admin/campaigns/:id`
- `POST /admin/campaigns/:id/activate`
- `POST /admin/campaigns/:id/reject`
- `POST /admin/campaigns/:id/resume`
- `PATCH /admin/campaigns/:id/status`
- `GET /admin/designs`
- `GET /admin/designs/:id`
- `PATCH /admin/designs/:id/moderation`
- `GET /admin/media`
- `GET /admin/media/:id`
- `PATCH /admin/media/:id/moderation`
- `GET /admin/moderation/appeals`
- `GET /admin/moderation/appeals/:id`
- `POST /admin/moderation/appeals/:id/resolve`
- `GET /admin/organiser/applications`
- `GET /admin/organiser/applications/:id`
- `POST /admin/organiser/applications/:id/approve`
- `POST /admin/organiser/applications/:id/reject`
- `POST /campaigns`
- `PATCH /campaigns/:id`
- `POST /campaigns/:id/offers`
- `DELETE /campaigns/:id/offers/:offerId`
- `PATCH /campaigns/:id/offers/:offerId`
- `GET /campaigns/:id/orders`
- `GET /campaigns/:id/preview`
- `GET /campaigns/:id/price-guidance`
- `POST /campaigns/:id/products`

The three campaign payout routes (direct payout, manual adjustment request, payout policy) moved to TTW-322 (its Q6, decided by the owner on 2026-12-07).

## Proposal

Matches the owner decisions below.

### Codes

Two new codes.

| Code                | Description shown in the Roles screen                                        | Owner       |
| ------------------- | ---------------------------------------------------------------------------- | ----------- |
| `campaigns.review`  | Approve, reject, pause and stop campaigns, and review organiser applications | this ticket |
| `moderation.manage` | Review designs, uploaded images and moderation appeals                       | this ticket |

### Code of every route

| Route                                            | Decision               |
| ------------------------------------------------ | ---------------------- |
| `GET /admin/campaigns`                           | `ANY_ADMIN` (reason A) |
| `GET /admin/campaigns/:id`                       | `ANY_ADMIN` (reason A) |
| `POST /admin/campaigns/:id/activate`             | `campaigns.review`     |
| `POST /admin/campaigns/:id/reject`               | `campaigns.review`     |
| `POST /admin/campaigns/:id/resume`               | `campaigns.review`     |
| `PATCH /admin/campaigns/:id/status`              | `campaigns.review`     |
| `GET /admin/organiser/applications`              | `campaigns.review`     |
| `GET /admin/organiser/applications/:id`          | `campaigns.review`     |
| `POST /admin/organiser/applications/:id/approve` | `campaigns.review`     |
| `POST /admin/organiser/applications/:id/reject`  | `campaigns.review`     |
| `GET /admin/designs`                             | `moderation.manage`    |
| `GET /admin/designs/:id`                         | `moderation.manage`    |
| `PATCH /admin/designs/:id/moderation`            | `moderation.manage`    |
| `GET /admin/media`                               | `moderation.manage`    |
| `GET /admin/media/:id`                           | `moderation.manage`    |
| `PATCH /admin/media/:id/moderation`              | `moderation.manage`    |
| `GET /admin/moderation/appeals`                  | `moderation.manage`    |
| `GET /admin/moderation/appeals/:id`              | `moderation.manage`    |
| `POST /admin/moderation/appeals/:id/resolve`     | `moderation.manage`    |
| `POST /campaigns`                                | `ANY_ADMIN` (reason B) |
| `PATCH /campaigns/:id`                           | `ANY_ADMIN` (reason B) |
| `POST /campaigns/:id/offers`                     | `ANY_ADMIN` (reason B) |
| `PATCH /campaigns/:id/offers/:offerId`           | `ANY_ADMIN` (reason B) |
| `DELETE /campaigns/:id/offers/:offerId`          | `ANY_ADMIN` (reason B) |
| `GET /campaigns/:id/orders`                      | `ANY_ADMIN` (reason B) |
| `GET /campaigns/:id/preview`                     | `ANY_ADMIN` (reason B) |
| `GET /campaigns/:id/price-guidance`              | `ANY_ADMIN` (reason B) |
| `POST /campaigns/:id/products`                   | `ANY_ADMIN` (reason B) |

**Reason A (campaign list and detail).** Read-only, and used outside campaign review: dashboard (`app/admin/page.tsx`), campaign picker of the discounts page (TTW-323), campaign picker of the manual payouts page (TTW-322). The detail includes the organiser's name and email.

**Reason B (organiser routes).** These are the organiser's own routes (`@Roles(ORGANIZER, ADMIN)`). The service accepts only the owner of the campaign (`assertOwned`; `findOrdersByCampaignForOrganizer`), so an admin gains no access to other people's campaigns. `@RequirePermission` must **not** be put on them: `PermissionsGuard` ignores the account type, so every organiser would get 403.

### Money

No route in scope moves money or stock. Indirect effect only: `activate` and `resume` let a campaign take payments; `status` and an organiser approval change who can sell or collect. The routes that move money are in TTW-322.

### Roles and migration

- Super admin receives every new code. Admin manager receives none (TTW-317: it touches no money or business content).
- Custom roles, and admins with no role, receive nothing automatically: they lose these actions until someone adds the codes in the Roles screen.
- No schema change. A new CLI-created migration (`prisma migrate dev --create-only`) inserts the `admin_role_permissions` rows for `admin_role_super_admin` (`ON CONFLICT DO NOTHING`).
- Reversal: delete the rows of these codes.

### Admin app

Controls are hidden with `useMyAdminPermissions().can(code)`; the API stays the authority.

| Where                                                                             | Without the code                                                                      |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `app/admin/campaigns/[id]` and `app/admin/moderation/campaigns/[id]`              | `campaigns.review`: hide activate, reject (with its reason field) and status buttons. |
| `components/moderation-queue-nav.tsx`                                             | `moderation.manage`: hide the Designs and Media tabs                                  |
| `app/admin/moderation/designs`, `.../designs/[id]`, `.../media`, `.../media/[id]` | `moderation.manage`: "You don't have access" state on a direct URL, no request fired  |
| `components/campaign-review-panels.tsx`                                           | `moderation.manage`: keep the design preview, drop the link to the design page        |

- Sidebar: Campaigns and Moderation entries stay (campaign lists are open to every admin).
- No resume button, appeals screen or organiser applications screen exists in the admin app (searched 2026-12-07): nothing to hide for them, and none is added here.
- The payout-policy selector on **both** campaign detail pages (`app/admin/campaigns/[id]` and `app/admin/moderation/campaigns/[id]`) is gated by TTW-322.
- Both campaign detail pages also call `GET /admin/analytics/campaigns/:campaignId/snapshot` (TTW-326): they must keep working if it answers 403.

## Invariants

- The API is the authority; hiding a control is never the only protection.
- Super admins can do everything they can do today.
- Every route above ends with a permission code or a written reason to stay `ANY_ADMIN`.
- Rules of TTW-317 hold: read per request, no escalation, last role manager kept.
- No change to business behaviour (state machines, money, stock): authorization only. See the moderation and fundraising policy docs.

## Implementation plan

Do the TTW-321 to TTW-326 tickets one at a time: they all edit `admin-permissions.ts`, `admin-route-permissions.ts` and the policy doc.

1. Tests first (see Test plan); show the refusals failing.
2. `apps/api/src/auth/admin-permissions.ts`: add `campaigns.review`, `moderation.manage`. Super admin picks them up through `ADMIN_PERMISSION_CODES`; update the file's header comment.
3. `@RequirePermission` per method on `admin-campaigns.controller.ts` (not on the class: the two reads stay open; the payout-policy handler is TTW-322's); per class on `admin-designs`, `admin-media`, `admin-moderation-appeals` and `admin-organizer-applications` controllers. Add or complete the 403 Swagger responses.
4. `admin-route-permissions.ts`: set the codes; comment reasons A and B next to the rows that stay `ANY_ADMIN`.
5. Migration, then `pnpm openapi:generate`.
6. Existing API e2e that call these routes with an admin that has no role: give the fixture the Super admin role (fixture change only, no assertion changed). Check `seed:e2e` already does.
7. Admin app gating (table above). Put the decisions in a small pure helper so they can be unit tested.
8. Docs: permissions table and "Not supported yet" in `docs/admin-roles-and-permissions-policy.md`; a short "who may act" line in the TTW-027 and TTW-030 policy docs; `docs/playwright/prd-test-manifest.json`.

Regression risks: organisers blocked on `/campaigns` routes; admins on custom roles losing access they have today; the dashboard, discounts or manual payouts pages breaking if a campaign read is guarded; older e2e fixtures failing with 403.

## Test plan

- Unit: `admin-route-permissions.spec.ts` (decorators match the list, every code used), `admin-permissions.spec.ts` (Super admin has all, Admin manager unchanged).
- API e2e, new `apps/api/test/admin-permissions-campaigns-moderation.e2e-spec.ts`, real Postgres:
  - every guarded route: 403 for an admin without the code (including one with no role), not 403 with exactly that code;
  - one code does not open the other's routes;
  - a refused activate, status change, organiser approval or moderation leaves the data unchanged;
  - removing a code from a role applies to the open session on the next request;
  - campaign list and detail stay open to any admin; customers still get 403;
  - an organiser still succeeds on the nine `/campaigns` routes.
- `admin-roles.e2e-spec.ts`: database and code agree after the migration.
- Admin Jest: the gating helper, both ways.
- Playwright: a restricted admin sees no campaign decision or moderation controls and gets the no-access state on `/admin/moderation/designs`; a Super admin journey (`moderation-workspace.comprehensive.spec.ts`) still passes.
- Gates: `pnpm verify`, `pnpm --filter api test:e2e`, `pnpm openapi:check`, `pnpm docs:validate`, `pnpm playwright:validate`.
- Reviews: design, implementation, security.

## Questions for the owner

1. **Une même personne valide-t-elle les campagnes et les demandes pour devenir organisateur ?** Recommandation : oui, un seul droit « campagnes » pour les deux. Les deux décident qui peut collecter de l'argent.
2. **Faut-il séparer la validation des campagnes de la modération des créations et des images ?** Recommandation : oui, deux droits. Mettre une campagne en ligne ouvre les paiements, ce qui est plus sensible que modérer une image. À savoir : une campagne ne peut être mise en ligne que si ses créations sont approuvées, donc un rôle qui valide les campagnes aura souvent besoin des deux.
3. **Tous les admins peuvent-ils continuer à voir la liste et le détail des campagnes (avec le nom et l'e-mail de l'organisateur) ?** Recommandation : oui. Le tableau de bord, les remises et les paiements manuels utilisent cette liste. Seules les actions sont protégées.
4. **Après la mise à jour, les admins qui ne sont pas Super admin perdent ces actions tant qu'on ne les ajoute pas à leur rôle. D'accord ?** Recommandation : oui, et « Admin manager » ne reçoit aucun de ces droits.

### Owner decisions

Answered in the working session on 2026-12-07 ("Oui, les quatre"): every recommendation above is accepted.

| Question | Decision                                                                                                          |
| -------- | ----------------------------------------------------------------------------------------------------------------- |
| Q1       | One code, `campaigns.review`, for campaign decisions and organiser applications                                   |
| Q2       | Moderation of designs, images and appeals is a separate code, `moderation.manage`                                 |
| Q3       | Every admin keeps the campaign list and detail, organiser name and email included                                 |
| Q4       | Admins other than Super admin lose these actions until their role is given the codes; Admin manager receives none |

## Acceptance criteria

- [ ] Each route given a code refuses an admin without it (403) and accepts one with it; the `ANY_ADMIN` routes behave as before, for admins and organisers.
- [ ] The admin app does not offer actions the signed-in admin cannot do.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] OpenAPI, migration, policy doc and Playwright manifest updated.

## Out of scope

- Permissions of the other domains (TTW-321 to TTW-326), including the three campaign payout routes (TTW-322).
- Any two-person approval rule not decided by the owner.
- New admin screens (appeals, organiser applications, resume button).
- Removing `ADMIN` from the organiser `/campaigns` routes.

## Follow-ups found during design (not part of this ticket)

- `PATCH /admin/campaigns/:id/status` accepts any status except `ACTIVE` and `REVIEW`, including `DRAFT`, from any current status (`updateStatusForAdmin`), although its description says pause, disable or end only.
- `PATCH /admin/users/:id/role` (`users.manage`) can make a customer an organiser without `campaigns.review` (TTW-030 admin override, with a reason).

## Design review

_Pending._

## Implementation reviews

_Pending._

## Verification evidence

_Pending._

## Completion summary

_Pending._
