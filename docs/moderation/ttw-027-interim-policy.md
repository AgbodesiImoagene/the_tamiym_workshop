# TTW-027 — Content moderation & appeals (interim v1)

**Policy version:** `content-moderation-policy/v1-interim-2026-08-20`\
**Status:** Engineering interim — approved for implementation; formal legal / trust-and-safety / privacy sign-off still required before production go-live claims.

This matrix is the working source of truth for immutable decisions, owner appeals, projection updates, and customer-safe copy in slice 1.

## Appealability

| Outcome (latest decision for subject) | Appealable? | Notes                              |
| ------------------------------------- | ----------- | ---------------------------------- |
| `REJECTED`                            | Yes         | Within appeal window               |
| `FLAGGED`                             | Yes         | Within appeal window               |
| `APPROVED`                            | No          |                                    |
| `PENDING`                             | No          | Human queue / provider unavailable |

## Appeal window and cardinality

| Rule                    | Value                                                               |
| ----------------------- | ------------------------------------------------------------------- |
| Window                  | 14 days from `decision.createdAt`                                   |
| Active appeals          | At most one `PENDING` appeal per decision (DB partial unique index) |
| Who may appeal          | Subject owner only                                                  |
| Statement               | Required; max 2000 characters                                       |
| Evidence binary uploads | Deferred (not in slice 1)                                           |
| Withdraw                | Allowed while status is `PENDING`                                   |

## Ownership

| Subject type | Owner field                            |
| ------------ | -------------------------------------- |
| `DESIGN`     | `Design.userId`                        |
| `MEDIA`      | First linked `DesignAsset.ownerUserId` |
| `CAMPAIGN`   | `Campaign.organizerId`                 |

## Content edit / new automated decision

When content is edited or a new AI decision is recorded for the same `subjectType` + `subjectId`, all `PENDING` appeals for that subject are auto-`WITHDRAWN`. For designs, the next section says when a save counts as an edit.

## Designs: saving and copying under a verdict (TTW-286)

Product owner decisions of 2026-11-30. `REJECTED` and `FLAGGED` are verdicts against a design.

| Owner action or event                                   | Effect                                                                               |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Save with an unchanged document                         | No decision, no status change, appeals kept                                          |
| Verdict in force, no text or image changed              | Document saved; no decision, status and appeals kept                                 |
| `REJECTED`, a text or image changed                     | `PENDING` for an admin (or `FLAGGED` / `REJECTED` if screening says so)              |
| `FLAGGED`, a text or image changed                      | Stays `FLAGGED` (or `REJECTED` if screening says so)                                 |
| Later saves while no person has approved                | Never `APPROVED` automatically (`SYSTEM_REVIEW_REQUIRED` when an approval was held)  |
| Duplicate a `REJECTED` or `FLAGGED` design              | The copy gets the same verdict (`SYSTEM_RESUBMIT`), no e-mail, its own appeal window |
| Duplicate a design waiting for a person after a verdict | The copy is `PENDING` and cannot be approved automatically                           |
| Rejected, then changed or copied, not approved since    | Cannot be quoted or ordered, standard or campaign (`DESIGN_REJECTED`)                |
| A person decides while a save is being screened         | The decision stands, unless the content changed and the screening is stricter        |
| A person approves while changed content is screened     | The save is screened as one made after the approval                                  |

A design is **under review** while, among its decisions that are adverse, made by a person or marked `SYSTEM_REVIEW_REQUIRED`, the latest is not `APPROVED`. An admin or appeal approval ends it.

A **rejection is unlifted** while, among its rejections, the approvals made by a person and the marks `SYSTEM_REJECTION_HELD` (copies), the latest is a rejection or such a mark. Only an admin approval, or an appeal resolved to `APPROVED`, lifts it: a flag or a refused appeal does not (product owner, 2026-11-30). Standard and campaign quotes and orders apply this to every design whose status is not `APPROVED`.

A text or image change is judged on the words of text layers and the uploads of image layers, by side; place, size, colour and order do not count. Any other difference in words or uploads counts, even one the print shop would not see: it can make a `REJECTED` design `PENDING`, and the ordering rule above is what keeps it from being ordered.

The status is decided in the write transaction with the design row locked, after screening. Every design decision and appeal resolution locks the design before its appeals.

Not covered: the same content created again as a new design; other `PENDING` and `FLAGGED` designs remain orderable (client decision Q28). These rules are about saving the design document: a new thumbnail can still only tighten a status (TTW-237), so the Save button can send an unchanged approved design back to `PENDING` while screening is off.

## Availability while an appeal is pending

| Surface                      | Behaviour                                                                |
| ---------------------------- | ------------------------------------------------------------------------ |
| Design public share          | Still requires `APPROVED` only (TTW-026); pending appeal does not unlock |
| Media / campaign sellability | Pending appeal does **not** make content public or sellable              |

## Admin resolution

| Resolution   | Effect                                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------------------- |
| `UPHELD`     | Append new decision with the **same outcome** as the challenged decision; reason `APPEAL_UPHELD`         |
| `OVERTURNED` | Append new decision; outcome `APPROVED` by default, or DTO `status` if `APPROVED`\|`REJECTED`\|`FLAGGED` |

Never mutate the challenged decision row. Resolution actor kind is `APPEAL_RESOLUTION`.

### Reviewer independence

If the challenged decision has `actorKind === ADMIN` and `actorUserId` is set, the resolver must not equal that `actorUserId` (HTTP 403).

## Reason codes (string array)

`AI_APPROVE`, `AI_FLAG`, `AI_REJECT`, `AI_UNAVAILABLE`, `AI_NO_CONTENT`, `ADMIN_APPROVE`, `ADMIN_REJECT`, `ADMIN_FLAG`, `LEGACY_BACKFILL`, `APPEAL_UPHELD`, `APPEAL_OVERTURNED`, `SYSTEM_RESUBMIT`, `SYSTEM_REVIEW_REQUIRED`, `SYSTEM_REJECTION_HELD`

## Model version

For AI actors: `omni-moderation-latest`.

## Customer vs internal fields

| Field                 | Audience   | Contents                                                                                                            |
| --------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------- |
| `customerExplanation` | Owner/API  | Safe generic copy only; never AI scores or internal notes                                                           |
| `internalEvidence`    | Admin only | Notes, optional `maxScore`, structured evidence                                                                     |
| Projection notes      | Internal   | `moderationNotes` mirrors internal notes; campaigns set `rejectionReason` from customer explanation when `REJECTED` |

## Legacy backfill

Migration inserts one `LEGACY_BACKFILL` / `SYSTEM` decision per existing `Design`, `MediaAsset`, and `Campaign` using current projection fields. Customer explanation is generic; `internalEvidence` is `{ "source": "legacy_backfill" }`.

## Deferred (later slices)

- Formal legal / T&S sign-off of taxonomy and SLAs
- Evidence binary uploads (TTW-021-safe references)
- `ESCALATED` workflow and SLA jobs
- Playwright customer/admin UI journeys
- Notification receipts via TTW-043
