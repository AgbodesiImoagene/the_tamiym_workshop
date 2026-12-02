import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ShippingRuleMatchType } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { InternalZoneRateProvider } from './internal-zone-rate-provider.service';
import { ShippingRateEngine } from './shipping-rate-engine.service';
import { SHIPPING_SERVICE_LEVEL_NOT_OFFERED } from './shipping.errors';
import type { ShippingQuoteRequest } from './shipping.types';

/**
 * TTW-153: the customer chooses a service level. The zone offers one rate per
 * service level (the winner of the usual rule), the engine picks the one asked
 * for, and falls back to STANDARD, then to the cheapest.
 */
describe('Shipping offers (TTW-153)', () => {
  let provider: InternalZoneRateProvider;
  let engine: ShippingRateEngine;
  let prisma: { shippingRate: { findMany: jest.Mock; findFirst: jest.Mock } };

  const request = (
    overrides: Partial<ShippingQuoteRequest> = {},
    totalQuantity = 1,
    totalWeightGrams: number | null = 500,
  ): ShippingQuoteRequest => ({
    destination: {
      countryCode: 'NG',
      zoneId: 'zone-1',
      zoneName: 'Lagos',
      ruleId: 'rule-1',
      matchType: ShippingRuleMatchType.ADMIN1,
      matchValue: 'LA',
      matchContext: null,
      resolutionMethod: 'RULE_ADMIN1',
      confidence: 'medium',
    },
    currency: 'NGN',
    vatAppliedToShipping: false,
    shipment: {
      totalQuantity,
      totalWeightGrams,
      packageLengthMm: null,
      packageWidthMm: null,
      packageHeightMm: null,
      lineItems: [],
    },
    ...overrides,
  });

  const rate = (
    id: string,
    serviceLevel: string,
    flatFee: number,
    extra: Record<string, unknown> = {},
  ) => ({
    id,
    serviceLevel,
    flatFee,
    currency: 'NGN',
    priority: 100,
    minDeliveryDays: null,
    maxDeliveryDays: null,
    bracketBasis: null,
    brackets: [],
    ...extra,
  });

  beforeEach(async () => {
    prisma = { shippingRate: { findMany: jest.fn(), findFirst: jest.fn() } };
    const module = await Test.createTestingModule({
      providers: [
        InternalZoneRateProvider,
        ShippingRateEngine,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    provider = module.get(InternalZoneRateProvider);
    engine = module.get(ShippingRateEngine);
  });

  describe('InternalZoneRateProvider.listOffers', () => {
    it('reads the quotable rates of every service level of the zone', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([]);
      await provider.listOffers(request());
      const args = prisma.shippingRate.findMany.mock.calls[0][0];
      expect(args.where).toMatchObject({
        zoneId: 'zone-1',
        isActive: true,
        currency: 'NGN',
      });
      expect(args.where).not.toHaveProperty('serviceLevel');
      expect(args.orderBy).toEqual([
        { priority: 'asc' },
        { createdAt: 'desc' },
      ]);
    });

    it('keeps one rate per service level: the first in the usual order', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('std-1', 'STANDARD', 1500, { priority: 10 }),
        rate('exp-1', 'EXPRESS', 4000, { priority: 1 }),
        rate('std-2', 'STANDARD', 900, { priority: 50 }),
      ]);
      const { offers, failures } = await provider.listOffers(request());
      expect(
        offers.map((o) => [o.serviceLevel, o.rateId, o.appliedFee]),
      ).toEqual([
        ['STANDARD', 'std-1', 1500],
        ['EXPRESS', 'exp-1', 4000],
      ]);
      expect(failures.size).toBe(0);
    });

    it('applies the brackets of each rate to the shipment', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('std', 'STANDARD', 1500),
        rate('exp', 'EXPRESS', 4000, {
          bracketBasis: 'QUANTITY',
          brackets: [{ minValue: 3, fee: 3000 }],
        }),
      ]);
      const { offers } = await provider.listOffers(request({}, 5));
      expect(offers.find((o) => o.serviceLevel === 'EXPRESS')).toMatchObject({
        appliedFee: 3000,
        rateSource: 'ZONE_BRACKET_RATE',
      });
      expect(
        offers.find((o) => o.serviceLevel === 'STANDARD')?.appliedFee,
      ).toBe(1500);
    });

    it('records, instead of throwing, a level whose fee cannot be computed', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('std', 'STANDARD', 1500),
        rate('exp', 'EXPRESS', 4000, {
          bracketBasis: 'WEIGHT_GRAMS',
          brackets: [{ minValue: 1000, fee: 5000 }],
        }),
      ]);
      const { offers, failures } = await provider.listOffers(
        request({}, 1, null),
      );
      expect(offers.map((o) => o.serviceLevel)).toEqual(['STANDARD']);
      expect([...failures.keys()]).toEqual(['EXPRESS']);
    });
  });

  describe('rates saved before service levels were written in capitals', () => {
    it('lists them under the capitals name, so the customer can choose them', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('old-std', 'Standard', 1500),
        rate('old-exp', 'express', 4000),
      ]);
      const result = await engine.quoteWithOptions(request());
      expect(result?.options.map((o) => o.serviceLevel)).toEqual([
        'STANDARD',
        'EXPRESS',
      ]);
      expect(result?.selected).toMatchObject({
        serviceLevel: 'STANDARD',
        rateId: 'old-std',
      });
      const chosen = await engine.quoteWithOptions(
        request({ serviceLevel: 'EXPRESS' }),
      );
      expect(chosen?.selected).toMatchObject({
        serviceLevel: 'EXPRESS',
        rateId: 'old-exp',
        appliedFee: 4000,
      });
    });

    it('counts "Standard" and "STANDARD" as one service level: the first in the usual order wins', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('a', 'Standard', 1500, { priority: 10 }),
        rate('b', 'STANDARD', 900, { priority: 50 }),
      ]);
      const { offers } = await provider.listOffers(request());
      expect(offers.map((o) => [o.serviceLevel, o.rateId])).toEqual([
        ['STANDARD', 'a'],
      ]);
    });
  });

  describe('ShippingRateEngine.quoteWithOptions', () => {
    const twoLevels = () =>
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('exp', 'EXPRESS', 4000, {
          minDeliveryDays: 1,
          maxDeliveryDays: 2,
        }),
        rate('std', 'STANDARD', 1500, {
          minDeliveryDays: 3,
          maxDeliveryDays: 5,
        }),
      ]);

    it('selects STANDARD by default and lists every offer, STANDARD first', async () => {
      twoLevels();
      const result = await engine.quoteWithOptions(request());
      expect(result?.selected).toMatchObject({
        serviceLevel: 'STANDARD',
        rateId: 'std',
        appliedFee: 1500,
      });
      expect(result?.options).toEqual([
        {
          serviceLevel: 'STANDARD',
          fee: 1500,
          currency: 'NGN',
          minDeliveryDays: 3,
          maxDeliveryDays: 5,
          isSelected: true,
        },
        {
          serviceLevel: 'EXPRESS',
          fee: 4000,
          currency: 'NGN',
          minDeliveryDays: 1,
          maxDeliveryDays: 2,
          isSelected: false,
        },
      ]);
    });

    it('selects the level the customer asked for, whatever its case', async () => {
      twoLevels();
      const result = await engine.quoteWithOptions(
        request({ serviceLevel: 'express' }),
      );
      expect(result?.selected).toMatchObject({
        serviceLevel: 'EXPRESS',
        appliedFee: 4000,
      });
      expect(
        result?.options.map((o) => [o.serviceLevel, o.isSelected]),
      ).toEqual([
        ['STANDARD', false],
        ['EXPRESS', true],
      ]);
    });

    it('falls back to the cheapest offer when the zone has no STANDARD', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('exp', 'EXPRESS', 4000),
        rate('eco', 'ECONOMY', 900),
      ]);
      const result = await engine.quoteWithOptions(request());
      expect(result?.selected.serviceLevel).toBe('ECONOMY');
    });

    it('refuses a level the zone does not offer, with a stable code', async () => {
      twoLevels();
      const error = await engine
        .quoteWithOptions(request({ serviceLevel: 'OVERNIGHT' }))
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({
        code: SHIPPING_SERVICE_LEVEL_NOT_OFFERED,
      });
    });

    it('refuses the level asked for when its fee cannot be computed', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('std', 'STANDARD', 1500),
        rate('exp', 'EXPRESS', 4000, {
          bracketBasis: 'WEIGHT_GRAMS',
          brackets: [{ minValue: 1000, fee: 5000 }],
        }),
      ]);
      await expect(
        engine.quoteWithOptions(request({ serviceLevel: 'EXPRESS' }, 1, null)),
      ).rejects.toMatchObject({
        response: { code: 'SHIPPING_WEIGHT_UNKNOWN' },
      });
    });

    it('selects the cheapest offer that works when STANDARD cannot be computed', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('std', 'STANDARD', 1500, {
          bracketBasis: 'WEIGHT_GRAMS',
          brackets: [{ minValue: 1000, fee: 5000 }],
        }),
        rate('exp', 'EXPRESS', 4000),
        rate('eco', 'ECONOMY', 2500),
      ]);
      const result = await engine.quoteWithOptions(request({}, 1, null));
      expect(result?.selected.serviceLevel).toBe('ECONOMY');
      expect(result?.options.map((o) => o.serviceLevel)).toEqual([
        'ECONOMY',
        'EXPRESS',
      ]);
    });

    it('refuses when no offer of the zone can be computed', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('std', 'STANDARD', 1500, {
          bracketBasis: 'WEIGHT_GRAMS',
          brackets: [{ minValue: 1000, fee: 5000 }],
        }),
        rate('exp', 'EXPRESS', 4000, {
          bracketBasis: 'WEIGHT_GRAMS',
          brackets: [{ minValue: 1000, fee: 9000 }],
        }),
      ]);
      await expect(
        engine.quoteWithOptions(request({}, 1, null)),
      ).rejects.toMatchObject({
        response: { code: 'SHIPPING_WEIGHT_UNKNOWN' },
      });
    });

    it('breaks a tie of price by the names in code-point order, whatever the locale', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('a', 'A_B', 2000),
        rate('b', 'AB', 2000),
      ]);
      const result = await engine.quoteWithOptions(request());
      expect(result?.options.map((o) => o.serviceLevel)).toEqual(['AB', 'A_B']);
      expect(result?.selected.serviceLevel).toBe('AB');
    });

    it('leaves out another level whose fee cannot be computed', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([
        rate('std', 'STANDARD', 1500),
        rate('exp', 'EXPRESS', 4000, {
          bracketBasis: 'WEIGHT_GRAMS',
          brackets: [{ minValue: 1000, fee: 5000 }],
        }),
      ]);
      const result = await engine.quoteWithOptions(request({}, 1, null));
      expect(result?.options.map((o) => o.serviceLevel)).toEqual(['STANDARD']);
    });

    it('returns null when the zone has no rate to quote', async () => {
      prisma.shippingRate.findMany.mockResolvedValue([]);
      await expect(engine.quoteWithOptions(request())).resolves.toBeNull();
    });
  });
});
