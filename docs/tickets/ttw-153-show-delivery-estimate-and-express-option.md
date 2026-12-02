# TTW-153 — Show the delivery estimate and express option at checkout

**Epic:** 8 — Client review delivery\
**Status:** Scoped\
**Risk:** Critical\
**Blocked by:** TTW-243 (one active rate per service level), client answer Q39\
**Blocks:** None

## Background

From the client review of 2026-10-21 (`revue-client/Tamiym_Workshop_Review_2026-10-21 Client reply to questions.xlsx`, sheet "Findings"). Confirm each point against current `main` before designing: the code may have moved.

- **Row 8.7, No delivery estimate at checkout, no express option** (Low, P2, 3–5 h, status "To do"): Figma shows "2-Day Express Production Available".

Client answers:

- **Q39, Express production ("2-Day Express" in Figma): a paid option at checkout?** Answer: "Yes but need to confirm SLAs with owner."

## Proposal

Decision by the user, 2026-12-02: **the customer chooses the service level at checkout**, and the admin controls
what is offered by switching a rate on or off. This ticket also covers what was first planned as TTW-304.

Recommended design (to confirm in the design review once Q39 is answered):

1. **Foundation: TTW-243.** One active rate per zone, service level and currency, so every service level of a
   zone is exactly one offer with one price. No priority to choose between rates.
2. **Closed list of service levels, not free text.** `STANDARD` and `EXPRESS`, with the English labels
   "Standard" and "Express" shown to customers. The admin picks one from a list (a typo can no longer create a
   rate nobody pays). Deciding between a database enum and a constant is part of the design review.
3. **Shipping options for an address.** A new customer endpoint, next to the order quote (and one for the
   fundraiser checkout), takes the address and the cart and returns one offer per active rate of the zone:
   service level, label, fee (brackets applied, as in the quote), delivery window, and which one is the default.
   It uses the same engine as the quote, so the fee shown is the fee charged.
4. **The quote and the order accept an optional `serviceLevel`.** Left out, it is `STANDARD`, so the current
   clients keep working. The server recomputes the fee from the chosen level and never trusts a fee sent by
   the browser. A level the zone does not offer is refused with a stable code (for example
   `SHIPPING_SERVICE_LEVEL_NOT_OFFERED`, 409). The chosen level is frozen in `shippingBreakdown`, which already
   stores `serviceLevel`, so a later price edit never changes an order.
5. **Checkout screens** (customer checkout in `apps/app`, fundraiser checkout in `apps/web`). Under the
   address: with two or more offers, a radio group "Standard 2-4 days ₦x / Express 1-2 days ₦y", Standard
   selected; with one offer, only the delivery estimate. Choosing a level re-quotes and updates the totals.
   Loading, empty, error and retry states are modelled. A state with no offer shows the existing "we don't
   deliver there" refusal.
6. **Admin.** Nothing new to build: the admin switches a rate off to stop offering that level.
   TTW-303's "Not offered to customers yet" warning is removed here, since every level becomes offerable.

What Q39 can change: the Figma says "2-Day Express **Production**". If the owner means faster production (not
faster carrier delivery) with its own SLA and price, the price is probably a surcharge on the order, not a
zone shipping rate. The offer mechanism above still carries it if the owner prices it per zone; otherwise a
separate "production option" on the order is needed, which changes this design. This is the question to ask
before coding.

Rejected: a free-text service level typed by the admin and shown as is; choosing through priority; trusting the
fee computed by the browser; changing the order total after payment starts.

## Invariants

- Behaviour outside this ticket stays unchanged.

## Implementation plan

1. Start `codex/ttw-153-show-delivery-estimate-and-express-optio` from current `main`, in its own worktree.
2. Confirm the finding against the current code, and update this ticket if it moved.
3. Record the design review below before implementing, as `AGENTS.md` requires for this risk level.
4. Write the tests first and show them failing for the right reason.
5. Implement the proposal in small steps. Record any deviation here.
6. Update Swagger and regenerate contracts with `pnpm openapi:generate` if an endpoint or DTO changed.
7. Run the gates, record exact results below, and obtain the independent review for this risk level.

## Test and observability plan

- Unit and integration, real Postgres: the options list equals what the quote charges for each level; a level
  that is switched off is not offered and is refused (409); a fee sent by the browser is ignored; the order keeps
  the level and fee it was created with after a price edit; sequential and concurrent duplicate orders (money is
  critical risk).
- Playwright: choose express and see the estimate and price change, on both checkouts.
- Logs, metrics, traces, and alerts: nothing new unless the design review asks for it. No tokens, cookies, PII or provider secrets in logs.

## References

- `apps/app/app/dashboard/checkout/page.tsx` — row 8.7
- `AGENTS.md`, `CLAUDE.md` — workflow and technical rules.
- `docs/tickets/ROADMAP.md` — order, batches and open client decisions.

## Acceptance criteria

- [ ] A customer sees when an order will arrive before paying.
- [ ] Every visible control works, in English, with theme tokens only. The journey was played end to end, and Playwright coverage is updated.
- [ ] Swagger, shared contracts, migrations and docs are updated where applicable.
- [ ] Required quality gates pass, with evidence recorded below.

## Out of scope

- Other rows of the client review: each has its own ticket in `docs/tickets/ROADMAP.md`.

## Design review

Pending.

## Implementation reviews

Pending.

## Verification evidence

Pending implementation.

## Completion summary

Pending implementation.
