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

| Rule                    | Value                                                                                           |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| Window                  | 14 days from `decision.createdAt`                                                               |
| Active appeals          | At most one `PENDING` appeal per decision (DB partial unique index)                             |
| Who may appeal          | Subject owner only                                                                              |
| Statement               | Required; max 2000 characters                                                                   |
| Evidence binary uploads | Deferred (not in slice 1)                                                                       |
| Withdraw                | Allowed while status is `PENDING`                                                               |
| Upheld appeal           | Final: the decision that upheld it cannot be appealed again (TTW-393, product owner 2026-12-24) |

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

| Owner action or event                                                          | Effect                                                                                 |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Save with an unchanged document                                                | No decision, no status change, appeals kept                                            |
| Verdict in force, no text or image changed                                     | Document saved; no decision, status and appeals kept (exception below)                 |
| `REJECTED`, a text or image changed                                            | `PENDING` for an admin (or `FLAGGED` / `REJECTED` if screening says so)                |
| `FLAGGED`, a text or image changed                                             | Stays `FLAGGED` (or `REJECTED` if screening says so)                                   |
| `FLAGGED`, only which texts are printed changed, and screening says `REJECTED` | `REJECTED` recorded, appeals withdrawn (TTW-287, to be confirmed by the owner)         |
| Later saves while no person has approved                                       | Never `APPROVED` automatically (`SYSTEM_REVIEW_REQUIRED` when an approval was held)    |
| Duplicate a `REJECTED` or `FLAGGED` design                                     | The copy gets the same verdict (`SYSTEM_RESUBMIT`), no e-mail, its own appeal window   |
| Duplicate a design waiting for a person after a verdict                        | The copy is `PENDING` and cannot be approved automatically                             |
| Rejected, then changed or copied, not approved since                           | Cannot be quoted or ordered, standard or campaign (`DESIGN_REJECTED`)                  |
| A person decides while a save is being screened                                | The decision stands, unless content or printed texts changed and screening is stricter |
| A person approves while changed content is screened                            | The save is screened as one made after the approval                                    |

A design is **under review** while, among its decisions that are adverse, made by a person or marked `SYSTEM_REVIEW_REQUIRED`, the latest is not `APPROVED`. An admin or appeal approval ends it.

A **rejection is unlifted** while, among its rejections, the approvals made by a person and the marks `SYSTEM_REJECTION_HELD` (copies), the latest is a rejection or such a mark. Only an admin approval, or an appeal resolved to `APPROVED`, lifts it: a flag or a refused appeal does not (product owner, 2026-11-30). Standard and campaign quotes and orders apply this to every design whose status is not `APPROVED`.

A text or image change is judged on the words of text layers and the uploads of image layers, by side; place, size, colour and order do not count. Any other difference in words or uploads counts, even one the print shop would not see: it can make a `REJECTED` design `PENDING`, and the ordering rule above is what keeps it from being ordered.

The status is decided in the write transaction with the design row locked, after screening. Every design decision and appeal resolution locks the design before its appeals.

Not covered: the same content created again as a new design; other `PENDING` and `FLAGGED` designs remain orderable (client decision Q28). These rules are about saving the design document: a new thumbnail can still only tighten a status (TTW-237), so the Save button can send an unchanged approved design back to `PENDING` while screening is off.

## Designs: which texts are screened (TTW-287)

The automatic screening reads exactly the texts the print copy of an order keeps (`printableTextsOf`, same selection as `buildDesignSnapshot`): every accepted spelling of a text layer; the legacy `layers` list when `fabricJson.objects` has nothing to print; no hidden layer; blank texts left out. Every side of the saved document is read, even one the product does not have today.

A hidden text, or a legacy list beside a printable `fabricJson`, is not screened while it stays unprintable; the save that makes it printable screens it. Until then it stays readable in the raw design data a share link returns. The result of that screening counts like one of changed words, even under a verdict when it is stricter than the current status, and over a decision a person takes during that screening. With AI screening off, or when the AI call fails, that screening answers `PENDING`: it never tightens a verdict (a flagged design records nothing, keeps its appeal, stays orderable, and those words are not screened again until the printed texts or the content change), but it replaces an approval given during the save. Nothing is stricter than `REJECTED`: showing words on a rejected design records nothing and keeps its pending appeal, so the admin resolving it must read the current document. Designs screened before TTW-287 are not screened again until they change.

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

**Design rejection e-mail (TTW-394, product owner 2026-12-24).** When an admin rejects a design, the admin writes a reason for the owner in a field of its own (`reasonForOwner`, required, at most 500 characters, plain wording: no scores, decimal numbers or category labels, refused with a 400 otherwise). It is stored as the decision's `customerExplanation` and printed in the rejection e-mail ("Reason from our team"), escaped, with the sentence that the owner can appeal within 14 days. The internal `notes` (`internalEvidence`, `moderationNotes`) never go to the owner. An appeal resolved to `REJECTED` shows its own customer explanation when it has one, without the appeal sentence. Media rejections and flags send no e-mail.

## Legacy backfill

Migration inserts one `LEGACY_BACKFILL` / `SYSTEM` decision per existing `Design`, `MediaAsset`, and `Campaign` using current projection fields. Customer explanation is generic; `internalEvidence` is `{ "source": "legacy_backfill" }`.

## Deferred (later slices)

- Formal legal / T&S sign-off of taxonomy and SLAs
- Evidence binary uploads (TTW-021-safe references)
- `ESCALATED` workflow and SLA jobs
- Playwright customer/admin UI journeys
- Notification receipts via TTW-043
