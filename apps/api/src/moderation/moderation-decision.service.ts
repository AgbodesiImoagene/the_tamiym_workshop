import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import {
  ModerationActorKind,
  ModerationAppealStatus,
  ModerationStatus,
  ModerationSubjectType,
  NotificationChannel,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import {
  OUTBOX_EVENT_DESIGN_MODERATION_APPROVED,
  OUTBOX_EVENT_DESIGN_MODERATION_REJECTED,
} from '../mail/mail-outbox-templates';
import { NotificationDispatchService } from '../notifications/notification-dispatch.service';
import {
  APPEAL_STATEMENT_MAX_CHARS,
  APPEAL_WINDOW_MS,
  MODERATION_AI_MODEL_VERSION,
  MODERATION_POLICY_VERSION,
  MODERATION_REASON,
  adminReasonCodesForOutcome,
  aiReasonCodesForOutcome,
  customerExplanationForOutcome,
  normalizeOwnerReason,
  isAdverseOutcome,
  type ModerationReasonCode,
} from './moderation.constants';
import {
  hasUnliftedRejection,
  isHeldForReview,
  latestHumanDecisionId,
} from './design-review';

export type RecordDecisionInput = {
  subjectType: ModerationSubjectType;
  subjectId: string;
  outcome: ModerationStatus;
  actorKind: ModerationActorKind;
  actorUserId?: string | null;
  reasonCodes: ModerationReasonCode[] | string[];
  revisionHash?: string | null;
  policyVersion?: string;
  modelVersion?: string | null;
  customerExplanation?: string | null;
  internalEvidence?: Prisma.InputJsonValue | null;
  supersedesDecisionId?: string | null;
  /**
   * When true (default for content edits / new AI decisions), withdraw all
   * PENDING appeals for this subject before inserting the new decision.
   */
  withdrawPendingAppeals?: boolean;
};

export type ResolveAppealInput = {
  resolution: 'UPHELD' | 'OVERTURNED';
  status?: ModerationStatus;
  notes?: string;
  customerExplanation?: string;
};

type Tx = Prisma.TransactionClient;

@Injectable()
export class ModerationDecisionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationDispatchService,
  ) {}

  async recordDecision(input: RecordDecisionInput) {
    return this.prisma.$transaction((tx) => this.recordDecisionInTx(tx, input));
  }

  /**
   * TTW-286: lock a design until the transaction ends and read what a new decision depends
   * on.
   */
  async lockDesignReviewInTx(tx: Tx, designId: string) {
    await this.lockDesignRow(tx, designId);
    const design = await tx.design.findUnique({
      where: { id: designId },
      select: {
        moderationStatus: true,
        designData: true,
        thumbnailUrl: true,
      },
    });
    if (!design) return null;
    const adverse = isAdverseOutcome(design.moderationStatus);
    return {
      status: design.moderationStatus,
      designData: design.designData,
      thumbnailUrl: design.thumbnailUrl,
      underReview: adverse || (await isHeldForReview(tx, designId)),
      rejectionUnlifted:
        design.moderationStatus === ModerationStatus.REJECTED ||
        (await hasUnliftedRejection(tx, designId)),
      humanDecisionId: await latestHumanDecisionId(tx, designId),
    };
  }

  /** TTW-286: read before a screening, to see afterwards whether a person decided meanwhile. */
  latestHumanDesignDecisionId(designId: string) {
    return latestHumanDecisionId(this.prisma, designId);
  }

  private async lockDesignRow(tx: Tx, designId: string) {
    await tx.$queryRaw`SELECT id FROM designs WHERE id = ${designId} FOR UPDATE`;
  }

  async recordDecisionInTx(tx: Tx, input: RecordDecisionInput) {
    // TTW-286: every writer takes the design first, then its appeals, so that two decisions
    // on one design wait for each other instead of deadlocking.
    if (input.subjectType === ModerationSubjectType.DESIGN) {
      await this.lockDesignRow(tx, input.subjectId);
    }
    const policyVersion = input.policyVersion ?? MODERATION_POLICY_VERSION;
    const modelVersion =
      input.modelVersion !== undefined
        ? input.modelVersion
        : input.actorKind === ModerationActorKind.AI
          ? MODERATION_AI_MODEL_VERSION
          : null;

    const customerExplanation = customerExplanationForOutcome(
      input.outcome,
      input.customerExplanation,
    );

    if (input.withdrawPendingAppeals !== false) {
      await this.withdrawPendingAppealsForSubject(
        tx,
        input.subjectType,
        input.subjectId,
      );
    }

    const decision = await tx.moderationDecision.create({
      data: {
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        revisionHash: input.revisionHash ?? null,
        outcome: input.outcome,
        actorKind: input.actorKind,
        actorUserId: input.actorUserId ?? null,
        policyVersion,
        modelVersion,
        reasonCodes: [...input.reasonCodes],
        customerExplanation,
        internalEvidence:
          input.internalEvidence === undefined
            ? undefined
            : input.internalEvidence === null
              ? Prisma.JsonNull
              : input.internalEvidence,
        supersedesDecisionId: input.supersedesDecisionId ?? null,
      },
    });

    await this.queueDesignDecisionEmail(tx, input, decision.id);
    await this.applyProjection(tx, input, customerExplanation);

    return decision;
  }

  /**
   * Record an AI screening outcome with standard reason codes and safe copy.
   */
  async recordAiDecision(
    input: Omit<
      RecordDecisionInput,
      'actorKind' | 'reasonCodes' | 'modelVersion'
    > & {
      notes?: string | null;
      maxScore?: number | null;
      reasonCodes?: ModerationReasonCode[] | string[];
    },
  ) {
    return this.prisma.$transaction((tx) =>
      this.recordAiDecisionInTx(tx, input),
    );
  }

  async recordAiDecisionInTx(
    tx: Tx,
    input: Omit<
      RecordDecisionInput,
      'actorKind' | 'reasonCodes' | 'modelVersion'
    > & {
      notes?: string | null;
      maxScore?: number | null;
      reasonCodes?: ModerationReasonCode[] | string[];
    },
  ) {
    const reasonCodes =
      input.reasonCodes ??
      aiReasonCodesForOutcome(input.outcome, input.notes ?? null);
    const internalEvidence: Prisma.InputJsonValue = {
      notes: input.notes ?? null,
      ...(input.maxScore !== undefined && input.maxScore !== null
        ? { maxScore: input.maxScore }
        : {}),
    };
    return this.recordDecisionInTx(tx, {
      ...input,
      actorKind: ModerationActorKind.AI,
      reasonCodes,
      modelVersion: MODERATION_AI_MODEL_VERSION,
      internalEvidence,
      customerExplanation:
        input.customerExplanation ??
        customerExplanationForOutcome(input.outcome),
    });
  }

  async recordAdminDecision(
    input: Omit<
      RecordDecisionInput,
      'actorKind' | 'reasonCodes' | 'modelVersion'
    > & {
      notes?: string | null;
      reasonCodes?: ModerationReasonCode[] | string[];
    },
  ) {
    return this.prisma.$transaction((tx) =>
      this.recordAdminDecisionInTx(tx, input),
    );
  }

  async recordAdminDecisionInTx(
    tx: Tx,
    input: Omit<
      RecordDecisionInput,
      'actorKind' | 'reasonCodes' | 'modelVersion'
    > & {
      notes?: string | null;
      reasonCodes?: ModerationReasonCode[] | string[];
    },
  ) {
    const reasonCodes =
      input.reasonCodes ?? adminReasonCodesForOutcome(input.outcome);
    // TTW-391: no notes given (undefined) leaves the notes already stored on the subject as they
    // are; only an explicit null clears them.
    const internalEvidence: Prisma.InputJsonValue =
      input.notes === undefined ? {} : { notes: input.notes };
    return this.recordDecisionInTx(tx, {
      ...input,
      actorKind: ModerationActorKind.ADMIN,
      reasonCodes,
      modelVersion: null,
      internalEvidence,
      withdrawPendingAppeals: input.withdrawPendingAppeals ?? true,
    });
  }

  async createAppeal(
    ownerUserId: string,
    decisionId: string,
    statement: string,
  ) {
    const trimmed = statement?.trim() ?? '';
    if (!trimmed) {
      throw new BadRequestException('statement is required');
    }
    if (trimmed.length > APPEAL_STATEMENT_MAX_CHARS) {
      throw new BadRequestException(
        `statement must be at most ${APPEAL_STATEMENT_MAX_CHARS} characters`,
      );
    }

    const decision = await this.prisma.moderationDecision.findUnique({
      where: { id: decisionId },
    });
    if (!decision) {
      throw new NotFoundException('Decision not found');
    }

    await this.assertOwner(
      ownerUserId,
      decision.subjectType,
      decision.subjectId,
    );

    const latest = await this.prisma.moderationDecision.findFirst({
      where: {
        subjectType: decision.subjectType,
        subjectId: decision.subjectId,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!latest || latest.id !== decision.id) {
      throw new BadRequestException(
        'Only the latest decision for this content can be appealed',
      );
    }

    if (
      decision.outcome !== ModerationStatus.REJECTED &&
      decision.outcome !== ModerationStatus.FLAGGED
    ) {
      throw new BadRequestException(
        'Only REJECTED or FLAGGED decisions can be appealed',
      );
    }

    const ageMs = Date.now() - decision.createdAt.getTime();
    if (ageMs > APPEAL_WINDOW_MS) {
      throw new BadRequestException('Appeal window has expired');
    }

    const existingPending = await this.prisma.moderationAppeal.findFirst({
      where: { decisionId, status: ModerationAppealStatus.PENDING },
    });
    if (existingPending) {
      throw new ConflictException(
        'An active appeal already exists for this decision',
      );
    }

    try {
      return await this.prisma.moderationAppeal.create({
        data: {
          decisionId,
          ownerUserId,
          statement: trimmed,
          policyVersion: MODERATION_POLICY_VERSION,
          status: ModerationAppealStatus.PENDING,
        },
        include: {
          decision: {
            select: {
              id: true,
              subjectType: true,
              subjectId: true,
              outcome: true,
              reasonCodes: true,
              customerExplanation: true,
              policyVersion: true,
              createdAt: true,
            },
          },
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException(
          'An active appeal already exists for this decision',
        );
      }
      throw err;
    }
  }

  async withdrawAppeal(ownerUserId: string, appealId: string) {
    const appeal = await this.prisma.moderationAppeal.findUnique({
      where: { id: appealId },
    });
    if (!appeal) {
      throw new NotFoundException('Appeal not found');
    }
    if (appeal.ownerUserId !== ownerUserId) {
      throw new ForbiddenException('Access denied');
    }
    if (appeal.status !== ModerationAppealStatus.PENDING) {
      throw new BadRequestException('Only PENDING appeals can be withdrawn');
    }

    return this.prisma.moderationAppeal.update({
      where: { id: appealId },
      data: {
        status: ModerationAppealStatus.WITHDRAWN,
        withdrawnAt: new Date(),
      },
      include: {
        decision: {
          select: {
            id: true,
            subjectType: true,
            subjectId: true,
            outcome: true,
            reasonCodes: true,
            customerExplanation: true,
            createdAt: true,
          },
        },
      },
    });
  }

  async listAppealsForOwner(ownerUserId: string) {
    const appeals = await this.prisma.moderationAppeal.findMany({
      where: { ownerUserId },
      orderBy: { createdAt: 'desc' },
      include: {
        decision: {
          select: {
            id: true,
            subjectType: true,
            subjectId: true,
            outcome: true,
            reasonCodes: true,
            customerExplanation: true,
            policyVersion: true,
            createdAt: true,
          },
        },
      },
    });
    return appeals.map((a) => this.toOwnerAppealView(a));
  }

  async getAppealForOwner(ownerUserId: string, appealId: string) {
    const appeal = await this.prisma.moderationAppeal.findUnique({
      where: { id: appealId },
      include: {
        decision: {
          select: {
            id: true,
            subjectType: true,
            subjectId: true,
            outcome: true,
            reasonCodes: true,
            customerExplanation: true,
            policyVersion: true,
            createdAt: true,
            // intentionally omit internalEvidence
          },
        },
      },
    });
    if (!appeal || appeal.ownerUserId !== ownerUserId) {
      throw new NotFoundException('Appeal not found');
    }
    return this.toOwnerAppealView(appeal);
  }

  async resolveAppeal(
    adminUserId: string,
    appealId: string,
    input: ResolveAppealInput,
  ) {
    if (input.resolution !== 'UPHELD' && input.resolution !== 'OVERTURNED') {
      throw new BadRequestException('resolution must be UPHELD or OVERTURNED');
    }

    return this.prisma.$transaction(async (tx) => {
      // TTW-286: the design is locked before its appeals, as by every other writer. The
      // subject is read without a lock; the appeal is read again once both are locked.
      const subject = await tx.moderationAppeal.findUnique({
        where: { id: appealId },
        select: {
          decision: { select: { subjectType: true, subjectId: true } },
        },
      });
      if (subject?.decision.subjectType === ModerationSubjectType.DESIGN) {
        await this.lockDesignRow(tx, subject.decision.subjectId);
      }
      await tx.$queryRaw`
        SELECT id FROM moderation_appeals WHERE id = ${appealId} FOR UPDATE
      `;

      const appeal = await tx.moderationAppeal.findUnique({
        where: { id: appealId },
        include: { decision: true },
      });
      if (!appeal) {
        throw new NotFoundException('Appeal not found');
      }
      if (appeal.status !== ModerationAppealStatus.PENDING) {
        throw new BadRequestException('Only PENDING appeals can be resolved');
      }

      const challenged = appeal.decision;
      if (
        challenged.actorKind === ModerationActorKind.ADMIN &&
        challenged.actorUserId &&
        challenged.actorUserId === adminUserId
      ) {
        throw new ForbiddenException(
          'Reviewer independence: you cannot resolve an appeal of your own decision',
        );
      }

      let outcome: ModerationStatus;
      let reasonCodes: string[];
      if (input.resolution === 'UPHELD') {
        outcome = challenged.outcome;
        reasonCodes = [MODERATION_REASON.APPEAL_UPHELD];
      } else {
        outcome = input.status ?? ModerationStatus.APPROVED;
        if (
          outcome !== ModerationStatus.APPROVED &&
          outcome !== ModerationStatus.REJECTED &&
          outcome !== ModerationStatus.FLAGGED
        ) {
          throw new BadRequestException(
            'status must be APPROVED, REJECTED, or FLAGGED when overturning',
          );
        }
        reasonCodes = [MODERATION_REASON.APPEAL_OVERTURNED];
      }

      const customerExplanation = customerExplanationForOutcome(
        outcome,
        input.customerExplanation,
      );
      const internalEvidence: Prisma.InputJsonValue = {
        notes: input.notes ?? null,
        appealId: appeal.id,
        challengedDecisionId: challenged.id,
        resolution: input.resolution,
      };

      // Do not auto-withdraw this appeal via subject withdrawal — we resolve it.
      const resolutionDecision = await this.recordDecisionInTx(tx, {
        subjectType: challenged.subjectType,
        subjectId: challenged.subjectId,
        outcome,
        actorKind: ModerationActorKind.APPEAL_RESOLUTION,
        actorUserId: adminUserId,
        reasonCodes,
        revisionHash: challenged.revisionHash,
        customerExplanation,
        internalEvidence,
        supersedesDecisionId: challenged.id,
        withdrawPendingAppeals: false,
      });

      const appealStatus =
        input.resolution === 'UPHELD'
          ? ModerationAppealStatus.UPHELD
          : ModerationAppealStatus.OVERTURNED;

      const claim = await tx.moderationAppeal.updateMany({
        where: {
          id: appealId,
          status: ModerationAppealStatus.PENDING,
        },
        data: {
          status: appealStatus,
          resolutionDecisionId: resolutionDecision.id,
          reviewedByUserId: adminUserId,
          reviewedAt: new Date(),
        },
      });
      if (claim.count !== 1) {
        throw new ConflictException('Appeal already resolved');
      }

      const updated = await tx.moderationAppeal.findUniqueOrThrow({
        where: { id: appealId },
        include: { decision: true },
      });

      return { appeal: updated, resolutionDecision };
    });
  }

  /**
   * Privacy erasure: withdraw PENDING appeals owned by the user.
   */
  async withdrawPendingAppealsForOwnerInTx(tx: Tx, ownerUserId: string) {
    const result = await tx.moderationAppeal.updateMany({
      where: {
        ownerUserId,
        status: ModerationAppealStatus.PENDING,
      },
      data: {
        status: ModerationAppealStatus.WITHDRAWN,
        withdrawnAt: new Date(),
      },
    });
    return result.count;
  }

  private async withdrawPendingAppealsForSubject(
    tx: Tx,
    subjectType: ModerationSubjectType,
    subjectId: string,
  ) {
    const pending = await tx.moderationAppeal.findMany({
      where: {
        status: ModerationAppealStatus.PENDING,
        decision: { subjectType, subjectId },
      },
      select: { id: true },
    });
    if (pending.length === 0) return;
    await tx.moderationAppeal.updateMany({
      where: { id: { in: pending.map((p) => p.id) } },
      data: {
        status: ModerationAppealStatus.WITHDRAWN,
        withdrawnAt: new Date(),
      },
    });
  }

  /**
   * TTW-109: tell the design owner about a human decision (admin or appeal
   * resolution) through the outbox, in the same transaction as the decision.
   * The email never carries the internal moderation notes: only the design, product,
   * first name and, for a rejection, the reason written for the owner (TTW-394). `dedupeKey` ties it to the decision row, so it cannot be sent twice.
   * An admin repeating what an earlier human decision already said sends
   * nothing (an earlier automatic decision does not count: the owner was never
   * emailed for it). An appeal resolved to APPROVED or REJECTED always answers
   * the appellant; one resolved to FLAGGED or PENDING sends nothing.
   */
  private async queueDesignDecisionEmail(
    tx: Tx,
    input: RecordDecisionInput,
    decisionId: string,
  ) {
    if (input.subjectType !== ModerationSubjectType.DESIGN) return;
    const eventName =
      input.outcome === ModerationStatus.APPROVED
        ? OUTBOX_EVENT_DESIGN_MODERATION_APPROVED
        : input.outcome === ModerationStatus.REJECTED
          ? OUTBOX_EVENT_DESIGN_MODERATION_REJECTED
          : null;
    const human =
      input.actorKind === ModerationActorKind.ADMIN ||
      input.actorKind === ModerationActorKind.APPEAL_RESOLUTION;
    if (!eventName || !human) return;

    // The design row is locked (`recordDecisionInTx`), so the "already said" check below
    // cannot be raced.
    const design = await tx.design.findUnique({
      where: { id: input.subjectId },
      select: {
        name: true,
        product: { select: { name: true } },
        user: { select: { id: true, email: true, firstName: true } },
      },
    });
    if (!design) return;
    if (input.actorKind === ModerationActorKind.ADMIN) {
      const previous = await tx.moderationDecision.findFirst({
        where: {
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          id: { not: decisionId },
        },
        orderBy: { createdAt: 'desc' },
        select: { outcome: true, actorKind: true },
      });
      if (
        previous?.outcome === input.outcome &&
        (previous.actorKind === ModerationActorKind.ADMIN ||
          previous.actorKind === ModerationActorKind.APPEAL_RESOLUTION)
      ) {
        return;
      }
    }

    // The generic copy (an appeal resolved without a text for the owner) is not a reason.
    const written = input.customerExplanation
      ? normalizeOwnerReason(input.customerExplanation)
      : null;
    const ownerReason =
      written &&
      written !== customerExplanationForOutcome(ModerationStatus.REJECTED)
        ? written
        : null;

    await this.notifications.dispatch({
      tx,
      eventName,
      channel: NotificationChannel.EMAIL,
      recipient: design.user.email,
      recipientUserId: design.user.id,
      dedupeKey: `${eventName}:${decisionId}`,
      payload: {
        designId: input.subjectId,
        designName: design.name,
        productName: design.product?.name ?? '',
        firstName: design.user.firstName,
        // TTW-394: a rejection carries the reason an admin wrote for the owner, never the
        // generic copy and never the internal notes. An appeal can be offered after an
        // admin rejection only.
        ...(input.outcome === ModerationStatus.REJECTED
          ? {
              ...(ownerReason ? { reason: ownerReason } : {}),
              canAppeal: input.actorKind === ModerationActorKind.ADMIN,
            }
          : {}),
      },
    });
  }

  private async applyProjection(
    tx: Tx,
    input: RecordDecisionInput,
    customerExplanation: string,
  ) {
    const evidence =
      input.internalEvidence &&
      typeof input.internalEvidence === 'object' &&
      !Array.isArray(input.internalEvidence)
        ? (input.internalEvidence as Record<string, unknown>)
        : null;
    const notesUpdate =
      evidence && 'notes' in evidence
        ? {
            moderationNotes:
              evidence.notes == null
                ? null
                : typeof evidence.notes === 'string'
                  ? evidence.notes
                  : JSON.stringify(evidence.notes),
          }
        : {};

    if (input.subjectType === ModerationSubjectType.DESIGN) {
      await tx.design.update({
        where: { id: input.subjectId },
        data: {
          moderationStatus: input.outcome,
          ...notesUpdate,
        },
      });
      return;
    }

    if (input.subjectType === ModerationSubjectType.MEDIA) {
      await tx.mediaAsset.update({
        where: { id: input.subjectId },
        data: {
          moderationStatus: input.outcome,
          ...notesUpdate,
        },
      });
      return;
    }

    if (input.subjectType === ModerationSubjectType.CAMPAIGN) {
      await tx.campaign.update({
        where: { id: input.subjectId },
        data: {
          moderationStatus: input.outcome,
          ...notesUpdate,
          rejectionReason:
            input.outcome === ModerationStatus.REJECTED
              ? customerExplanation
              : null,
        },
      });
    }
  }

  private async assertOwner(
    ownerUserId: string,
    subjectType: ModerationSubjectType,
    subjectId: string,
  ) {
    if (subjectType === ModerationSubjectType.DESIGN) {
      const design = await this.prisma.design.findUnique({
        where: { id: subjectId },
        select: { userId: true },
      });
      if (!design) throw new NotFoundException('Design not found');
      if (design.userId !== ownerUserId) {
        throw new ForbiddenException('Access denied');
      }
      return;
    }

    if (subjectType === ModerationSubjectType.MEDIA) {
      const link = await this.prisma.designAsset.findFirst({
        where: { mediaAssetId: subjectId },
        select: { ownerUserId: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!link || link.ownerUserId !== ownerUserId) {
        throw new ForbiddenException('Access denied');
      }
      return;
    }

    if (subjectType === ModerationSubjectType.CAMPAIGN) {
      const campaign = await this.prisma.campaign.findUnique({
        where: { id: subjectId },
        select: { organizerId: true },
      });
      if (!campaign) throw new NotFoundException('Campaign not found');
      if (campaign.organizerId !== ownerUserId) {
        throw new ForbiddenException('Access denied');
      }
    }
  }

  private toOwnerAppealView<
    T extends {
      decision: {
        id: string;
        subjectType: ModerationSubjectType;
        subjectId: string;
        outcome: ModerationStatus;
        reasonCodes: string[];
        customerExplanation: string | null;
        policyVersion?: string;
        createdAt: Date;
      };
    },
  >(appeal: T) {
    // Strip any accidental internal fields; decision select already omits them.
    return appeal;
  }
}
