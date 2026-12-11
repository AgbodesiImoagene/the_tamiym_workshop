# TTW-322 — Require permissions on admin payouts and reconciliation

**Epic:** Admin console
**Status:** Implemented-unverified (code, unit, API integration and Playwright runs pass; independent implementation review PASS; not pushed, CI not run)
**Risk:** Critical (money moves)
**Blocked by:** None (TTW-317 and TTW-321 are merged into `main`)
**Blocks:** None

## Background

TTW-317 added admin roles and permissions, but only for managing admins. The 28 routes below (payout profiles, payout runs, payouts, campaign payout actions, bank list and reconciliation) are still marked `ANY_ADMIN` in `apps/api/src/admin/admin-route-permissions.ts`: every admin, whatever their role, can call them.

## Routes in scope

- `PATCH /admin/payout-profiles/:id/status`
- `POST /admin/campaigns/:campaignId/payouts` (moved from TTW-325, Q6). **To be deleted by TTW-327 slice S0** (owner decision 2026-12-11): guard it with `payouts.approve` only while it exists; if S0 lands first, drop it from the map, the e2e matrix and the Playwright checks. Do not implement TTW-322 and TTW-327 S0 at the same time (shared files `admin-route-permissions.ts`, `admin-payouts.controller.ts`).
- `POST /admin/campaigns/:campaignId/payouts/manual-adjustment` (moved from TTW-325, Q6)
- `PATCH /admin/campaigns/:id/payout-policy` (moved from TTW-325, Q6)
- `GET /admin/payout-runs`
- `POST /admin/payout-runs`
- `POST /admin/payout-runs/:id/approve`
- `POST /admin/payout-runs/:id/execute`
- `POST /admin/payout-runs/payouts/:payoutId/retry`
- `GET /admin/payout-runs/preview`
- `POST /admin/payouts/:id/approve-manual`
- `GET /admin/reconciliation/findings`
- `GET /admin/reconciliation/findings/:id`
- `POST /admin/reconciliation/findings/:id/acknowledge`
- `POST /admin/reconciliation/findings/:id/repair-request`
- `GET /admin/reconciliation/findings/export`
- `POST /admin/reconciliation/repairs/:id/approve`
- `GET /admin/reconciliation/runs`
- `GET /admin/reconciliation/runs/:id`
- `POST /admin/reconciliation/runs/internal`
- `POST /admin/reconciliation/runs/provider`
- `GET /banks`
- `GET /banks/resolve`
- `GET /payout-profiles`
- `POST /payout-profiles`
- `DELETE /payout-profiles/:id`
- `GET /payout-profiles/:id`
- `PATCH /payout-profiles/:id`

## Proposal

### Permission codes (six new)

| Code                     | Allows                                                                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `payouts.view`           | See payout runs and the preview of eligible balances                                                                                                             |
| `payouts.prepare`        | Prepare a payment without sending it: create a run, request a manual adjustment                                                                                  |
| `payouts.approve`        | Release or authorise money: approve, execute, retry, verify bank accounts, check a payment with Paystack (TTW-327 S0), direct payout until TTW-327 S0 removes it |
| `reconciliation.view`    | See and export reconciliation runs and findings                                                                                                                  |
| `reconciliation.manage`  | Start a check, acknowledge a finding, request a repair                                                                                                           |
| `reconciliation.approve` | Approve (and so apply) a repair requested by someone else                                                                                                        |

`prepare` and `approve` are separate so that a role can prepare payments without being able to send them. A code does not imply another one: a useful money role also holds the matching `.view` code (the admin app screens need it).

### Code of every route in scope (28)

| Route                                                         | Decision                 |
| ------------------------------------------------------------- | ------------------------ |
| `GET /admin/payout-runs`                                      | `payouts.view`           |
| `GET /admin/payout-runs/preview`                              | `payouts.view`           |
| `POST /admin/payout-runs`                                     | `payouts.prepare`        |
| `POST /admin/payout-runs/:id/approve`                         | `payouts.approve`        |
| `POST /admin/payout-runs/:id/execute`                         | `payouts.approve`        |
| `POST /admin/payout-runs/payouts/:payoutId/retry`             | `payouts.approve`        |
| `POST /admin/payouts/:id/approve-manual`                      | `payouts.approve`        |
| `PATCH /admin/payout-profiles/:id/status`                     | `payouts.approve` (Q4)   |
| `POST /admin/campaigns/:campaignId/payouts`                   | `payouts.approve`        |
| `POST /admin/campaigns/:campaignId/payouts/manual-adjustment` | `payouts.prepare`        |
| `PATCH /admin/campaigns/:id/payout-policy`                    | `payouts.approve`        |
| `GET /admin/reconciliation/runs`                              | `reconciliation.view`    |
| `GET /admin/reconciliation/runs/:id`                          | `reconciliation.view`    |
| `GET /admin/reconciliation/findings`                          | `reconciliation.view`    |
| `GET /admin/reconciliation/findings/:id`                      | `reconciliation.view`    |
| `GET /admin/reconciliation/findings/export`                   | `reconciliation.view`    |
| `POST /admin/reconciliation/runs/internal`                    | `reconciliation.manage`  |
| `POST /admin/reconciliation/runs/provider`                    | `reconciliation.manage`  |
| `POST /admin/reconciliation/findings/:id/acknowledge`         | `reconciliation.manage`  |
| `POST /admin/reconciliation/findings/:id/repair-request`      | `reconciliation.manage`  |
| `POST /admin/reconciliation/repairs/:id/approve`              | `reconciliation.approve` |
| `GET /banks`                                                  | stays `ANY_ADMIN`        |
| `GET /banks/resolve`                                          | stays `ANY_ADMIN`        |
| `GET /payout-profiles`                                        | stays `ANY_ADMIN`        |
| `POST /payout-profiles`                                       | stays `ANY_ADMIN`        |
| `GET /payout-profiles/:id`                                    | stays `ANY_ADMIN`        |
| `PATCH /payout-profiles/:id`                                  | stays `ANY_ADMIN`        |
| `DELETE /payout-profiles/:id`                                 | stays `ANY_ADMIN`        |

**Why the last seven stay `ANY_ADMIN`.** They are organiser self-service routes (`@Roles(ORGANIZER, ADMIN)`), not admin tools. `PermissionsGuard` refuses anyone who does not hold the code, so `@RequirePermission` on them would give every organiser a 403. The profile routes only ever read or change the caller's own profiles (`findAllForUser`, `findOne` ownership check). The two bank routes are a public bank list and a name lookup that is already rate limited. The admin app calls none of them, and an ADMIN account cannot be paid (`PAYOUT_ORGANISER_ROLE_INVALID` on runs and direct payouts; manual adjustments do not run that check, see Follow-ups). Write this reason as a comment in `admin-route-permissions.ts`.

### Routes moved from TTW-325 (Q6, decided)

The direct payout (sends money in one call), the manual adjustment request (creates a request only) and the campaign payout policy (can switch a campaign to automatic approval or payment) are implemented here, not in TTW-325, so that the request and approval sides of one flow ship together. TTW-325 used the placeholder `payouts.execute`; the code is `payouts.approve`.

### Neighbouring routes (TTW-326)

For TTW-326: `PATCH /admin/site-settings` can change `payoutMode`, cadence and minimum amount. Recommended: changing any payout field also requires `payouts.approve`, whatever code guards the route. **Decided (Q7, 2026-12-11): changing any payout field also requires `payouts.approve`; TTW-326 must add this check.** TTW-326 had declined to require `payouts.approve` on those fields. Those fields drive the scheduler (`payout-run-scheduler.service.ts`): an admin with `settings.manage` but without `payouts.approve` could switch to `AUTO_EXECUTE` (when `PAYOUT_AUTO_EXECUTE_ENABLED`), and money would then move with nobody authorised. Until TTW-326 implements it this is a known gap. Required test: a role with `settings.manage` and no `payouts.approve` gets 403 when changing `payoutMode`.

The payout and reconciliation analytics routes are guarded by TTW-326 with `analytics.view` (its decision, not duplicated here). The `/admin` dashboard payout cards take their figures from those analytics routes, so they depend on `analytics.view`, not on `payouts.view`; the sidebar entry and the `/admin/payouts/*` pages depend on `payouts.view`.

### TTW-327 interaction

TTW-327 slice S0 deletes the direct payout and adds a "check with Paystack" action on a stuck payment, reserved to `payouts.approve`. Whichever of the two tickets lands second adds or removes that route in `admin-route-permissions.ts`, in `admin-route-permissions.spec.ts` and in the e2e matrix. The matrix counts 21 guarded routes before S0 and 20 plus the new check route after it. Recommended order: TTW-322 first, the direct payout staying guarded by `payouts.approve` alone, a known and documented risk until S0.

### System roles

- **Super admin:** all six codes.
- **Admin manager:** none (TTW-317: it touches no money).
- **No new system role** (Q3). The owner builds a finance role in Admin team > Roles.
- Effect: Admin manager, existing custom roles and admins without a role **lose** the access they have today. That is the purpose of the ticket; the project is not in production.
- TTW-317 anti-escalation applies unchanged: only an admin holding these codes can give them, or manage someone whose role has them.

### Two-person safeguards

| Flow                  | Safeguard today                                                                | After this ticket                                                              |
| --------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Manual adjustment     | Requester cannot approve (403, `payouts.service.ts` `approveManualAdjustment`) | Request `payouts.prepare`, approve `.approve`                                  |
| Reconciliation repair | Requester cannot approve (403, `reconciliation-repair.service.ts`)             | Request `.manage`, approve `.approve`                                          |
| Payout run            | **None**: one admin can create, approve and execute                            | **New (Q1):** the creator cannot approve                                       |
| Direct payout         | **None**, and no check against the campaign balance                            | `payouts.approve` only until removed by TTW-327 S0 (owner decision 2026-12-11) |

The identity check stays in the service and applies even to an admin who holds both codes. For runs, whatever the amount: the approver (or the creator, once someone else has approved) may execute and retry.

### Scheduled (automatic) runs

| Job                                                                         | Acts as                                               | Effect of permissions                |
| --------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------ |
| Payout run scheduler (daily 02:00 UTC, skipped when site mode is `MANUAL`)  | **A real admin picked at random** (`getSystemUserId`) | None: cron does not pass HTTP guards |
| Execution worker (`AUTO_EXECUTE` only, needs `PAYOUT_AUTO_EXECUTE_ENABLED`) | Nobody                                                | None                                 |
| Reconciliation jobs (nightly internal, daily provider, hourly alert, purge) | Nobody                                                | None                                 |

`getSystemUserId` takes the first active ADMIN whatever their role (or, without any, any active user, possibly a customer) and records them as requester and, in `AUTO_EXECUTE`, as approver, in the run and in the audit log. After this ticket that person may have no payout permission at all, so the history would say they did something they cannot do. Decided (Q5): the scheduler passes no user (`requestedByUserId` and `approvedByUserId` are already nullable; audit actor null, source `CRON`). `createPayoutRun` and `approvePayoutRun` accept `string | null`; HTTP callers always pass the signed-in admin. A scheduled run has no requester, so one approver is enough. The Q1 check must therefore refuse only when a requester exists **and** equals the approver: comparing `null` with `null` would block automatic approval.

`autoRetryFailedPayouts` is stored in site settings but nothing reads it: there is no automatic retry.

### Admin app: what to hide

| Screen                             | Element                                                                    | Needs                                 |
| ---------------------------------- | -------------------------------------------------------------------------- | ------------------------------------- |
| Sidebar (`admin-shell.tsx`)        | "Payouts" entry                                                            | `payouts.view`                        |
| `/admin/payouts/*` opened by URL   | Whole page: "You do not have access" state, no money query sent            | `payouts.view`                        |
| `/admin/payouts/runs`              | "Create payout run" card                                                   | `payouts.prepare`                     |
| `/admin/payouts/runs/[id]`         | "Approve run", "Execute run", row "Retry"                                  | `payouts.approve`                     |
| `/admin/payouts/manual`            | "Direct campaign payout" card, "Approve manual adjustment" card            | `payouts.approve`                     |
| `/admin/payouts/manual`            | "Request manual adjustment" card                                           | `payouts.prepare`                     |
| Dashboard (`/admin`)               | Two payout stat cards, two payout queue cards, payout summary              | `analytics.view` (TTW-326), see above |
| Payout screens                     | Show "System" instead of an e-mail when requester or approver is null (Q5) | `payouts.view`                        |
| `/admin/campaigns/[id]`            | "Open manual payout workspace" link                                        | `payouts.view`                        |
| `/admin/campaigns/[id]`            | Payout policy selector and "Update payout policy" (value stays visible)    | `payouts.approve`                     |
| `/admin/moderation/campaigns/[id]` | Same payout policy selector and button                                     | `payouts.approve`                     |

- When a card holds no action (for example "Run actions" without `payouts.approve`), hide the card.
- While permissions load or fail to load, offer nothing (`useMyAdminPermissions` already does this); show a retry on error, not "no access".
- No reconciliation screen and no payout profile status screen exist in the admin app: nothing to hide there.
- The manual page's campaign picker calls `GET /admin/campaigns`, which the TTW-325 design keeps `ANY_ADMIN`: a finance role needs no campaign code. Re-check at implementation.
- The sidebar has no permission filter yet. Whichever of TTW-321 to TTW-326 lands first adds one `requiredPermission` field on nav items; the others reuse it.

### Data migration

New migration created with `prisma migrate dev --create-only --name ttw322_payout_reconciliation_permissions` (no schema change), holding only an idempotent insert of the six codes for `admin_role_super_admin` (`ON CONFLICT DO NOTHING`), like TTW-317. Reversal: delete `admin_role_permissions` rows with these six codes.

## Invariants

- The API is the authority; hiding a control is never the only protection.
- Super admins can do everything they can do today, except approving a payout run they created themselves (Q1).
- Every route above ends with a permission code or a written reason to stay `ANY_ADMIN`.
- Organisers keep exactly the same access to `/banks` and `/payout-profiles`.
- A refused request has no effect: no row written, no ledger entry, no queue job, no provider call.
- A permission never replaces a two-person check: holding both codes does not allow approving one's own request.
- Automatic jobs keep running whatever the roles are.
- Rules of TTW-317 hold: read per request, no escalation, last role manager kept.
- No change to business behaviour (state machines, money, stock): authorization only, plus the two changes the owner approved (Q1, Q5). See `docs/payouts/ttw-042-interim-policy.md`.

## Threat and concurrency analysis

Established by reading the code; none of the races below was reproduced.

| Threat                                                           | Answer                                                                                                                                                                                                |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Low-trust admin moves money (direct API call)                    | Global `PermissionsGuard`, deny by default; route list test fails if a decorator is missing                                                                                                           |
| Admin grants themself money codes                                | TTW-317 anti-escalation (`roles.manage` plus holding the code)                                                                                                                                        |
| Same person on both sides of a two-person flow                   | Services compare user ids. It compares **accounts, not people**: whoever can invite admins and holds the money codes can create a second account. Not solved here; the owner accepted this limit (Q1) |
| Permission removed while a request is running                    | The request in progress finishes; the next one is refused. Removing a permission cancels neither an approved run nor a queued job                                                                     |
| Permission removed between a request and its approval            | The approver's permission is what is checked; the pending request stays and another holder can approve it                                                                                             |
| Nobody left who can approve                                      | Money stays pending (safe). A role manager can restore it; Super admin always has every code                                                                                                          |
| Detour through a neighbouring route (payout mode, direct payout) | The three campaign routes (now in scope) and the TTW-326 payout settings must be covered, otherwise `payouts.approve` can be bypassed                                                                 |
| Personal data or secrets in refusals                             | Guard logs the code only; unchanged                                                                                                                                                                   |

Concurrency: this ticket adds only a per-request read before the handler and changes no transaction, lock or state transition. The Q1 creator check compares `requestedByUserId`, which never changes after creation, so it cannot be raced.

Approving one repair twice at once (`reconciliation-repair.service.ts` `approveAndApply`, status read then unconditional write) is also unguarded; the repair command `campaign.recompute_current_amount` is idempotent, so the risk is low (Follow-up 7). The race of two approvers on one run belongs to TTW-327 (N3).

Weaknesses that already exist in the money code are listed under Follow-ups. Permissions reduce who can trigger them and do not fix them.

## Follow-ups found while designing (not in this ticket; each needs its own Critical ticket)

1. **Executing one run twice at the same moment** (`executePayoutRun`): the status moves are not conditional. The unique reservation index stops the second reservation, but the loser then marks the payout `FAILED` although the winner may be sending it; in an unlucky order a sent payout stays `FAILED` and "Retry" could pay it again.
2. **Two approvers at the same moment on one manual adjustment**: both pass the status read; there is no unique index on `MANUAL_ADJUSTMENT` entries, so the ledger can be debited twice.
3. **Direct payout** (`initiatePayout`): no balance check, no second person, no client idempotency key (a repeated call is a second transfer). Owner decision (Q2): before go-live, limit it to the available balance and require two people, or remove it.
4. **Manual adjustment approval** runs no eligibility check and uses the live bank account, not the one seen at request time: a suspended account can be paid, and a changed account redirects the money.
5. `PATCH /admin/payout-profiles/:id/status` writes no audit event and accepts any status change.
6. Acknowledging a reconciliation finding does not check its current status (a resolved one can be reopened as acknowledged).
7. `approveAndApply` reads the repair status then writes `APPROVED` without a condition: two approvers can apply the same repair twice (harmless today because the command is idempotent).

## Implementation plan

One ticket of TTW-321 to TTW-326 at a time: they all edit `admin-permissions.ts`, `admin-route-permissions.ts` and the policy doc.

1. Obtain the design review.
2. Branch from `main` once TTW-317 is merged.
3. Write the failing tests (see Test plan).
4. `apps/api/src/auth/admin-permissions.ts`: add the six codes with English descriptions (Super admin takes all codes automatically).
5. Generate the data migration; apply it to the test database.
6. Add `@RequirePermission` per method on the `admin-payout-runs`, `admin-manual-payouts`, `admin-payouts`, `admin-payout-profiles` and `admin-reconciliation` controllers, and on the payout-policy handler of `admin-campaigns`. Add the 403 Swagger response on each.
7. Update `apps/api/src/admin/admin-route-permissions.ts` (codes and the comment for the seven self-service routes).
8. Q5: the scheduler passes `null`; remove `getSystemUserId`. Check that the admin screens, DTOs and exports tolerate a null `requestedBy` / `approvedBy` (show "System"); unit test `createPayoutRun(..., null)` with a null audit actor.
9. Q1: in `approvePayoutRun`, right after the `findUnique` and before the status and eligibility checks (so a refusal has no effect), throw `ForbiddenException` with a stable code (`PAYOUT_RUN_SELF_APPROVAL`) when the run has a requester and it is the approver; keep `requestedByUserId` untouched (a run whose requester was deleted, `SetNull` since TTW-320, becomes a one-approver run: documented edge case, not an escalation); update the TTW-042 policy doc and the e2e seed: Q1 breaks every API e2e or Playwright scenario where one admin creates then approves a run (`journeys/reconciliation.smoke` and the payout e2e specs). List them, add a second admin to the seed (the seeded pending run is requested by the primary admin) and adapt the scenario; never weaken a test. The admin app shows the API refusal message.
10. Admin app: apply the hiding table with `useMyAdminPermissions`; nav filter.
11. `pnpm openapi:generate`; policy doc (permission table, "Not supported yet"); Playwright manifest; `docs/tickets/README.md`.
12. Quality gates, then independent implementation review (financial/security charter).

## Test plan

Write first, see them fail.

- **API unit:** `admin-route-permissions.spec.ts` (fails until decorators and list agree); `admin-permissions.spec.ts` (Super admin holds the six, Admin manager none); scheduler spec (no user recorded); `payout-runs.service.spec.ts` (creator refused, other admin accepted, run without requester accepted).
- **API integration** (new `test/admin-money-permissions.e2e-spec.ts`, real Postgres, production `AppModule`):
  - for each of the 21 guarded routes: 403 for an admin without the code, and for an admin with no role; not 403 with exactly that code;
  - a role with only `payouts.prepare` cannot approve, execute, retry or send directly; with only the `.view` codes nothing changes data;
  - refused calls leave runs, payouts, ledger entries, findings and repairs unchanged, add no queue job and call no provider;
  - requester holding both codes still gets 403 on their own adjustment, repair and payout run; the scheduler can still approve its own run in `AUTO_EXECUTE`;
  - removing the permission from a role refuses the very next call of an open session;
  - two admins approving the same run concurrently, one without the permission: only the permitted one has an effect (the race of two permitted approvers is TTW-327 N3);
  - a creator holding `prepare` and `approve` gets 403 on `approve` of their own run, but can `execute` a run approved by someone else; a run whose requester was deleted can be approved by one admin;
  - a role with `settings.manage` and no `payouts.approve` gets 403 on `payoutMode` (Q7);
  - each guarded route of TTW-327 S0 (check with Paystack) is covered the same way when it exists;
  - an organiser still lists, creates, updates and deletes their own profiles and uses `/banks`;
  - scheduler creates a run with no user, when no admin holds payout codes (Q5);
  - migration: database codes match the code list (`admin-roles.e2e-spec.ts`), and re-running the insert changes nothing.
- **Admin app unit:** `apps/admin` has Jest tests for view logic since TTW-317; add a pure "what to show" function for the payout screens and test it per code set.
- **Playwright** (`tests/e2e/admin/payout-permissions.comprehensive.spec.ts`): Admin manager sees no Payouts entry, no payout cards on the dashboard, and gets the no-access state by URL; Super admin sees every control; a view-only role (created in the test) sees runs without action buttons. Re-run `sidebar-navigation`, `catalog-settings` and `journeys/reconciliation.smoke` (Super admin, must still pass).
- **Gates:** `pnpm verify`, `pnpm --filter api test:e2e`, `pnpm openapi:check`, `pnpm playwright:validate`, `pnpm docs:validate`.

## Questions for the owner

**Q1. Faut-il deux personnes pour les paiements groupés aux organisateurs ?**
Aujourd'hui, un seul admin peut préparer un lot de paiements, l'approuver et l'envoyer. Pour les « ajustements manuels » et les corrections de comptes, il faut déjà un second admin.
_Recommandation :_ oui, celui qui prépare le lot ne peut pas l'approuver (l'approbateur peut ensuite l'envoyer lui-même), quel que soit le montant. Conséquence : il faut au moins deux admins ayant accès à l'argent. Limite à connaître : le système compare des comptes, pas des personnes ; une personne qui contrôle deux comptes admin peut contourner la règle. Les lots créés automatiquement ne demandent qu'un approbateur.

**Q2. Que faire du « paiement direct » ?**
Un seul admin peut envoyer n'importe quel montant à un organisateur, sans second accord et **sans vérifier que la campagne a réellement cet argent**. Cela contourne la règle des deux personnes.
_Recommandation :_ dans ce ticket, le réserver au droit « approuver les paiements » ; puis, avant la mise en ligne, un ticket séparé qui le limite au solde disponible et exige deux personnes (ou qui le supprime).

**Q3. Qui reçoit les droits sur l'argent ?**
Après ce ticket, les rôles autres que « Super admin » (dont « Admin manager ») n'ont plus accès aux paiements ni aux contrôles comptables.
_Recommandation :_ seul « Super admin » au départ, sans nouveau rôle imposé ; vous créez un rôle « Finance » dans l'écran Roles quand vous en avez besoin.

**Q4. Vérifier ou bloquer le compte bancaire d'un organisateur : même droit qu'approuver un paiement ?**
_Recommandation :_ oui, pour garder peu de droits. Choisir « droit séparé » si une personne du support doit vérifier les comptes sans pouvoir payer (un septième droit).

**Q5. Qui doit apparaître comme auteur d'un paiement créé automatiquement ?**
Aujourd'hui, le système inscrit le nom d'un admin pris au hasard, qui n'a rien fait.
_Recommandation :_ inscrire « système » (aucun admin).

**Q6. Rattacher à ce ticket trois actions d'argent rangées avec les campagnes (TTW-325) ?**
Paiement direct, demande d'ajustement manuel, et choix du mode de paiement d'une campagne.
_Recommandation :_ oui, les traiter ici pour que la demande et l'approbation soient protégées en même temps.

**Q7. Qui peut changer le mode de paiement des cagnottes dans les réglages du site ?**
Le mode (manuel ou automatique), le rythme et le montant minimum se règlent dans les réglages du site. Un admin qui a le droit « réglages » mais pas « approuver les paiements » pourrait passer en paiement automatique : l'argent partirait sans qu'aucune personne autorisée ne l'approuve.
_Recommandation :_ exiger aussi le droit « approuver les paiements » pour modifier ces champs (le ticket des réglages TTW-326 devra l'ajouter).

The owner approved the first six recommendations (Q7 added after the design review, answered 2026-12-11).

| Question | Decision                                                                                                    | Date       |
| -------- | ----------------------------------------------------------------------------------------------------------- | ---------- |
| Q1       | The creator of a payout run cannot approve it, whatever the amount; scheduled runs need one approver        | 2026-12-07 |
| Q2       | `payouts.approve` here; before go-live a separate ticket caps it and requires two people, or removes it     | 2026-12-07 |
|          | Update 2026-12-11: the direct payout is removed by TTW-327 S0, so it needs no permission code once S0 lands | 2026-12-11 |
| Q3       | Super admin only; no new system role                                                                        | 2026-12-07 |
| Q4       | Bank account verification uses `payouts.approve`                                                            | 2026-12-07 |
| Q5       | Automatic runs record no admin                                                                              | 2026-12-07 |
| Q6       | The three campaign payout routes move from TTW-325 to this ticket                                           | 2026-12-07 |
| Q7       | Changing the payout fields of the site settings also requires `payouts.approve` (TTW-326 must add it)       | 2026-12-11 |

## Acceptance criteria

- [ ] Each route in scope refuses an admin without the permission (403) and accepts one with it.
- [ ] The admin app does not offer actions the signed-in admin cannot do.
- [ ] A refused call has no effect (no data, ledger, queue or provider change).
- [ ] Existing requester/approver refusals still apply to an admin holding both codes.
- [ ] Organisers keep their access to `/banks` and `/payout-profiles`.
- [ ] The creator of a payout run cannot approve it; a scheduled run can still be approved.
- [ ] Automatic runs record no admin as requester or approver.
- [ ] Required quality gates pass with evidence recorded below.
- [ ] OpenAPI, migration, policy doc and Playwright manifest updated.

## Out of scope

- Permissions of the other domains (TTW-321 to TTW-326).
- Any two-person approval rule not decided by the owner.
- The money-code weaknesses listed under Follow-ups.
- New screens (reconciliation, bank account verification, list of pending adjustments).

## Design review

Independent review on 2026-12-11 (read-only reviewer, charter: authorization, money safety, neighbouring tickets). Verdict: **PASS with changes**. Routes: the 28 routes exist and none is missing (21 guarded, 7 `ANY_ADMIN`); codes and the Q1 `null` rule are correct. Required changes, all applied to this ticket:

1. Payout fields of `PATCH /admin/site-settings` can bypass `payouts.approve` through the scheduler: new Q7, test added.
2. Analytics reads are TTW-326's (`analytics.view`); dashboard cards depend on it.
3. TTW-327 check-with-Paystack route and direct payout removal: section "TTW-327 interaction", `payouts.approve` description, route count.
4. Q1 placement and error code; deleted-requester edge case.
5. Q5 effects on screens, DTOs, exports.
6. Unguarded repair double approval: Follow-up 7.
7. Stronger Q1 tests with both codes.
8. Full file paths.
9. Existing tests broken by Q1: listed, second seed admin.

Status after review: design ready; Q7 answered. TTW-326 must be updated to require `payouts.approve` on the payout fields.

## Implementation reviews

Independent implementation review on 2026-12-11 (read-only reviewer, financial/security charter, commit 6afa81d). Verdict: **PASS**, no blocking finding. It re-ran 22 unit tests (green); it did not run integration or Playwright and did not re-read the 463-line `admin-money-permissions.e2e-spec.ts`.

- **I1 (fixed):** the `payouts.approve` description claimed it protects "the payout settings", but `PATCH /admin/site-settings` is still `ANY_ADMIN` until TTW-326 (Q7). Wording removed. TTW-326 must land before any real use of `AUTO_EXECUTE`: the scheduler approves with `null`, so neither Q1 nor a permission applies to it.
- **I2 (accepted, documented):** `requestedBy` is `onDelete: SetNull`, so a hard-deleted creator leaves a run any `payouts.approve` holder can approve. Admin deletion is a status change (TTW-320), so it does not happen today. To harden later: a `source` column on the run.
- **M1:** the self-approval check runs before the status check (a creator re-approving a finished run gets 403, not 400). Not fixed, no security effect.
- **M2:** unconditional `update` on approval lets two approvers race. Pre-existing, follow-up in TTW-327.
- **M3:** "Approve run" stays visible to the creator, who gets a 403. Cosmetic.
- **M4:** the permission-load error state has no retry button. No action is exposed in that state.
- **M5:** no screen shows requester/approver, so no "System" label needed yet.

## Verification evidence

Run on branch `claude/ttw-322-permissions-payouts-reconciliation`, 2026-12-11.

| Command                                                                  | Result                                                                                                                                               |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck`, `pnpm lint`                                            | pass (0 errors; existing warnings)                                                                                                                   |
| `pnpm build`                                                             | pass (5 tasks)                                                                                                                                       |
| `pnpm --filter api test`                                                 | 229 suites, 3587 tests pass (after replacing the unknown-code example in `admin-roles.service.spec.ts`)                                              |
| `pnpm --filter admin test`                                               | 13 suites, 151 tests pass (includes `payout-access.test.ts`)                                                                                         |
| `pnpm --filter api test:e2e -- test/admin-money-permissions.e2e-spec.ts` | pass: 21 routes x 4 cases, refused calls change nothing, Q1 (creator refused, other admin and null-requester accepted), organiser routes, revocation |
| `pnpm --filter api test:e2e` (full)                                      | 92 of 94 suites pass; `auth-session-renewal` and `user-avatar` failed with 404 in the full run and pass alone (28 tests); not related to this ticket |
| `pnpm openapi:generate`, `openapi:check`, `playwright:validate`          | pass                                                                                                                                                 |
| Playwright `admin-roles` (3 new payout journeys), `sidebar-navigation`   | 27 passed on a throwaway database, dropped afterwards                                                                                                |
| Playwright `reconciliation.smoke`, `catalog-settings`                    | 42 passed                                                                                                                                            |
| `pnpm format:check`                                                      | fails only on `apps/app/__tests__/lib/products.test.ts`, a file this ticket does not touch                                                           |

Not verified: `pnpm docs:validate`, `coverage:ratchet`, `coverage:diff` (need `origin/main`), CI.

## Completion summary

Done: the six codes, the data migration (Super admin only), `@RequirePermission` and a 403 Swagger response on the 21 routes, Q1 (`PAYOUT_RUN_SELF_APPROVAL`, 403, checked before any status check), Q5 (the scheduler records no admin; `getSystemUserId` removed), the admin app (Payouts sidebar entry, no-access state on the three payout pages, create / approve / retry / manual-adjustment / policy controls shown by right), policy docs, Playwright manifest.

Deviations from the plan:

- Two tests that used `payouts.approve` as an example of an unknown code now use `billing.delete` (`admin-permissions.spec.ts`, `admin-roles.service.spec.ts`, `admin-roles.e2e-spec.ts`).
- The two TTW-320 scheduler tests (an ACTIVE admin signs the run) are replaced by Q5 tests, as the owner decided.
- Dashboard payout cards were not changed: they depend on `analytics.view` (TTW-326).
- No second admin was needed in the seed: no existing e2e or Playwright scenario creates then approves a run.

Left for others: TTW-326 must require `payouts.approve` for the payout fields of `PATCH /admin/site-settings` (Q7). TTW-327 S0 removes the direct payout route and adds the "check with Paystack" route: whichever lands second updates `admin-route-permissions.ts` and the matrix.
