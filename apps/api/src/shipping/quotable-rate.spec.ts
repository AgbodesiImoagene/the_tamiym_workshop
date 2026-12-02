import { Test } from '@nestjs/testing';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeServiceLevel, quotableRateQuery } from './quotable-rate';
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

describe('ShippingAdminService.getZone - offeredAtCheckout', () => {
  let service: ShippingAdminService;
  let prisma: {
    shippingZone: { findUnique: jest.Mock; findMany: jest.Mock };
    shippingRate: { findMany: jest.Mock };
  };

  const zoneWith = (ids: string[]) => ({
    id: 'z1',
    isActive: true,
    areas: [],
    rules: [],
    rates: ids.map((id) => ({ id, serviceLevel: 'STANDARD' })),
  });

  beforeEach(async () => {
    prisma = {
      shippingZone: { findUnique: jest.fn(), findMany: jest.fn() },
      shippingRate: { findMany: jest.fn() },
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
    prisma.shippingRate.findMany.mockResolvedValue([
      { id: 'b', zoneId: 'z1', serviceLevel: 'STANDARD' },
      { id: 'a', zoneId: 'z1', serviceLevel: 'STANDARD' },
    ]);

    const zone = await service.getZone('z1');

    expect(zone.rates.map((r) => [r.id, r.offeredAtCheckout])).toEqual([
      ['a', false],
      ['b', true],
      ['c', false],
    ]);
    const args = prisma.shippingRate.findMany.mock.calls[0][0];
    expect(args.where).toMatchObject({ zoneId: { in: ['z1'] } });
    expect(args.where).not.toHaveProperty('serviceLevel');
  });

  it('marks the winner of every service level, as customers can choose between them', async () => {
    prisma.shippingZone.findUnique.mockResolvedValue({
      ...zoneWith(['a']),
      rates: [
        { id: 'a', serviceLevel: 'STANDARD' },
        { id: 'a2', serviceLevel: 'STANDARD' },
        { id: 'x', serviceLevel: 'EXPRESS' },
        { id: 'y', serviceLevel: 'EXPRESS' },
      ],
    });
    prisma.shippingRate.findMany.mockResolvedValue([
      { id: 'x', zoneId: 'z1', serviceLevel: 'EXPRESS' },
      { id: 'a', zoneId: 'z1', serviceLevel: 'STANDARD' },
      { id: 'y', zoneId: 'z1', serviceLevel: 'EXPRESS' },
      { id: 'a2', zoneId: 'z1', serviceLevel: 'STANDARD' },
    ]);

    const zone = await service.getZone('z1');

    expect(zone.rates.map((r) => [r.id, r.offeredAtCheckout])).toEqual([
      ['a', true],
      ['a2', false],
      ['x', true],
      ['y', false],
    ]);
  });

  it('marks no rate on a deactivated zone, which no quote reaches', async () => {
    prisma.shippingZone.findUnique.mockResolvedValue({
      ...zoneWith(['a']),
      isActive: false,
    });
    prisma.shippingRate.findMany.mockResolvedValue([
      { id: 'a', zoneId: 'z1', serviceLevel: 'STANDARD' },
    ]);

    const zone = await service.getZone('z1');

    expect(zone.rates.every((r) => r.offeredAtCheckout === false)).toBe(true);
    expect(prisma.shippingRate.findMany).not.toHaveBeenCalled();
  });

  it('counts a rate written in lower case as the same service level as its capitals name', async () => {
    prisma.shippingZone.findUnique.mockResolvedValue({
      ...zoneWith(['a']),
      rates: [
        { id: 'a', serviceLevel: 'Standard' },
        { id: 'b', serviceLevel: 'STANDARD' },
      ],
    });
    prisma.shippingRate.findMany.mockResolvedValue([
      { id: 'a', zoneId: 'z1', serviceLevel: 'Standard' },
      { id: 'b', zoneId: 'z1', serviceLevel: 'STANDARD' },
    ]);

    const zone = await service.getZone('z1');

    expect(zone.rates.map((r) => [r.id, r.offeredAtCheckout])).toEqual([
      ['a', true],
      ['b', false],
    ]);
  });

  it('asks for the quoted rates of all listed zones in one query', async () => {
    prisma.shippingZone.findMany.mockResolvedValue([
      { ...zoneWith(['a', 'b']), id: 'z1' },
      { ...zoneWith(['c', 'd']), id: 'z2' },
      { ...zoneWith(['e']), id: 'z3', isActive: false },
    ]);
    prisma.shippingRate.findMany.mockResolvedValue([
      { id: 'b', zoneId: 'z1', serviceLevel: 'STANDARD' },
      { id: 'a', zoneId: 'z1', serviceLevel: 'STANDARD' },
      { id: 'c', zoneId: 'z2', serviceLevel: 'STANDARD' },
    ]);

    const zones = await service.listZones();

    expect(prisma.shippingRate.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.shippingRate.findMany.mock.calls[0][0].where.zoneId).toEqual({
      in: ['z1', 'z2'],
    });
    expect(
      zones.map((z) =>
        z.rates.filter((r) => r.offeredAtCheckout).map((r) => r.id),
      ),
    ).toEqual([['b'], ['c'], []]);
  });

  it('still answers a zone update when the quoted-rate read fails', async () => {
    prisma.shippingRate.findMany.mockRejectedValue(new Error('db down'));
    const zone = await (
      service as unknown as {
        markOfferedRates: (
          z: unknown[],
          o?: { bestEffort: boolean },
        ) => Promise<Array<{ rates: Array<{ offeredAtCheckout: boolean }> }>>;
      }
    ).markOfferedRates([zoneWith(['a'])], { bestEffort: true });
    expect(zone[0].rates[0].offeredAtCheckout).toBe(false);
  });

  it('marks no rate when none can be quoted', async () => {
    prisma.shippingZone.findUnique.mockResolvedValue(zoneWith(['a', 'b']));
    prisma.shippingRate.findMany.mockResolvedValue([]);

    const zone = await service.getZone('z1');

    expect(zone.rates.every((r) => r.offeredAtCheckout === false)).toBe(true);
  });
});

describe('normalizeServiceLevel (TTW-153)', () => {
  it('trims and upper-cases', () => {
    expect(normalizeServiceLevel('  express ')).toBe('EXPRESS');
    expect(normalizeServiceLevel('Standard')).toBe('STANDARD');
    expect(normalizeServiceLevel('next day-2')).toBe('NEXT DAY-2');
  });

  it('keeps a blank or missing name as undefined', () => {
    expect(normalizeServiceLevel('   ')).toBeUndefined();
    expect(normalizeServiceLevel(undefined)).toBeUndefined();
    expect(normalizeServiceLevel(null)).toBeUndefined();
  });
});

describe('quotableRateQuery without a service level (TTW-153)', () => {
  it('asks for every service level of the zone', () => {
    const { where } = quotableRateQuery('z1', null, new Date());
    expect(where).not.toHaveProperty('serviceLevel');
    expect(where).toMatchObject({ zoneId: 'z1', isActive: true });
  });
});
