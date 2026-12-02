import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { ShippingRuleMatchType } from '../generated/prisma/enums';
import { ShippingDestinationResolver } from './shipping-destination-resolver.service';

describe('ShippingDestinationResolver', () => {
  let service: ShippingDestinationResolver;
  let prisma: jest.Mocked<PrismaService>;

  beforeEach(async () => {
    const mockPrisma = {
      shippingZoneRule: {
        findMany: jest.fn(),
      },
      shippingZoneArea: {
        findFirst: jest.fn(),
      },
      geoLga: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ShippingDestinationResolver,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get(ShippingDestinationResolver);
    prisma = module.get(PrismaService);
  });

  it('prefers a more specific ADMIN2 rule over ADMIN1', async () => {
    (prisma.shippingZoneRule.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'rule-lga',
        matchType: ShippingRuleMatchType.ADMIN2,
        matchValue: 'lga-1',
        matchContext: 'LA',
        priority: 100,
        zone: { id: 'zone-lga', name: 'Ikeja' },
      },
      {
        id: 'rule-state',
        matchType: ShippingRuleMatchType.ADMIN1,
        matchValue: 'LA',
        matchContext: null,
        priority: 200,
        zone: { id: 'zone-state', name: 'Lagos' },
      },
    ]);

    const destination = await service.resolveAddress({
      id: 'addr-1',
      addressLine1: '12 Broad Street',
      addressLine2: null,
      city: 'Lagos',
      state: 'Lagos',
      postalCode: null,
      country: 'Nigeria',
      countryCode: 'NG',
      locality: 'Lagos',
      dependentLocality: null,
      administrativeAreaLevel1: 'Lagos',
      administrativeAreaLevel2: 'Ikeja',
      stateCode: 'LA',
      lgaId: 'lga-1',
    });

    expect(destination).toMatchObject({
      zoneId: 'zone-lga',
      ruleId: 'rule-lga',
      matchType: ShippingRuleMatchType.ADMIN2,
      resolutionMethod: 'RULE_ADMIN2',
    });
  });

  const address = (over: Record<string, unknown> = {}) => ({
    id: 'addr-1',
    addressLine1: '12 Broad Street',
    addressLine2: null,
    city: 'Lagos',
    state: 'Lagos',
    postalCode: null,
    country: 'Nigeria',
    countryCode: 'NG',
    locality: 'Lagos',
    dependentLocality: null,
    administrativeAreaLevel1: 'Lagos',
    administrativeAreaLevel2: 'Ikeja',
    stateCode: 'LA',
    lgaId: 'lga-1',
    ...over,
  });

  // TTW-242: the order is fixed by the kind of place, not by a priority number.
  it('picks the LGA zone over the state zone even when the state rule has the lower priority number and was created first', async () => {
    (prisma.shippingZoneRule.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'rule-state',
        matchType: ShippingRuleMatchType.ADMIN1,
        matchValue: 'LA',
        matchContext: null,
        priority: 1,
        createdAt: new Date('2026-01-01'),
        zone: { id: 'zone-state', name: 'Lagos' },
      },
      {
        id: 'rule-lga',
        matchType: ShippingRuleMatchType.ADMIN2,
        matchValue: 'lga-1',
        matchContext: 'LA',
        priority: 100,
        createdAt: new Date('2026-06-01'),
        zone: { id: 'zone-lga', name: 'Ikeja' },
      },
    ]);
    const destination = await service.resolveAddress(address());
    expect(destination).toMatchObject({ zoneId: 'zone-lga' });
  });

  it('does not sort the rules by priority in the query', async () => {
    (prisma.shippingZoneRule.findMany as jest.Mock).mockResolvedValue([]);
    await service.resolveAddress(address());
    const query = (prisma.shippingZoneRule.findMany as jest.Mock).mock
      .calls[0][0];
    expect(JSON.stringify(query.orderBy ?? [])).not.toContain('priority');
  });

  it('does not report a priority in the resolution metadata', async () => {
    (prisma.shippingZoneRule.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'rule-state',
        matchType: ShippingRuleMatchType.ADMIN1,
        matchValue: 'LA',
        matchContext: null,
        priority: 7,
        createdAt: new Date(),
        zone: { id: 'zone-state', name: 'Lagos' },
      },
    ]);
    const destination = await service.resolveAddress(address());
    expect(JSON.stringify(destination?.metadata ?? {})).not.toContain(
      'priority',
    );
  });

  it('ignores a zone that has no active rate in its dates', async () => {
    (prisma.shippingZoneRule.findMany as jest.Mock).mockResolvedValue([]);
    await service.resolveAddress(address());
    const query = (prisma.shippingZoneRule.findMany as jest.Mock).mock
      .calls[0][0];
    expect(query.where.zone.isActive).toBe(true);
    expect(query.where.zone.rates.some.isActive).toBe(true);
    // Same predicate as the coverage guard: an internal NGN rate.
    expect(query.where.zone.rates.some.provider).toBe('INTERNAL');
    expect(query.where.zone.rates.some.currency).toBe('NGN');
  });

  it('no longer falls back to a legacy Nigeria area when no rule matches', async () => {
    (prisma.shippingZoneRule.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.shippingZoneArea.findFirst as jest.Mock).mockResolvedValue({
      id: 'area-1',
      zone: { id: 'zone-legacy', name: 'Lagos' },
      stateCode: 'LA',
      lgaId: null,
    });
    const destination = await service.resolveAddress(address());
    expect(destination).toBeNull();
    expect(prisma.shippingZoneArea.findFirst).not.toHaveBeenCalled();
  });

  it('does not match a postal rule of another state', async () => {
    (prisma.shippingZoneRule.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'rule-postal',
        matchType: ShippingRuleMatchType.POSTAL_PREFIX,
        matchValue: '10',
        matchContext: 'OG',
        priority: 100,
        createdAt: new Date(),
        zone: { id: 'zone-og', name: 'Ogun' },
      },
    ]);
    const destination = await service.resolveAddress(
      address({ postalCode: '100001' }),
    );
    expect(destination).toBeNull();
  });
});
