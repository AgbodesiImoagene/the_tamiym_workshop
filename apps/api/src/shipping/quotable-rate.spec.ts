import { Test } from '@nestjs/testing';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { quotableRateQuery } from './quotable-rate';
import { ShippingAdminService } from './shipping-admin.service';

/**
 * TTW-303: the admin zone page marks the rate a quote would use. It must use
 * the very same filter and order as the quote (`quotableRateQuery`).
 */
describe('quotableRateQuery', () => {
  const now = new Date('2026-12-02T10:00:00Z');

  it('keeps active rates of the service level, in their dates, lowest priority first', () => {
    const { where, orderBy } = quotableRateQuery('z1', 'STANDARD', now);
    expect(where).toMatchObject({
      zoneId: 'z1',
      provider: 'INTERNAL',
      currency: 'NGN',
      serviceLevel: 'STANDARD',
      isActive: true,
    });
    expect(where.OR).toEqual([
      { effectiveFrom: null },
      { effectiveFrom: { lte: now } },
    ]);
    expect(where.AND).toEqual([
      { OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] },
    ]);
    expect(orderBy).toEqual([{ priority: 'asc' }, { createdAt: 'desc' }]);
  });
});

describe('ShippingAdminService.getZone - usedForQuotes', () => {
  let service: ShippingAdminService;
  let prisma: {
    shippingZone: { findUnique: jest.Mock };
    shippingRate: { findFirst: jest.Mock };
  };

  const zoneWith = (ids: string[]) => ({
    id: 'z1',
    areas: [],
    rules: [],
    rates: ids.map((id) => ({ id, serviceLevel: 'STANDARD' })),
  });

  beforeEach(async () => {
    prisma = {
      shippingZone: { findUnique: jest.fn() },
      shippingRate: { findFirst: jest.fn() },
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

  it('marks only the rate a quote would pick', async () => {
    prisma.shippingZone.findUnique.mockResolvedValue(zoneWith(['a', 'b', 'c']));
    prisma.shippingRate.findFirst.mockResolvedValue({ id: 'b' });

    const zone = await service.getZone('z1');

    expect(zone.rates.map((r) => [r.id, r.usedForQuotes])).toEqual([
      ['a', false],
      ['b', true],
      ['c', false],
    ]);
    const args = prisma.shippingRate.findFirst.mock.calls[0][0];
    expect(args.where).toMatchObject({
      zoneId: 'z1',
      serviceLevel: 'STANDARD',
    });
  });

  it('says which rates customers can be quoted at all', async () => {
    prisma.shippingZone.findUnique.mockResolvedValue({
      ...zoneWith(['a']),
      rates: [
        { id: 'a', serviceLevel: 'STANDARD' },
        { id: 'x', serviceLevel: 'EXPRESS' },
      ],
    });
    prisma.shippingRate.findFirst.mockResolvedValue({ id: 'a' });

    const zone = await service.getZone('z1');

    expect(zone.rates.map((r) => [r.id, r.offeredToCustomers])).toEqual([
      ['a', true],
      ['x', false],
    ]);
  });

  it('marks no rate when none can be quoted', async () => {
    prisma.shippingZone.findUnique.mockResolvedValue(zoneWith(['a', 'b']));
    prisma.shippingRate.findFirst.mockResolvedValue(null);

    const zone = await service.getZone('z1');

    expect(zone.rates.every((r) => r.usedForQuotes === false)).toBe(true);
  });
});
