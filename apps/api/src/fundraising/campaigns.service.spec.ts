import { Prisma } from '../generated/prisma/client';
import { Test, TestingModule } from '@nestjs/testing';
import {
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CampaignsService } from './campaigns.service';
import { PrismaService } from '../prisma/prisma.service';
import { PricingService } from '../pricing/pricing.service';
import { AuditService } from '../audit/audit.service';
import { ModerationService } from '../moderation/moderation.service';
import { ModerationDecisionService } from '../moderation/moderation-decision.service';
import { CreateCampaignDto } from './dto/create-campaign.dto';
import {
  CampaignStatus,
  ModerationStatus,
  PayoutMode,
} from '../generated/prisma/enums';
import { AdminNotifyService } from '../admin-notifications/admin-notify.service';
import { CampaignReadinessService } from './campaign-readiness.service';
import { NotificationOutboxDeliveryService } from '../mail/notification-outbox-delivery.service';
import { NotificationDispatchService } from '../notifications/notification-dispatch.service';
import {
  CAMPAIGN_READINESS_POLICY_VERSION,
  CampaignReadinessPhase,
} from './campaign-readiness.constants';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const READY_RESULT = {
  policyVersion: CAMPAIGN_READINESS_POLICY_VERSION,
  phase: CampaignReadinessPhase.SUBMIT,
  draftRevision: 1,
  approvedRevision: null,
  blockers: [],
  warnings: [],
  ready: true,
};
const APPROVED_RESULT = {
  status: ModerationStatus.APPROVED,
  notes: 'No categories above threshold',
  maxScore: 0.05,
};

const FLAGGED_RESULT = {
  status: ModerationStatus.FLAGGED,
  notes: 'Categories above threshold: harassment: 0.450',
  maxScore: 0.45,
};

const REJECTED_RESULT = {
  status: ModerationStatus.REJECTED,
  notes: 'Categories above threshold: violence: 0.900',
  maxScore: 0.9,
};

const mockCampaign = {
  id: 'camp-1',
  organizerId: 'user-1',
  title: 'School Fundraiser',
  slug: 'school-fundraiser',
  description: 'Raising funds for a new library',
  story: 'We need books.',
  status: CampaignStatus.DRAFT,
  moderationStatus: ModerationStatus.PENDING,
  moderationNotes: null,
  rejectionReason: null,
  currency: 'NGN',
  goalAmount: 500000,
  currentAmount: 0,
  draftRevision: 1,
  approvedRevision: null,
  startDate: null,
  endDate: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockReviewCampaign = { ...mockCampaign, status: CampaignStatus.REVIEW };

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('CampaignsService', () => {
  let service: CampaignsService;
  let prisma: jest.Mocked<PrismaService>;
  let pricingService: jest.Mocked<PricingService>;
  let moderationService: jest.Mocked<ModerationService>;
  let moderationDecisions: { recordAiDecisionInTx: jest.Mock };
  // The existing tests describe the AI-on behaviour: they run with the setting on (TTW-252).
  let aiScreening: string | undefined;
  let auditService: jest.Mocked<AuditService>;
  let adminNotifyService: jest.Mocked<AdminNotifyService>;
  let readinessService: { evaluate: jest.Mock };
  let outboxDelivery: { enqueueDelivery: jest.Mock };
  let notificationDispatch: { dispatch: jest.Mock };

  beforeEach(async () => {
    aiScreening = 'true';
    const mockPrisma: Record<string, unknown> = {};
    mockPrisma.$transaction = jest.fn(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma),
    );
    // TTW-111: the organiser row is locked and must be ACTIVE.
    mockPrisma.$queryRaw = jest.fn((_sql: unknown, ids: { values: string[] }) =>
      Promise.resolve(ids.values.map((id) => ({ id, status: 'ACTIVE' }))),
    );
    mockPrisma.accountSuspensionItem = {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    };
    mockPrisma.campaign = {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    };
    mockPrisma.order = { count: jest.fn().mockResolvedValue(0) };
    mockPrisma.product = { findUnique: jest.fn() };
    mockPrisma.design = { findUnique: jest.fn() };
    mockPrisma.user = {
      findUnique: jest.fn().mockResolvedValue({
        id: 'user-1',
        email: 'org@example.com',
        firstName: 'Ada',
      }),
    };
    mockPrisma.notificationOutbox = {
      create: jest.fn().mockResolvedValue({ id: 'outbox-1' }),
    };
    mockPrisma.campaignProduct = {
      create: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };
    mockPrisma.campaignProductPrice = {
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
      // TTW-331: the removed prices are read for the journal entry.
      findMany: jest.fn().mockResolvedValue([]),
    };
    const mockPricingService = {
      getMinCampaignProductPrice: jest.fn().mockResolvedValue(0),
      buildPublicCampaignOffers: jest.fn().mockReturnValue([]),
      buildOwnerDraftPreviewOffers: jest.fn().mockReturnValue([]),
    };
    const mockAuditService = {
      log: jest.fn().mockResolvedValue(undefined),
      logStrict: jest.fn().mockResolvedValue(undefined),
    };
    const mockModerationService = {
      moderate: jest.fn().mockResolvedValue(APPROVED_RESULT),
      moderateText: jest.fn().mockResolvedValue(APPROVED_RESULT),
      moderateImage: jest.fn().mockResolvedValue(APPROVED_RESULT),
    };
    const mockModerationDecisions = {
      recordAiDecision: jest.fn().mockResolvedValue({ id: 'dec-1' }),
      recordAiDecisionInTx: jest.fn().mockResolvedValue({ id: 'dec-1' }),
      recordAdminDecision: jest.fn().mockResolvedValue({ id: 'dec-1' }),
      recordAdminDecisionInTx: jest.fn().mockResolvedValue({ id: 'dec-1' }),
    };
    moderationDecisions = mockModerationDecisions;
    readinessService = {
      evaluate: jest.fn().mockResolvedValue({ ...READY_RESULT }),
    };
    outboxDelivery = {
      enqueueDelivery: jest.fn().mockResolvedValue(undefined),
    };
    notificationDispatch = {
      dispatch: jest.fn().mockResolvedValue({
        outboxId: 'outbox-1',
        queued: true,
        suppressed: false,
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CampaignsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PricingService, useValue: mockPricingService },
        { provide: AuditService, useValue: mockAuditService },
        { provide: ModerationService, useValue: mockModerationService },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) =>
              key === 'AI_SCREENING_ENABLED' ? aiScreening : undefined,
            ),
          },
        },
        {
          provide: ModerationDecisionService,
          useValue: mockModerationDecisions,
        },
        {
          provide: AdminNotifyService,
          useValue: { emit: jest.fn().mockResolvedValue(undefined) },
        },
        { provide: CampaignReadinessService, useValue: readinessService },
        {
          provide: NotificationOutboxDeliveryService,
          useValue: outboxDelivery,
        },
        {
          provide: NotificationDispatchService,
          useValue: notificationDispatch,
        },
      ],
    }).compile();

    service = module.get<CampaignsService>(CampaignsService);
    prisma = module.get(PrismaService);
    pricingService = module.get(PricingService);
    moderationService = module.get(ModerationService);
    auditService = module.get(AuditService);
    adminNotifyService = module.get(AdminNotifyService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('findAll strips moderationNotes for organizers', async () => {
    (prisma.campaign.findMany as jest.Mock).mockResolvedValue([
      {
        ...mockCampaign,
        moderationNotes: 'Categories above threshold: hate: 0.9',
        products: [],
      },
    ]);
    (prisma.campaign.count as jest.Mock).mockResolvedValue(1);
    const { items } = await service.findAll('user-1');
    expect(items[0]).not.toHaveProperty('moderationNotes');
    expect(items[0]).toEqual(
      expect.objectContaining({ id: 'camp-1', title: 'School Fundraiser' }),
    );
  });

  // -------------------------------------------------------------------------
  // create
  // -------------------------------------------------------------------------

  describe('create', () => {
    it('creates a campaign in DRAFT', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.campaign.create as jest.Mock).mockResolvedValue(mockCampaign);

      const dto: CreateCampaignDto = { title: 'School Fundraiser' };
      const result = await service.create('user-1', dto);

      expect(prisma.campaign.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          organizerId: 'user-1',
          title: 'School Fundraiser',
          slug: 'school-fundraiser',
          status: CampaignStatus.DRAFT,
        }),
      });
      expect(result).toEqual(
        expect.objectContaining({
          id: 'camp-1',
          title: 'School Fundraiser',
        }),
      );
      expect(result).not.toHaveProperty('moderationNotes');
    });

    it('throws ConflictException when slug exists', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      await expect(
        service.create('user-1', { title: 'School Fundraiser' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // -------------------------------------------------------------------------
  // findOne
  // -------------------------------------------------------------------------

  describe('findOne', () => {
    it('returns campaign when organizer owns it without moderationNotes', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        products: [],
      });
      const result = await service.findOne('user-1', 'camp-1');
      expect(result).not.toHaveProperty('moderationNotes');
      expect(result.id).toBe('camp-1');
      expect(result.draftRevision).toBe(1);
      expect(result.offers).toEqual([]);
      expect(result.readiness).toEqual(
        expect.objectContaining({ ready: true }),
      );
      expect(result.readinessPolicyVersion).toBe(
        CAMPAIGN_READINESS_POLICY_VERSION,
      );
    });

    it('throws NotFoundException when campaign not found', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(service.findOne('user-1', 'invalid')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws NotFoundException when user does not own campaign', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      await expect(service.findOne('other-user', 'camp-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // -------------------------------------------------------------------------
  // adminFindOne (TTW-359)
  // -------------------------------------------------------------------------

  describe('adminFindOne', () => {
    const offer = (overrides: Record<string, unknown> = {}) => ({
      id: 'cp-1',
      campaignId: 'camp-1',
      productId: 'prod-1',
      designId: 'design-1',
      product: {
        id: 'prod-1',
        name: 'Classic tee',
        slug: 'classic-tee',
        status: 'ACTIVE',
        productImageRoles: [
          {
            image: {
              mediaAsset: {
                derivatives: [
                  { type: 'WEBP', url: '/media/tee-large.webp' },
                  { type: 'THUMB', url: '/media/tee-thumb.webp' },
                ],
              },
            },
          },
        ],
      },
      design: {
        id: 'design-1',
        name: 'Crest',
        thumbnailUrl: '/media/crest.png',
        moderationStatus: 'APPROVED',
        moderationNotes: null,
      },
      prices: [{ currency: 'NGN', amount: '7500' }],
      ...overrides,
    });

    beforeEach(() => {
      readinessService.evaluate.mockResolvedValue({
        ready: false,
        phase: 'submit',
        blockers: [{ code: 'NO_OFFERS', message: 'Add an offer.' }],
        warnings: [],
        draftRevision: 1,
        approvedRevision: null,
      });
    });

    it('throws NotFoundException when the campaign does not exist', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(service.adminFindOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('keeps the readiness answer and the campaign fields the page relies on', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        organizer: {
          id: 'u1',
          email: 'o@x.test',
          firstName: 'A',
          lastName: 'B',
        },
        products: [],
      });
      const result = await service.adminFindOne('camp-1');
      expect(result.readiness.blockers).toHaveLength(1);
      expect(result.description).toBe('Raising funds for a new library');
      expect(result.story).toBe('We need books.');
      expect(result.organizer.email).toBe('o@x.test');
    });

    it('returns, per offer, the selling prices, the product status and its thumbnail (TTW-359)', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        organizer: {
          id: 'u1',
          email: 'o@x.test',
          firstName: 'A',
          lastName: 'B',
        },
        products: [offer()],
      });
      const result = await service.adminFindOne('camp-1');
      const [entry] = result.products;
      expect(entry.prices).toEqual([{ currency: 'NGN', amount: '7500' }]);
      expect(entry.product).toMatchObject({
        id: 'prod-1',
        name: 'Classic tee',
        status: 'ACTIVE',
        thumbnailUrl: '/media/tee-thumb.webp',
      });
      // The raw relation is not leaked to the client.
      expect(entry.product).not.toHaveProperty('productImageRoles');
    });

    it('returns only the documented offer fields, not the raw database row (TTW-359)', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        organizer: {
          id: 'u1',
          email: 'o@x.test',
          firstName: 'A',
          lastName: 'B',
        },
        products: [offer()],
      });
      const result = await service.adminFindOne('camp-1');
      expect(Object.keys(result.products[0]).sort()).toEqual([
        'design',
        'id',
        'prices',
        'product',
      ]);
    });

    it('sends the money fields as decimal strings, like the offer prices (TTW-359)', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        goalAmount: new Prisma.Decimal('500000'),
        currentAmount: new Prisma.Decimal('16000.5'),
        organizer: {
          id: 'u1',
          email: 'o@x.test',
          firstName: 'A',
          lastName: 'B',
        },
        products: [],
      });
      const result = await service.adminFindOne('camp-1');
      expect(result.goalAmount).toBe('500000');
      expect(result.currentAmount).toBe('16000.5');
    });

    it('falls back to the first derivative, then to null, for the product thumbnail', async () => {
      const noThumb = offer({
        id: 'cp-2',
        product: {
          id: 'prod-2',
          name: 'Hoodie',
          slug: 'hoodie',
          status: 'ACTIVE',
          productImageRoles: [
            {
              image: {
                mediaAsset: {
                  derivatives: [{ type: 'WEBP', url: '/media/hoodie.webp' }],
                },
              },
            },
          ],
        },
      });
      const noImage = offer({
        id: 'cp-3',
        product: {
          id: 'prod-3',
          name: 'Cap',
          slug: 'cap',
          status: 'DRAFT',
          productImageRoles: [],
        },
      });
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        organizer: {
          id: 'u1',
          email: 'o@x.test',
          firstName: 'A',
          lastName: 'B',
        },
        products: [noThumb, noImage],
      });
      const result = await service.adminFindOne('camp-1');
      expect(result.products[0].product.thumbnailUrl).toBe(
        '/media/hoodie.webp',
      );
      expect(result.products[1].product.thumbnailUrl).toBeNull();
    });

    it('asks the database only for the THUMBNAIL role image and the offer prices', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        organizer: {
          id: 'u1',
          email: 'o@x.test',
          firstName: 'A',
          lastName: 'B',
        },
        products: [],
      });
      await service.adminFindOne('camp-1');
      const include = (prisma.campaign.findUnique as jest.Mock).mock.calls[0][0]
        .include.products.include;
      expect(include.prices).toBeDefined();
      expect(include.product.select.productImageRoles.where).toEqual({
        role: 'THUMBNAIL',
      });
      expect(include.product.select.status).toBe(true);
    });
  });

  describe('findAllForAdmin', () => {
    it('includes linked design moderation context for moderation queues', async () => {
      (prisma.campaign.findMany as jest.Mock).mockResolvedValue([
        mockReviewCampaign,
      ]);

      (prisma.campaign.count as jest.Mock).mockResolvedValue(1);

      const page = await service.findAllForAdmin({
        status: CampaignStatus.REVIEW,
      });

      expect(page).toMatchObject({ total: 1, page: 1, limit: 10 });
      expect(prisma.campaign.findMany).toHaveBeenCalledWith({
        where: { status: CampaignStatus.REVIEW },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: 0,
        take: 10,
        include: {
          organizer: {
            select: { id: true, email: true, firstName: true, lastName: true },
          },
          products: {
            include: {
              product: { select: { id: true, name: true } },
              design: {
                select: {
                  id: true,
                  name: true,
                  moderationStatus: true,
                  moderationNotes: true,
                },
              },
            },
          },
        },
      });
    });
  });

  // -------------------------------------------------------------------------
  // getBySlug
  // -------------------------------------------------------------------------

  describe('getBySlug', () => {
    it('returns active campaign with performance snapshot and empty offers', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
        organizer: { firstName: 'Ada', lastName: 'Okeke' },
        products: [],
      });
      pricingService.buildPublicCampaignOffers = jest.fn().mockReturnValue([]);

      const result = await service.getBySlug('school-fundraiser');
      expect(result.performance).toBeDefined();
      expect(result.performance.currentAmount).toBe(0);
      expect(result.offerPolicyVersion).toBe(
        'public-campaign-offer/v1-interim-2026-08-21',
      );
      expect(result.products).toEqual([]);
      expect(result.organizer).toEqual({
        firstName: 'Ada',
        lastName: 'Okeke',
      });
      expect(JSON.stringify(result)).not.toMatch(/moderationNotes|sku/i);
    });

    it('throws NotFoundException when not found', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(service.getBySlug('invalid')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws NotFoundException when campaign has not started yet', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
        startDate: new Date(Date.now() + 60_000),
        organizer: {},
        products: [],
      });
      await expect(service.getBySlug('school-fundraiser')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('ends an expired active campaign once and returns its archive summary (TTW-141)', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
        endDate: new Date(Date.now() - 60_000),
        organizer: { firstName: 'Ada', lastName: 'Okeke' },
        products: [],
      });
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.order.count as jest.Mock).mockResolvedValue(3);

      const result = await service.getBySlug('school-fundraiser');

      expect(result.status).toBe(CampaignStatus.ENDED);
      expect(result.products).toEqual([]);
      expect(result.paidOrderCount).toBe(3);
      expect(prisma.campaign.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'camp-1',
          status: CampaignStatus.ACTIVE,
          endDate: expect.any(Date),
        },
        data: { status: CampaignStatus.ENDED },
      });
      expect(auditService.log).toHaveBeenCalled();
      expect(adminNotifyService.emit).toHaveBeenCalled();
      expect(outboxDelivery.enqueueDelivery).toHaveBeenCalledWith('outbox-1');
    });

    it('keeps an ended campaign visible as an archive with no offers (TTW-141, Q32)', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ENDED,
        currentAmount: 42000,
        endDate: new Date(Date.now() - 86_400_000),
        organizer: { firstName: 'Ada', lastName: 'Okeke' },
        products: [{ id: 'cp-1' }],
      });
      (prisma.order.count as jest.Mock).mockResolvedValue(5);

      const result = await service.getBySlug('school-fundraiser');

      expect(result.status).toBe(CampaignStatus.ENDED);
      expect(result.products).toEqual([]);
      expect(result.paidOrderCount).toBe(5);
      expect(result.currentAmount).toBe(42000);
      expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
      expect(pricingService.buildPublicCampaignOffers).not.toHaveBeenCalled();
    });

    it('does not report a supporter count for a live campaign (TTW-141)', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
        organizer: {},
        products: [],
      });
      const result = await service.getBySlug('school-fundraiser');
      expect(result.paidOrderCount).toBeNull();
    });

    it('maps sellable offers through PricingService and omits disclosure-sensitive fields', async () => {
      const offer = {
        campaignProductId: 'cp-1',
        productId: 'prod-1',
        product: {
          id: 'prod-1',
          name: 'Tee',
          slug: 'tee',
          description: null,
        },
        design: { id: 'd-1', name: 'Crest', thumbnailUrl: null },
        baseAmountMinor: 500_000,
        currency: 'NGN',
        priceDisclosure: 'before discounts, shipping and VAT',
        options: [],
        variants: [
          {
            id: 'var-1',
            optionValueIds: [],
            optionValueCodes: [],
            available: true,
            unitAmountMinor: 500_000,
            currency: 'NGN',
          },
        ],
      };
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
        organizer: { firstName: 'Ada', lastName: null },
        products: [{ id: 'cp-1' }],
      });
      pricingService.buildPublicCampaignOffers = jest
        .fn()
        .mockReturnValue([offer]);

      const result = await service.getBySlug('school-fundraiser');
      expect(pricingService.buildPublicCampaignOffers).toHaveBeenCalled();
      expect(result.products).toEqual([offer]);
      expect(result).not.toHaveProperty('moderationNotes');
      expect(result).not.toHaveProperty('moderationStatus');
    });
  });

  // -------------------------------------------------------------------------
  // submitForReview
  // -------------------------------------------------------------------------

  describe('submitForReview', () => {
    const pricedOffer = {
      id: 'cp-1',
      designId: 'design-1',
      design: { id: 'design-1', moderationStatus: ModerationStatus.PENDING },
      prices: [{ currency: 'NGN', amount: 10000 }],
    };

    it('transitions DRAFT → REVIEW when AI pre-approves', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        products: [pricedOffer],
      });
      (prisma.campaign.update as jest.Mock).mockResolvedValue(
        mockReviewCampaign,
      );
      (prisma.campaign.findUniqueOrThrow as jest.Mock).mockResolvedValue(
        mockReviewCampaign,
      );
      (moderationService.moderateText as jest.Mock).mockResolvedValue(
        APPROVED_RESULT,
      );

      const result = await service.submitForReview('camp-1', 'user-1');

      expect(readinessService.evaluate).toHaveBeenCalledWith(
        'camp-1',
        CampaignReadinessPhase.SUBMIT,
      );
      expect(moderationService.moderateText).toHaveBeenCalled();
      expect(prisma.campaign.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: CampaignStatus.REVIEW }),
        }),
      );
      expect(result.status).toBe(CampaignStatus.REVIEW);
      expect(result).not.toHaveProperty('moderationNotes');
    });

    describe('with AI screening turned off (TTW-252)', () => {
      beforeEach(() => {
        aiScreening = undefined;
        (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
          ...mockCampaign,
          products: [pricedOffer],
        });
        (prisma.campaign.update as jest.Mock).mockResolvedValue(
          mockReviewCampaign,
        );
        (prisma.campaign.findUniqueOrThrow as jest.Mock).mockResolvedValue(
          mockReviewCampaign,
        );
      });

      it.each([
        ['unset', undefined],
        ['false', 'false'],
        ['a misspelt value', 'yes please'],
      ])(
        'does not send the campaign text to the AI when the setting is %s',
        async (_n, value) => {
          aiScreening = value;

          await service.submitForReview('camp-1', 'user-1');

          expect(moderationService.moderateText).not.toHaveBeenCalled();
        },
      );

      it('moves the campaign to REVIEW for the admin and records a PENDING decision', async () => {
        const result = await service.submitForReview('camp-1', 'user-1');

        expect(prisma.campaign.update).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ status: CampaignStatus.REVIEW }),
          }),
        );
        expect(result.status).toBe(CampaignStatus.REVIEW);
        expect(moderationDecisions.recordAiDecisionInTx).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            outcome: ModerationStatus.PENDING,
            notes: 'AI screening is turned off',
            maxScore: 0,
          }),
        );
        // The audit entry says the screening was skipped, not that it found nothing.
        expect(auditService.log).toHaveBeenCalledWith(
          expect.objectContaining({
            eventName: 'campaign.review.submitted',
            note: 'Organiser submitted campaign for review. AI pre-screen skipped (turned off).',
          }),
        );
      });

      it('never sends the campaign back to DRAFT or e-mails a refusal, whatever the AI would have said', async () => {
        (moderationService.moderateText as jest.Mock).mockResolvedValue({
          status: ModerationStatus.REJECTED,
          notes: 'would be rejected',
          maxScore: 0.99,
        });

        await service.submitForReview('camp-1', 'user-1');

        expect(prisma.campaign.update).not.toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({ status: CampaignStatus.DRAFT }),
          }),
        );
        expect(outboxDelivery.enqueueDelivery).not.toHaveBeenCalled();
      });
    });

    it('stays in REVIEW with FLAGGED moderation when AI flags content', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        products: [pricedOffer],
      });
      (prisma.campaign.update as jest.Mock).mockResolvedValue({
        ...mockReviewCampaign,
        moderationStatus: ModerationStatus.FLAGGED,
      });
      (prisma.campaign.findUniqueOrThrow as jest.Mock).mockResolvedValue({
        ...mockReviewCampaign,
        moderationStatus: ModerationStatus.FLAGGED,
      });
      (moderationService.moderateText as jest.Mock).mockResolvedValue(
        FLAGGED_RESULT,
      );

      await service.submitForReview('camp-1', 'user-1');

      expect(prisma.campaign.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: CampaignStatus.REVIEW },
        }),
      );
    });

    it('auto-rejects (back to DRAFT) when AI rejects content and notifies organiser', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        products: [pricedOffer],
      });
      (prisma.campaign.update as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        moderationStatus: ModerationStatus.REJECTED,
      });
      (prisma.campaign.findUniqueOrThrow as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        moderationStatus: ModerationStatus.REJECTED,
      });
      (moderationService.moderateText as jest.Mock).mockResolvedValue(
        REJECTED_RESULT,
      );

      await service.submitForReview('camp-1', 'user-1');

      expect(prisma.campaign.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: CampaignStatus.DRAFT,
            approvedRevision: null,
          }),
        }),
      );
      expect(notificationDispatch.dispatch).toHaveBeenCalled();
      expect(outboxDelivery.enqueueDelivery).toHaveBeenCalledWith('outbox-1');
    });

    it('throws BadRequestException when campaign is not in DRAFT', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
        products: [],
      });
      await expect(service.submitForReview('camp-1', 'user-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('throws NotFoundException when organiser does not own the campaign', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        products: [],
      });
      await expect(
        service.submitForReview('camp-1', 'other-user'),
      ).rejects.toThrow(NotFoundException);
    });

    it('returns readiness blockers from the evaluator', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        products: [],
      });
      readinessService.evaluate.mockResolvedValue({
        ...READY_RESULT,
        ready: false,
        blockers: [
          {
            code: 'CAMPAIGN_READINESS_NO_OFFERS',
            message: 'Add at least one product offer with a design and price.',
          },
        ],
      });
      await expect(service.submitForReview('camp-1', 'user-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(moderationService.moderateText).not.toHaveBeenCalled();
    });
  });

  // -------------------------------------------------------------------------
  // activateForAdmin
  // -------------------------------------------------------------------------

  describe('activateForAdmin', () => {
    it('activates a REVIEW campaign, stamps approvedRevision, and notifies organiser', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockReviewCampaign,
        draftRevision: 3,
      });
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.campaign.findUniqueOrThrow as jest.Mock).mockResolvedValue({
        ...mockReviewCampaign,
        status: CampaignStatus.ACTIVE,
        approvedRevision: 3,
      });
      readinessService.evaluate.mockResolvedValue({
        ...READY_RESULT,
        phase: CampaignReadinessPhase.ACTIVATE,
        draftRevision: 3,
        ready: true,
      });

      const result = await service.activateForAdmin('camp-1', 'admin-1');

      expect(readinessService.evaluate).toHaveBeenCalledWith(
        'camp-1',
        CampaignReadinessPhase.ACTIVATE,
      );
      expect(prisma.campaign.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'camp-1',
            status: CampaignStatus.REVIEW,
          }),
          data: expect.objectContaining({
            status: CampaignStatus.ACTIVE,
            approvedRevision: 3,
          }),
        }),
      );
      expect(notificationDispatch.dispatch).toHaveBeenCalled();
      expect(outboxDelivery.enqueueDelivery).toHaveBeenCalledWith('outbox-1');
      expect(result.status).toBe(CampaignStatus.ACTIVE);
    });

    it('fails activation when concurrent reject clears REVIEW claim', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockReviewCampaign,
        draftRevision: 3,
      });
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
      readinessService.evaluate.mockResolvedValue({
        ...READY_RESULT,
        phase: CampaignReadinessPhase.ACTIVATE,
        draftRevision: 3,
        ready: true,
      });

      await expect(
        service.activateForAdmin('camp-1', 'admin-1'),
      ).rejects.toThrow(BadRequestException);
      expect(notificationDispatch.dispatch).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when readiness blocks activation', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(
        mockReviewCampaign,
      );
      readinessService.evaluate.mockResolvedValue({
        ...READY_RESULT,
        phase: CampaignReadinessPhase.ACTIVATE,
        ready: false,
        blockers: [
          {
            code: 'CAMPAIGN_READINESS_DESIGN_NOT_APPROVED',
            message: 'All attached designs must be approved before activation.',
          },
        ],
      });

      await expect(
        service.activateForAdmin('camp-1', 'admin-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when campaign is not in REVIEW', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        products: [],
      });
      await expect(
        service.activateForAdmin('camp-1', 'admin-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('resumeForAdmin', () => {
    it('resumes a PAUSED campaign when revision matches', async () => {
      const paused = {
        ...mockCampaign,
        status: CampaignStatus.PAUSED,
        draftRevision: 2,
        approvedRevision: 2,
      };
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(paused);
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.campaign.findUniqueOrThrow as jest.Mock).mockResolvedValue({
        ...paused,
        status: CampaignStatus.ACTIVE,
      });
      readinessService.evaluate.mockResolvedValue({
        ...READY_RESULT,
        phase: CampaignReadinessPhase.RESUME,
        draftRevision: 2,
        approvedRevision: 2,
        ready: true,
      });

      const result = await service.resumeForAdmin('camp-1', 'admin-1');
      expect(result.status).toBe(CampaignStatus.ACTIVE);
      expect(outboxDelivery.enqueueDelivery).toHaveBeenCalledWith('outbox-1');
    });
  });

  // -------------------------------------------------------------------------
  // rejectForAdmin
  // -------------------------------------------------------------------------

  describe('rejectForAdmin', () => {
    it('rejects a REVIEW campaign back to DRAFT with a reason and notifies organiser', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(
        mockReviewCampaign,
      );
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.campaign.findUniqueOrThrow as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        moderationStatus: ModerationStatus.REJECTED,
      });

      const result = await service.rejectForAdmin(
        'camp-1',
        'Please clarify the fundraising story',
        'internal note',
        'admin-1',
      );

      expect(prisma.campaign.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'camp-1',
            status: CampaignStatus.REVIEW,
          }),
          data: expect.objectContaining({
            status: CampaignStatus.DRAFT,
            approvedRevision: null,
          }),
        }),
      );
      expect(notificationDispatch.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            customerVisibleReason: 'Please clarify the fundraising story',
          }),
        }),
      );
      const outboxCall = notificationDispatch.dispatch.mock.calls[0][0];
      expect(JSON.stringify(outboxCall.payload)).not.toMatch(
        /internal note|moderationNotes|"notes"/i,
      );
      expect(outboxDelivery.enqueueDelivery).toHaveBeenCalledWith('outbox-1');
      expect(result.status).toBe(CampaignStatus.DRAFT);
    });

    it('fails rejection when concurrent activate clears REVIEW claim', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(
        mockReviewCampaign,
      );
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
      await expect(
        service.rejectForAdmin('camp-1', 'Too late', undefined, 'admin-1'),
      ).rejects.toThrow(BadRequestException);
      expect(notificationDispatch.dispatch).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when campaign is not in REVIEW', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      await expect(
        service.rejectForAdmin('camp-1', 'reason', undefined, 'admin-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // -------------------------------------------------------------------------
  // addOffer — atomic DRAFT offer mutations
  // -------------------------------------------------------------------------

  describe('addOffer', () => {
    beforeEach(() => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        products: [],
      });
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
        name: 'T-Shirt',
      });
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        id: 'design-1',
        userId: 'user-1',
        productId: 'prod-1',
      });
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue(null);
      (prisma.campaignProduct.create as jest.Mock).mockResolvedValue({
        id: 'cp-1',
        campaignId: 'camp-1',
        productId: 'prod-1',
        designId: 'design-1',
      });
      (prisma.campaignProductPrice.create as jest.Mock).mockResolvedValue({});
      (
        pricingService.getMinCampaignProductPrice as jest.Mock
      ).mockResolvedValue(5000);
    });

    it('throws BadRequestException when campaign is ACTIVE (locked)', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
      });
      await expect(
        service.addOffer('camp-1', 'user-1', {
          expectedRevision: 1,
          productId: 'prod-1',
          designId: 'design-1',
          price: 6000,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when campaign is in REVIEW (locked)', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(
        mockReviewCampaign,
      );
      await expect(
        service.addOffer('camp-1', 'user-1', {
          expectedRevision: 1,
          productId: 'prod-1',
          designId: 'design-1',
          price: 6000,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws when design is not owned', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        id: 'design-1',
        userId: 'other-user',
        productId: 'prod-1',
      });
      await expect(
        service.addOffer('camp-1', 'user-1', {
          expectedRevision: 1,
          productId: 'prod-1',
          designId: 'design-1',
          price: 6000,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws when price is below floor', async () => {
      (
        pricingService.getMinCampaignProductPrice as jest.Mock
      ).mockResolvedValue(8000);
      await expect(
        service.addOffer('camp-1', 'user-1', {
          expectedRevision: 1,
          productId: 'prod-1',
          designId: 'design-1',
          price: 5000,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws ConflictException on stale revision', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        draftRevision: 2,
        products: [],
      });
      await expect(
        service.addOffer('camp-1', 'user-1', {
          expectedRevision: 1,
          productId: 'prod-1',
          designId: 'design-1',
          price: 6000,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('creates offer and increments revision when valid', async () => {
      await service.addOffer('camp-1', 'user-1', {
        expectedRevision: 1,
        productId: 'prod-1',
        designId: 'design-1',
        price: 6000,
      });

      expect(prisma.campaignProduct.create).toHaveBeenCalled();
      expect(prisma.campaignProductPrice.create).toHaveBeenCalledWith({
        data: { campaignProductId: 'cp-1', currency: 'NGN', amount: 6000 },
      });
      expect(prisma.campaign.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ draftRevision: 1 }),
          data: { draftRevision: { increment: 1 } },
        }),
      );
    });
  });

  describe('update (basics + revision)', () => {
    it('rejects non-DRAFT campaigns', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
      });
      await expect(
        service.update('user-1', 'camp-1', {
          expectedRevision: 1,
          title: 'Nope',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects stale revision with ConflictException', async () => {
      (prisma.campaign.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockCampaign)
        .mockResolvedValueOnce({
          draftRevision: 3,
          status: CampaignStatus.DRAFT,
          organizerId: 'user-1',
        });
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
      await expect(
        service.update('user-1', 'camp-1', {
          expectedRevision: 1,
          title: 'Updated',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('updates basics and bumps revision', async () => {
      (prisma.campaign.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockCampaign)
        .mockResolvedValueOnce({
          ...mockCampaign,
          products: [],
          draftRevision: 2,
        });
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      const result = await service.update('user-1', 'camp-1', {
        expectedRevision: 1,
        title: 'Updated Title',
      });
      expect(prisma.campaign.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ draftRevision: 1 }),
          data: expect.objectContaining({
            title: 'Updated Title',
            draftRevision: { increment: 1 },
          }),
        }),
      );
      expect(result.draftRevision).toBe(2);
    });
  });

  // -------------------------------------------------------------------------
  // updateStatusForAdmin
  // -------------------------------------------------------------------------

  describe('updateStatusForAdmin', () => {
    it('disables a campaign', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.campaign.findUniqueOrThrow as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.DISABLED,
      });

      const result = await service.updateStatusForAdmin(
        'camp-1',
        CampaignStatus.DISABLED,
      );
      expect(result.status).toBe(CampaignStatus.DISABLED);
    });

    it('throws BadRequestException when trying to set ACTIVE via this method', async () => {
      await expect(
        service.updateStatusForAdmin('camp-1', CampaignStatus.ACTIVE),
      ).rejects.toThrow(BadRequestException);
    });

    it.each([
      CampaignStatus.DRAFT,
      CampaignStatus.REVIEW,
      CampaignStatus.DISABLED,
    ])(
      'refuses to end a %s campaign, which would make its page public (TTW-141)',
      async (from) => {
        (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
          ...mockCampaign,
          status: from,
        });
        await expect(
          service.updateStatusForAdmin('camp-1', CampaignStatus.ENDED),
        ).rejects.toThrow(BadRequestException);
        expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
      },
    );

    it('refuses to pause an ended campaign: extend it instead (TTW-141)', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ENDED,
      });
      await expect(
        service.updateStatusForAdmin('camp-1', CampaignStatus.PAUSED),
      ).rejects.toThrow(BadRequestException);
    });

    it('does not overwrite a status that changed since it was read', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
      });
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
      await expect(
        service.updateStatusForAdmin('camp-1', CampaignStatus.PAUSED),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.campaign.updateMany).toHaveBeenCalledWith({
        where: { id: 'camp-1', status: CampaignStatus.ACTIVE },
        data: { status: CampaignStatus.PAUSED },
      });
      expect(auditService.log).not.toHaveBeenCalled();
    });

    it.each([CampaignStatus.ACTIVE, CampaignStatus.PAUSED])(
      'lets an admin end a %s campaign',
      async (from) => {
        (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
          ...mockCampaign,
          status: from,
        });
        (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({
          count: 1,
        });
        (prisma.campaign.findUniqueOrThrow as jest.Mock).mockResolvedValue({
          ...mockCampaign,
          status: CampaignStatus.ENDED,
        });
        const result = await service.updateStatusForAdmin(
          'camp-1',
          CampaignStatus.ENDED,
        );
        expect(result.status).toBe(CampaignStatus.ENDED);
      },
    );
  });

  // -------------------------------------------------------------------------
  // updatePayoutPolicyForAdmin
  // -------------------------------------------------------------------------

  describe('updatePayoutPolicyForAdmin', () => {
    it('throws BadRequestException when payoutModeOverride is undefined', async () => {
      await expect(
        service.updatePayoutPolicyForAdmin('camp-1', undefined),
      ).rejects.toThrow(BadRequestException);
    });

    it('clears override when null', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      (prisma.campaign.update as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        payoutModeOverride: null,
      });

      const result = await service.updatePayoutPolicyForAdmin('camp-1', null);
      expect(result.payoutModeOverride).toBeNull();
    });

    it('sets override to AUTO_EXECUTE when env gate is enabled', async () => {
      const prev = process.env.PAYOUT_AUTO_EXECUTE_ENABLED;
      process.env.PAYOUT_AUTO_EXECUTE_ENABLED = 'true';
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      (prisma.campaign.update as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        payoutModeOverride: PayoutMode.AUTO_EXECUTE,
      });

      try {
        await service.updatePayoutPolicyForAdmin(
          'camp-1',
          PayoutMode.AUTO_EXECUTE,
        );

        expect(prisma.campaign.update).toHaveBeenCalledWith({
          where: { id: 'camp-1' },
          data: { payoutModeOverride: PayoutMode.AUTO_EXECUTE },
        });
      } finally {
        if (prev === undefined) {
          delete process.env.PAYOUT_AUTO_EXECUTE_ENABLED;
        } else {
          process.env.PAYOUT_AUTO_EXECUTE_ENABLED = prev;
        }
      }
    });

    it('rejects AUTO_EXECUTE when env gate is off', async () => {
      const prev = process.env.PAYOUT_AUTO_EXECUTE_ENABLED;
      delete process.env.PAYOUT_AUTO_EXECUTE_ENABLED;
      try {
        await expect(
          service.updatePayoutPolicyForAdmin('camp-1', PayoutMode.AUTO_EXECUTE),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(prisma.campaign.update).not.toHaveBeenCalled();
      } finally {
        if (prev === undefined) {
          delete process.env.PAYOUT_AUTO_EXECUTE_ENABLED;
        } else {
          process.env.PAYOUT_AUTO_EXECUTE_ENABLED = prev;
        }
      }
    });
  });

  describe('endExpiredCampaigns', () => {
    const expired = {
      id: 'camp-1',
      title: 'School Fundraiser',
      status: CampaignStatus.ACTIVE,
      organizerId: 'user-1',
      endDate: new Date('2026-12-01T23:59:59.000Z'),
    };

    it('transitions expired ACTIVE campaigns to ENDED and emails the organiser once (TTW-141)', async () => {
      (prisma.campaign.findMany as jest.Mock).mockResolvedValue([expired]);
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });

      const count = await service.endExpiredCampaigns(new Date());

      expect(count).toBe(1);
      // The claim also names the end date that was read: an admin who extended the campaign in the
      // meantime changed it, so a late run cannot end the extended campaign.
      expect(prisma.campaign.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'camp-1',
          status: CampaignStatus.ACTIVE,
          endDate: expired.endDate,
        },
        data: { status: CampaignStatus.ENDED },
      });
      expect(notificationDispatch.dispatch).toHaveBeenCalledTimes(1);
      expect(notificationDispatch.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'organiser.campaign.ended',
          dedupeKey: expect.stringContaining('organiser.campaign.ended:camp-1'),
        }),
      );
      expect(outboxDelivery.enqueueDelivery).toHaveBeenCalledWith('outbox-1');
      expect(auditService.log).toHaveBeenCalled();
    });

    it('does nothing more when another run already ended the campaign (a campaign ends once)', async () => {
      (prisma.campaign.findMany as jest.Mock).mockResolvedValue([expired]);
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

      await service.endExpiredCampaigns(new Date());

      expect(notificationDispatch.dispatch).not.toHaveBeenCalled();
      expect(auditService.log).not.toHaveBeenCalled();
      expect(outboxDelivery.enqueueDelivery).not.toHaveBeenCalled();
    });

    it('returns zero when there are no expired active campaigns', async () => {
      (prisma.campaign.findMany as jest.Mock).mockResolvedValue([]);

      await expect(service.endExpiredCampaigns(new Date())).resolves.toBe(0);
      expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('extendForAdmin (TTW-141, Q24)', () => {
    const future = () => new Date(Date.now() + 30 * 86_400_000).toISOString();

    it('reopens an ENDED campaign with a later end date', async () => {
      const ended = {
        ...mockCampaign,
        status: CampaignStatus.ENDED,
        draftRevision: 2,
        approvedRevision: 2,
        endDate: new Date(Date.now() - 86_400_000),
      };
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(ended);
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.campaign.findUniqueOrThrow as jest.Mock).mockResolvedValue({
        ...ended,
        status: CampaignStatus.ACTIVE,
      });
      readinessService.evaluate.mockResolvedValue({
        ...READY_RESULT,
        phase: CampaignReadinessPhase.RESUME,
        ready: true,
      });

      const result = await service.extendForAdmin(
        'camp-1',
        future(),
        'admin-1',
      );

      expect(result.status).toBe(CampaignStatus.ACTIVE);
      expect(prisma.campaign.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'camp-1',
            status: CampaignStatus.ENDED,
          }),
          data: expect.objectContaining({ status: CampaignStatus.ACTIVE }),
        }),
      );
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({ eventName: 'admin.campaign.extended' }),
      );
    });

    it('extends a live campaign even when its revisions differ, with no readiness check', async () => {
      const live = {
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
        draftRevision: 3,
        approvedRevision: 2,
        endDate: new Date(Date.now() + 86_400_000),
      };
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(live);
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.campaign.findUniqueOrThrow as jest.Mock).mockResolvedValue(live);

      await service.extendForAdmin('camp-1', future(), 'admin-1');

      expect(readinessService.evaluate).not.toHaveBeenCalled();
      const where = (prisma.campaign.updateMany as jest.Mock).mock.calls[0][0]
        .where;
      expect(where).not.toHaveProperty('approvedRevision');
      expect(where.status).toBe(CampaignStatus.ACTIVE);
    });

    it('claims the exact status and end date that were read, so an end in between cannot skip the reopening checks', async () => {
      const live = {
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
        endDate: new Date(Date.now() + 86_400_000),
      };
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(live);
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

      await expect(
        service.extendForAdmin('camp-1', future(), 'admin-1'),
      ).rejects.toThrow(BadRequestException);

      const where = (prisma.campaign.updateMany as jest.Mock).mock.calls[0][0]
        .where;
      expect(where).toMatchObject({
        id: 'camp-1',
        status: CampaignStatus.ACTIVE,
        endDate: live.endDate,
      });
    });

    it('refuses an end date that is not in the future', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ENDED,
        endDate: new Date(Date.now() - 86_400_000),
      });
      await expect(
        service.extendForAdmin(
          'camp-1',
          new Date(Date.now() - 1000).toISOString(),
          'admin-1',
        ),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.campaign.updateMany).not.toHaveBeenCalled();
    });

    it('refuses an end date before the current one', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
        endDate: new Date(Date.now() + 60 * 86_400_000),
      });
      await expect(
        service.extendForAdmin('camp-1', future(), 'admin-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses a campaign that is neither ACTIVE nor ENDED', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.PAUSED,
      });
      await expect(
        service.extendForAdmin('camp-1', future(), 'admin-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('answers 404 for an unknown campaign', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(
        service.extendForAdmin('nope', future(), 'admin-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getOwnerDraftPreview / getPriceGuidance / offer mutations', () => {
    it('getOwnerDraftPreview returns watermarked non-purchasable payload', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        products: [],
      });
      pricingService.buildOwnerDraftPreviewOffers = jest
        .fn()
        .mockReturnValue([]);
      const result = await service.getOwnerDraftPreview('user-1', 'camp-1');
      expect(result.purchasable).toBe(false);
      expect(result.previewWatermark).toBe('DRAFT');
      expect(pricingService.buildOwnerDraftPreviewOffers).toHaveBeenCalled();
    });

    it('getPriceGuidance returns floor without cost fields', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        id: 'camp-1',
        organizerId: 'user-1',
        currency: 'NGN',
      });
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
      });
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        id: 'design-1',
        userId: 'user-1',
        productId: 'prod-1',
      });
      (
        pricingService.getMinCampaignProductPrice as jest.Mock
      ).mockResolvedValue(4200);
      const result = await service.getPriceGuidance(
        'user-1',
        'camp-1',
        'prod-1',
        'design-1',
      );
      expect(result.minimumPrice).toBe(4200);
      expect(JSON.stringify(result)).not.toMatch(/cost|basis/i);
    });

    it('updateOffer updates design/price and bumps revision', async () => {
      (prisma.campaign.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockCampaign)
        .mockResolvedValueOnce({
          ...mockCampaign,
          products: [],
          draftRevision: 2,
        });
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.campaignProduct.findFirst as jest.Mock)
        .mockResolvedValueOnce({
          id: 'cp-1',
          productId: 'prod-1',
          designId: 'design-1',
          prices: [{ id: 'price-1', currency: 'NGN', amount: 6000 }],
        })
        .mockResolvedValueOnce(null);
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
      });
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        id: 'design-2',
        userId: 'user-1',
        productId: 'prod-1',
      });
      (
        pricingService.getMinCampaignProductPrice as jest.Mock
      ).mockResolvedValue(5000);
      (prisma.campaignProduct.update as jest.Mock).mockResolvedValue({});
      (prisma.campaignProductPrice.update as jest.Mock).mockResolvedValue({});

      await service.updateOffer('camp-1', 'cp-1', 'user-1', {
        expectedRevision: 1,
        designId: 'design-2',
        price: 7000,
      });

      expect(prisma.campaignProduct.update).toHaveBeenCalled();
      expect(prisma.campaignProductPrice.update).toHaveBeenCalled();
      expect(prisma.campaign.updateMany).toHaveBeenCalled();
    });

    it('removeOffer deletes offer rows and bumps revision', async () => {
      (prisma.campaign.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockCampaign)
        .mockResolvedValueOnce({
          ...mockCampaign,
          products: [],
          draftRevision: 2,
        });
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
        id: 'cp-1',
        campaignId: 'camp-1',
      });
      (prisma.campaignProductPrice.deleteMany as jest.Mock).mockResolvedValue(
        {},
      );
      (prisma.campaignProduct.delete as jest.Mock).mockResolvedValue({});

      await service.removeOffer('camp-1', 'cp-1', 'user-1', {
        expectedRevision: 1,
      });

      expect(prisma.campaignProductPrice.deleteMany).toHaveBeenCalled();
      expect(prisma.campaignProduct.delete).toHaveBeenCalled();
    });

    it('removeOffer throws when offer missing', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue(null);
      await expect(
        service.removeOffer('camp-1', 'missing', 'user-1', {
          expectedRevision: 1,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('updateOffer rejects empty patch and missing offer', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      await expect(
        service.updateOffer('camp-1', 'cp-1', 'user-1', {
          expectedRevision: 1,
        }),
      ).rejects.toThrow(BadRequestException);

      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue(null);
      await expect(
        service.updateOffer('camp-1', 'missing', 'user-1', {
          expectedRevision: 1,
          price: 7000,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('updateOffer rejects offer without design or finite price', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
        id: 'cp-1',
        productId: 'prod-1',
        designId: null,
        prices: [],
      });
      await expect(
        service.updateOffer('camp-1', 'cp-1', 'user-1', {
          expectedRevision: 1,
          price: 7000,
        }),
      ).rejects.toThrow(BadRequestException);

      (prisma.campaignProduct.findFirst as jest.Mock)
        .mockResolvedValueOnce({
          id: 'cp-1',
          productId: 'prod-1',
          designId: 'design-1',
          prices: [{ currency: 'NGN', amount: 'not-a-number' }],
        })
        .mockResolvedValueOnce(null);
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
      });
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        id: 'design-1',
        userId: 'user-1',
        productId: 'prod-1',
      });
      await expect(
        service.updateOffer('camp-1', 'cp-1', 'user-1', {
          expectedRevision: 1,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('addOffer maps unique constraint races to OFFER_DUPLICATE', async () => {
      (prisma.campaign.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockCampaign)
        .mockResolvedValueOnce({ ...mockCampaign, products: [] });
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.product.findUnique as jest.Mock).mockResolvedValue({
        id: 'prod-1',
      });
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        id: 'design-1',
        userId: 'user-1',
        productId: 'prod-1',
      });
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue(null);
      (
        pricingService.getMinCampaignProductPrice as jest.Mock
      ).mockResolvedValue(5000);
      const dup = Object.assign(new Error('Unique'), { code: 'P2002' });
      (prisma.campaignProduct.create as jest.Mock).mockRejectedValue(dup);

      await expect(
        service.addOffer('camp-1', 'user-1', {
          expectedRevision: 1,
          productId: 'prod-1',
          designId: 'design-1',
          price: 6000,
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('update basics + owner detail offers', () => {
    it('findOne projects offers with live minimumPrice guidance', async () => {
      (
        pricingService.getMinCampaignProductPrice as jest.Mock
      ).mockResolvedValue(4500);
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        products: [
          {
            id: 'cp-1',
            productId: 'prod-1',
            designId: 'design-1',
            product: { id: 'prod-1', name: 'Tee', slug: 'tee' },
            design: {
              id: 'design-1',
              name: 'Logo',
              thumbnailUrl: null,
              moderationStatus: ModerationStatus.PENDING,
            },
            prices: [{ currency: 'NGN', amount: 6000 }],
          },
        ],
      });
      const result = await service.findOne('user-1', 'camp-1');
      expect(result.offers[0]).toEqual(
        expect.objectContaining({
          id: 'cp-1',
          price: 6000,
          minimumPrice: 4500,
        }),
      );
      expect(result.products).toHaveLength(1);
    });

    it('update rejects taken slug and invalid date order', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(mockCampaign);
      (prisma.campaign.findFirst as jest.Mock).mockResolvedValue({
        id: 'other',
        slug: 'taken',
      });
      await expect(
        service.update('user-1', 'camp-1', {
          expectedRevision: 1,
          slug: 'taken',
        }),
      ).rejects.toThrow(ConflictException);

      (prisma.campaign.findFirst as jest.Mock).mockResolvedValue(null);
      await expect(
        service.update('user-1', 'camp-1', {
          expectedRevision: 1,
          startDate: '2026-08-10T00:00:00.000Z',
          endDate: '2026-08-01T00:00:00.000Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('update returns stale conflict when revision races', async () => {
      (prisma.campaign.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockCampaign)
        .mockResolvedValueOnce({
          draftRevision: 3,
          status: CampaignStatus.DRAFT,
          organizerId: 'user-1',
        })
        .mockResolvedValueOnce({ ...mockCampaign, products: [] });
      (prisma.campaign.findFirst as jest.Mock).mockResolvedValue(null);
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
      await expect(
        service.update('user-1', 'camp-1', {
          expectedRevision: 1,
          title: 'Race',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('update treats vanished campaign after race as not found', async () => {
      (prisma.campaign.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockCampaign)
        .mockResolvedValueOnce(null);
      (prisma.campaign.findFirst as jest.Mock).mockResolvedValue(null);
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
      await expect(
        service.update('user-1', 'camp-1', {
          expectedRevision: 1,
          title: 'Gone',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('update rejects when campaign left DRAFT during race', async () => {
      (prisma.campaign.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockCampaign)
        .mockResolvedValueOnce({
          draftRevision: 1,
          status: CampaignStatus.REVIEW,
          organizerId: 'user-1',
        });
      (prisma.campaign.findFirst as jest.Mock).mockResolvedValue(null);
      (prisma.campaign.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
      await expect(
        service.update('user-1', 'camp-1', {
          expectedRevision: 1,
          title: 'Locked',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('getOwnerDraftPreview rejects non-DRAFT owned campaigns', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        ...mockCampaign,
        status: CampaignStatus.ACTIVE,
        products: [],
      });
      await expect(
        service.getOwnerDraftPreview('user-1', 'camp-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('listPublicIndexableSlugs', () => {
    it('returns ACTIVE in-window campaign slugs with ISO updatedAt', async () => {
      const updatedAt = new Date('2026-08-22T12:00:00.000Z');
      (prisma.campaign.findMany as jest.Mock).mockResolvedValue([
        { slug: 'school-fundraiser', updatedAt },
      ]);

      await expect(service.listPublicIndexableSlugs()).resolves.toEqual([
        { slug: 'school-fundraiser', updatedAt: updatedAt.toISOString() },
      ]);

      expect(prisma.campaign.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: CampaignStatus.ACTIVE,
          }),
          select: { slug: true, updatedAt: true },
          orderBy: { updatedAt: 'desc' },
        }),
      );
    });
  });
});
