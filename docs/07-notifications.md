# Notifications (Owner Alerts + User Notifications)

## Requirement

Notify business owners on key events: orders, refunds, payout changes, moderation flags.

## Event-driven model

Emit domain events and handle them asynchronously (preferred):

- `OrderPlaced`
- `PaymentConfirmed`
- `RefundInitiated`
- `RefundSucceeded`
- `PayoutInitiated`
- `PayoutSucceeded`
- `DesignFlagged`
- `CampaignCreated`
- `CampaignDisabled`

## Delivery channels (v1)

- Email to owners (recommended baseline)
- Optional: Slack webhook for instant ops notifications
- Optional: SMS for urgent events

## Email provider: Resend (TTW-365)

Decision of the product owner (2026-12-22), among Resend, Mailgun, Postmark and Amazon SES: **Resend**.

- **Why:** free up to 3,000 emails a month (100 a day); then USD 20 a month for 50,000. Planning
  figure: 1,000 users at about 20 emails a month each is 20,000 emails, inside the USD 20 plan.
  Mailgun costs more at that volume (USD 35 for 50,000). Prices are from vendor and comparison
  pages read on 2026-12-22 and may change: check the provider's pricing page before budgeting.
- **How:** plain SMTP through the existing `MAIL_*` variables (`apps/api/src/mail/`). No code
  change, and switching provider later is a change of variables only.
- **Limit to plan for:** the free plan stops at 100 emails a day. Move to the USD 20 plan before
  launch or before a day that could exceed it, or sign-up codes stop arriving.
- **Status:** development **Verified** (one sign-up code delivered to the owner of the Resend
  account on 2026-12-22, sender `onboarding@resend.dev`). Production **Not started**: needs a
  verified sending domain and a separate production key (checklist in
  `11-development-setup.md`, "Email in development").

SMS (Termii, `apps/api/src/mail/sms.service.ts`) is unchanged and **Not started** for OTP. Before
sending one-time codes by SMS, note that Termii's `generic` route (what the code uses today) is
documented by Termii as not meant for OTP or transactional messages: the `dnd` route has to be
enabled by their support, the sender ID validated, and a written Nigeria rate card obtained.
The sign-up code today goes by email only.

## Design moderation e-mails (TTW-109, TTW-394)

The owner of a design is e-mailed when an admin or an appeal resolution approves or rejects it. The rejection e-mail carries the reason an admin wrote for the owner, never the internal notes: see the customer vs internal table in `moderation/ttw-027-interim-policy.md`.

## Implementation

- Use an outbox table to guarantee delivery (transactional events).
- A worker consumes events and sends notifications.
- All notifications are templated; keep templates versioned in repo.
- Interim taxonomy, preference/consent, dead-letter replay and delivery SLO targets: `notifications/ttw-043-interim-policy.md` (TTW-043 slice 1).
