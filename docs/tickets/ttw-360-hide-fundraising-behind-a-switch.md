# TTW-360 — Hide campaigns and fundraiser behind one switch

**Epic:** Delivery — client priorities  
**Status:** In review  
**Risk:** Critical (touches payout routes and the payout cron)  
**Blocked by:** None  
**Blocks:** None

## Background

The client said (relayed by the product owner, 2026-12-21) that the campaign and fundraiser section is not a priority for now. It spans about 280 files: the API (`fundraising`, `payouts`, `organizer`, admin controllers), the public site (`/fundraiser`), the customer app (`/dashboard/fundraiser`) and the admin (`/admin/campaigns`, payouts, moderation). Nothing is in production; only the dev database holds campaign data.

## Proposal

- One switch, `FUNDRAISING_ENABLED` (API) and `NEXT_PUBLIC_FUNDRAISING_ENABLED` (web, app, admin). Only the value `false` (also `0`, `off`) turns the feature off; unset keeps today's behaviour, so tests and any existing deployment are unchanged until the value is set.
- API: a guard answers 404 on every campaign, fundraiser, organiser-application and payout route; the campaign-end and payout-run crons do nothing.
- Front: links, menu entries, cards and pages for campaigns, fundraisers and payouts disappear or answer "not found"; the sitemap lists no fundraiser.
- Dev data: a `pg_dump` of `tamiym_workshop_dev`, then campaigns, campaign orders and payouts are deleted in one transaction.
- Rejected: commenting the code out (about 280 files, breaks typecheck, lint and tests, hard to restore); deleting the code (hard to restore, the client may want it back).

## Invariants

- With the switch on, nothing changes (existing specs stay unmodified and green).
- No data is deleted by the switch itself; only the dev database is wiped, once, after a dump.
- Standard (non-campaign) orders, catalogue, design workshop and the rest of the admin keep working with the switch off.

## Implementation plan

1. Ticket and tests first (red).
2. API switch: helper, guard, controllers, crons, env docs.
3. Front switch in web, app and admin.
4. Dump then wipe the dev data.
5. Gates, independent review, ticket evidence.

## Test and observability plan

- Unit: switch helper and guard (API); front helper and hidden navigation.
- Integration/e2e: with the switch off, campaign routes answer 404 and the catalogue answers 200 (real Postgres).
- Playwright: with the switch off, no campaign link and a redirect home from `/fundraiser` (not written: it needs its own build with the switch off).

## Acceptance criteria

- [ ] With `FUNDRAISING_ENABLED=false` the campaign, fundraiser, organiser-application and payout routes answer 404 and the crons skip.
- [ ] With the switch off no link or page for campaigns, fundraisers or payouts is reachable in web, app or admin.
- [ ] With the switch on, existing specs pass unchanged.
- [ ] The dev database holds no campaign, campaign order or payout; a dump was taken first.
- [ ] Gates pass with evidence below.

## Out of scope

- Removing the code, the schema or the tables.
- Turning the feature back on (set the value to `true` or remove it).

## Design review

Plan approved by the product owner on 2026-12-21 (switch rather than commented or deleted code; dev data wiped). Blast radius: every campaign, organiser-application and payout route and page. Risk: a local `.env.local` value reaching tests or builds; `.env.test` sets the switch on and the front values live in `.env.development.local`, which builds do not read.

## Implementation reviews

Round 1, 2026-12-21, independent read-only reviewer on `b081acc..09da382`: **FAIL**. Findings and what was done:

1. `docker/Dockerfile.next` did not pass `NEXT_PUBLIC_FUNDRAISING_ENABLED`: ARG/ENV added, `ci.yml` and `release-candidate.yml` pass the repository variable `FUNDRAISING_ENABLED`, `infra/runtime/secrets/README.md` documents both variables.
2. Discounts screen still called the campaign list and offered the Campaign scope: both behind the switch.
3. Payout settings card, "Make organizer", campaign and payout counters and the organizer application stayed visible: behind the switch.
4. The Moderation menu entry led an admin without `moderation.manage` to a refusal: it now asks for that right while the switch is off.
5. Payout and campaign analytics routes still served: `payouts`, `money-metrics`, `campaigns/:id/snapshot`, `drilldowns/payouts` and `export?entity=campaigns` answer 404 (red first).
6. Admin routes were only checked anonymously: the e2e spec now signs in a super admin (19 cases).
7. Visible campaign and fundraiser wording on sign-in, landing, about and verification screens, and page descriptions: behind the switch.

Left open, business decisions for later: a campaign order still awaiting payment could be paid, and a payout job already queued would still run. Neither exists in the dev data, and nothing is in production.

Round 2, 2026-12-21, independent read-only reviewer on `cdb8ab2..c88497f` (HEAD `620b61d`): **PASS**, no blocking finding; the seven round-1 findings are fixed (read in code). Ran: `fundraising-switch.spec.ts` 18/18, `fundraising-switch.e2e-spec.ts` 19/19, the web (2) and app (3) switch tests, admin typecheck. Minor points, not fixed:

- Tests: the `campaigns/any-id/snapshot` case passes even without the guard (unknown id is already a 404); no switched-off case for `POST admin/campaigns/:id/payouts`, `.../manual-adjustment` or `POST admin/payouts/:id/approve-manual` (the guard is in place); no test for the admin screen and wording fixes.
- Admin wording still shown: site settings (page description, "Operational notes"), users (organizer sentences), notification audience, activity log filters, role permissions.
- Public site: default meta description (`apps/web/lib/metadata.ts`) and `llms.txt` still say fundraising.
- `PATCH /v1/admin/users/:id/role` can still promote an organizer (only the button is hidden).
- Before switching off an environment that holds campaigns: an active campaign cannot be ended and blocks its organizer's account deletion; restoring a suspended account can resume campaigns. An existing CAMPAIGN-scope discount would show an empty scope when edited.
- Process: the planned switched-off Playwright scenario does not exist (the real behaviour is a redirect, not a not-found page), existing specs were not replayed; the risk level "Standard" is to be reconsidered since payout routes and a cron are touched.

Round 2 fixes (branch `claude/ttw-360-review-fixes`, not re-reviewed):

- The four money routes now have switched-off cases asserting the guard's own "Not Found"; with the guards removed those four fail (checked, then restored). The `snapshot` case now asserts it too. The old `GET /v1/admin/payout-profiles` case targeted a route that does not exist and passed for nothing: replaced by the status route.
- `PATCH /v1/admin/users/:id/role` refuses `ORGANIZER` while the switch is off (unit test, red first).
- Site description and `llms.txt` drop fundraising (`fundraising-switch-discovery.test.ts`, red first).
- Admin wording hidden on site settings, users and notification audience; editing an existing CAMPAIGN discount keeps its scope option. No admin unit tests exist; these screens were not checked in a browser.
- Evidence: `admin-users` 60 tests, switch e2e 22/22, web 192/192, typecheck and lint (0 errors) for api, web, admin, `openapi:check` passes.
- Left as is: activity-log filters and role permission names (served by the API, hiding them would hide history and rights); the product questions about active campaigns on a switched-off environment; no Playwright scenario.

## Verification evidence

- API: `jest` 250 suites / 3937 tests pass (`fundraising-switch.spec.ts`: 18); `tsc` clean; `openapi:check` passes.
- App: 910 tests pass; web: 190 tests pass (both switch tests red first). Admin: typecheck clean, lint 0 errors; no unit tests exist for it.
- `test/fundraising-switch.e2e-spec.ts` (real Postgres): 7 cases pass (anonymous and signed-in customer get 404 with the switch off, catalogue still 200, list back with the switch on).
- Public site, switch off (`next dev`, port 3000): `/fundraiser`, a campaign page and the guide answer 307 to `/`; no fundraiser link on the home page, sitemap or `llms.txt`.
- Dev database: dumped to `../tamiym_workshop_dev-before-ttw360-2026-12-21.dump` (outside the repository), then 2 campaigns, 1 campaign order and 1 ledger entry deleted; 6 standard orders kept; no payout existed. Payout profiles and organiser applications were kept.
- Dev servers, switch off: `/v1/public/fundraisers` 404 and `/v1/products` 200; app `/dashboard/fundraiser` redirects to `/dashboard` and its sidebar has no Fundraiser entry; admin `/admin/campaigns`, `/admin/payouts/runs` and `/admin/moderation/campaigns` redirect, and the menu has no Campaigns entry (the test admin holds only `admins.*`, so Payouts and Orders were hidden by permission anyway).
- Not verified: the admin overview cards with an admin holding the analytics and payout rights; existing Playwright specs with the switch on.

Round 1 fixes: API `jest` 3936 pass plus the OpenAPI determinism test, which timed out in the full run and passes alone; web 190 and app 910 tests pass; typecheck clean and lint 0 errors for the three front apps; `openapi:check` passes; `test/fundraising-switch.e2e-spec.ts` 19/19. Checked live: the admin sign-in wording and the app and admin landing pages. Not checked: a Docker build, the admin discounts, settings and users screens in the browser (the test admin lacks those rights).

## Completion summary

Switch in place in the API and the three front apps, dev data wiped. Open: the Playwright run. Not hidden: campaign wording in the site's marketing descriptions, and campaign fields on the admin user, settings and analytics screens.
