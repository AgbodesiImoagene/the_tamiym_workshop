import { Injectable, NotFoundException } from '@nestjs/common';
import { paginate } from '../common/pagination';
import { ModerationSubjectType } from '../generated/prisma/enums';
import type { ModerationAppealStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';

/** TTW-392: what the admin screen shows about the moderated item. Null fields: the item is gone. */
export interface AppealSubjectSummary {
  type: ModerationSubjectType;
  id: string;
  label: string | null;
  currentStatus: string | null;
}

const OWNER_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
} as const;

export interface AppealOwner {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

/** The list never carries internal evidence: only the detail does. */
const LIST_DECISION_SELECT = {
  id: true,
  subjectType: true,
  subjectId: true,
  outcome: true,
  actorKind: true,
  reasonCodes: true,
  createdAt: true,
} as const;

/** Read side of the admin appeals queue (list and detail). Resolving stays in ModerationDecisionService. */
@Injectable()
export class ModerationAppealsAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: {
    page?: number;
    limit?: number;
    status?: ModerationAppealStatus;
  }) {
    const where = query.status ? { status: query.status } : {};
    const page = await paginate(query, {
      count: () => this.prisma.moderationAppeal.count({ where }),
      findMany: ({ skip, take }) =>
        this.prisma.moderationAppeal.findMany({
          where,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          skip,
          take,
          include: { decision: { select: LIST_DECISION_SELECT } },
        }),
    });
    const owners = await this.ownersById(page.items.map((a) => a.ownerUserId));
    const subjects = await this.subjectsByKey(
      page.items.map((a) => a.decision),
    );
    return {
      ...page,
      items: page.items.map((appeal) => ({
        ...appeal,
        owner: owners.get(appeal.ownerUserId) ?? null,
        subject: this.subjectOf(subjects, appeal.decision),
      })),
    };
  }

  async get(appealId: string) {
    const appeal = await this.prisma.moderationAppeal.findUnique({
      where: { id: appealId },
      include: { decision: true },
    });
    if (!appeal) {
      throw new NotFoundException('Appeal not found');
    }
    const { subjectType, subjectId } = appeal.decision;
    const [owners, subjects, history] = await Promise.all([
      this.ownersById([appeal.ownerUserId]),
      this.subjectsByKey([appeal.decision]),
      this.prisma.moderationDecision.findMany({
        where: { subjectType, subjectId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);
    return {
      ...appeal,
      owner: owners.get(appeal.ownerUserId) ?? null,
      subject: this.subjectOf(subjects, appeal.decision),
      history,
    };
  }

  private async ownersById(ids: string[]): Promise<Map<string, AppealOwner>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map<string, AppealOwner>();
    const users = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: OWNER_SELECT,
    });
    return new Map(users.map((u) => [u.id, u]));
  }

  private key(type: ModerationSubjectType, id: string) {
    return `${type}:${id}`;
  }

  private subjectOf(
    subjects: Map<string, { label: string; currentStatus: string }>,
    decision: { subjectType: ModerationSubjectType; subjectId: string },
  ): AppealSubjectSummary {
    const found = subjects.get(
      this.key(decision.subjectType, decision.subjectId),
    );
    return {
      type: decision.subjectType,
      id: decision.subjectId,
      label: found?.label ?? null,
      currentStatus: found?.currentStatus ?? null,
    };
  }

  private async subjectsByKey(
    decisions: { subjectType: ModerationSubjectType; subjectId: string }[],
  ) {
    const idsOf = (type: ModerationSubjectType) => [
      ...new Set(
        decisions.filter((d) => d.subjectType === type).map((d) => d.subjectId),
      ),
    ];
    const designIds = idsOf(ModerationSubjectType.DESIGN);
    const mediaIds = idsOf(ModerationSubjectType.MEDIA);
    const campaignIds = idsOf(ModerationSubjectType.CAMPAIGN);
    const [designs, media, campaigns] = await Promise.all([
      designIds.length
        ? this.prisma.design.findMany({
            where: { id: { in: designIds } },
            select: { id: true, name: true, moderationStatus: true },
          })
        : [],
      mediaIds.length
        ? this.prisma.mediaAsset.findMany({
            where: { id: { in: mediaIds } },
            select: { id: true, originalMime: true, moderationStatus: true },
          })
        : [],
      campaignIds.length
        ? this.prisma.campaign.findMany({
            where: { id: { in: campaignIds } },
            select: { id: true, title: true, moderationStatus: true },
          })
        : [],
    ]);
    const map = new Map<string, { label: string; currentStatus: string }>();
    for (const d of designs) {
      map.set(this.key(ModerationSubjectType.DESIGN, d.id), {
        label: d.name,
        currentStatus: d.moderationStatus,
      });
    }
    for (const m of media) {
      map.set(this.key(ModerationSubjectType.MEDIA, m.id), {
        label: m.originalMime ?? 'Uploaded image',
        currentStatus: m.moderationStatus,
      });
    }
    for (const c of campaigns) {
      map.set(this.key(ModerationSubjectType.CAMPAIGN, c.id), {
        label: c.title,
        currentStatus: c.moderationStatus,
      });
    }
    return map;
  }
}
