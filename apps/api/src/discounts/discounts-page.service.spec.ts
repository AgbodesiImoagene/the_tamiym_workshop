import { Test } from '@nestjs/testing';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { DiscountsService } from './discounts.service';

/** TTW-346: the admin discount list is served one page at a time. */
describe('DiscountsService.findPage', () => {
  let service: DiscountsService;
  let prisma: { discount: { findMany: jest.Mock; count: jest.Mock } };

  beforeEach(async () => {
    prisma = {
      discount: {
        findMany: jest.fn().mockResolvedValue([{ id: 'a' }, { id: 'b' }]),
        count: jest.fn().mockResolvedValue(25),
      },
    };
    const module = await Test.createTestingModule({
      providers: [
        DiscountsService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: { log: jest.fn() } },
      ],
    }).compile();
    service = module.get(DiscountsService);
  });

  it('returns the first page with the default limit of 10, newest first', async () => {
    const result = await service.findPage({});
    expect(prisma.discount.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 0,
        take: 10,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        include: expect.objectContaining({
          campaigns: expect.anything(),
          products: expect.anything(),
          variants: expect.anything(),
        }),
      }),
    );
    expect(result).toMatchObject({
      total: 25,
      page: 1,
      limit: 10,
      totalPages: 3,
    });
    expect(result.items.map((d) => d.id)).toEqual(['a', 'b']);
  });

  it('skips the previous pages', async () => {
    await service.findPage({ page: 3, limit: 10 });
    expect(prisma.discount.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 20, take: 10 }),
    );
  });

  it('caps the limit at 50', async () => {
    const result = await service.findPage({ limit: 500 });
    expect(result.limit).toBe(50);
    expect(prisma.discount.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 50 }),
    );
  });

  it('treats a page below 1 as page 1', async () => {
    const result = await service.findPage({ page: 0 });
    expect(result.page).toBe(1);
  });

  it('reports one page when there is no discount', async () => {
    prisma.discount.findMany.mockResolvedValue([]);
    prisma.discount.count.mockResolvedValue(0);
    const result = await service.findPage({});
    expect(result).toMatchObject({ items: [], total: 0, totalPages: 1 });
  });
});
