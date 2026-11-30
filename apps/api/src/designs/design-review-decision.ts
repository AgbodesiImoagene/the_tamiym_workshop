/**
 * TTW-286: the automatic decision a save of a design document leads to. Pure, no database.
 */
import { ModerationStatus } from '../generated/prisma/enums';
import {
  aiReasonCodesForOutcome,
  isAdverseOutcome,
  MODERATION_REASON,
} from '../moderation/moderation.constants';
import { sameDocument, sameScreenableContent } from './design-content-compare';

const STATUS_SEVERITY: Record<ModerationStatus, number> = {
  [ModerationStatus.APPROVED]: 0,
  [ModerationStatus.PENDING]: 1,
  [ModerationStatus.FLAGGED]: 2,
  [ModerationStatus.REJECTED]: 3,
};

/** The stricter of two moderation statuses (APPROVED < PENDING < FLAGGED < REJECTED). */
export function stricterStatus(
  current: ModerationStatus,
  incoming: ModerationStatus,
): ModerationStatus {
  return STATUS_SEVERITY[incoming] > STATUS_SEVERITY[current]
    ? incoming
    : current;
}

export interface Screening {
  moderationStatus: ModerationStatus;
  moderationNotes: string;
  maxScore: number;
}

/** The design when the save read it, before the screening. */
export interface DesignAsRead {
  status: ModerationStatus;
  humanDecisionId: string | null;
}

/** The design under the row lock, at the time of the write. */
export interface DesignAsLocked extends DesignAsRead {
  designData: unknown;
  underReview: boolean;
}

/**
 * The decision to record, or null when the save leaves status, decisions and appeals as they
 * are.
 */
export function decisionAfterSave(
  read: DesignAsRead,
  current: DesignAsLocked,
  designData: unknown,
  screening: Screening,
) {
  if (sameDocument(current.designData, designData)) return null;
  const sameContent = sameScreenableContent(current.designData, designData);
  const adverse = isAdverseOutcome(current.status);
  // A verdict stands when no text and no image changed.
  if (adverse && sameContent) return null;

  // A decision taken during the screening stands too, unless the content changed and the
  // screening of it is stricter than what was decided about the earlier content.
  const movedMeanwhile =
    current.status !== read.status ||
    current.humanDecisionId !== read.humanDecisionId;
  const screeningIsStricter =
    !sameContent &&
    stricterStatus(current.status, screening.moderationStatus) !==
      current.status;
  if (movedMeanwhile && (adverse || sameContent) && !screeningIsStricter) {
    return null;
  }

  const outcome = current.underReview
    ? stricterStatus(
        current.status === ModerationStatus.FLAGGED
          ? ModerationStatus.FLAGGED
          : ModerationStatus.PENDING,
        screening.moderationStatus,
      )
    : screening.moderationStatus;
  const held = outcome !== screening.moderationStatus;
  const notes = held
    ? `Held for human review (screening answered ${screening.moderationStatus})`
    : screening.moderationNotes;
  return {
    outcome,
    notes,
    maxScore: screening.maxScore,
    reasonCodes: held
      ? [MODERATION_REASON.SYSTEM_REVIEW_REQUIRED]
      : aiReasonCodesForOutcome(outcome, notes),
  };
}
