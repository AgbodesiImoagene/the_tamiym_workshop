import { Test } from '@nestjs/testing';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { ShippingAdminService } from './shipping-admin.service';

/** TTW-310: the admin zone list is served one page at a time. */
describe('ShippingAdminService.listZonesPage', () => {
  let service: ShippingAdminService;
  let prisma: {
    shippingZone: { findMany: jest.Mock; count: jest.Mock };
    shippingRate: { findMany: jest.Mock };
  };

  const zone = (id: string) => ({
    id,
    name: `Zone ${id}`,
    isActive: false,
    areas: [],
    rules: [],
    rates: [],
  });

  beforeEach(async () => {
    prisma = {
      shippingZone: {
        findMany: jest.fn().mockResolvedValue([zone('a'), zone('b')]),
        count: jest.fn().mockResolvedValue(25),
      },
      shippingRate: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const module = await Test.createTestingModule({
      providers: [
        ShippingAdminService,
        { provide: PrismaService, useValue: prisma },
        { provide: AuditService, useValue: { log: jest.fn() } },
      ],
    }).compile();
    service = module.get(ShippingAdminService);
  });

  it('returns the first page with the default limit of 10', async () => {
    const result = await service.listZonesPage({});
    expect(prisma.shippingZone.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 0,
        take: 10,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
    );
    expect(result).toMatchObject({
      total: 25,
      page: 1,
      limit: 10,
      totalPages: 3,
    });
    expect(result.items.map((z) => z.id)).toEqual(['a', 'b']);
  });

  it('skips the previous pages', async () => {
    await service.listZonesPage({ page: 3, limit: 10 });
    expect(prisma.shippingZone.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 20, take: 10 }),
    );
  });

  it('caps the limit at 50', async () => {
    const result = await service.listZonesPage({ limit: 500 });
    expect(result.limit).toBe(50);
    expect(prisma.shippingZone.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 50 }),
    );
  });

  it('treats a page below 1 as page 1', async () => {
    const result = await service.listZonesPage({ page: 0 });
    expect(result.page).toBe(1);
  });

  it('reports one page when there is no zone', async () => {
    prisma.shippingZone.findMany.mockResolvedValue([]);
    prisma.shippingZone.count.mockResolvedValue(0);
    const result = await service.listZonesPage({});
    expect(result).toMatchObject({ items: [], total: 0, totalPages: 1 });
  });
});
