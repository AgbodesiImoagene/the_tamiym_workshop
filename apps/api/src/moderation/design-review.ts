/**
 * TTW-286: what the immutable decisions of a design say about it. The decisions are the only
 * record: no column holds it.
 */
import type { Prisma } from '../generated/prisma/client';
import {
  ModerationActorKind,
  ModerationStatus,
  ModerationSubjectType,
} from '../generated/prisma/enums';
import { MODERATION_REASON } from './moderation.constants';

export type DecisionReader = Pick<
  Prisma.TransactionClient,
  'moderationDecision'
>;

const BY_A_PERSON = [
  ModerationActorKind.ADMIN,
  ModerationActorKind.APPEAL_RESOLUTION,
];

function latestOfDesign(
  reader: DecisionReader,
  designId: string,
  anyOf: Prisma.ModerationDecisionWhereInput[],
) {
  return reader.moderationDecision.findFirst({
    where: {
      subjectType: ModerationSubjectType.DESIGN,
      subjectId: designId,
      OR: anyOf,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, outcome: true, reasonCodes: true },
  });
}

/**
 * True while a verdict against the design has not been lifted by a person: among the
 * decisions that are adverse, made by a person or marked "review required", the latest is not
 * an approval.
 */
export async function isHeldForReview(
  reader: DecisionReader,
  designId: string,
): Promise<boolean> {
  const latest = await latestOfDesign(reader, designId, [
    {
      outcome: { in: [ModerationStatus.REJECTED, ModerationStatus.FLAGGED] },
    },
    { actorKind: { in: BY_A_PERSON } },
    { reasonCodes: { has: MODERATION_REASON.SYSTEM_REVIEW_REQUIRED } },
  ]);
  return !!latest && latest.outcome !== ModerationStatus.APPROVED;
}

/**
 * True while no person has approved a rejected design: the latest of the rejections, the
 * approvals made by a person and the copies of a rejected design is a rejection or such a
 * copy. A flag or a refused appeal lifts nothing. Such a design cannot be ordered unless its
 * status is `APPROVED`.
 */
export async function hasUnliftedRejection(
  reader: DecisionReader,
  designId: string,
): Promise<boolean> {
  const latest = await latestOfDesign(reader, designId, [
    { outcome: ModerationStatus.REJECTED },
    { actorKind: { in: BY_A_PERSON }, outcome: ModerationStatus.APPROVED },
    { reasonCodes: { has: MODERATION_REASON.SYSTEM_REJECTION_HELD } },
  ]);
  return (
    !!latest &&
    (latest.outcome === ModerationStatus.REJECTED ||
      latest.reasonCodes.includes(MODERATION_REASON.SYSTEM_REJECTION_HELD))
  );
}

/** The latest decision a person took on the design, to tell whether one arrived meanwhile. */
export async function latestHumanDecisionId(
  reader: DecisionReader,
  designId: string,
): Promise<string | null> {
  const latest = await latestOfDesign(reader, designId, [
    { actorKind: { in: BY_A_PERSON } },
  ]);
  return latest?.id ?? null;
}
