# TTW-334 — Let admins read the admin activity journal

**Epic:** Admin operations and accountability  
**Status:** Implemented-unverified (code, API integration tests, unit tests and the Playwright journeys pass on branch `claude/ttw-334-admin-activity-journal`; no independent implementation review yet; nothing committed)  
**Risk:** High (new admin read surface over security data, new permission, personal data in the log)  
**Blocked by:** None. The owner waived the Figma mockup on 2026-12-12 ("go ahead without it, show the relevant information"). Merge after TTW-326 because of the shared permission files.  
**Blocks:** Opening the console to the team that runs the site (owner decision Q7 of TTW-331)

## Background

The platform already writes an audit log (`audit_logs`, model `AuditLog` at `apps/api/prisma/schema.prisma:2825`): about 70 event names today (admin actions, auth, privacy, shipping, payouts, reconciliation, notifications, catalog surcharges, system and webhook events). TTW-331 adds the missing price, tier, discount and stock entries.

**Nothing reads this log.** There is no endpoint and no admin screen (`auditLog.find*` appears nowhere outside tests, checked 2026-12-11). Owner decision of 2026-12-11: the team that runs the site must be able to read the history, in a dedicated menu "journal d'activités des admins". TTW-331 only records; this ticket reads.

What the table holds, which matters for what may be shown (`audit/audit.service.ts:44`, `audit/audit.types.ts`):

| Column                                           | Content                                                                                                                                     | Sensitivity                                |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `actorUserId`, `actorRole`                       | Who. The user link is `onDelete: SetNull`: a deleted account leaves an entry with no actor                                                  | Personal data                              |
| `eventName`, `action`, `outcome`, `source`       | What, how it ended, through which door (`ADMIN_API`, `PUBLIC_API`, `WEBHOOK`, `WORKER`, `CRON`, `SYSTEM`)                                   | Low                                        |
| `entityType`/`entityId`, `targetType`/`targetId` | The object and its parent                                                                                                                   | Low                                        |
| `before`, `after`, `metadata`, `note`            | Values. Keys named `password`, `token`, `secret`, `accountNumber`, `iban`, … are redacted **at write time** only (`audit.service.ts:11-27`) | Medium: free JSON, written by many callers |
| `ipAddress`, `userAgent`, `requestId`, `traceId` | Where from                                                                                                                                  | Personal data (IP)                         |
| `occurredAt`, `createdAt`                        | When                                                                                                                                        | Low                                        |

Existing indexes: `(entityType, entityId)`, `(actorUserId)`, `(actorUserId, createdAt)`, `(eventName, createdAt)`, `(requestId)`, `(traceId)`, `(targetType, targetId, createdAt)`. **No index serves "latest entries, no filter"** (order by time).

Event families present in the code today (grep of `eventName:` under `apps/api/src`): `admin.*` (campaign, invitation, notifications, order, payout, reconciliation, role, shipment, site-settings, user), `auth.*` (login, logout, password, MFA, session refresh), `catalog.*`, `shipping.*`, `campaign.review.*`, `customer.order.*`, `organizer.application.*`, `notification.dead_letter.*`, `privacy.*`, `refund.*`, `system.*`, `webhook.*`; TTW-331 adds `discount.*`, `inventory.*`, `campaign.offer_price.*`.

Permissions today: `admin-permissions.ts` (`ADMIN_PERMISSIONS`, `SYSTEM_ADMIN_ROLES`), routes declared in `admin/admin-route-permissions.ts` and guarded by `@RequirePermission(code)`; the admin app reads the held codes with `useMyAdminPermissions` (`apps/admin/lib/admin-permissions.ts`). A new code needs a migration that gives it to the system roles that should hold it (header comment of `admin-permissions.ts`).

## Proposal

Everything below is a recommendation until the owner answers. **The screen layout is not designed here**: the owner provides or validates a Figma mockup first (R1); this ticket fixes the data and rules the screen relies on.

### Permission

- New code `audit.view`: "Read the admin activity journal". Given by migration to **Super admin only**; the owner can give it to a custom role from the existing roles screen. Not given to "Admin manager". (R5)
- The route is added to `ADMIN_ROUTE_PERMISSIONS` and decorated, so `admin-route-permissions.spec.ts` enforces it.

### API (read-only)

`GET /admin/audit-logs`, `@Roles(ADMIN)` + `@RequirePermission('audit.view')`, full Swagger, explicit response DTO (never a raw Prisma row).

| Query parameter          | Meaning                                                                                                                 |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `entityType`, `entityId` | Everything about one object (a product, a discount, an order)                                                           |
| `targetType`, `targetId` | Everything under a parent (all price changes of one product)                                                            |
| `actorUserId`            | What one person did                                                                                                     |
| `family`                 | One of the allowed families (below), e.g. `catalog`, `discount`, `inventory`, `payout`                                  |
| `eventName`              | One exact event name from the allowed list                                                                              |
| `from`, `to`             | Period on `occurredAt` (ISO dates; `to` exclusive; maximum range to be set at design review)                            |
| `cursor`, `limit`        | **Keyset pagination** on `(occurredAt desc, id desc)`; `limit` default 25, maximum 100. No offset: the table only grows |

Response item: `id`, `occurredAt`, `eventName`, `action`, `outcome`, `source`, `actor` (`{ id, displayName, role }` or `null`: shown as "Deleted account"), `entityType`, `entityId`, `target`, `before`, `after`, `changedFields`, `note`, `requestId`. `nextCursor`. IP and user agent are **not** in the list response (R4).

Rules:

- **Allow-list of families.** Only events of the allowed families are readable, by family, defined in one typed file next to `ADMIN_PERMISSIONS`. Filters can only narrow inside it: asking for an excluded event name answers 400, never an empty list that looks like "nothing happened". Default recommendation: `admin.*`, `catalog.*`, `shipping.*`, `discount.*`, `inventory.*`, `campaign.*`, `organizer.*`, `notification.dead_letter.*`, `refund.*`. Left out: `auth.*` (R3), `privacy.*`, `webhook.*`, `system.*`, `customer.*` (R2).
- **Redaction again on read**: the same key-based redaction as the write side is applied to `before`/`after`/`metadata`/`note` of every item, so an entry written by an older or careless caller cannot leak a secret through the screen. Large JSON is capped (size limit at design review) with a "truncated" flag.
- **Read-only**: no update or delete route exists for audit rows, and this ticket adds none. Entries stay immutable.
- **Performance**: one migration (generated with `prisma migrate dev --create-only`) adding an index on `audit_logs ("occurredAt" DESC, "id" DESC)` for the unfiltered list. Filters use the existing indexes; verify with `EXPLAIN` on a table of several hundred thousand rows (test fixture), and record the plan in the ticket. The retention variable of TTW-331 (`AUDIT_LOG_RETENTION_DAYS`) stays unused here.
- No network call, no write on this path, except R7 if the owner wants reads to be recorded.

### Admin app (`apps/admin`)

- A menu entry (name and place in the sidebar from the mockup), visible only with `audit.view`, hidden otherwise; a direct visit without the permission shows the existing "no access" state. English copy.
- A list with the filters above, a detail view showing before and after side by side with the changed fields marked, and the actor, object and date in plain words (event names translated to readable labels from a single table, so the UI never shows `catalog.variant_price.set`).
- States: loading, empty, error with retry, unauthorized, and "filter excluded by the allow-list". Pagination "load more" or pages, from the mockup.
- Respects surface ownership (admin only), theme tokens only, Zod + React Hook Form for the filter form.
- **Not in this ticket:** history panels on the product, discount and stock screens (they reuse this API later), CSV export (R6).

## Invariants

- Without `audit.view` no entry, count or hint of existence is returned (403 on the route, hidden menu).
- Only allow-listed families are ever returned, whatever the filter.
- No password, token, secret, bank number or key appears in a response, even when stored unredacted.
- IP addresses and user agents are not returned unless R4 says so.
- Listing is stable: no duplicates or gaps across pages when entries share a timestamp, and new entries during paging do not shift pages.
- The journal is never modified by this feature.

## Implementation plan

1. Owner answers R1 to R8 and the Figma mockup; independent design review (new permission and personal data).
2. Failing tests first (see plan below), output recorded in this file.
3. Permission: code, migration giving it to Super admin, `admin-route-permissions.ts`, roles screen shows it (the screen lists codes from the API: check), `admin-roles.e2e-spec.ts` stays green.
4. Read service and controller: query DTO validation, keyset pagination, allow-list, response mapper with re-redaction, Swagger, `pnpm openapi:generate`, shared types.
5. Index migration and `EXPLAIN` evidence.
6. Admin app: menu gating, page, filters, detail, states, label table, unit tests.
7. Playwright journeys and `docs/playwright/prd-test-manifest.json`.
8. Docs: audited events and allowed families (same home as TTW-331's "audited admin changes" table), roles-and-permissions doc, `docs/00-package-state.md`.
9. Independent implementation review; fix and repeat until PASS.

**Regression risks.** `admin-permissions.ts`, `admin-route-permissions.ts`, the roles screen and `admin-roles.e2e-spec.ts` are shared with TTW-323 to TTW-326 (new codes, same files): implement sequentially, after 326. The index migration runs on an existing table (small today; record the lock behaviour and use `CREATE INDEX` without `CONCURRENTLY` only if the table is small, otherwise a separate step). TTW-331 changes `AuditService` (adds `logStrict`); this ticket does not touch the write side.

## Test and observability plan

**Unit/component**

- Query DTO: dates, range, `limit` bounds, unknown family or event (400), cursor tampering (400).
- Mapper: re-redaction (keys `password`, `token`, `accountNumber`…), JSON size cap and flag, deleted actor, `changedFields`.
- Allow-list: every family of the list exists in the code (a test greps the event names so a new family must be decided).
- Admin lib: query-string builder, label table covers every allowed event name, diff helper.

**API integration on real Postgres** (`apps/api/test/admin-activity-journal.e2e-spec.ts`)

| Test | Scenario                                                                                                                                                          | Today (expected failure) | After                                                          |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------------------- |
| R-T1 | Admin with `audit.view` lists entries; admin without it and a customer call the route                                                                             | 404 (no route)           | 200 / 403 / 403                                                |
| R-T2 | Seed entries of every family, including `auth.login.succeeded` and `privacy.export.requested`; list with no filter, then ask for an excluded family or event name | n/a                      | Excluded ones never returned; the request for them answers 400 |
| R-T3 | Stored entry with a secret in `before` (written with a raw insert, bypassing write redaction)                                                                     | n/a                      | Response shows `[REDACTED]`                                    |
| R-T4 | 120 entries with identical `occurredAt`; page through with `limit` 25 while a new entry is inserted                                                               | n/a                      | Every entry exactly once, in order                             |
| R-T5 | Filters: entity, target, actor, family, event, period, and combinations                                                                                           | n/a                      | Only matching entries                                          |
| R-T6 | Entry whose actor user was deleted                                                                                                                                | n/a                      | `actor: null`, no 500                                          |
| R-T7 | `EXPLAIN` of the unfiltered list and of actor + period on a large generated table                                                                                 | n/a                      | Index scan, plan recorded                                      |
| R-T8 | Route-coverage test (`admin-route-permissions.spec.ts`)                                                                                                           | fails if undeclared      | Passes with `audit.view`                                       |
| R-T9 | After a TTW-331 change (price edit), the entry is readable with correct before/after                                                                              | n/a (needs TTW-331)      | Visible through the API                                        |

**Playwright** (real seeded accounts, no mock of first-party APIs, no sleeps): a Super admin opens the menu, filters by an object, opens an entry and reads before/after; an admin with a limited role has no menu entry and a direct visit shows the unauthorized state. Update `docs/playwright/prd-test-manifest.json`; no bulk snapshot updates.

**Observability:** requests are covered by the existing route metrics; no values in logs. Log (at INFO, no values) each use of the journal only if R7 is yes.

**Gates:** `pnpm lint`, `typecheck`, `test`, `format:check`, `openapi:check`, `docs:validate`, `playwright:validate`, `coverage:ratchet`, `coverage:diff`, `pnpm --filter api test:e2e`, Playwright for the new journeys.

## Owner decisions and what was built (2026-12-12)

- **R1 waived by the owner**: build without a Figma mockup, choose the relevant information. The screen is therefore **provisional** and built only from existing admin components (table, drawer, filters as on "Failed notifications" and "Admin team"); a mockup can still change it.
- **R2 to R8 were not answered**: the recommendations below were applied as defaults and are easy to change: admin and organiser actions on prices, stock, discounts, campaigns and shipping (no technical events); no sign-ins; no IP or device; `audit.view` for the Super admin only; no export; reading is not recorded; no per-page history yet.
- **Built:** permission `audit.view` (code, migration to Super admin, route decision, roles screen lists it); `GET /admin/audit-logs` (keyset pagination, filters `entityType`, `entityId`, `targetType`, `targetId`, `actorUserId`, `family`, `eventName`, `from`, `to`; allow-list of 9 families; re-masking on read; 20,000-character cap per JSON field; no IP, device, trace id); index `audit_logs_occurredAt_id_idx`; screen `/admin/activity-log` ("Activity journal" in the menu, only with the permission): filters Area and From/To, list (when, who, what, object, change), detail drawer (who, object, parent, request id, field-by-field values), "Show only this person" and "Show only this object" shortcuts, loading, empty, error with retry, no-access and end-of-list states; English copy.
- **Not built (kept as in the plan):** the actor filter as a name picker (the drawer shortcut covers it), CSV export, per-page history panels.
- **Deviations from the plan:** R-T7 (`EXPLAIN` on a large table) was **not run**; R-T9 needs TTW-331 (no price or stock entry exists yet to read); the audit entries shown today are the ones already written (roles, invitations, orders, payouts, surcharges, shipping, settings, moderation).

## Owner questions (answered or defaulted, see above)

- **R1 — Maquette (bloquant).** Je ne peux pas inventer l'écran : peux-tu fournir ou valider une maquette Figma du menu « journal d'activités » ? Il me faut au minimum : la place dans le menu, ce qu'on voit dans la liste (date, auteur, action, objet), les filtres souhaités et ce qui s'affiche quand on ouvre une ligne.
- **R2 — Quelles actions apparaissent ?** Exemple : l'admin Amina change un prix → évidemment visible. Un organisateur change le prix de son t-shirt de collecte (décidé dans TTW-331) → doit-il apparaître dans ce même menu ? Et les événements techniques, comme « le paiement Paystack d'une commande a été confirmé » ? _Recommandation : actions des admins et des organisateurs sur les prix, le stock, les remises, les campagnes et la livraison ; pas les événements techniques automatiques._
- **R3 — Les connexions des admins doivent-elles figurer ?** Exemple : « Amina s'est connectée le 12 décembre à 9h02 ». Utile pour une enquête, mais ce sont des milliers de lignes qui noient le reste. _Recommandation : non dans ce menu au départ ; on pourra ajouter un filtre « Connexions » plus tard._
- **R4 — Faut-il afficher l'adresse IP et l'appareil de l'auteur ?** Exemple : « modifié depuis 105.112.x.x, Chrome sur Mac ». Pratique si un compte est piraté, mais c'est une donnée personnelle. _Recommandation : non dans la liste ; visible seulement dans le détail d'une ligne, pour les détenteurs de la permission, si tu le souhaites._
- **R5 — Qui peut lire le journal ?** Exemple : l'équipe qui gère le site, mais pas forcément tous les admins. _Recommandation : une nouvelle permission « Lire le journal d'activités », donnée au Super admin seulement ; tu l'ajoutes ensuite aux rôles voulus depuis l'écran des rôles._
- **R6 — Faut-il pouvoir exporter le journal (fichier Excel/CSV) ?** Exemple : pour un audit externe ou un litige avec un fournisseur. _Recommandation : pas dans ce ticket ; à faire plus tard si le besoin apparaît._
- **R7 — Consulter le journal doit-il lui-même laisser une trace ?** Exemple : « Amina a consulté le journal le 12 décembre ». _Recommandation : non pour l'instant ; ajouter seulement si un export est créé (R6)._
- **R8 — Un historique directement sur chaque fiche ?** Exemple : sur la fiche d'un produit, un onglet « Historique » qui montre seulement les changements de ce produit. _Recommandation : ticket à part, après ce menu, qui réutilise la même interface technique._

## References

- `apps/api/src/audit/audit.service.ts`, `audit.types.ts` — write side and redaction keys.
- `apps/api/prisma/schema.prisma:2825` — `AuditLog` and its indexes.
- `apps/api/src/auth/admin-permissions.ts`, `apps/api/src/admin/admin-route-permissions.ts`, `admin-route-permissions.spec.ts` — how a permission and a route decision are declared.
- `apps/admin/lib/admin-permissions.ts`, `apps/admin/components/admin-shell.tsx` — client permission use and sidebar.
- `docs/tickets/ttw-317-admin-roles-permissions.md` — permission model.
- `docs/tickets/ttw-331-record-who-changed-prices-discounts-stock.md` — the entries this screen will show.
- `docs/tickets/ttw-323-permissions-catalog-pricing.md` to `ttw-326-permissions-platform-settings.md` — same shared files.
- `docs/release-criteria.md:44-46` — audit logs promised for order, refund, payout, auth and settings actions.
- `revue-client/screenshots/` (main checkout) — Figma captures; none for this screen was found by text search (images not inspected).

## Acceptance criteria

- [ ] The Figma mockup is provided or validated by the owner and linked here.
- [ ] R-T1 to R-T9 fail (or the route is absent) on the current code and pass after the change.
- [ ] Only users with `audit.view` can read; only allow-listed families are returned; no secret is returned; paging is stable.
- [ ] The admin screen works end to end in a real browser for a Super admin and is absent for a limited admin.
- [ ] Required quality gates pass with evidence recorded below; OpenAPI, shared types, migration (permission and index), `database-only-objects.md` if needed, Playwright manifest and docs updated.

## Out of scope

- Writing entries for prices, discounts and stock: TTW-331.
- Per-page history panels (R8), CSV export (R6), alerts on suspicious activity.
- Deleting or archiving entries (the retention variable of TTW-331 is only documented there).
- Changing what other domains audit (shipping, settings, moderation): their own tickets.

## Design review

_Pending (independent reviewer; charter: authorization and data exposure, redaction, pagination and index behaviour, overlap with TTW-323 to TTW-326 and TTW-331)._

## Implementation reviews

Independent implementation review (read-only reviewer, 2026-12-12): **PASS with reservations**, no blocker. Authorization, family allow-list, cursor, migrations and the audit.service refactor were confirmed correct. Findings and what was done:

- **Fixed:** `note` was not masked, and text values were masked by key name only. Free text (note, strings in before/after, metadata) is now masked for bearer tokens, `sk_`/`pk_` keys, 32+ character hex strings and `password=`/`token=` pairs, and the note is cut at 500 characters (`maskSecretText`). Test added.
- **Fixed:** a field cut for size showed "None → None". The API now returns `[Too large to show]` and the screen writes "Too large to show"; `changedFields` still lists the field. Tests added (API and screen).
- **Fixed:** an error loading page 2 replaced the loaded list; it now shows an error under the list and keeps the rows. The detail drawer is closed on Apply and Reset. `family` with an `eventName` of another family now answers 400 (test added). The masked values are computed once per row.
- **Accepted, to revisit:** `LIKE 'family.%'` cannot use a btree index on `eventName`, so a rare family can scan far on a very large table (R-T7 `EXPLAIN` still not run; remedy if needed: index `(eventName text_pattern_ops, occurredAt)`). No maximum date range. The actor's email is shown when the name is empty, including for organisers and customers (acceptable for `audit.view`). Long values are shown whole (up to 20,000 characters, wrapped), no "show more" yet. A long hexadecimal text value is masked as a possible secret.
- **Not done:** component tests for the error and unauthorized states (covered only by the Playwright no-access journey).

## Verification evidence

Run on 2026-12-12 in worktree `.claude/worktrees/ttw-334-journal` (branch `claude/ttw-334-admin-activity-journal`, from `main` 3700faa), against the throwaway database `tamiym_workshop_test_ttw334` (migrated, `seed:e2e`, `REDIS_DB=13`), not the shared test database.

- Failing first: `admin-activity-journal.e2e-spec.ts` 10 of 10 failed with 404 (route absent); `activity-log.test.ts` failed with "Cannot find module".
- `pnpm --filter api exec jest ... test/admin-activity-journal.e2e-spec.ts`: 10 passed (R-T1 to R-T6 plus masking, no IP/device, changed fields, bad query).
- `test/admin-roles.e2e-spec.ts` and `test/admin-catalog-pricing-permissions.e2e-spec.ts`: 283 passed (system roles still match the code and the database).
- After review fixes: `admin-activity-journal.e2e-spec.ts` 12 tests and `admin-roles.e2e-spec.ts` pass; `pnpm --filter api test` 3619 tests, `pnpm --filter admin test` 176 tests, lint, typecheck, `openapi:check`, `pnpm build` and the 3 Playwright journeys pass again.
- `pnpm --filter api test` (first run): 231 suites, 3619 tests passed (includes `audit-journal.spec.ts` and `admin-route-permissions.spec.ts`).
- `pnpm --filter admin test`: 15 suites, 175 tests passed (includes `activity-log.test.ts`, 14 tests). One of my own tests was corrected before it ran green: it expected a label for `discount.status_change` that its own label table already defines; the example was changed to `shipping.rule.deleted`.
- `pnpm lint`, `pnpm typecheck`: 6 of 6 packages passed. `pnpm openapi:check`: passed. `pnpm playwright:validate`: passed.
- `pnpm build`: passed (4 apps).
- Playwright `chromium-admin` with `setup`: `tests/e2e/admin/admin-activity-journal.comprehensive.spec.ts`, 3 tests passed (a Super admin finds a created role in the journal and reads its values, narrows to the object and clears; area and date filters, empty state and date error; an Admin manager has no menu entry and gets the no-access page).
- **Not passing, not mine:** `pnpm format:check` fails on `apps/app/__tests__/lib/products.test.ts`, and `pnpm docs:validate` fails on `docs/tickets/README.md:255` ("Unknown ticket state Superseded"); both files are unchanged by this branch.
- Not run: `pnpm coverage:ratchet` and `coverage:diff`, the full Playwright suite, R-T7 (`EXPLAIN`).

## Completion summary

_Pending._
