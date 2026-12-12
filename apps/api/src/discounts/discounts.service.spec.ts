import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DiscountsService } from './discounts.service';

describe('DiscountsService active locks', () => {
  let service: DiscountsService;
  let prisma: {
    discount: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      findFirst: jest.Mock;
    };
    discountCampaign: {
      create: jest.Mock;
      deleteMany: jest.Mock;
    };
    discountProduct: {
      create: jest.Mock;
      deleteMany: jest.Mock;
    };
    discountVariant: {
      create: jest.Mock;
      deleteMany: jest.Mock;
    };
    discountActiveLock: {
      deleteMany: jest.Mock;
      create: jest.Mock;
    };
    $transaction: jest.Mock;
    $executeRaw: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      // TTW-331: advisory lock taken before a discount write.
      $executeRaw: jest.fn().mockResolvedValue(1),
      discount: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      discountCampaign: {
        create: jest.fn(),
        deleteMany: jest.fn(),
      },
      discountProduct: {
        create: jest.fn(),
        deleteMany: jest.fn(),
      },
      discountVariant: {
        create: jest.fn(),
        deleteMany: jest.fn(),
      },
      discountActiveLock: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn().mockResolvedValue({ id: 'lock-1' }),
      },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
      fn(prisma),
    );
    // TTW-331: the row is read back inside the transaction for the journal entry.
    (prisma.discount as Record<string, unknown>).findUniqueOrThrow = jest.fn(
      (args: unknown) => prisma.discount.findUnique(args),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DiscountsService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: { logStrict: jest.fn() } },
      ],
    }).compile();
    service = module.get(DiscountsService);
  });

  it('creates ACTIVE campaign discount and writes exclusivity lock', async () => {
    prisma.discount.create.mockResolvedValue({ id: 'd1' });
    prisma.discount.findUnique.mockResolvedValue({
      id: 'd1',
      type: 'PERCENTAGE',
      scope: 'CAMPAIGN',
      status: 'ACTIVE',
      campaigns: [{ campaignId: 'c1' }],
      products: [],
      variants: [],
    });

    await service.create({
      type: 'PERCENTAGE',
      scope: 'CAMPAIGN',
      status: 'ACTIVE',
      valuePercent: 10,
      campaignIds: ['c1'],
    });

    expect(prisma.discountActiveLock.deleteMany).toHaveBeenCalledWith({
      where: { discountId: 'd1' },
    });
    expect(prisma.discountActiveLock.create).toHaveBeenCalledWith({
      data: {
        discountId: 'd1',
        subjectKind: 'CAMPAIGN',
        subjectId: 'c1',
        currencyKey: '*',
      },
    });
  });

  it('maps unique lock conflicts to BadRequestException', async () => {
    prisma.discount.create.mockResolvedValue({ id: 'd2' });
    prisma.discount.findUnique.mockResolvedValue({
      id: 'd2',
      type: 'PERCENTAGE',
      scope: 'CAMPAIGN',
      status: 'ACTIVE',
      campaigns: [{ campaignId: 'c1' }],
      products: [],
      variants: [],
    });
    prisma.discountActiveLock.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(
      service.create({
        type: 'PERCENTAGE',
        scope: 'CAMPAIGN',
        status: 'ACTIVE',
        valuePercent: 5,
        campaignIds: ['c1'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('maps PCT/FIXED trigger conflict messages to BadRequestException', async () => {
    prisma.discount.create.mockResolvedValue({ id: 'd3' });
    prisma.discount.findUnique.mockResolvedValue({
      id: 'd3',
      type: 'FIXED',
      scope: 'CAMPAIGN',
      status: 'ACTIVE',
      campaigns: [{ campaignId: 'c1' }],
      products: [],
      variants: [],
    });
    prisma.discountActiveLock.create.mockRejectedValue(
      new Error(
        'FIXED discount conflicts with active PERCENTAGE lock for subject CAMPAIGN:c1',
      ),
    );

    await expect(
      service.create({
        type: 'FIXED',
        scope: 'CAMPAIGN',
        status: 'ACTIVE',
        valueAmount: 500,
        currency: 'NGN',
        campaignIds: ['c1'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('clears locks when status becomes INACTIVE on update', async () => {
    prisma.discount.findUnique.mockResolvedValue({
      id: 'd1',
      type: 'PERCENTAGE',
      scope: 'CAMPAIGN',
      status: 'ACTIVE',
      currency: null,
      campaigns: [{ campaignId: 'c1' }],
      products: [],
      variants: [],
    });
    prisma.discount.update.mockResolvedValue({});

    await service.update('d1', { status: 'INACTIVE' });

    expect(prisma.discountActiveLock.deleteMany).toHaveBeenCalledWith({
      where: { discountId: 'd1' },
    });
    expect(prisma.discountActiveLock.create).not.toHaveBeenCalled();
  });

  describe('TTW-333: clearing optional fields on update', () => {
    const existing = {
      id: 'd1',
      type: 'PERCENTAGE',
      scope: 'CAMPAIGN',
      status: 'ACTIVE',
      currency: null,
      campaigns: [{ campaignId: 'c1' }],
      products: [],
      variants: [],
    };

    it('writes null for startAt, endAt, maxRedemptions and minOrderAmount', async () => {
      prisma.discount.findUnique.mockResolvedValue(existing);
      prisma.discount.update.mockResolvedValue({});

      await service.update('d1', {
        startAt: null,
        endAt: null,
        maxRedemptions: null,
        minOrderAmount: null,
        code: null,
      });

      const data = (
        prisma.discount.update.mock.calls[0] as [
          { data: Record<string, unknown> },
        ]
      )[0].data;
      expect(data.startAt).toBeNull();
      expect(data.endAt).toBeNull();
      expect(data.maxRedemptions).toBeNull();
      expect(data.minOrderAmount).toBeNull();
      expect(data.code).toBeNull();
    });

    it('leaves omitted fields untouched (undefined)', async () => {
      prisma.discount.findUnique.mockResolvedValue(existing);
      prisma.discount.update.mockResolvedValue({});

      await service.update('d1', { status: 'INACTIVE' });

      const data = (
        prisma.discount.update.mock.calls[0] as [
          { data: Record<string, unknown> },
        ]
      )[0].data;
      expect(data.startAt).toBeUndefined();
      expect(data.endAt).toBeUndefined();
      expect(data.maxRedemptions).toBeUndefined();
      expect(data.minOrderAmount).toBeUndefined();
    });
  });

  it('throws NotFoundException when updating missing discount', async () => {
    prisma.discount.findUnique.mockResolvedValue(null);
    await expect(
      service.update('missing', { status: 'INACTIVE' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('syncActiveLocks rejects FIXED without currency and rethrows unknown errors', async () => {
    const tx = {
      discountActiveLock: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn(),
      },
    };

    await expect(
      (
        service as unknown as {
          syncActiveLocks: (
            tx: unknown,
            input: Record<string, unknown>,
          ) => Promise<void>;
        }
      ).syncActiveLocks(tx, {
        discountId: 'd-x',
        type: 'FIXED',
        scope: 'CAMPAIGN',
        status: 'ACTIVE',
        currency: null,
        campaignIds: ['c1'],
        productIds: [],
        variantIds: [],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    tx.discountActiveLock.create.mockRejectedValue(new Error('unexpected db'));
    await expect(
      (
        service as unknown as {
          syncActiveLocks: (
            tx: unknown,
            input: Record<string, unknown>,
          ) => Promise<void>;
        }
      ).syncActiveLocks(tx, {
        discountId: 'd-y',
        type: 'PERCENTAGE',
        scope: 'ORDER',
        status: 'ACTIVE',
        currency: null,
        campaignIds: [],
        productIds: [],
        variantIds: [],
      }),
    ).rejects.toThrow('unexpected db');
  });
});

/**
 * TTW-335: the transaction client is a different object from the service's
 * own PrismaService, like in production (a separate connection). A read made
 * through `prisma` cannot see rows written inside the transaction.
 */
describe('DiscountsService reads inside its transaction (TTW-335)', () => {
  let service: DiscountsService;
  let prisma: {
    discount: { findUnique: jest.Mock; findFirst: jest.Mock };
    $transaction: jest.Mock;
  };
  let tx: {
    $executeRaw: jest.Mock;
    discount: {
      create: jest.Mock;
      update: jest.Mock;
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
    };
    discountCampaign: { create: jest.Mock; deleteMany: jest.Mock };
    discountProduct: { create: jest.Mock; deleteMany: jest.Mock };
    discountVariant: { create: jest.Mock; deleteMany: jest.Mock };
    discountActiveLock: { deleteMany: jest.Mock; create: jest.Mock };
  };

  const saved = {
    id: 'd1',
    type: 'PERCENTAGE',
    scope: 'ORDER',
    status: 'ACTIVE',
    currency: null,
    campaigns: [],
    products: [],
    variants: [],
  };

  beforeEach(async () => {
    tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      discount: {
        create: jest.fn().mockResolvedValue({ id: 'd1' }),
        update: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn().mockResolvedValue(saved),
        findUniqueOrThrow: jest.fn().mockResolvedValue(saved),
      },
      discountCampaign: { create: jest.fn(), deleteMany: jest.fn() },
      discountProduct: { create: jest.fn(), deleteMany: jest.fn() },
      discountVariant: { create: jest.fn(), deleteMany: jest.fn() },
      discountActiveLock: {
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn().mockResolvedValue({ id: 'lock-1' }),
      },
    };
    prisma = {
      discount: {
        // Outside the transaction the new row is not visible yet.
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(tx)),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DiscountsService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: { logStrict: jest.fn() } },
      ],
    }).compile();
    service = module.get(DiscountsService);
  });

  it('create returns the discount written in its transaction', async () => {
    const result = await service.create({
      type: 'PERCENTAGE',
      scope: 'ORDER',
      status: 'ACTIVE',
      valuePercent: 10,
    });
    expect(result).toMatchObject({ id: 'd1' });
  });

  it('update returns the state read inside its transaction, not the old one', async () => {
    const before = { ...saved, valuePercent: 5 };
    const after = { ...saved, valuePercent: 20 };
    // Outside the transaction: the pre-update state only.
    prisma.discount.findUnique.mockResolvedValue(before);
    // Inside: first the row under the lock (still the old state), then the state after the write.
    tx.discount.findUnique
      .mockResolvedValueOnce(before)
      .mockResolvedValue(after);
    tx.discount.findUniqueOrThrow.mockResolvedValue(after);

    const result = await service.update('d1', { valuePercent: 20 });
    expect(result).toMatchObject({ valuePercent: 20 });
  });
});
