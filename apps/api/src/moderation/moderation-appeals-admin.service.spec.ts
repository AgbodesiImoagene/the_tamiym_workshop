import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  ModerationAppealStatus,
  ModerationStatus,
  ModerationSubjectType,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { ModerationAppealsAdminService } from './moderation-appeals-admin.service';

const owner = {
  id: 'owner-1',
  email: 'owner@example.com',
  firstName: 'Ada',
  lastName: 'Obi',
};

function appealRow(over: Record<string, unknown> = {}) {
  return {
    id: 'appeal-1',
    decisionId: 'dec-1',
    ownerUserId: 'owner-1',
    status: ModerationAppealStatus.PENDING,
    statement: 'Please look again.',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    decision: {
      id: 'dec-1',
      subjectType: ModerationSubjectType.DESIGN,
      subjectId: 'design-1',
      outcome: ModerationStatus.REJECTED,
      actorKind: 'AI',
      reasonCodes: ['AI_REJECT'],
      createdAt: new Date('2026-12-01T09:00:00Z'),
      internalEvidence: { notes: 'secret score 0.91' },
    },
    ...over,
  };
}

describe('ModerationAppealsAdminService', () => {
  let service: ModerationAppealsAdminService;
  const prisma = {
    moderationAppeal: {
      count: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    moderationDecision: { findMany: jest.fn() },
    user: { findMany: jest.fn() },
    design: { findMany: jest.fn() },
    mediaAsset: { findMany: jest.fn() },
    campaign: { findMany: jest.fn() },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    prisma.user.findMany.mockResolvedValue([owner]);
    prisma.design.findMany.mockResolvedValue([
      { id: 'design-1', name: 'Team shirt', moderationStatus: 'REJECTED' },
    ]);
    prisma.mediaAsset.findMany.mockResolvedValue([]);
    prisma.campaign.findMany.mockResolvedValue([]);
    const module = await Test.createTestingModule({
      providers: [
        ModerationAppealsAdminService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(ModerationAppealsAdminService);
  });

  describe('list', () => {
    it('returns one page, filtered by status, oldest first, with owner and subject', async () => {
      prisma.moderationAppeal.count.mockResolvedValue(11);
      prisma.moderationAppeal.findMany.mockResolvedValue([appealRow()]);

      const page = await service.list({
        status: ModerationAppealStatus.PENDING,
        page: 2,
        limit: 10,
      });

      expect(prisma.moderationAppeal.count).toHaveBeenCalledWith({
        where: { status: ModerationAppealStatus.PENDING },
      });
      expect(prisma.moderationAppeal.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: ModerationAppealStatus.PENDING },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          skip: 10,
          take: 10,
        }),
      );
      expect(page).toMatchObject({
        total: 11,
        page: 2,
        limit: 10,
        totalPages: 2,
      });
      expect(page.items[0]).toMatchObject({
        id: 'appeal-1',
        owner,
        subject: {
          type: 'DESIGN',
          id: 'design-1',
          label: 'Team shirt',
          currentStatus: 'REJECTED',
        },
      });
    });

    it('asks the database for a list decision without internal evidence', async () => {
      prisma.moderationAppeal.count.mockResolvedValue(1);
      prisma.moderationAppeal.findMany.mockResolvedValue([appealRow()]);
      await service.list({});
      const args = prisma.moderationAppeal.findMany.mock.calls[0][0] as {
        include: { decision: { select: Record<string, boolean> } };
      };
      expect(args.include.decision.select).not.toHaveProperty(
        'internalEvidence',
      );
      expect(args.include.decision.select).toMatchObject({
        id: true,
        outcome: true,
        reasonCodes: true,
      });
    });

    it('lists every status when none is given', async () => {
      prisma.moderationAppeal.count.mockResolvedValue(0);
      prisma.moderationAppeal.findMany.mockResolvedValue([]);
      const page = await service.list({});
      expect(prisma.moderationAppeal.count).toHaveBeenCalledWith({ where: {} });
      expect(page).toMatchObject({ items: [], total: 0, totalPages: 1 });
    });

    it('still lists an appeal whose subject was deleted', async () => {
      prisma.moderationAppeal.count.mockResolvedValue(1);
      prisma.moderationAppeal.findMany.mockResolvedValue([appealRow()]);
      prisma.design.findMany.mockResolvedValue([]);
      const page = await service.list({});
      expect(page.items[0].subject).toEqual({
        type: 'DESIGN',
        id: 'design-1',
        label: null,
        currentStatus: null,
      });
    });
  });

  describe('get', () => {
    it('returns the appeal, owner, subject and the subject decision history oldest first', async () => {
      prisma.moderationAppeal.findUnique.mockResolvedValue(appealRow());
      prisma.moderationDecision.findMany.mockResolvedValue([
        { id: 'dec-1', outcome: 'REJECTED' },
        { id: 'dec-2', outcome: 'APPROVED' },
      ]);

      const detail = await service.get('appeal-1');

      expect(prisma.moderationDecision.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            subjectType: ModerationSubjectType.DESIGN,
            subjectId: 'design-1',
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        }),
      );
      expect(detail.owner).toEqual(owner);
      expect(detail.subject.label).toBe('Team shirt');
      expect(detail.history.map((d) => d.id)).toEqual(['dec-1', 'dec-2']);
      // Admin-only screen: the internal evidence of the challenged decision is kept.
      expect(detail.decision.internalEvidence).toEqual({
        notes: 'secret score 0.91',
      });
    });

    it('answers 404 for an unknown appeal', async () => {
      prisma.moderationAppeal.findUnique.mockResolvedValue(null);
      await expect(service.get('nope')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
