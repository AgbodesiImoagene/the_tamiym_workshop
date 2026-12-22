# TTW-365 — Document Resend as the email provider

**Epic:** Platform
**Status:** Complete
**Risk:** Low
**Blocked by:** None
**Blocks:** None

## Background

On 2026-12-22 the product owner chose Resend for email (question Q42 of the roadmap was left to the
owner) and the development setup was switched to it by hand in a gitignored `apps/api/.env.local`.
Nothing in the repository recorded the choice, the settings or the production checklist.

## Proposal

Record, in the docs only: the decision and its cost reasoning, the development settings, the
free-plan limits, the production checklist, and the Termii warning for a future SMS OTP.

## Invariants

- No secret, key or personal address appears in the repository.
- No code, env template or infrastructure file changes.

## Implementation plan

1. `docs/07-notifications.md`: section "Email provider: Resend".
2. `docs/11-development-setup.md`: section "Email in development".
3. Index row in `docs/tickets/README.md`.

## Test and observability plan

- `pnpm docs:validate` and `prettier --check` on the touched files.

## References

- `apps/api/src/mail/mail-transport.service.ts` — SMTP transport.
- `apps/api/.env.example` — `MAIL_*` variables.
- `infra/runtime/secrets/.env.example:45` — `MAIL_PORT=587` with `MAIL_SECURE=true` (noticed, not changed).

## Acceptance criteria

- [x] A developer can send a real email from a local API using only the docs. → these are the settings used on 2026-12-22 when a sign-up code reached the owner's inbox; a from-scratch walk-through by someone else is not done.
- [x] The production checklist and the 100-a-day limit are written down. → `docs/11-development-setup.md`, `docs/07-notifications.md`.
- [x] Required quality gates pass with evidence recorded below. → docs only; `docs:validate` fails only on the unrelated line 170.

## Out of scope

- Verifying `tamiym.com` and the production key (TTW-147).
- Fixing `infra/runtime/secrets/.env.example` (port 587 with `MAIL_SECURE=true`).
- OTP by SMS.

## Design review

Docs only, no behaviour change: not required for a low-risk ticket.

## Implementation reviews

None. Low-risk documentation change with no code, env template or infrastructure edit; no independent reviewer was used.

## Verification evidence

2026-12-22, from the worktree: `pnpm docs:validate` fails only on `docs/tickets/README.md:170`
(TTW-259 state "Done"), which predates this ticket; `prettier --write` run on the four files.
Not verified: a fresh developer following the section from scratch; the vendor prices (read from
comparison pages, not from the provider's own page).

## Completion summary

2026-12-22. Resend is recorded as the email provider (decision, cost reasoning, development
settings, free-plan limit of 100 emails a day, production checklist, Termii OTP warning) in
`docs/07-notifications.md` and `docs/11-development-setup.md`. Merged into local `main`
(`e494006`), not pushed. The branch `claude/ttw-365-document-resend` and its worktree were
deleted. Follow-ups, not ticketed: verify `tamiym.com` and create the production key (TTW-147);
fix `MAIL_PORT=587` with `MAIL_SECURE=true` in `infra/runtime/secrets/.env.example`; OTP by SMS.
