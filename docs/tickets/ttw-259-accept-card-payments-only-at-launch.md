# TTW-259 — Accept card payments only at launch

**Epic:** 8 — Client review delivery  
**Status:** Done, CI not run  
**Risk:** Critical  
**Blocked by:** None  
**Blocks:** None

## Background

The client chose card payments only for launch (2026-11-24, part 2, Q9, option b). Bank transfer and USSD can settle after the 30-minute order expiry, which creates late payments (TTW-088). Paystack lets a charge restrict channels.

## Proposal

Restrict Paystack charge initialisation to the card channel, keeping the provider interface. Behind a setting so other channels can be switched on later without a deploy of code changes if possible (to confirm in design review). TTW-088 late-payment handling stays as a safety net. No Paystack call inside a DB transaction.

## Invariants

- Money uses decimals, never floats. Prices shown to the customer match what is charged.

## Implementation plan

1. Failing test: initialised charge only offers card, in NGN.
2. Implement and cover sequential and concurrent duplicate paths against real Postgres.
3. Update the payments doc.

## Test and observability plan

- Unit/component: cover the rule and its boundaries.
- Integration/e2e: real Postgres where money or stock is touched.
- Failure, retry, and concurrency: duplicate and concurrent requests.
- Logs, metrics, traces, and alerts: no PII or secrets in logs.

## Acceptance criteria

- [x] Independently observable outcome described in Proposal.
- [ ] Required quality gates pass with evidence recorded below. (diff coverage and CI: see evidence)
- [x] Contracts, migrations, observability, and documentation are updated where applicable.

## Out of scope

- Anything not named in Proposal.

## Design review

Recorded 2026-12-21, before implementation (self-review by the implementer; the independent check is the implementation review).

- One place: `PaystackTransactionClient.initialize` is the only Paystack charge initialisation (catalogue and campaign orders both go through `PaymentsService`). It sends `channels` and `currency`.
- Setting `PAYSTACK_CHANNELS` (comma-separated, default `card`), read at each call. A change needs a restart, not a deploy of code.
- Fail closed: a blank value means `card`. An unknown channel name stops the API at startup (outside `NODE_ENV=test`); the client also drops unknown names and falls back to `card`.
- Currency (added to scope, approved by the owner on 2026-12-21): send `DEFAULT_CURRENCY` (NGN). Without it Paystack charges in the account's own currency; an XOF test account would have captured money that the webhook then refuses on currency mismatch. Now Paystack refuses the initialisation and the attempt is `FAILED`.
- Money, concurrency, database: no change to amounts, the reserve/single-flight logic (TTW-012), transactions or schema. The Paystack call stays outside any DB transaction.
- Known limits: an `INITIATED` attempt created before the deploy keeps its old checkout URL until it expires (30 minutes). Settlement does not check the channel; late payments stay covered by TTW-088.

## Implementation reviews

2026-12-21, independent review (subagent, read-only, correctness and money safety): **PASS**, no blocker.
Minor points:

- E2E suite depended on the developer's local `PAYSTACK_CHANNELS`: fixed after the review (test only).
- `PAYSTACK_CHANNELS` is not listed in `infra/runtime/secrets/.env.example`: left, the default is the launch choice.
- A `PENDING` attempt made before a deploy could be reconciled with the same `Idempotency-Key` and a different body (25-45 s window): accepted, not in production.
- The "30 minutes" known limit follows `PAYMENT_ATTEMPT_TTL_MINUTES`.

## Verification evidence

2026-12-21, branch `claude/ttw-259-card-only-payments`, uncommitted.

- Red before the change: client and env-validation specs, 8 failed; `payment-card-only.e2e-spec.ts` failed (`channels` undefined).
- `pnpm --filter api test`: 250 suites, 3957 tests passed. A first run exited 1 and its cause was not captured; the rerun was fully green.
- `pnpm --filter api test:e2e -- paystack payment address-state`: 10 suites, 37 tests passed (real Postgres and Redis).
- `typecheck`: pass. `lint`: 0 errors, 14 warnings. `pnpm docs:validate`: pass. `pnpm format:check`: only the local `ROADMAP.md`.
- Manual, Paystack test account: NGN accepted; an XOF account refused NGN at initialisation (HTTP 403 `unsupported_currency`).
- `pnpm --filter api test:coverage` then `pnpm coverage:ratchet`: passed (lines 87.85%).
- `pnpm coverage:diff`: fails at 74.91% (floor 80%) against `origin/main`, 83 local commits behind; no line of this ticket is uncovered.
- Owner unticked Bank, USSD and Bank Transfer in the Paystack dashboard (their report, 2026-12-21).
- Not run: CI (nothing pushed). Real checkout page: the owner confirmed on 2026-12-21 that only card is offered (dev database, test account).

## Completion summary

Code, tests and docs done; review PASS. Committed and merged into local `main` at the owner's request, before CI. Left: push and CI, older uncovered lines that fail the diff coverage gate.
