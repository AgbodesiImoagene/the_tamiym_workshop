# TTW-325 — Require permissions on admin campaigns, moderation, media, designs and organiser applications

**Epic:** Admin console
**Status:** Implemented-unverified (2026-12-12: code, unit and API integration tests done on branch `claude/ttw-325-permissions-campaigns-moderation`, not committed; implementation and security review PASS; Playwright journey not run)
**Risk:** High
**Blocked by:** none (TTW-317 is merged into `main`, 2026-12-08; design review done)
**Blocks:** None

## Background

TTW-317 added admin roles and permissions, but only for managing admins. The 28 routes below (nineteen get a decision change; the nine organiser routes stay open, see reason B) (campaigns, moderation, media, designs and organiser applications) are still marked `ANY_ADMIN` in `apps/api/src/admin/admin-route-permissions.ts`: every admin, whatever their role, can call them.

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

| Code                | Description shown in the Roles screen                                                           | Owner       |
| ------------------- | ----------------------------------------------------------------------------------------------- | ----------- |
| `campaigns.review`  | Approve, reject, resume, pause and stop campaigns, and approve or reject organiser applications | this ticket |
| `moderation.manage` | Review designs, uploaded images and moderation appeals                                          | this ticket |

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
- Reversal: `DELETE FROM "admin_role_permissions" WHERE "permission" IN ('campaigns.review','moderation.manage')`.
- Both codes must be in `ADMIN_PERMISSIONS` (so in `SYSTEM_ADMIN_ROLES` through `ADMIN_PERMISSION_CODES`): `admin-roles.e2e-spec.ts` fails if the migration and the code disagree.
- Side effect of TTW-317 rule 2 (no acting on someone more powerful): Admin manager holds neither code, so it can no longer assign or edit an admin whose role holds them.
- Links to know: activating a campaign needs approved designs (`moderation.manage`), so a campaign reviewer often needs both codes. `users.manage` can still make a customer an organiser (`PATCH /admin/users/:id/role`), so `campaigns.review` is not the only path to organiser approval.

### Admin app

Controls are hidden with `useMyAdminPermissions().can(code)`; the API stays the authority.

| Where                                                                             | Without the code                                                                                                                                                      |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/admin/campaigns/[id]` and `app/admin/moderation/campaigns/[id]`              | `campaigns.review`: hide activate, reject (with its reason field) and status buttons.                                                                                 |
| `components/moderation-queue-nav.tsx`                                             | `moderation.manage`: hide the Designs and Media tabs                                                                                                                  |
| `app/admin/moderation/designs`, `.../designs/[id]`, `.../media`, `.../media/[id]` | `moderation.manage`: "You don't have access" state on a direct URL, no request fired                                                                                  |
| `components/campaign-review-panels.tsx`                                           | `moderation.manage`: keep the design preview, drop the link to the design page (`designLinkBase` is optional: decide it at the call site; both campaign detail pages) |

- Sidebar: Campaigns and Moderation entries stay (campaign lists are open to every admin).
- No resume button, appeals screen or organiser applications screen exists in the admin app (searched 2026-12-07): nothing to hide for them, and none is added here.
- The payout-policy selector on **both** campaign detail pages (`app/admin/campaigns/[id]` and `app/admin/moderation/campaigns/[id]`) is gated by TTW-322.
- While permissions load, or if they fail to load, gated entries and controls stay hidden (the rule already used by `admin-shell.tsx`).
- `app/admin/moderation/campaigns/page.tsx` shows design blockers from the open campaign list: no change, and it must not be guarded.
- Both campaign detail pages also call `GET /admin/analytics/campaigns/:campaignId/snapshot` (TTW-326): they must keep working if it answers 403.

## Invariants

- The API is the authority; hiding a control is never the only protection.
- Super admins can do everything they can do today.
- Every route above ends with a permission code or a written reason to stay `ANY_ADMIN`.
- Rules of TTW-317 hold: read per request, no escalation, last role manager kept.
- No change to business behaviour (state machines, money, stock): authorization only. See the moderation and fundraising policy docs.

## Implementation plan

Do the TTW-321 to TTW-326 tickets one at a time: they all edit `admin-permissions.ts`, `admin-route-permissions.ts` and the policy doc, so rebase in the order they land.

1. Tests first (see Test plan); show the refusals failing.
2. `apps/api/src/auth/admin-permissions.ts`: add `campaigns.review`, `moderation.manage`. Super admin picks them up through `ADMIN_PERMISSION_CODES`; update the file's header comment.
3. `@RequirePermission` per method on `admin-campaigns.controller.ts` (not on the class: the two reads stay open; the payout-policy handler is TTW-322's); per class on `admin-designs`, `admin-media`, `admin-moderation-appeals` and `admin-organizer-applications` controllers. Add or complete the 403 Swagger responses.
4. `admin-route-permissions.ts`: set the codes; comment reasons A and B next to the rows that stay `ANY_ADMIN`.
5. Migration, then `pnpm openapi:generate`.
6. Existing API e2e that call these routes with an admin that has no role (checked 2026-12-07: no `adminRoleId` in them): `moderation-appeals.e2e-spec.ts`, `organizer-onboarding.e2e-spec.ts`, `design-moderation-resave.e2e-spec.ts`. Give their admin `adminRoleId: SUPER_ADMIN_ROLE_ID` (fixture change only, no assertion changed). Rule for the rest: grep every spec for `/admin/(campaigns|designs|media|moderation|organiser)`. `seed:e2e`, `create-admin-user.ts` and the dev seed already assign Super admin; check which admin `moderation-workspace.comprehensive.spec.ts` logs in as.
7. Admin app gating (table above). Put the decisions in a small pure helper so they can be unit tested.
8. Docs, in `docs/admin-roles-and-permissions-policy.md`: the permission count in "Default roles" (it says nineteen), the closing paragraph that still lists moderation and campaigns as open, the TTW-323 sentence saying campaign offer prices are open "(TTW-325)" (those are the organiser routes, which stay open and are limited to the admin's own campaigns), and "Not supported yet"; add a "Campaign and moderation rules (TTW-325)" paragraph (codes, reasons A and B, reversal SQL, the links above); a short "who may act" line in the TTW-027 and TTW-030 policy docs; `docs/playwright/prd-test-manifest.json`.

Regression risks: organisers blocked on `/campaigns` routes; admins on custom roles losing access they have today; the dashboard, discounts or manual payouts pages breaking if a campaign read is guarded; older e2e fixtures failing with 403.

## Test plan

- Unit: `admin-route-permissions.spec.ts` (decorators match the list, every code used), `admin-permissions.spec.ts` (Super admin has all, Admin manager unchanged).
- API e2e, new `apps/api/test/admin-permissions-campaigns-moderation.e2e-spec.ts`, real Postgres:
  - every guarded route: 403 for an admin without the code (including one with no role), not 403 with exactly that code; each call uses a valid body and an existing id, so a 400 or 404 cannot hide a missing guard;
  - one code does not open the other's routes;
  - a refused activate, reject, resume, status change, organiser approval or rejection, appeal resolution, or design or media moderation leaves the rows unchanged (snapshot before and after);
  - removing a code from a role applies to the open session on the next request;
  - campaign list and detail stay open to any admin; customers still get 403;
  - an organiser still succeeds on the nine `/campaigns` routes, and so does an admin on their own campaign (so nobody adds a code to them unnoticed);
  - a customer or organiser calling `/admin/*` still gets 403 from `RolesGuard`;
  - the Roles screen lists both codes with their descriptions.
- `admin-roles.e2e-spec.ts`: database and code agree after the migration.
- Admin Jest: the gating helper, both ways, including hiding the design links by `moderation.manage` and the loading and error states.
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

- [x] Each route given a code refuses an admin without it (403) and accepts one with it; the `ANY_ADMIN` routes behave as before, for admins and organisers.
- [x] The admin app does not offer actions the signed-in admin cannot do (helper unit-tested; browser journey written, **not run**: see evidence).
- [ ] Required quality gates pass with evidence recorded below (all run ones pass and the implementation review passed; Playwright and the coverage gates are still to do).
- [x] OpenAPI, migration, policy doc and Playwright manifest updated.

## Out of scope

- Permissions of the other domains (TTW-321 to TTW-326), including the three campaign payout routes (TTW-322).
- Any two-person approval rule not decided by the owner.
- New admin screens (appeals, organiser applications, resume button).
- Removing `ADMIN` from the organiser `/campaigns` routes.

## Follow-ups found during design (not part of this ticket)

- `PATCH /admin/campaigns/:id/status` accepts any status except `ACTIVE` and `REVIEW`, including `DRAFT`, from any current status (`updateStatusForAdmin`), although its description says pause, disable or end only.
- `PATCH /admin/users/:id/role` (`users.manage`) can make a customer an organiser without `campaigns.review` (TTW-030 admin override, with a reason).

## Design review

**2026-12-07, independent read-only reviewer (general-purpose subagent). Verdict: CHANGES REQUIRED, no blocking fault.**

Confirmed with file evidence: the 28 routes match the controllers; the nine `/campaigns` routes cannot take `@RequirePermission` (`PermissionsGuard` is global and ignores account type); an admin only reaches their own campaigns (`assertOwned`); the payout routes are no longer in this ticket; only `apps/admin` calls the guarded routes; seeds assign Super admin.

Findings, all applied to this ticket on 2026-12-12: named e2e fixtures to fix (3 confirmed by grep; `design-moderation-emails` and `campaign-authoring` call none of these routes); full list of policy-doc edits; Admin manager side effect of rule 2; test plan gaps (valid body and id, row snapshots, admin on own campaign, customer on `/admin/*`, Roles screen); frontend gaps (`designLinkBase`, loading rule, moderation campaign list stays open); bypass paths documented; Background count; migration and code agreement; ordering with TTW-326.

A second look at the edited text is not required: no design decision changed.

## Implementation reviews

**2026-12-12, independent read-only reviewer (general-purpose subagent), implementation and security charter. Verdict: PASS, no blocking finding.**

Confirmed with file evidence: the 19 routes match the table and the route list; the nine organiser routes, the two campaign reads and the three payout routes are untouched; no other controller does the same thing without the code (the only other paths are the two already documented); the migration is an idempotent Super-admin-only insert and `migration_lock.toml` is untouched; the three fixtures changed only by `adminRoleId`; the admin gate fires no query before the right is confirmed, hook order is sound, and `git diff -w` shows the campaign pages lost nothing; Playwright selectors match the real strings.

Findings and what was done (2026-12-12):

1. Acceptance proven only by "not 403" on unknown ids: real-data success checks added (above), wording of the evidence corrected.
2. Appeal resolution had no refused-then-unchanged case: added.
3. Roles screen test missing: added (`GET /admin/roles/permissions` lists both codes and their descriptions).
4. Organiser routes only partly tested: all nine now checked for an organiser who owns the campaign (not refused).
5. Nit, description wording differed between ticket and code: ticket aligned to the code.
6. Nit, a vacuous Playwright assertion (`Review →`): removed; recorded under Not verified.
7. Nit, a background refetch error would show "could not check your access": accepted, same rule as the shell.

The security charter found nothing further (no bypass, no organiser regression, no data returned without the code).

## Verification evidence

Run 2026-12-12 in worktree `.claude/worktrees/ttw-325-campaigns-moderation`, from `main` at `0506f62`. Integration tests ran against a throwaway database `tamiym_workshop_test_ttw325` (migrations deployed, `seed:e2e`, `REDIS_DB=13`), not the shared test database.

| Check                                                                                                                                                                                                                       | Result                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| New tests failed before the code                                                                                                                                                                                            | `admin-campaign-moderation-permissions.e2e-spec.ts`: 22 failed, 42 passed; `admin-permissions.spec.ts`: 1 failed                  |
| `pnpm --filter api test`                                                                                                                                                                                                    | 235 suites, 3685 tests passed                                                                                                     |
| `pnpm test:e2e` on `admin-campaign-moderation-permissions` (69 tests, final run), `admin-roles`, `moderation-appeals`, `organizer-onboarding`, `design-moderation-resave`, `design-moderation-emails`, `campaign-authoring` | new file 69 passed in the final run; the six other suites (61 tests) passed in the earlier run, before the review additions below |
| `pnpm test:e2e` on `admin-money-permissions` (shares `/admin/campaigns`)                                                                                                                                                    | 90 tests passed                                                                                                                   |
| `pnpm --filter admin test`                                                                                                                                                                                                  | 18 suites, 191 tests passed (includes `campaign-access.test.ts`)                                                                  |
| `pnpm typecheck`                                                                                                                                                                                                            | 6 tasks successful                                                                                                                |
| `pnpm lint`                                                                                                                                                                                                                 | 0 errors (22 admin and 14 api warnings, existing)                                                                                 |
| `pnpm openapi:generate`, then `pnpm openapi:check`                                                                                                                                                                          | passed (403 responses added)                                                                                                      |
| `pnpm playwright:validate`                                                                                                                                                                                                  | passed                                                                                                                            |
| `admin-route-permissions.spec.ts`                                                                                                                                                                                           | passed: all 28 routes decided, decorators match the list                                                                          |

Fixtures changed (no assertion changed): `moderation-appeals`, `organizer-onboarding` and `design-moderation-resave` e2e now create their admin with the Super admin role.

One test assumption was wrong and was corrected, not weakened: an admin asking for the orders of another person's campaign gets 403 (existing `Access denied to this campaign`), not 404.

How acceptance is proven: a holder is shown **not refused** (not 403, not 401) on every guarded route, aimed at an unknown id; real data is checked on `reject` and `status` of a campaign, organiser application rejection, design and media moderation, and appeal resolution (refused first, unchanged rows, then resolved by the holder). `activate`, `resume` and organiser approval are proven refused with no change, but not run to a successful end (activation needs a fully ready campaign).

**Not verified**

- Playwright `campaign-moderation-permissions.comprehensive.spec.ts` was written but **not run**: port 3001 is held by the developer's own dev server, and a Playwright run needs ports 3000-3003.
- The design links hidden in `campaign-review-panels.tsx` are covered only by the `campaignAccess` helper test; the Playwright journey does not check them (the seeded campaign may have no design).
- `pnpm coverage:ratchet` and `pnpm coverage:diff` were not run (changed API source lines are decorators and constants).
- `pnpm format:check` fails on `apps/app/__tests__/lib/products.test.ts` and `pnpm docs:validate` fails on `docs/tickets/README.md:255` (unknown state "Superseded"); neither file is touched here.
- One run of the new e2e file failed once (an admin holding the other code got 404 instead of 403 on `GET /admin/organiser/applications/:id`); three later runs, and the last full run, passed. Not reproduced, cause not found.
- `prisma migrate dev --create-only` rewrote a comment in `migration_lock.toml`; reverted.

## Completion summary

_Pending: commit, Playwright run, merge to `main`._
