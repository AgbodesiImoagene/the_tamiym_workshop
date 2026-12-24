import { Test, TestingModule } from '@nestjs/testing';
import {
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { DesignsService } from './designs.service';
import { PrismaService } from '../prisma/prisma.service';
import { ModerationService } from '../moderation/moderation.service';
import { ModerationDecisionService } from '../moderation/moderation-decision.service';
import { S3Service } from '../storage/s3.service';
import { CreateDesignDto } from './dto/create-design.dto';
import { UpdateDesignDto } from './dto/update-design.dto';
import { ModerationStatus, UserRole } from '../generated/prisma/enums';
import { AdminNotifyService } from '../admin-notifications/admin-notify.service';
import { hashDesignShareToken } from './design-share.crypto';
import {
  buildDesignSnapshot,
  faceFingerprintOf,
} from '../orders/order-item-design-snapshot';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const APPROVED_RESULT = {
  status: ModerationStatus.APPROVED,
  notes: 'No categories above threshold',
  maxScore: 0.05,
};

const mockDesign = {
  id: 'design-1',
  userId: 'user-1',
  productId: 'prod-1',
  campaignId: null,
  name: 'My Design',
  designData: { version: 1, views: {} },
  thumbnailUrl: null,
  moderationStatus: ModerationStatus.APPROVED,
  moderationNotes: APPROVED_RESULT.notes,
  createdAt: new Date(),
  updatedAt: new Date(),
};

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('DesignsService', () => {
  let service: DesignsService;
  let prisma: jest.Mocked<PrismaService>;
  let moderationService: jest.Mocked<ModerationService>;
  let moderationDecisions: {
    recordAiDecision: jest.Mock;
    recordAiDecisionInTx: jest.Mock;
    recordAdminDecision: jest.Mock;
    recordDecisionInTx: jest.Mock;
    lockDesignReviewInTx: jest.Mock;
    latestHumanDesignDecisionId: jest.Mock;
    ownerDesignViews: jest.Mock;
  };
  let s3: jest.Mocked<S3Service>;
  let config: { get: jest.Mock };
  // The existing tests describe the AI-on behaviour: they run with the setting on (TTW-252).
  let aiScreening: string | undefined;

  beforeEach(async () => {
    aiScreening = 'true';
    const mockPrisma: Record<string, unknown> = {};
    mockPrisma.$transaction = jest.fn(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma),
    );
    mockPrisma.design = {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };
    mockPrisma.designShareLink = {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    };
    mockPrisma.designView = {
      upsert: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    mockPrisma.product = {
      findUnique: jest.fn(),
    };
    mockPrisma.productView = {
      findMany: jest.fn().mockResolvedValue([]),
    };
    mockPrisma.designAsset = {
      findMany: jest.fn().mockResolvedValue([]),
    };
    mockPrisma.designPrintFile = {
      upsert: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockResolvedValue({}),
    };

    const mockModeration = {
      moderate: jest.fn().mockResolvedValue(APPROVED_RESULT),
      moderateText: jest.fn().mockResolvedValue(APPROVED_RESULT),
      moderateImage: jest.fn().mockResolvedValue(APPROVED_RESULT),
    };

    moderationDecisions = {
      recordAiDecision: jest.fn().mockResolvedValue({ id: 'dec-1' }),
      recordAiDecisionInTx: jest.fn().mockResolvedValue({ id: 'dec-1' }),
      recordAdminDecision: jest.fn().mockResolvedValue({ id: 'dec-1' }),
      recordDecisionInTx: jest.fn().mockResolvedValue({ id: 'dec-1' }),
      latestHumanDesignDecisionId: jest.fn().mockResolvedValue(null),
      ownerDesignViews: jest.fn().mockResolvedValue(new Map()),
      // TTW-286: the locked read, answered from the design the test gave to `findUnique`.
      lockDesignReviewInTx: jest.fn(async () => {
        const design = await (
          mockPrisma.design as { findUnique: jest.Mock }
        ).findUnique();
        return {
          status: design.moderationStatus,
          designData: design.designData,
          thumbnailUrl: design.thumbnailUrl,
          underReview:
            design.moderationStatus === ModerationStatus.REJECTED ||
            design.moderationStatus === ModerationStatus.FLAGGED,
          rejectionUnlifted:
            design.moderationStatus === ModerationStatus.REJECTED,
          humanDecisionId: null,
        };
      }),
    };

    const mockS3 = {
      uploadObject: jest.fn(),
      uploadPrivateObject: jest
        .fn()
        .mockImplementation(({ key }: { key: string }) =>
          Promise.resolve({ key }),
        ),
      getPrivateObjectBuffer: jest.fn(),
      getPrivateObjectStream: jest.fn(),
    };

    config = {
      get: jest.fn((key: string) => {
        if (key === 'S3_PUBLIC_URL') return 'https://cdn.example.com';
        if (key === 'S3_BUCKET') return 'test-bucket';
        if (key === 'DESIGN_SHARE_PUBLIC_ORIGIN')
          return 'https://app.example.com';
        if (key === 'API_PUBLIC_URL') return 'https://api.example.com/v1';
        if (key === 'AI_SCREENING_ENABLED') return aiScreening;
        return undefined;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DesignsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ModerationService, useValue: mockModeration },
        {
          provide: ModerationDecisionService,
          useValue: moderationDecisions,
        },
        { provide: S3Service, useValue: mockS3 },
        {
          provide: AdminNotifyService,
          useValue: { emit: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: ConfigService,
          useValue: config,
        },
      ],
    }).compile();

    service = module.get<DesignsService>(DesignsService);
    prisma = module.get(PrismaService);
    moderationService = module.get(ModerationService);
    s3 = module.get(S3Service);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // -------------------------------------------------------------------------
  // create
  // -------------------------------------------------------------------------

  describe('create', () => {
    it('creates a design, moderates its text without any image link, and stores no thumbnail (TTW-237)', async () => {
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
        status: 'ACTIVE',
      });
      (prisma.design.create as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockDesign,
      );
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        productId: 'prod-1',
      });

      const dto: CreateDesignDto = {
        name: 'My Design',
        productId: 'prod-1',
        designData: {
          version: 1,
          views: {
            front: {
              productViewId: 'pv-1',
              layers: [{ type: 'text', content: 'Hello' }],
            },
          },
        },
      };
      const result = await service.create('user-1', dto);

      expect(moderationService.moderate).toHaveBeenCalledWith({
        text: 'Hello',
        imageUrl: undefined,
      });
      const createArgs = (prisma.design.create as jest.Mock).mock.calls[0][0];
      expect(createArgs.data).toEqual(
        expect.objectContaining({
          userId: 'user-1',
          productId: 'prod-1',
          name: 'My Design',
          moderationStatus: ModerationStatus.APPROVED,
        }),
      );
      expect(createArgs.data).not.toHaveProperty('thumbnailUrl');
      expect(moderationDecisions.recordAiDecisionInTx).toHaveBeenCalled();
      expect(result).not.toHaveProperty('moderationNotes');
      expect(result.moderationStatus).toBe(ModerationStatus.APPROVED);
    });

    it('falls back to PENDING when no text layers and no thumbnail', async () => {
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
        status: 'ACTIVE',
      });
      (prisma.design.create as jest.Mock).mockResolvedValue({
        ...mockDesign,
        moderationStatus: ModerationStatus.PENDING,
      });
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue({
        ...mockDesign,
        moderationStatus: ModerationStatus.PENDING,
      });
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        productId: 'prod-1',
      });

      await service.create('user-1', {
        name: 'My Design',
        productId: 'prod-1',
        designData: { version: 1, views: {} },
      });

      expect(moderationService.moderate).not.toHaveBeenCalled();
      expect(prisma.design.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            moderationStatus: ModerationStatus.PENDING,
          }),
        }),
      );
      expect(moderationDecisions.recordAiDecisionInTx).toHaveBeenCalled();
    });

    it('rejects if product not found', async () => {
      (prisma.product.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(
        service.create('user-1', {
          name: 'X',
          productId: 'missing',
          designData: {},
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects if designData is not an object', async () => {
      await expect(
        service.create('user-1', {
          name: 'X',
          productId: 'prod-1',
          designData: 'not-an-object' as unknown as Record<string, unknown>,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('stores text extracted from design layers for moderation', async () => {
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
        status: 'ACTIVE',
      });
      (prisma.design.create as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockDesign,
      );
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        productId: 'prod-1',
      });
      (prisma.productView.findMany as jest.Mock).mockResolvedValue([
        { id: 'pv-1' },
      ]);

      // TTW-100: the image of this design must now be a READY asset of the owner.
      (prisma.designAsset.findMany as jest.Mock).mockResolvedValue([
        { id: 'da-1', mediaAsset: { status: 'READY' } },
      ]);
      const designData = {
        version: 1,
        views: {
          front: {
            productViewId: 'pv-1',
            layers: [
              { type: 'text', content: 'Hello World' },
              { type: 'image', designAssetId: 'da-1' },
            ],
          },
        },
      };

      await service.create('user-1', {
        name: 'D',
        productId: 'prod-1',
        designData,
      });

      expect(moderationService.moderate).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'Hello World' }),
      );
    });
  });

  // -------------------------------------------------------------------------
  // findAll
  // -------------------------------------------------------------------------

  describe('findAll', () => {
    it('returns designs for a user without moderationNotes', async () => {
      (prisma.design.findMany as jest.Mock).mockResolvedValue([mockDesign]);
      (prisma.design.count as jest.Mock).mockResolvedValue(1);
      const { items, total } = await service.findAll('user-1');
      expect(total).toBe(1);
      expect(items).toHaveLength(1);
      expect(items[0]).not.toHaveProperty('moderationNotes');
      expect(items[0].moderationStatus).toBe(ModerationStatus.APPROVED);
      expect(items[0].moderation).toBeNull();
    });

    it('attaches the verdict and appeal state of each design (TTW-393)', async () => {
      const view = { decisionId: 'dec-1', canAppeal: true };
      (prisma.design.findMany as jest.Mock).mockResolvedValue([mockDesign]);
      (prisma.design.count as jest.Mock).mockResolvedValue(1);
      moderationDecisions.ownerDesignViews.mockResolvedValue(
        new Map([[mockDesign.id, view]]),
      );
      const { items } = await service.findAll('user-1');
      expect(moderationDecisions.ownerDesignViews).toHaveBeenCalledWith(
        'user-1',
        [mockDesign.id],
      );
      expect(items[0].moderation).toEqual(view);
    });
  });

  // -------------------------------------------------------------------------
  // findOne
  // -------------------------------------------------------------------------

  describe('findOne', () => {
    it('returns a design owned by the user without moderationNotes', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      const result = await service.findOne('user-1', 'design-1');
      expect(result).not.toHaveProperty('moderationNotes');
      expect(result.id).toBe('design-1');
    });

    it('passes no notes at all when the admin gives none, so stored notes survive (TTW-391)', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue({
        ...mockDesign,
        user: { id: 'user-1', email: 'a@example.com' },
        product: { id: 'prod-1', name: 'P', slug: 'p' },
      });

      await service.updateModeration(
        'design-1',
        ModerationStatus.APPROVED,
        undefined,
        'admin-1',
      );

      const calls: Array<[{ notes?: string | null }]> =
        moderationDecisions.recordAdminDecision.mock.calls;
      expect(calls.at(-1)?.[0].notes).toBeUndefined();
    });

    it('throws NotFoundException when design does not exist', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(service.findOne('user-1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws ForbiddenException when user does not own the design', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        userId: 'other-user',
      });
      await expect(service.findOne('user-1', 'design-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // -------------------------------------------------------------------------
  // update
  // -------------------------------------------------------------------------

  describe('update', () => {
    it('updates name without re-running moderation', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.update as jest.Mock).mockResolvedValue({
        ...mockDesign,
        name: 'New Name',
      });

      const dto: UpdateDesignDto = { name: 'New Name' };
      await service.update('user-1', 'design-1', dto);

      expect(moderationService.moderate).not.toHaveBeenCalled();
      expect(prisma.design.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ name: 'New Name' }),
        }),
      );
    });

    it('re-runs moderation when designData with text layers changes', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        productId: 'prod-1',
      });
      (prisma.design.update as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockDesign,
      );
      (prisma.productView.findMany as jest.Mock).mockResolvedValue([
        { id: 'pv-1' },
      ]);

      const dto: UpdateDesignDto = {
        designData: {
          version: 2,
          views: {
            front: {
              productViewId: 'pv-1',
              layers: [{ type: 'text', content: 'Updated text' }],
            },
          },
        },
      };
      const result = await service.update('user-1', 'design-1', dto);

      expect(moderationService.moderate).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'Updated text' }),
      );
      expect(moderationDecisions.recordAiDecisionInTx).toHaveBeenCalled();
      expect(result).not.toHaveProperty('moderationNotes');
    });

    it('throws ForbiddenException when user does not own the design', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        userId: 'other-user',
      });
      await expect(
        service.update('user-1', 'design-1', { name: 'X' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // -------------------------------------------------------------------------
  // remove
  // -------------------------------------------------------------------------

  describe('remove', () => {
    it('deletes an owned design', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.delete as jest.Mock).mockResolvedValue(mockDesign);
      await service.remove('user-1', 'design-1');
      expect(prisma.design.delete).toHaveBeenCalledWith({
        where: { id: 'design-1' },
      });
    });

    it('throws ForbiddenException when user does not own the design', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        userId: 'other-user',
      });
      await expect(service.remove('user-1', 'design-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // -------------------------------------------------------------------------
  // updateModeration (admin)
  // -------------------------------------------------------------------------

  describe('updateModeration', () => {
    it('updates moderation status with optional notes', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue({
        ...mockDesign,
        moderationStatus: ModerationStatus.REJECTED,
        moderationNotes: 'admin note',
        user: { id: 'user-1', email: 'a@example.com' },
        product: { id: 'prod-1', name: 'P', slug: 'p' },
      });

      await service.updateModeration(
        'design-1',
        ModerationStatus.REJECTED,
        'admin note',
        'admin-1',
      );

      expect(moderationDecisions.recordAdminDecision).toHaveBeenCalledWith(
        expect.objectContaining({
          subjectId: 'design-1',
          outcome: ModerationStatus.REJECTED,
          actorUserId: 'admin-1',
          notes: 'admin note',
        }),
      );
    });

    describe('reason for the owner (TTW-394)', () => {
      beforeEach(() => {
        (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
        (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue({
          ...mockDesign,
          user: { id: 'user-1', email: 'a@example.com' },
          product: { id: 'prod-1', name: 'P', slug: 'p' },
        });
      });

      it('sends the reason as the customer explanation, apart from the notes', async () => {
        await service.updateModeration(
          'design-1',
          ModerationStatus.REJECTED,
          'internal remark',
          'admin-1',
          '  The logo\n is not   yours.  ',
        );
        expect(moderationDecisions.recordAdminDecision).toHaveBeenCalledWith(
          expect.objectContaining({
            notes: 'internal remark',
            customerExplanation: 'The logo is not yours.',
          }),
        );
      });

      it('strips control and invisible characters from the reason', async () => {
        await service.updateModeration(
          'design-1',
          ModerationStatus.REJECTED,
          undefined,
          'admin-1',
          'Not\u0000 your\u200B logo\u202E.',
        );
        expect(moderationDecisions.recordAdminDecision).toHaveBeenCalledWith(
          expect.objectContaining({ customerExplanation: 'Not your logo.' }),
        );
      });

      it('refuses a reason that hides a forbidden word with invisible characters', async () => {
        await expect(
          service.updateModeration(
            'design-1',
            ModerationStatus.REJECTED,
            undefined,
            'admin-1',
            'ha\u200Bte speech',
          ),
        ).rejects.toThrow(BadRequestException);
      });

      it.each([
        ['a score', 'hate score 0.91'],
        ['a category label', 'category: violence'],
        ['more than 500 characters', 'a'.repeat(501)],
        ['only spaces', '   '],
      ])('refuses a reason with %s and records nothing', async (_l, reason) => {
        await expect(
          service.updateModeration(
            'design-1',
            ModerationStatus.REJECTED,
            undefined,
            'admin-1',
            reason,
          ),
        ).rejects.toThrow(BadRequestException);
        expect(moderationDecisions.recordAdminDecision).not.toHaveBeenCalled();
      });

      it.each([ModerationStatus.APPROVED, ModerationStatus.FLAGGED])(
        'refuses a reason on %s',
        async (status) => {
          await expect(
            service.updateModeration(
              'design-1',
              status,
              undefined,
              'admin-1',
              'Some reason',
            ),
          ).rejects.toThrow(BadRequestException);
          expect(
            moderationDecisions.recordAdminDecision,
          ).not.toHaveBeenCalled();
        },
      );

      it('keeps working without a reason (older callers)', async () => {
        await service.updateModeration(
          'design-1',
          ModerationStatus.REJECTED,
          'n',
          'admin-1',
        );
        expect(moderationDecisions.recordAdminDecision).toHaveBeenCalledWith(
          expect.objectContaining({ customerExplanation: undefined }),
        );
      });
    });

    it('throws NotFoundException when design does not exist', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(
        service.updateModeration('missing', ModerationStatus.APPROVED),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException for invalid status', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      await expect(
        service.updateModeration('design-1', ModerationStatus.PENDING),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // -------------------------------------------------------------------------
  // upsertDesignViews
  // -------------------------------------------------------------------------

  describe('upsertDesignViews', () => {
    it('upserts a DesignView row for each view with a productViewId', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        productId: 'prod-1',
      });
      (prisma.productView.findMany as jest.Mock).mockResolvedValue([
        { id: 'pv-1' },
        { id: 'pv-2' },
      ]);

      const designData = {
        version: 1,
        views: {
          front: {
            productViewId: 'pv-1',
            fabricJson: { objects: [{}, {}] },
            isUsed: true,
          },
          back: {
            productViewId: 'pv-2',
            fabricJson: { objects: [] },
            isUsed: false,
          },
        },
      };

      await service.upsertDesignViews('design-1', designData);

      expect(prisma.designView.upsert).toHaveBeenCalledTimes(2);
      expect(prisma.designView.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            designId_productViewId: {
              designId: 'design-1',
              productViewId: 'pv-1',
            },
          },
          create: expect.objectContaining({ layerCount: 2, isUsed: true }),
        }),
      );
    });

    it('skips views without productViewId', async () => {
      await service.upsertDesignViews('design-1', {
        version: 1,
        views: { front: {} },
      });
      expect(prisma.designView.upsert).not.toHaveBeenCalled();
    });

    it('returns without error for empty views', async () => {
      await expect(
        service.upsertDesignViews('design-1', { version: 1 }),
      ).resolves.toBeUndefined();
    });
  });

  // -------------------------------------------------------------------------
  // uploadPrintFile (TTW-384)
  // -------------------------------------------------------------------------

  describe('uploadPrintFile (TTW-384)', () => {
    let png: Buffer;
    const version = () => mockDesign.updatedAt.toISOString();
    const upload = (
      overrides: { userId?: string; viewKey?: string; version?: string } = {},
      buffer?: Buffer,
    ) =>
      service.uploadPrintFile(
        overrides.userId ?? 'user-1',
        'design-1',
        overrides.viewKey ?? 'front',
        { buffer: buffer ?? png, mimetype: 'image/png' },
        overrides.version ?? version(),
      );

    beforeAll(async () => {
      png = await sharp({
        create: {
          width: 8,
          height: 6,
          channels: 4,
          background: { r: 255, g: 0, b: 0, alpha: 0.5 },
        },
      })
        .png()
        .toBuffer();
    });

    beforeEach(() => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.productView.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'pv-1',
          printAreas: [{ x: 0.1, y: 0.1, width: 0.5, height: 0.5 }],
        },
      ]);
    });

    it('stores a PNG under a content-addressed key in the PRIVATE bucket and records one row per face', async () => {
      const result = await upload();

      const call = (s3.uploadPrivateObject as jest.Mock).mock.calls[0][0];
      const stored = call.buffer as Buffer;
      expect(s3.uploadObject).not.toHaveBeenCalled();
      expect(call.contentType).toBe('image/png');
      expect((await sharp(stored).metadata()).format).toBe('png');
      expect(call.key).toMatch(/^print-files\/[0-9a-f]{64}\.png$/);
      expect(result).toMatchObject({ viewKey: 'front', width: 8, height: 6 });
      expect(prisma.designPrintFile.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            designId_viewKey: { designId: 'design-1', viewKey: 'front' },
          },
          create: expect.objectContaining({
            designId: 'design-1',
            viewKey: 'front',
            width: 8,
            height: 6,
            sha256: call.key.slice('print-files/'.length, -'.png'.length),
            fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
          }),
        }),
      );
    });

    it('writes the object before the row, so no row points to a missing file', async () => {
      (s3.uploadPrivateObject as jest.Mock).mockRejectedValueOnce(
        new Error('storage down'),
      );
      await expect(upload()).rejects.toThrow();
      expect(prisma.designPrintFile.upsert).not.toHaveBeenCalled();
    });

    it("refuses another customer's design", async () => {
      await expect(upload({ userId: 'user-2' })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(s3.uploadPrivateObject).not.toHaveBeenCalled();
    });

    it('refuses bytes that are not a PNG, whatever the content type says', async () => {
      await expect(
        upload({}, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')),
      ).rejects.toBeInstanceOf(BadRequestException);
      const jpeg = await sharp({
        create: { width: 4, height: 4, channels: 3, background: '#00f' },
      })
        .jpeg()
        .toBuffer();
      await expect(upload({}, jpeg)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(s3.uploadPrivateObject).not.toHaveBeenCalled();
    });

    it('refuses a face the product does not have, and a malformed face key', async () => {
      (prisma.productView.findMany as jest.Mock).mockResolvedValue([]);
      await expect(upload({ viewKey: 'sleeve' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(upload({ viewKey: '../x' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(s3.uploadPrivateObject).not.toHaveBeenCalled();
    });

    it('refuses a file drawn from an older save of the design (409), so it is never filed under a newer one', async () => {
      await expect(
        upload({ version: new Date(0).toISOString() }),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(upload({ version: '' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(s3.uploadPrivateObject).not.toHaveBeenCalled();
      expect(prisma.designPrintFile.upsert).not.toHaveBeenCalled();
      expect(moderationService.moderate).not.toHaveBeenCalled();
    });

    it('moderates the picture from its bytes (no link) before anything is stored', async () => {
      await upload();

      expect(moderationService.moderate).toHaveBeenCalledWith(
        expect.objectContaining({
          imageUrl: expect.stringMatching(/^data:image\/webp;base64,/),
        }),
      );
    });

    it('records a stricter outcome on the design, and stores nothing new when the picture is rejected', async () => {
      moderationService.moderate.mockResolvedValue({
        status: ModerationStatus.REJECTED,
        notes: 'bad',
        maxScore: 0.9,
      });

      await expect(upload()).rejects.toBeInstanceOf(BadRequestException);

      expect(moderationDecisions.recordAiDecisionInTx).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          subjectId: 'design-1',
          outcome: ModerationStatus.REJECTED,
        }),
      );
      expect(s3.uploadPrivateObject).not.toHaveBeenCalled();
      expect(prisma.designPrintFile.upsert).not.toHaveBeenCalled();
    });

    it('never lifts a design to APPROVED by a new print file', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        moderationStatus: ModerationStatus.FLAGGED,
      });
      moderationService.moderate.mockResolvedValue(APPROVED_RESULT);

      await upload();

      expect(moderationDecisions.recordAiDecisionInTx).not.toHaveBeenCalled();
      expect(prisma.design.update).not.toHaveBeenCalled();
    });

    it('stores the same picture again without moderating or writing it twice, but refreshes its fingerprint', async () => {
      await upload();
      const first = (prisma.designPrintFile.upsert as jest.Mock).mock
        .calls[0][0].create;
      jest.clearAllMocks();
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.productView.findMany as jest.Mock).mockResolvedValue([
        { id: 'pv-1', printAreas: [{ x: 0, y: 0, width: 1, height: 1 }] },
      ]);
      (prisma.designPrintFile.findUnique as jest.Mock).mockResolvedValue({
        sha256: first.sha256,
      });

      await upload();

      expect(moderationService.moderate).not.toHaveBeenCalled();
      expect(s3.uploadPrivateObject).not.toHaveBeenCalled();
      expect(prisma.designPrintFile.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            fingerprint: expect.not.stringMatching(first.fingerprint),
          }),
        }),
      );
    });
  });

  describe('printFileStatus (TTW-387)', () => {
    const area = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };
    const text = (content: string) => ({
      fabricJson: {
        objects: [{ type: 'Textbox', text: content, left: 5, top: 6 }],
      },
    });
    const designWith = (views: Record<string, unknown>) => ({
      ...mockDesign,
      designData: { views },
    });

    beforeEach(() => {
      (prisma.productView.findMany as jest.Mock).mockResolvedValue([
        { key: 'front', printAreas: [area] },
        { key: 'back', printAreas: [area] },
        { key: 'sleeve', printAreas: [] },
      ]);
      (prisma.designPrintFile as unknown as { findMany: jest.Mock }).findMany =
        jest.fn().mockResolvedValue([]);
    });

    it('lists the faces that hold artwork, and none that do not', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(
        designWith({
          front: text('Hi'),
          back: { fabricJson: { objects: [] } },
        }),
      );

      const status = await service.printFileStatus('user-1', 'design-1');

      expect(status).toEqual({ faces: [{ viewKey: 'front', current: false }] });
    });

    it('leaves out a face with artwork but no print area: no file can be drawn for it', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(
        designWith({ front: text('Hi'), sleeve: text('Side') }),
      );

      const status = await service.printFileStatus('user-1', 'design-1');

      expect(status.faces).toEqual([{ viewKey: 'front', current: false }]);
    });

    it('says a face is current only while its file was drawn from this face and print area', async () => {
      const data = designWith({ front: text('Hi'), back: text('Yo') });
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(data);
      (
        prisma.designPrintFile as unknown as { findMany: jest.Mock }
      ).findMany.mockResolvedValue([
        {
          viewKey: 'front',
          fingerprint: faceFingerprintOf(data.designData, 'front', area),
        },
        // Drawn from an older version of the back.
        {
          viewKey: 'back',
          fingerprint: faceFingerprintOf(
            designWith({ back: text('Old') }).designData,
            'back',
            area,
          ),
        },
      ]);

      const status = await service.printFileStatus('user-1', 'design-1');

      expect(status.faces).toEqual([
        { viewKey: 'front', current: true },
        { viewKey: 'back', current: false },
      ]);
    });

    it('never counts a file without a fingerprint as current', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(
        designWith({ front: text('Hi') }),
      );
      (
        prisma.designPrintFile as unknown as { findMany: jest.Mock }
      ).findMany.mockResolvedValue([{ viewKey: 'front', fingerprint: null }]);

      const status = await service.printFileStatus('user-1', 'design-1');

      expect(status.faces).toEqual([{ viewKey: 'front', current: false }]);
    });

    it("refuses another customer's design", async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);

      await expect(
        service.printFileStatus('user-2', 'design-1'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  // -------------------------------------------------------------------------
  // uploadThumbnail
  // -------------------------------------------------------------------------

  describe('uploadThumbnail', () => {
    let png: Buffer;
    beforeAll(async () => {
      png = await sharp({
        create: { width: 4, height: 4, channels: 3, background: '#ff0000' },
      })
        .png()
        .toBuffer();
    });

    it('stores the picture in the PRIVATE bucket under a fixed key, re-encoded as WebP, and keeps only an API path (TTW-237)', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockDesign,
      );

      const result = await service.uploadThumbnail('user-1', 'design-1', {
        buffer: png,
        mimetype: 'image/png',
      });

      expect(s3.uploadObject).not.toHaveBeenCalled();
      expect(s3.uploadPrivateObject).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'design-thumbnails/design-1',
          contentType: 'image/webp',
        }),
      );
      const stored = (s3.uploadPrivateObject as jest.Mock).mock.calls[0][0]
        .buffer as Buffer;
      expect((await sharp(stored).metadata()).format).toBe('webp');
      expect(result).toEqual({ thumbnailUrl: '/designs/design-1/thumbnail' });
      expect(prisma.design.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'design-1' },
          data: { thumbnailUrl: '/designs/design-1/thumbnail' },
        }),
      );
    });

    it('moderates the new picture from its bytes (no link) and records the decision, so an old APPROVED cannot carry over', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        designData: {
          version: 1,
          views: {
            front: {
              productViewId: 'pv-1',
              layers: [{ type: 'text', content: 'Hello' }],
            },
          },
        },
      });
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockDesign,
      );
      moderationService.moderate.mockResolvedValue({
        status: ModerationStatus.FLAGGED,
        notes: 'Categories above threshold: violence: 0.500',
        maxScore: 0.5,
      });

      await service.uploadThumbnail('user-1', 'design-1', {
        buffer: png,
        mimetype: 'image/png',
      });

      expect(moderationService.moderate).toHaveBeenCalledWith({
        text: 'Hello',
        imageUrl: expect.stringMatching(/^data:image\/webp;base64,/),
      });
      expect(moderationDecisions.recordAiDecisionInTx).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          subjectId: 'design-1',
          outcome: ModerationStatus.FLAGGED,
          withdrawPendingAppeals: true,
        }),
      );
    });

    it.each([
      ['REJECTED', ModerationStatus.REJECTED],
      ['FLAGGED', ModerationStatus.FLAGGED],
      ['PENDING', ModerationStatus.PENDING],
    ])(
      'never lets the AI lift a %s design to APPROVED by a new picture',
      async (_n, status) => {
        (prisma.design.findUnique as jest.Mock).mockResolvedValue({
          ...mockDesign,
          moderationStatus: status,
        });
        moderationService.moderate.mockResolvedValue(APPROVED_RESULT);

        await service.uploadThumbnail('user-1', 'design-1', {
          buffer: png,
          mimetype: 'image/png',
        });

        expect(moderationDecisions.recordAiDecisionInTx).not.toHaveBeenCalled();
        // The picture itself is still stored and the path set.
        expect(prisma.design.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: { thumbnailUrl: '/designs/design-1/thumbnail' },
          }),
        );
      },
    );

    it('records a stricter AI outcome on a PENDING design', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        moderationStatus: ModerationStatus.PENDING,
      });
      moderationService.moderate.mockResolvedValue({
        status: ModerationStatus.REJECTED,
        notes: 'bad',
        maxScore: 0.9,
      });
      await service.uploadThumbnail('user-1', 'design-1', {
        buffer: png,
        mimetype: 'image/png',
      });
      expect(moderationDecisions.recordAiDecisionInTx).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ outcome: ModerationStatus.REJECTED }),
      );
    });

    it('sets no thumbnail path when the storage write fails, so nothing points to a missing picture (TTW-237)', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (s3.uploadPrivateObject as jest.Mock).mockRejectedValueOnce(
        new Error('storage down'),
      );

      await expect(
        service.uploadThumbnail('user-1', 'design-1', {
          buffer: png,
          mimetype: 'image/png',
        }),
      ).rejects.toThrow('storage down');

      expect(prisma.design.update).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: { thumbnailUrl: '/designs/design-1/thumbnail' },
        }),
      );
    });

    it('sets the thumbnail path only after the picture is stored (TTW-237)', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);

      await service.uploadThumbnail('user-1', 'design-1', {
        buffer: png,
        mimetype: 'image/png',
      });

      const updateCall = (
        prisma.design.update as jest.Mock
      ).mock.calls.findIndex(
        ([arg]) => arg?.data?.thumbnailUrl === '/designs/design-1/thumbnail',
      );
      expect(updateCall).toBeGreaterThanOrEqual(0);
      const updateOrder = (prisma.design.update as jest.Mock).mock
        .invocationCallOrder[updateCall];
      const uploadOrder = (s3.uploadPrivateObject as jest.Mock).mock
        .invocationCallOrder[0];
      expect(updateOrder).toBeGreaterThan(uploadOrder);
    });

    it('commits the status change before the new picture replaces the old object', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      moderationService.moderate.mockResolvedValue({
        status: ModerationStatus.FLAGGED,
        notes: 'x',
        maxScore: 0.5,
      });
      await service.uploadThumbnail('user-1', 'design-1', {
        buffer: png,
        mimetype: 'image/png',
      });
      const decisionOrder =
        moderationDecisions.recordAiDecisionInTx.mock.invocationCallOrder[0];
      const uploadOrder = (s3.uploadPrivateObject as jest.Mock).mock
        .invocationCallOrder[0];
      expect(decisionOrder).toBeLessThan(uploadOrder);
    });

    it('refuses bytes that are not an image even when the client claims image/png, and stores nothing', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      await expect(
        service.uploadThumbnail('user-1', 'design-1', {
          buffer: Buffer.from('<html>not an image</html>'),
          mimetype: 'image/png',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(s3.uploadPrivateObject).not.toHaveBeenCalled();
      expect(prisma.design.update).not.toHaveBeenCalled();
    });

    it('throws BadRequestException for unsupported MIME type', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      await expect(
        service.uploadThumbnail('user-1', 'design-1', {
          buffer: png,
          mimetype: 'image/gif',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ForbiddenException when user does not own the design', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        userId: 'other-user',
      });
      await expect(
        service.uploadThumbnail('user-1', 'design-1', {
          buffer: png,
          mimetype: 'image/png',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(s3.uploadPrivateObject).not.toHaveBeenCalled();
    });
  });

  describe('openThumbnail (TTW-237)', () => {
    const withThumb = (status: ModerationStatus) => ({
      id: 'design-1',
      userId: 'user-1',
      moderationStatus: status,
      thumbnailUrl: '/designs/design-1/thumbnail',
    });
    const owner = { id: 'user-1', role: UserRole.CUSTOMER };
    const stranger = { id: 'user-2', role: UserRole.CUSTOMER };
    const admin = { id: 'admin-1', role: UserRole.ADMIN };

    beforeEach(() => {
      (s3.getPrivateObjectStream as jest.Mock).mockResolvedValue({
        stream: Readable.from([Buffer.from('webp-bytes')]),
        contentLength: 10,
      });
    });

    it.each([
      ['PENDING', ModerationStatus.PENDING],
      ['FLAGGED', ModerationStatus.FLAGGED],
      ['REJECTED', ModerationStatus.REJECTED],
      ['APPROVED', ModerationStatus.APPROVED],
    ])('lets the owner and an admin read a %s design', async (_n, status) => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(
        withThumb(status),
      );
      for (const actor of [owner, admin]) {
        (s3.getPrivateObjectStream as jest.Mock).mockResolvedValue({
          stream: Readable.from([Buffer.from('webp-bytes')]),
          contentLength: 10,
        });
        const res = await service.openThumbnail(actor, 'design-1');
        expect(res.contentType).toBe('image/webp');
        expect(res.contentLength).toBe(10);
      }
      expect(s3.getPrivateObjectStream).toHaveBeenCalledWith(
        'design-thumbnails/design-1',
      );
    });

    it.each([
      ['PENDING', ModerationStatus.PENDING],
      ['FLAGGED', ModerationStatus.FLAGGED],
      ['REJECTED', ModerationStatus.REJECTED],
    ])(
      'answers the same 404 to a visitor and to another customer for a %s design',
      async (_n, status) => {
        (prisma.design.findUnique as jest.Mock).mockResolvedValue(
          withThumb(status),
        );
        for (const actor of [null, stranger]) {
          await expect(
            service.openThumbnail(actor, 'design-1'),
          ).rejects.toThrow(new NotFoundException('Thumbnail not found'));
        }
        expect(s3.getPrivateObjectStream).not.toHaveBeenCalled();
      },
    );

    it('lets a visitor read an APPROVED design', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(
        withThumb(ModerationStatus.APPROVED),
      );
      const res = await service.openThumbnail(null, 'design-1');
      expect(res.contentType).toBe('image/webp');
    });

    it('closes the thumbnail as soon as an approved design is rejected (rule checked on every read)', async () => {
      const find = prisma.design.findUnique as jest.Mock;
      find.mockResolvedValueOnce(withThumb(ModerationStatus.APPROVED));
      await expect(
        service.openThumbnail(null, 'design-1'),
      ).resolves.toBeDefined();
      find.mockResolvedValueOnce(withThumb(ModerationStatus.REJECTED));
      await expect(service.openThumbnail(null, 'design-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('answers 404 for an unknown design, a design with no thumbnail, and a storage failure', async () => {
      const find = prisma.design.findUnique as jest.Mock;
      find.mockResolvedValueOnce(null);
      await expect(service.openThumbnail(owner, 'nope')).rejects.toThrow(
        NotFoundException,
      );
      find.mockResolvedValueOnce({
        ...withThumb(ModerationStatus.APPROVED),
        thumbnailUrl: null,
      });
      await expect(service.openThumbnail(owner, 'design-1')).rejects.toThrow(
        NotFoundException,
      );
      find.mockResolvedValueOnce(withThumb(ModerationStatus.APPROVED));
      (s3.getPrivateObjectStream as jest.Mock).mockRejectedValue(
        new Error('missing'),
      );
      await expect(service.openThumbnail(owner, 'design-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // -------------------------------------------------------------------------
  // duplicate
  // -------------------------------------------------------------------------

  describe('duplicate', () => {
    it('clones the design with PENDING moderation and "Copy of" name', async () => {
      const original = {
        ...mockDesign,
        views: [
          {
            id: 'dv-1',
            designId: 'design-1',
            productViewId: 'pv-1',
            isUsed: true,
            layerCount: 2,
          },
        ],
      };
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(original);
      (prisma.design.create as jest.Mock).mockResolvedValue({
        ...mockDesign,
        id: 'design-2',
        name: 'Copy of My Design',
        moderationStatus: ModerationStatus.PENDING,
      });
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue({
        ...mockDesign,
        id: 'design-2',
        name: 'Copy of My Design',
        moderationStatus: ModerationStatus.PENDING,
      });

      const result = await service.duplicate('user-1', 'design-1');

      expect(prisma.design.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: 'Copy of My Design',
            moderationStatus: ModerationStatus.PENDING,
          }),
        }),
      );
      expect(moderationDecisions.recordDecisionInTx).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          outcome: ModerationStatus.PENDING,
          withdrawPendingAppeals: false,
        }),
      );
      expect(prisma.designView.createMany).toHaveBeenCalled();
      expect(result.id).toBe('design-2');
      expect(result).not.toHaveProperty('moderationNotes');
    });

    describe('thumbnail of the copy (TTW-237)', () => {
      const original = {
        ...mockDesign,
        thumbnailUrl: '/designs/design-1/thumbnail',
        views: [],
      };
      const copyRow = {
        ...mockDesign,
        id: 'design-2',
        name: 'Copy of My Design',
        thumbnailUrl: null,
        moderationStatus: ModerationStatus.PENDING,
      };
      beforeEach(() => {
        (prisma.design.create as jest.Mock).mockResolvedValue(copyRow);
        (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
          copyRow,
        );
        (prisma.design.update as jest.Mock).mockImplementation(
          ({ data }: { data: object }) =>
            Promise.resolve({ ...copyRow, ...data }),
        );
      });

      it('gives the copy its own object and its own path, never the original path', async () => {
        (prisma.design.findUnique as jest.Mock).mockResolvedValue(original);
        (s3.getPrivateObjectBuffer as jest.Mock).mockResolvedValue(
          Buffer.from('bytes'),
        );

        const result = await service.duplicate('user-1', 'design-1');

        expect(
          (prisma.design.create as jest.Mock).mock.calls[0][0].data,
        ).not.toHaveProperty('thumbnailUrl', original.thumbnailUrl);
        expect(s3.getPrivateObjectBuffer).toHaveBeenCalledWith(
          'design-thumbnails/design-1',
        );
        expect(s3.uploadPrivateObject).toHaveBeenCalledWith({
          key: 'design-thumbnails/design-2',
          buffer: Buffer.from('bytes'),
          contentType: 'image/webp',
        });
        expect(result.thumbnailUrl).toBe('/designs/design-2/thumbnail');
        expect(result.moderationStatus).toBe(ModerationStatus.PENDING);
      });

      it('copies nothing when the original has no thumbnail', async () => {
        (prisma.design.findUnique as jest.Mock).mockResolvedValue({
          ...original,
          thumbnailUrl: null,
        });
        const result = await service.duplicate('user-1', 'design-1');
        expect(s3.getPrivateObjectBuffer).not.toHaveBeenCalled();
        expect(s3.uploadPrivateObject).not.toHaveBeenCalled();
        expect(result.thumbnailUrl).toBeNull();
      });

      it('still duplicates, without a thumbnail, when the copy of the picture fails', async () => {
        (prisma.design.findUnique as jest.Mock).mockResolvedValue(original);
        (s3.getPrivateObjectBuffer as jest.Mock).mockRejectedValue(
          new Error('gone'),
        );
        const result = await service.duplicate('user-1', 'design-1');
        expect(result.id).toBe('design-2');
        expect(result.thumbnailUrl).toBeNull();
      });
    });

    it('throws NotFoundException when original design does not exist', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(service.duplicate('user-1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws ForbiddenException when user does not own the design', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        userId: 'other-user',
        views: [],
      });
      await expect(service.duplicate('user-1', 'design-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // -------------------------------------------------------------------------
  // createShareLink / findByShareToken
  // -------------------------------------------------------------------------

  describe('createShareLink', () => {
    it('creates a digested link and returns shareUrl from configured origin', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.designShareLink.create as jest.Mock).mockResolvedValue({
        id: 'link-1',
        expiresAt: new Date(Date.now() + 7 * 86400000),
        policyVersion: 'design-share-policy/v1-interim-2026-08-20',
      });
      (prisma.design.update as jest.Mock).mockResolvedValue(mockDesign);

      const result = await service.createShareLink('user-1', 'design-1', 7);

      expect(result.shareToken.length).toBeGreaterThan(20);
      expect(result.shareUrl).toContain(
        'https://app.example.com/design/shared/',
      );
      expect(prisma.designShareLink.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tokenHash: hashDesignShareToken(result.shareToken),
          }),
        }),
      );
    });

    it('lists share links without plaintext', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.designShareLink.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'link-1',
          policyVersion: 'design-share-policy/v1-interim-2026-08-20',
          expiresAt: new Date(),
          revokedAt: null,
          lastAccessedAt: null,
          createdAt: new Date(),
        },
      ]);
      const rows = await service.listShareLinks('user-1', 'design-1');
      expect(rows[0].id).toBe('link-1');
      expect(rows[0]).not.toHaveProperty('tokenHash');
    });

    it('idempotently revokes a share link', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.designShareLink.findFirst as jest.Mock).mockResolvedValue({
        id: 'link-1',
        revokedAt: null,
      });
      (prisma.designShareLink.update as jest.Mock).mockResolvedValue({
        id: 'link-1',
        revokedAt: new Date('2026-08-20T00:00:00Z'),
      });
      const result = await service.revokeShareLink(
        'user-1',
        'design-1',
        'link-1',
      );
      expect(result.revokedAt).toBeTruthy();
    });

    it('rejects invalid ttlDays', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      await expect(
        service.createShareLink('user-1', 'design-1', 14),
      ).rejects.toThrow(BadRequestException);
    });

    it('generateShareToken delegates to createShareLink', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.designShareLink.create as jest.Mock).mockResolvedValue({
        id: 'link-1',
        expiresAt: new Date(Date.now() + 7 * 86400000),
        policyVersion: 'design-share-policy/v1-interim-2026-08-20',
      });
      (prisma.design.update as jest.Mock).mockResolvedValue(mockDesign);
      const result = await service.generateShareToken('user-1', 'design-1');
      expect(result.shareUrl).toContain('/design/shared/');
    });

    it('returns existing revokedAt without updating again', async () => {
      const revokedAt = new Date('2026-01-01T00:00:00Z');
      (prisma.design.findUnique as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.designShareLink.findFirst as jest.Mock).mockResolvedValue({
        id: 'link-1',
        revokedAt,
      });
      const result = await service.revokeShareLink(
        'user-1',
        'design-1',
        'link-1',
      );
      expect(result.revokedAt).toEqual(revokedAt);
      expect(prisma.designShareLink.update).not.toHaveBeenCalled();
    });

    it('rejects non-APPROVED designs', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        moderationStatus: ModerationStatus.PENDING,
      });
      await expect(
        service.createShareLink('user-1', 'design-1', 7),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ForbiddenException for wrong owner', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        userId: 'other',
      });
      await expect(
        service.createShareLink('user-1', 'design-1', 7),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('findByShareToken', () => {
    it('returns allowlisted fields for a valid link', async () => {
      (prisma.designShareLink.findUnique as jest.Mock).mockResolvedValue({
        id: 'link-1',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        design: {
          ...mockDesign,
          product: { id: 'prod-1', name: 'Tee', slug: 'tee' },
          views: [],
        },
      });
      (prisma.designShareLink.update as jest.Mock).mockResolvedValue({});

      const result = await service.findByShareToken(
        'abcdefghijklmnopqrstuvwxyz0123456789',
      );
      expect(result.id).toBe('design-1');
      expect(result).not.toHaveProperty('shareToken');
      expect(result).not.toHaveProperty('moderationStatus');
    });

    it('pins the public response contract: product.id is the only product id (TTW-236)', async () => {
      (prisma.designShareLink.findUnique as jest.Mock).mockResolvedValue({
        id: 'link-1',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        design: {
          ...mockDesign,
          product: { id: 'prod-1', name: 'Tee', slug: 'tee' },
          views: [],
        },
      });
      (prisma.designShareLink.update as jest.Mock).mockResolvedValue({});

      const result = await service.findByShareToken(
        'abcdefghijklmnopqrstuvwxyz0123456789',
      );

      // The mock ignores `select`, so pin what the database is asked for: the shared
      // page reads `product.id`; owner id and a duplicate `productId` are never selected.
      const args = (prisma.designShareLink.findUnique as jest.Mock).mock
        .calls[0][0] as {
        select: {
          design: { select: Record<string, unknown> & { product: unknown } };
        };
      };
      const selected = args.select.design.select;
      expect(selected.product).toEqual({
        select: { id: true, name: true, slug: true },
      });
      expect(selected).not.toHaveProperty('productId');
      expect(selected).not.toHaveProperty('userId');
      expect(selected).not.toHaveProperty('shareToken');
      expect(result.product.id).toBe('prod-1');
      expect(result).not.toHaveProperty('moderationStatus');
    });

    it('throws NotFoundException for short tokens', async () => {
      await expect(service.findByShareToken('short')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.designShareLink.findUnique).not.toHaveBeenCalled();
    });

    it('throws NotFoundException for revoked links', async () => {
      (prisma.designShareLink.findUnique as jest.Mock).mockResolvedValue({
        id: 'link-1',
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(),
        design: {
          ...mockDesign,
          product: { id: 'prod-1', name: 'Tee', slug: 'tee' },
          views: [],
        },
      });
      await expect(
        service.findByShareToken('abcdefghijklmnopqrstuvwxyz0123456789'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException for unknown token', async () => {
      (prisma.designShareLink.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(
        service.findByShareToken('abcdefghijklmnopqrstuvwxyz0123456789'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException for expired token', async () => {
      (prisma.designShareLink.findUnique as jest.Mock).mockResolvedValue({
        id: 'link-1',
        expiresAt: new Date(Date.now() - 1000),
        revokedAt: null,
        design: {
          ...mockDesign,
          product: { id: 'prod-1', name: 'Tee', slug: 'tee' },
          views: [],
        },
      });
      await expect(
        service.findByShareToken('abcdefghijklmnopqrstuvwxyz0123456789'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // -------------------------------------------------------------------------
  // design content validation (TTW-100)
  // -------------------------------------------------------------------------

  describe('design content validation (TTW-100)', () => {
    const API = 'https://api.example.com/v1';
    const imageLayer = (id: string, src?: string) => ({
      type: 'Image',
      src: src ?? `${API}/design-assets/${id}/file?variant=original`,
      data: { designAssetId: id, layerId: `layer-${id}` },
    });
    const withLayers = (objects: unknown[]) => ({
      version: 1,
      productId: 'prod-1',
      views: {
        front: {
          productViewId: 'pv-1',
          isUsed: true,
          layerCount: objects.length,
          fabricJson: { objects },
        },
      },
    });
    const createWith = (designData: Record<string, unknown>) =>
      service.create('user-1', { name: 'D', productId: 'prod-1', designData });
    const codeOf = async (promise: Promise<unknown>) => {
      try {
        await promise;
      } catch (error) {
        return (error as BadRequestException).getResponse() as {
          code?: string;
          statusCode?: number;
        };
      }
      return undefined;
    };

    beforeEach(() => {
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
        status: 'ACTIVE',
      });
      (prisma.design.create as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockDesign,
      );
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        designData: { version: 1, views: {} },
      });
      (prisma.design.update as jest.Mock).mockResolvedValue(mockDesign);
    });

    it('creates a design whose images are READY assets of the owner, asking the database once', async () => {
      (prisma.designAsset.findMany as jest.Mock).mockResolvedValue([
        { id: 'da_1', mediaAsset: { status: 'READY' } },
        { id: 'da_2', mediaAsset: { status: 'READY' } },
      ]);

      await createWith(withLayers([imageLayer('da_1'), imageLayer('da_2')]));

      expect(prisma.designAsset.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.designAsset.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ['da_1', 'da_2'] }, ownerUserId: 'user-1' },
        }),
      );
      expect(prisma.design.create).toHaveBeenCalled();
    });

    it('does not query assets for a design without images', async () => {
      await createWith(withLayers([{ type: 'IText', text: 'Hi' }]));
      expect(prisma.designAsset.findMany).not.toHaveBeenCalled();
    });

    it('refuses an external image with a stable code, before moderation and before saving', async () => {
      const body = await codeOf(
        createWith(
          withLayers([imageLayer('da_1', 'https://evil.example.com/a.png')]),
        ),
      );

      expect(body).toMatchObject({
        statusCode: 400,
        code: 'DESIGN_IMAGE_EXTERNAL',
      });
      expect(moderationService.moderate).not.toHaveBeenCalled();
      expect(prisma.design.create).not.toHaveBeenCalled();
    });

    it("refuses another user's asset with the same answer as an unknown one", async () => {
      // The owner filter returns nothing for an asset that belongs to someone else.
      (prisma.designAsset.findMany as jest.Mock).mockResolvedValue([]);

      const foreign = await codeOf(
        createWith(withLayers([imageLayer('da_x')])),
      );

      expect(foreign).toMatchObject({
        statusCode: 400,
        code: 'DESIGN_ASSET_NOT_FOUND',
      });
      expect(prisma.design.create).not.toHaveBeenCalled();
    });

    it.each(['PENDING', 'PROCESSING', 'FAILED'])(
      'refuses an asset that is %s, not READY',
      async (status) => {
        (prisma.designAsset.findMany as jest.Mock).mockResolvedValue([
          { id: 'da_1', mediaAsset: { status } },
        ]);

        const body = await codeOf(createWith(withLayers([imageLayer('da_1')])));

        expect(body).toMatchObject({ code: 'DESIGN_ASSET_NOT_READY' });
        expect(prisma.design.create).not.toHaveBeenCalled();
      },
    );

    it.each(['FLAGGED', 'REJECTED'])(
      'refuses an image whose moderation is %s, even when it is READY',
      async (moderationStatus) => {
        (prisma.designAsset.findMany as jest.Mock).mockResolvedValue([
          { id: 'da_1', mediaAsset: { status: 'READY', moderationStatus } },
        ]);

        const body = await codeOf(createWith(withLayers([imageLayer('da_1')])));

        expect(body).toMatchObject({ code: 'DESIGN_ASSET_NOT_APPROVED' });
        expect(prisma.design.create).not.toHaveBeenCalled();
      },
    );

    it.each(['APPROVED', 'PENDING'])(
      'accepts a READY image whose moderation is %s (a moderation outage leaves PENDING)',
      async (moderationStatus) => {
        (prisma.designAsset.findMany as jest.Mock).mockResolvedValue([
          { id: 'da_1', mediaAsset: { status: 'READY', moderationStatus } },
        ]);

        await createWith(withLayers([imageLayer('da_1')]));

        expect(prisma.design.create).toHaveBeenCalled();
      },
    );

    it('has no local fallback in a named environment such as staging', async () => {
      const previous = process.env.NODE_ENV;
      process.env.NODE_ENV = 'staging';
      try {
        config.get.mockImplementation(() => undefined);
        const body = await codeOf(
          createWith(
            withLayers([
              imageLayer(
                'da_1',
                'http://localhost:3001/v1/design-assets/da_1/file',
              ),
            ]),
          ),
        );
        expect(body).toMatchObject({ code: 'DESIGN_IMAGE_EXTERNAL' });
      } finally {
        process.env.NODE_ENV = previous;
      }
    });

    it('refuses an unknown object type', async () => {
      const body = await codeOf(
        createWith(withLayers([{ type: 'rect', left: 1 }])),
      );
      expect(body).toMatchObject({ code: 'DESIGN_OBJECT_TYPE_NOT_ALLOWED' });
    });

    it('gives the size limit a stable code too, and keeps the 2 MB limit', async () => {
      const body = await codeOf(
        createWith(
          withLayers([{ type: 'IText', text: 'a'.repeat(2_000_001) }]),
        ),
      );
      expect(body).toMatchObject({ code: 'DESIGN_TOO_LARGE' });
    });

    it('applies the same rules on update, with the design owner as the asset owner', async () => {
      (prisma.designAsset.findMany as jest.Mock).mockResolvedValue([]);

      const body = await codeOf(
        service.update('user-1', 'design-1', {
          designData: withLayers([imageLayer('da_x')]),
        }),
      );

      expect(body).toMatchObject({ code: 'DESIGN_ASSET_NOT_FOUND' });
      expect(prisma.designAsset.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ['da_x'] }, ownerUserId: 'user-1' },
        }),
      );
      expect(prisma.design.update).not.toHaveBeenCalled();
    });

    it('refuses an external image on update before moderation', async () => {
      const body = await codeOf(
        service.update('user-1', 'design-1', {
          designData: withLayers([
            imageLayer('da_1', 'https://evil.example.com/a.png'),
          ]),
        }),
      );

      expect(body).toMatchObject({ code: 'DESIGN_IMAGE_EXTERNAL' });
      expect(moderationService.moderate).not.toHaveBeenCalled();
      expect(prisma.design.update).not.toHaveBeenCalled();
    });

    it('outside production, falls back to the local API address the app uses by default', async () => {
      config.get.mockImplementation(() => undefined);
      (prisma.designAsset.findMany as jest.Mock).mockResolvedValue([
        { id: 'da_1', mediaAsset: { status: 'READY' } },
      ]);

      await createWith(
        withLayers([
          imageLayer(
            'da_1',
            'http://localhost:3001/v1/design-assets/da_1/file?variant=original',
          ),
        ]),
      );

      expect(prisma.design.create).toHaveBeenCalled();
    });

    it('does not re-validate saved content when only the name changes', async () => {
      await service.update('user-1', 'design-1', { name: 'Renamed' });
      expect(prisma.designAsset.findMany).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // AI screening turned off (TTW-252)
  // -------------------------------------------------------------------------

  describe('with AI screening turned off (TTW-252)', () => {
    const OFF_NOTES = 'AI screening is turned off';
    const textDesign = {
      version: 1,
      views: {
        front: {
          productViewId: 'pv-1',
          layers: [{ type: 'text', content: 'Hello' }],
        },
      },
    };
    let png: Buffer;

    beforeAll(async () => {
      png = await sharp({
        create: { width: 4, height: 4, channels: 3, background: '#ff0000' },
      })
        .png()
        .toBuffer();
    });

    beforeEach(() => {
      aiScreening = undefined;
    });

    it.each([
      ['unset', undefined],
      ['false', 'false'],
      ['a misspelt value', 'yes please'],
    ])('does not call the AI when the setting is %s', async (_n, value) => {
      aiScreening = value;
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
        status: 'ACTIVE',
      });
      (prisma.design.create as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockDesign,
      );
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        productId: 'prod-1',
      });

      await service.create('user-1', {
        name: 'D',
        productId: 'prod-1',
        designData: textDesign,
      });

      expect(moderationService.moderate).not.toHaveBeenCalled();
    });

    it('creates a design that waits for an admin, and records the PENDING decision', async () => {
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
        status: 'ACTIVE',
      });
      (prisma.design.create as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockDesign,
      );
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        productId: 'prod-1',
      });

      await service.create('user-1', {
        name: 'D',
        productId: 'prod-1',
        designData: textDesign,
      });

      const createArgs = (prisma.design.create as jest.Mock).mock.calls[0][0];
      expect(createArgs.data.moderationStatus).toBe(ModerationStatus.PENDING);
      expect(moderationDecisions.recordAiDecisionInTx).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          outcome: ModerationStatus.PENDING,
          notes: OFF_NOTES,
          maxScore: 0,
        }),
      );
    });

    it('does not call the AI when the content of a design changes, and records PENDING', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        productId: 'prod-1',
      });
      (prisma.design.update as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockDesign,
      );
      (prisma.productView.findMany as jest.Mock).mockResolvedValue([
        { id: 'pv-1' },
      ]);

      await service.update('user-1', 'design-1', { designData: textDesign });

      expect(moderationService.moderate).not.toHaveBeenCalled();
      expect(moderationDecisions.recordAiDecisionInTx).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          outcome: ModerationStatus.PENDING,
          notes: OFF_NOTES,
        }),
      );
    });

    it('holds the design when the document changed between the read and the write (TTW-286)', async () => {
      aiScreening = 'true';
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        productId: 'prod-1',
        designData: textDesign,
      });
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockDesign,
      );
      moderationDecisions.lockDesignReviewInTx.mockResolvedValueOnce({
        status: ModerationStatus.APPROVED,
        designData: { version: 1, views: {} },
        thumbnailUrl: null,
        underReview: false,
        rejectionUnlifted: false,
        humanDecisionId: null,
      });

      await service.update('user-1', 'design-1', { designData: textDesign });

      expect(moderationService.moderate).not.toHaveBeenCalled();
      expect(moderationDecisions.recordAiDecisionInTx).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ outcome: ModerationStatus.PENDING }),
      );
    });

    it('does not send the new picture to the AI, and an APPROVED design goes back to PENDING so no unscreened picture is public', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        moderationStatus: ModerationStatus.APPROVED,
        designData: textDesign,
      });

      await service.uploadThumbnail('user-1', 'design-1', {
        buffer: png,
        mimetype: 'image/png',
      });

      expect(moderationService.moderate).not.toHaveBeenCalled();
      expect(moderationDecisions.recordAiDecisionInTx).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          subjectId: 'design-1',
          outcome: ModerationStatus.PENDING,
          notes: OFF_NOTES,
        }),
      );
    });

    it('leaves a design that is already waiting or refused as it is when its picture changes', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        moderationStatus: ModerationStatus.REJECTED,
        designData: textDesign,
      });

      await service.uploadThumbnail('user-1', 'design-1', {
        buffer: png,
        mimetype: 'image/png',
      });

      expect(moderationService.moderate).not.toHaveBeenCalled();
      expect(moderationDecisions.recordAiDecisionInTx).not.toHaveBeenCalled();
    });

    it.each([['true'], ['1'], [' TRUE ']])(
      'calls the AI again when the setting is %j',
      async (value) => {
        aiScreening = value;
        (prisma.product.findUnique as jest.Mock).mockResolvedValue({
          id: 'prod-1',
          status: 'ACTIVE',
        });
        (prisma.design.create as jest.Mock).mockResolvedValue(mockDesign);
        (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
          mockDesign,
        );
        (prisma.design.findUnique as jest.Mock).mockResolvedValue({
          productId: 'prod-1',
        });

        await service.create('user-1', {
          name: 'D',
          productId: 'prod-1',
          designData: textDesign,
        });

        expect(moderationService.moderate).toHaveBeenCalledTimes(1);
      },
    );
  });

  // -------------------------------------------------------------------------
  // TTW-287: the screening reads exactly the texts the print copy keeps
  // -------------------------------------------------------------------------

  describe('screened texts (TTW-287)', () => {
    const API = 'https://api.example.com/v1';
    const text = (words: string, type = 'IText', extra: object = {}) => ({
      type,
      text: words,
      ...extra,
    });
    const hidden = (words: string) => text(words, 'IText', { visible: false });
    const image = {
      type: 'Image',
      src: `${API}/design-assets/da_1/file`,
      data: { designAssetId: 'da_1', layerId: 'l-1' },
    };
    const side = (objects?: unknown[], layers?: unknown[]) => ({
      ...(objects && { fabricJson: { objects } }),
      ...(layers && { layers }),
    });
    const documentOf = (views: Record<string, unknown>) => ({
      version: 1,
      productId: 'prod-1',
      views,
    });

    beforeEach(() => {
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
        status: 'ACTIVE',
      });
      (prisma.design.create as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.design.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockDesign,
      );
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        designData: documentOf({}),
      });
      (prisma.design.update as jest.Mock).mockResolvedValue(mockDesign);
      (prisma.designAsset.findMany as jest.Mock).mockResolvedValue([
        { id: 'da_1', mediaAsset: { status: 'READY' } },
      ]);
    });

    /** What the AI is asked to read when this document is created. */
    const screenedOnCreate = async (views: Record<string, unknown>) => {
      moderationService.moderate.mockClear();
      await service.create('user-1', {
        name: 'D',
        productId: 'prod-1',
        designData: documentOf(views),
      });
      return moderationService.moderate.mock.calls[0]?.[0].text;
    };

    it.each([
      'i-text',
      'I-Text',
      'IText',
      'itext',
      'ITEXT',
      'textbox',
      'Textbox',
      'TextBox',
      'TEXTBOX',
      'text',
      'Text',
      'TEXT',
    ])('screens a layer spelled %s, in both lists', async (type) => {
      await expect(
        screenedOnCreate({ front: side([text('Current', type)]) }),
      ).resolves.toBe('Current');
      await expect(
        screenedOnCreate({
          front: side(undefined, [{ type, content: 'Legacy' }]),
        }),
      ).resolves.toBe('Legacy');
    });

    it.each([
      [
        'an empty `objects` list beside `layers`',
        { front: side([], [text('Printed')]) },
        'Printed',
      ],
      [
        'only hidden objects beside `layers`',
        { front: side([hidden('Hidden')], [text('Printed')]) },
        'Printed',
      ],
      [
        'a hidden layer beside a visible one',
        { front: side([text('Printed'), hidden('Hidden')]) },
        'Printed',
      ],
      [
        'a printable image beside `layers`',
        {
          front: side([image], [text('Shadowed')]),
          back: side([text('Printed')]),
        },
        'Printed',
      ],
      [
        'a legacy layer with both `text` and `content`',
        {
          front: side(undefined, [
            { type: 'text', text: 'Printed', content: 'Ignored' },
          ]),
        },
        'Printed',
      ],
      [
        'blank texts and a side the product may not have',
        {
          front: side([text('   '), text(' First ')]),
          sleeve: side([text('Second')]),
        },
        'First | Second',
      ],
    ])('screens what is printed: %s', async (_name, views, expected) => {
      await expect(screenedOnCreate(views)).resolves.toBe(expected);
    });

    it('does not call the AI when nothing would be printed', async () => {
      await expect(
        screenedOnCreate({ front: side([hidden('Hidden')]) }),
      ).resolves.toBeUndefined();
      expect(moderationService.moderate).not.toHaveBeenCalled();
    });

    it('screens the same texts as the print copy of an order', async () => {
      const views = {
        front: side([text('One', 'Textbox'), hidden('No'), image]),
        back: side([], [{ type: 'ITEXT', content: 'Two' }]),
        left: side([hidden('No')], [text('Three', 'Text'), hidden('No')]),
        right: side([image], [text('No')]),
        sleeve: side(undefined, [text('', 'text', { content: 'No' })]),
      };
      const printed = buildDesignSnapshot(
        {
          id: 'design-1',
          name: 'D',
          productId: 'prod-1',
          designData: documentOf(views),
        },
        Object.keys(views).map((key, sortOrder) => ({
          id: `pv-${key}`,
          key,
          displayName: key,
          sortOrder,
          printArea: null,
        })),
        new Date(),
      ).views.flatMap((view) =>
        view.layers.flatMap((layer) =>
          layer.kind === 'text' && layer.text.trim() ? [layer.text.trim()] : [],
        ),
      );

      expect(printed).toEqual(['One', 'Two', 'Three']);
      await expect(screenedOnCreate(views)).resolves.toBe(printed.join(' | '));
    });

    it('screens the same way when a design is saved again', async () => {
      await service.update('user-1', 'design-1', {
        designData: documentOf({
          front: side([], [text('Printed', 'Textbox')]),
        }),
      });

      expect(moderationService.moderate).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'Printed' }),
      );
    });

    it('screens the same way with a new thumbnail, and a malformed stored side hides nothing', async () => {
      // Not accepted by today's save-time check: only data stored before it could look so.
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        ...mockDesign,
        designData: documentOf({
          broken: null,
          front: side([], [text('First', 'Textbox')]),
          back: side([{ type: 'ITEXT', text: 5, content: 'Second' }]),
        }),
      });
      const png = await sharp({
        create: { width: 4, height: 4, channels: 3, background: '#ff0000' },
      })
        .png()
        .toBuffer();

      await service.uploadThumbnail('user-1', 'design-1', {
        buffer: png,
        mimetype: 'image/png',
      });

      expect(moderationService.moderate).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'First | Second' }),
      );
    });
  });
});
