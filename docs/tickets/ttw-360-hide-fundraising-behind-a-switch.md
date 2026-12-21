# TTW-360 — Hide campaigns and fundraiser behind one switch

**Epic:** Delivery — client priorities  
**Status:** In review  
**Risk:** Standard  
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
- Playwright: with the switch off, no campaign link and a not-found page on `/fundraiser`.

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

Not done yet.

## Verification evidence

- API: `jest` 250 suites / 3937 tests pass (`fundraising-switch.spec.ts`: 18); `tsc` clean; `openapi:check` passes.
- App: 910 tests pass; web: 190 tests pass (both switch tests red first). Admin: typecheck clean, lint 0 errors; no unit tests exist for it.
- `test/fundraising-switch.e2e-spec.ts` (real Postgres): 7 cases pass (anonymous and signed-in customer get 404 with the switch off, catalogue still 200, list back with the switch on).
- Public site, switch off (`next dev`, port 3000): `/fundraiser`, a campaign page and the guide answer 307 to `/`; no fundraiser link on the home page, sitemap or `llms.txt`.
- Dev database: dumped to `../tamiym_workshop_dev-before-ttw360-2026-12-21.dump` (outside the repository), then 2 campaigns, 1 campaign order and 1 ledger entry deleted; 6 standard orders kept; no payout existed. Payout profiles and organiser applications were kept.
- Dev servers, switch off: `/v1/public/fundraisers` 404 and `/v1/products` 200; app `/dashboard/fundraiser` redirects to `/dashboard` and its sidebar has no Fundraiser entry; admin `/admin/campaigns`, `/admin/payouts/runs` and `/admin/moderation/campaigns` redirect, and the menu has no Campaigns entry (the test admin holds only `admins.*`, so Payouts and Orders were hidden by permission anyway).
- Not verified: the admin overview cards with an admin holding the analytics and payout rights; existing Playwright specs with the switch on.

## Completion summary

Switch in place in the API and the three front apps, dev data wiped. Open: the Playwright run, the independent review. Not hidden: campaign wording in the site's marketing descriptions, and campaign fields on the admin user, settings and analytics screens.
