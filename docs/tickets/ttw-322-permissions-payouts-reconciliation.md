# TTW-322 — Require permissions on admin payouts and reconciliation

**Epic:** Admin console
**Status:** Not started (design written, owner decisions recorded 2026-12-07; design review pending)
**Risk:** Critical (money moves)
**Blocked by:** TTW-317 committed and merged into `main`; design review
**Blocks:** None

## Background

TTW-317 added admin roles and permissions, but only for managing admins. The 28 routes below (payout profiles, payout runs, payouts, campaign payout actions, bank list and reconciliation) are still marked `ANY_ADMIN` in `apps/api/src/admin/admin-route-permissions.ts`: every admin, whatever their role, can call them.

## Routes in scope

- `PATCH /admin/payout-profiles/:id/status`
- `POST /admin/campaigns/:campaignId/payouts` (moved from TTW-325, Q6)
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

| Code                     | Allows                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------------- |
| `payouts.view`           | See payout runs and the preview of eligible balances                                     |
| `payouts.prepare`        | Prepare a payment without sending it: create a run, request a manual adjustment          |
| `payouts.approve`        | Release or authorise money: approve, execute, retry, direct payout, verify bank accounts |
| `reconciliation.view`    | See and export reconciliation runs and findings                                          |
| `reconciliation.manage`  | Start a check, acknowledge a finding, request a repair                                   |
| `reconciliation.approve` | Approve (and so apply) a repair requested by someone else                                |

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

For TTW-326: `PATCH /admin/site-settings` can change `payoutMode`, cadence and minimum amount. Recommended: changing any payout field also requires `payouts.approve`, whatever code guards the route. The payout and reconciliation analytics routes (`/admin/analytics/payouts`, `/drilldowns/payouts`, `/drilldowns/reconciliation`, `/export`) should not stay wider than `payouts.view` / `reconciliation.view`.

### System roles

- **Super admin:** all six codes.
- **Admin manager:** none (TTW-317: it touches no money).
- **No new system role** (Q3). The owner builds a finance role in Admin team > Roles.
- Effect: Admin manager, existing custom roles and admins without a role **lose** the access they have today. That is the purpose of the ticket; the project is not in production.
- TTW-317 anti-escalation applies unchanged: only an admin holding these codes can give them, or manage someone whose role has them.

### Two-person safeguards

| Flow                  | Safeguard today                                                                | After this ticket                                      |
| --------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Manual adjustment     | Requester cannot approve (403, `payouts.service.ts` `approveManualAdjustment`) | Request `payouts.prepare`, approve `.approve`          |
| Reconciliation repair | Requester cannot approve (403, `reconciliation-repair.service.ts`)             | Request `.manage`, approve `.approve`                  |
| Payout run            | **None**: one admin can create, approve and execute                            | **New (Q1):** the creator cannot approve               |
| Direct payout         | **None**, and no check against the campaign balance                            | `payouts.approve` only; rest in a separate ticket (Q2) |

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

| Screen                             | Element                                                                 | Needs             |
| ---------------------------------- | ----------------------------------------------------------------------- | ----------------- |
| Sidebar (`admin-shell.tsx`)        | "Payouts" entry                                                         | `payouts.view`    |
| `/admin/payouts/*` opened by URL   | Whole page: "You do not have access" state, no money query sent         | `payouts.view`    |
| `/admin/payouts/runs`              | "Create payout run" card                                                | `payouts.prepare` |
| `/admin/payouts/runs/[id]`         | "Approve run", "Execute run", row "Retry"                               | `payouts.approve` |
| `/admin/payouts/manual`            | "Direct campaign payout" card, "Approve manual adjustment" card         | `payouts.approve` |
| `/admin/payouts/manual`            | "Request manual adjustment" card                                        | `payouts.prepare` |
| Dashboard (`/admin`)               | Two payout stat cards, two payout queue cards, payout summary           | `payouts.view`    |
| `/admin/campaigns/[id]`            | "Open manual payout workspace" link                                     | `payouts.view`    |
| `/admin/campaigns/[id]`            | Payout policy selector and "Update payout policy" (value stays visible) | `payouts.approve` |
| `/admin/moderation/campaigns/[id]` | Same payout policy selector and button                                  | `payouts.approve` |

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

Weaknesses that already exist in the money code are listed under Follow-ups. Permissions reduce who can trigger them and do not fix them.

## Follow-ups found while designing (not in this ticket; each needs its own Critical ticket)

1. **Executing one run twice at the same moment** (`executePayoutRun`): the status moves are not conditional. The unique reservation index stops the second reservation, but the loser then marks the payout `FAILED` although the winner may be sending it; in an unlucky order a sent payout stays `FAILED` and "Retry" could pay it again.
2. **Two approvers at the same moment on one manual adjustment**: both pass the status read; there is no unique index on `MANUAL_ADJUSTMENT` entries, so the ledger can be debited twice.
3. **Direct payout** (`initiatePayout`): no balance check, no second person, no client idempotency key (a repeated call is a second transfer). Owner decision (Q2): before go-live, limit it to the available balance and require two people, or remove it.
4. **Manual adjustment approval** runs no eligibility check and uses the live bank account, not the one seen at request time: a suspended account can be paid, and a changed account redirects the money.
5. `PATCH /admin/payout-profiles/:id/status` writes no audit event and accepts any status change.
6. Acknowledging a reconciliation finding does not check its current status (a resolved one can be reopened as acknowledged).

## Implementation plan

One ticket of TTW-321 to TTW-326 at a time: they all edit `admin-permissions.ts`, `admin-route-permissions.ts` and the policy doc.

1. Obtain the design review.
2. Branch from `main` once TTW-317 is merged.
3. Write the failing tests (see Test plan).
4. `apps/api/src/auth/admin-permissions.ts`: add the six codes with English descriptions (Super admin takes all codes automatically).
5. Generate the data migration; apply it to the test database.
6. Add `@RequirePermission` per method on the `admin-payout-runs`, `admin-manual-payouts`, `admin-payouts`, `admin-payout-profiles` and `admin-reconciliation` controllers, and on the payout-policy handler of `admin-campaigns`. Add the 403 Swagger response on each.
7. Update `admin-route-permissions.ts` (codes and the comment for the seven self-service routes).
8. Q5: the scheduler passes `null`; remove `getSystemUserId`.
9. Q1: in `approvePayoutRun`, refuse with 403 when the run has a requester and it is the approver; update the TTW-042 policy doc and, if needed, the e2e seed (the seeded pending run is requested by the primary admin). The admin app shows the API refusal message.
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
  - two admins approving the same run concurrently, one without the permission: only the permitted one has an effect;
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

The owner approved all six recommendations.

| Question | Decision                                                                                                | Date       |
| -------- | ------------------------------------------------------------------------------------------------------- | ---------- |
| Q1       | The creator of a payout run cannot approve it, whatever the amount; scheduled runs need one approver    | 2026-12-07 |
| Q2       | `payouts.approve` here; before go-live a separate ticket caps it and requires two people, or removes it | 2026-12-07 |
| Q3       | Super admin only; no new system role                                                                    | 2026-12-07 |
| Q4       | Bank account verification uses `payouts.approve`                                                        | 2026-12-07 |
| Q5       | Automatic runs record no admin                                                                          | 2026-12-07 |
| Q6       | The three campaign payout routes move from TTW-325 to this ticket                                       | 2026-12-07 |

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

_Pending._

## Implementation reviews

_Pending._

## Verification evidence

_Pending._

## Completion summary

_Pending._
