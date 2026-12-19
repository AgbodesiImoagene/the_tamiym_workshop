# TTW-140 — Add the admin button to resume a paused campaign

**Epic:** 8 — Client review delivery\
**Status:** In progress\
**Risk:** Low\
**Blocked by:** client decision on Q23 and Q25\
**Blocks:** None

## Background

> Check first that the client kept fundraising before launch (Q23, Q25). If it moved, this ticket waits.

From the client review of 2026-10-21 (`revue-client/Tamiym_Workshop_Review_2026-10-21 Client reply to questions.xlsx`, sheet "Findings"). Confirm each point against current `main` before designing: the code may have moved.

- **Row 6.10, Admins cannot resume a paused campaign** (Low, P1, 1–2 h, status "To do"): The route exists, the button does not.

## Proposal

- Add the button, calling `POST /v1/admin/campaigns/{id}/resume`, and show readiness errors.

## Invariants

- Behaviour outside this ticket stays unchanged.

## Implementation plan

1. Start `codex/ttw-140-add-campaign-resume-button` from current `main`, in its own worktree.
2. Confirm the finding against the current code, and update this ticket if it moved.
3. Write the tests first and show them failing for the right reason.
4. Implement the proposal in small steps. Record any deviation here.
5. Run the gates, record exact results below, and obtain the independent review for this risk level.

## Test and observability plan

- Playwright: pause then resume a campaign.
- Logs, metrics, traces, and alerts: nothing new unless the design review asks for it. No tokens, cookies, PII or provider secrets in logs.

## References

- `POST /v1/admin/campaigns/{id}/resume not called` — row 6.10
- `AGENTS.md`, `CLAUDE.md` — workflow and technical rules.
- `docs/tickets/ROADMAP.md` — order, batches and open client decisions.

## Acceptance criteria

- [ ] An admin can resume a paused campaign from the screen.
- [ ] Every visible control works, in English, with theme tokens only. The journey was played end to end, and Playwright coverage is updated.
- [ ] Required quality gates pass, with evidence recorded below.

## Out of scope

- Other rows of the client review: each has its own ticket in `docs/tickets/ROADMAP.md`.

## Design review

Low risk: a button on the existing `POST /admin/campaigns/:id/resume` route. No API, schema or contract change. Readiness errors already come back as the first blocker message and are shown under the controls.

## Implementation reviews

Independent review (separate reviewer, read-only, 2026-12-19): PASS. Nits only, all fixed afterwards: the Extend date field now has a minimum date (tomorrow, UTC), a help text says the campaign runs to the end of the chosen day in UTC, and the messages use `role=status` and `role=alert`.

## Verification evidence

- `pnpm --filter admin typecheck`: clean. `pnpm --filter admin lint`: 0 errors.
- Playwright `tests/e2e/admin/campaign-resume.comprehensive.spec.ts` (`--project=setup --project=chromium-admin`): passed. It checks that an active campaign shows no Resume button and shows Extend.
- Replayed by hand on the dev database (browser, admin console): campaign set to PAUSED, `Resume campaign` appeared, click gave "Campaign resumed." and the status went back to ACTIVE.
- The PAUSED then resume journey is written in `campaign-lifecycle.comprehensive.spec.ts` on a new seeded campaign but was run green on a throwaway database (see TTW-141). Earlier note: the PAUSED then resume journey was not automated. The seeded e2e campaign has no approved design on its offer, so it fails the resume readiness check ("Every offer must include an owned design.") and could not be put back after a test. Fix later by seeding a ready campaign.

## Completion summary

Done: `Resume campaign` button on the admin campaign page, shown only when the campaign is PAUSED; success and error messages (readiness blocker text) are shown. Files: `apps/admin/lib/dashboard.ts`, `apps/admin/app/admin/campaigns/[id]/page.tsx`. Left: automated paused-to-active e2e (needs a seeded campaign that passes readiness); independent review.
