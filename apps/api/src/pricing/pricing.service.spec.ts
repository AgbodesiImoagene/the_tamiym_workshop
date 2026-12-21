import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PricingService } from './pricing.service';
import { PrismaService } from '../prisma/prisma.service';
import { ShippingDestinationResolver } from '../shipping/shipping-destination-resolver.service';
import { ShippingRateEngine } from '../shipping/shipping-rate-engine.service';
import { CampaignStatus } from '../generated/prisma/enums';

describe('PricingService', () => {
  let service: PricingService;
  let prisma: jest.Mocked<PrismaService>;
  let resolver: jest.Mocked<ShippingDestinationResolver>;
  let rateEngine: jest.Mocked<ShippingRateEngine>;

  const mockAddress = {
    id: 'addr-1',
    userId: 'user-1',
    addressLine1: '123 Main',
    addressLine2: null,
    city: 'Lagos',
    state: 'Lagos',
    postalCode: null,
    country: 'Nigeria',
    countryCode: 'NG',
    locality: 'Lagos',
    dependentLocality: null,
    administrativeAreaLevel1: 'Lagos',
    administrativeAreaLevel2: null,
    stateCode: 'LA',
    lgaId: null as string | null,
  };

  const mockSiteSettings = {
    id: 'default',
    vatRate: 0.075,
    pricesIncludeVat: true,
    vatAppliesToShipping: true,
    currency: 'NGN',
  };

  const mockVariant = {
    id: 'var-1',
    productId: 'prod-1',
    isAvailable: true,
    name: 'S',
    sku: 'SKU-S',
    createdAt: new Date(),
    updatedAt: new Date(),
    optionValues: [
      {
        option: { name: 'Size', code: 'size' },
        optionValue: {
          displayName: 'Small',
          valueCode: 'S',
          upcharges: [],
        },
      },
    ],
    prices: [{ amount: 5000 }],
    product: {
      name: 'Classic Tee',
      status: 'ACTIVE',
      prices: [],
      bulkPricingTiers: [],
      weightGrams: 300,
      packageLengthMm: 320,
      packageWidthMm: 240,
      packageHeightMm: 40,
    },
    bulkPricing: [],
    productViewPricings: [],
  };

  const mockDestination = {
    countryCode: 'NG',
    zoneId: 'zone-1',
    zoneName: 'Lagos',
    ruleId: 'rule-1',
    matchType: 'ADMIN1',
    matchValue: 'LA',
    matchContext: null,
    resolutionMethod: 'RULE_ADMIN1',
    confidence: 'medium',
  };

  /** TTW-153: what the rate engine answers: the selected breakdown and the options. */
  function withOptions(
    selected: ReturnType<typeof shippingBreakdownWithFee>,
    options: Array<{ serviceLevel: string; fee: number }> = [],
  ) {
    return {
      selected,
      options: [
        {
          serviceLevel: selected.serviceLevel,
          fee: selected.appliedFee,
          currency: 'NGN',
          minDeliveryDays: selected.estimatedDeliveryMinDays,
          maxDeliveryDays: selected.estimatedDeliveryMaxDays,
          isSelected: true,
        },
        ...options.map((o) => ({
          serviceLevel: o.serviceLevel,
          fee: o.fee,
          currency: 'NGN',
          minDeliveryDays: null,
          maxDeliveryDays: null,
          isSelected: false,
        })),
      ],
    };
  }

  function shippingBreakdownWithFee(appliedFee: number) {
    return {
      version: 2,
      provider: 'INTERNAL',
      rateSource: 'ZONE_FLAT_RATE',
      rateId: 'rate-1',
      zoneId: 'zone-1',
      zoneName: 'Lagos',
      appliedFee,
      currency: 'NGN',
      serviceLevel: 'STANDARD',
      priority: 100,
      vatAppliedToShipping: true,
      resolutionMethod: 'RULE_ADMIN1',
      destination: {
        countryCode: 'NG',
        ruleId: 'rule-1',
        matchType: 'ADMIN1',
        matchValue: 'LA',
        matchContext: null,
        confidence: 'medium',
      },
      estimatedDeliveryMinDays: 2,
      estimatedDeliveryMaxDays: 4,
      shipmentSummary: {
        totalQuantity: 1,
        totalWeightGrams: 300,
        packageLengthMm: 320,
        packageWidthMm: 240,
        packageHeightMm: 40,
        lineItems: [],
      },
    };
  }

  beforeEach(async () => {
    const mockPrisma = {
      // TTW-286: no rejection in the history of the designs of these tests.
      moderationDecision: { findFirst: jest.fn().mockResolvedValue(null) },
      address: {
        findUnique: jest.fn().mockResolvedValue(mockAddress),
      },
      siteSettings: {
        findUnique: jest.fn().mockResolvedValue(mockSiteSettings),
      },
      productVariant: {
        findUnique: jest.fn().mockResolvedValue(mockVariant),
        findMany: jest.fn().mockResolvedValue([]),
      },
      shippingZoneArea: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      campaign: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'camp-1',
          status: CampaignStatus.ACTIVE,
          endDate: null,
        }),
      },
      campaignProduct: { findFirst: jest.fn().mockResolvedValue(null) },
      design: { findUnique: jest.fn().mockResolvedValue(null) },
      designView: { findMany: jest.fn().mockResolvedValue([]) },
      productViewPricing: { findMany: jest.fn().mockResolvedValue([]) },
      discountCampaign: { findMany: jest.fn().mockResolvedValue([]) },
      discount: { findMany: jest.fn().mockResolvedValue([]) },
    };
    // TTW-086: an address outside every zone is refused, so the default
    // fixture is a covered address with an explicit ₦0 rate. Price
    // assertions below are unchanged by shipping.
    const mockResolver = {
      resolveAddress: jest.fn().mockResolvedValue(mockDestination),
    };
    const mockRateEngine = {
      quoteWithOptions: jest
        .fn()
        .mockResolvedValue(withOptions(shippingBreakdownWithFee(0))),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PricingService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ShippingDestinationResolver, useValue: mockResolver },
        { provide: ShippingRateEngine, useValue: mockRateEngine },
      ],
    }).compile();

    service = module.get<PricingService>(PricingService);
    prisma = module.get(PrismaService);
    resolver = module.get(ShippingDestinationResolver);
    rateEngine = module.get(ShippingRateEngine);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('quoteStandard', () => {
    it('should throw when items array is empty', async () => {
      await expect(
        service.quoteStandard('user-1', {
          shippingAddressId: 'addr-1',
          items: [],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw when address not found', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(
        service.quoteStandard('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw when address belongs to another user', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue({
        ...mockAddress,
        userId: 'other-user',
      });
      await expect(
        service.quoteStandard('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        }),
      ).rejects.toThrow();
    });

    it('should return quote shape with currency, items, totals when variant and address valid', async () => {
      const result = await service.quoteStandard('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
      });

      expect(result).toMatchObject({
        currency: 'NGN',
        items: [
          {
            productId: 'prod-1',
            variantId: 'var-1',
            quantity: 2,
            unitBasePrice: 5000,
            lineTotal: expect.any(Number),
          },
        ],
        subtotalAmount: expect.any(Number),
        discountAmount: expect.any(Number),
        shippingFee: expect.any(Number),
        vatAmount: expect.any(Number),
        totalAmount: expect.any(Number),
        totalBeforeDisplayRounding: expect.any(Number),
        roundingAdjustment: expect.any(Number),
        vatRate: 0.075,
        pricesIncludeVat: true,
        vatAppliesToShipping: true,
        pricingPolicyVersion: 'ngn-v1-interim-2026-08',
      });
      expect(result.items).toHaveLength(1);
      expect(result.subtotalAmount - result.discountAmount).toBe(
        result.items[0].lineTotal,
      );
      expect(result.totalAmount).toBe(
        result.totalBeforeDisplayRounding + result.roundingAdjustment,
      );
      expect(result.items[0].pricingBreakdown).toBeDefined();
      expect(result.items[0].variantSnapshot).toBeDefined();
      expect(result.items[0].productNameSnapshot).toBe('Classic Tee');
      expect(result.items[0].variantDisplaySnapshot).toBe('S (SKU-S)');
      expect(result.items[0].optionPresentationSnapshot).toEqual(
        result.items[0].variantSnapshot,
      );
    });
  });

  describe('quoteStandard design check (TTW-239)', () => {
    const quoteWithDesign = () =>
      service.quoteStandard('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', designId: 'design-1', quantity: 1 }],
      });
    const ownDesign = (over: Record<string, unknown> = {}) =>
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        id: 'design-1',
        userId: 'user-1',
        productId: 'prod-1',
        moderationStatus: 'APPROVED',
        ...over,
      });

    it("refuses another customer's design before reading its views", async () => {
      ownDesign({ userId: 'other-user' });
      await expect(quoteWithDesign()).rejects.toThrow(ForbiddenException);
      expect(prisma.designView.findMany).not.toHaveBeenCalled();
    });

    it('refuses a design that does not exist', async () => {
      await expect(quoteWithDesign()).rejects.toThrow(BadRequestException);
      expect(prisma.designView.findMany).not.toHaveBeenCalled();
    });

    it('refuses a design of another product', async () => {
      ownDesign({ productId: 'prod-2' });
      await expect(quoteWithDesign()).rejects.toThrow(BadRequestException);
    });

    it('refuses a REJECTED design with DESIGN_REJECTED', async () => {
      ownDesign({ moderationStatus: 'REJECTED' });
      await expect(quoteWithDesign()).rejects.toMatchObject({
        response: { code: 'DESIGN_REJECTED' },
      });
    });

    it.each(['PENDING', 'FLAGGED', 'APPROVED'])(
      'quotes a %s design of the caller',
      async (moderationStatus) => {
        ownDesign({ moderationStatus });
        const result = await quoteWithDesign();
        expect(result.items[0].variantId).toBe('var-1');
        expect(prisma.designView.findMany).toHaveBeenCalled();
      },
    );

    it('does not look at designs when no line has one', async () => {
      await service.quoteStandard('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 1 }],
      });
      expect(prisma.design.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('product status (TTW-275)', () => {
    const line = {
      shippingAddressId: 'addr-1',
      items: [{ variantId: 'var-1', quantity: 1 }],
    };
    const productIs = (status: string) =>
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue({
        ...mockVariant,
        product: { ...mockVariant.product, status },
      });
    const refusal = {
      response: {
        code: 'PRODUCT_NOT_AVAILABLE',
        message: 'Variant var-1 is not available',
        variantId: 'var-1',
      },
      status: 400,
    };

    beforeEach(() => {
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
        id: 'cp-1',
        prices: [{ amount: 8000 }],
      });
    });

    it.each(['DRAFT', 'ARCHIVED'])(
      'refuses a standard quote of a %s product',
      async (status) => {
        productIs(status);
        await expect(
          service.quoteStandard('user-1', line),
        ).rejects.toMatchObject(refusal);
      },
    );

    it.each(['DRAFT', 'ARCHIVED'])(
      'refuses a campaign quote of a %s product',
      async (status) => {
        productIs(status);
        await expect(
          service.quoteCampaign('user-1', 'camp-1', line),
        ).rejects.toMatchObject(refusal);
      },
    );

    // TTW-361: a product on sale without any price names its line too.
    it('refuses a variant without a price with a code and its id', async () => {
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue({
        ...mockVariant,
        prices: [],
        product: { ...mockVariant.product, status: 'ACTIVE', prices: [] },
      });
      await expect(service.quoteStandard('user-1', line)).rejects.toMatchObject(
        {
          status: 400,
          response: {
            code: 'VARIANT_NOT_PRICED',
            message: 'Variant var-1 has no price yet',
            variantId: 'var-1',
          },
        },
      );
    });

    // TTW-299: the checkout names the cart line from these two fields.
    it('refuses a variant that no longer exists with a code and its id', async () => {
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(service.quoteStandard('user-1', line)).rejects.toMatchObject(
        {
          status: 400,
          response: {
            code: 'VARIANT_NOT_FOUND',
            message: 'Variant var-1 not found',
            variantId: 'var-1',
          },
        },
      );
    });

    it('refuses an unavailable variant with a code and its id', async () => {
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue({
        ...mockVariant,
        isAvailable: false,
      });
      await expect(service.quoteStandard('user-1', line)).rejects.toMatchObject(
        {
          status: 400,
          response: {
            code: 'VARIANT_NOT_AVAILABLE',
            message: 'Variant var-1 is not available',
            variantId: 'var-1',
          },
        },
      );
    });

    it('quotes an ACTIVE product in both modes', async () => {
      productIs('ACTIVE');
      await expect(
        service.quoteStandard('user-1', line),
      ).resolves.toMatchObject({ items: [{ unitFinalPrice: 5000 }] });
      await expect(
        service.quoteCampaign('user-1', 'camp-1', line),
      ).resolves.toMatchObject({ items: [{ unitFinalPrice: 8000 }] });
    });
  });

  describe('quoteCampaign', () => {
    it('should throw when campaign not found', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(
        service.quoteCampaign('user-1', 'camp-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should fail closed when multiple active campaign discounts match', async () => {
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
        id: 'cp-1',
        prices: [{ amount: 8000 }],
      });
      (prisma.discountCampaign.findMany as jest.Mock).mockResolvedValue([
        {
          discountId: 'd1',
          discount: {
            id: 'd1',
            status: 'ACTIVE',
            scope: 'CAMPAIGN',
            valuePercent: 10,
            valueAmount: null,
            currency: null,
          },
        },
        {
          discountId: 'd2',
          discount: {
            id: 'd2',
            status: 'ACTIVE',
            scope: 'CAMPAIGN',
            valuePercent: 5,
            valueAmount: null,
            currency: null,
          },
        },
      ]);

      await expect(
        service.quoteCampaign('user-1', 'camp-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should not double-subtract campaign discount from totals', async () => {
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
        id: 'cp-1',
        prices: [{ amount: 10000 }],
      });
      (prisma.discountCampaign.findMany as jest.Mock).mockResolvedValue([
        {
          discountId: 'd1',
          discount: {
            id: 'd1',
            status: 'ACTIVE',
            scope: 'CAMPAIGN',
            valuePercent: 10,
            valueAmount: null,
            currency: null,
          },
        },
      ]);

      const result = await service.quoteCampaign('user-1', 'camp-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 1 }],
      });

      expect(result.subtotalAmount).toBe(10000);
      expect(result.discountAmount).toBe(1000);
      expect(result.items[0].lineTotal).toBe(9000);
      expect(result.subtotalAmount - result.discountAmount).toBe(
        result.items[0].lineTotal,
      );
      // pricesIncludeVat: merchandise net 9000, shipping 0
      expect(result.totalBeforeDisplayRounding).toBe(9000);
      expect(result.totalAmount).toBe(9000);
      expect(result.roundingAdjustment).toBe(0);
      expect(result.appliedDiscountId).toBe('d1');
      // Inclusive VAT extraction: 9000 * 0.075 / 1.075 → minor HALF_EVEN
      expect(result.vatAmount).toBe(627.91);
      expect(result.pricesIncludeVat).toBe(true);
    });

    it('should apply FIXED campaign discount per unit without dividing by quantity', async () => {
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
        id: 'cp-1',
        prices: [{ amount: 5000 }],
      });
      (prisma.discountCampaign.findMany as jest.Mock).mockResolvedValue([
        {
          discountId: 'd-fixed',
          discount: {
            id: 'd-fixed',
            status: 'ACTIVE',
            scope: 'CAMPAIGN',
            valuePercent: null,
            valueAmount: 500,
            currency: 'NGN',
          },
        },
      ]);

      const result = await service.quoteCampaign('user-1', 'camp-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 3 }],
      });

      expect(result.items[0].unitDiscountAmount).toBe(500);
      expect(result.discountAmount).toBe(1500);
      expect(result.subtotalAmount).toBe(15000);
      expect(result.items[0].lineTotal).toBe(13500);
    });

    it('should add exclusive VAT and record non-zero display rounding', async () => {
      (prisma.siteSettings.findUnique as jest.Mock).mockResolvedValue({
        ...mockSiteSettings,
        pricesIncludeVat: false,
        vatRate: 0.075,
      });
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
        id: 'cp-1',
        prices: [{ amount: 9050 }],
      });
      (prisma.discountCampaign.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.quoteCampaign('user-1', 'camp-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 1 }],
      });

      // exclusive: vat = 9050 * 0.075 = 678.75 → 678.75
      expect(result.pricesIncludeVat).toBe(false);
      expect(result.vatAmount).toBe(678.75);
      expect(result.totalBeforeDisplayRounding).toBe(9728.75);
      // NGN display granularity 100 → 9700
      expect(result.totalAmount).toBe(9700);
      expect(result.roundingAdjustment).toBe(-28.75);
      expect(
        result.totalBeforeDisplayRounding + result.roundingAdjustment,
      ).toBe(result.totalAmount);
    });
  });

  describe('address in a state we no longer deliver to (TTW-217)', () => {
    const dto = {
      shippingAddressId: 'addr-1',
      items: [{ variantId: 'var-1', quantity: 1 }],
    };
    const deactivated = {
      ...mockAddress,
      geoState: { isActive: false },
    };

    async function expectNotDeliverable(promise: Promise<unknown>) {
      const error: unknown = await promise.then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        statusCode: 400,
        code: 'ADDRESS_STATE_NOT_DELIVERABLE',
        message: 'We do not deliver to this area.',
      });
    }

    it('refuses a standard quote before any pricing or shipping work', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue(deactivated);

      await expectNotDeliverable(service.quoteStandard('user-1', dto));
      expect(prisma.siteSettings.findUnique).not.toHaveBeenCalled();
      expect(resolver.resolveAddress).not.toHaveBeenCalled();
    });

    it('refuses a campaign quote', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue(deactivated);

      await expectNotDeliverable(
        service.quoteCampaign('user-1', 'camp-1', dto),
      );
      expect(resolver.resolveAddress).not.toHaveBeenCalled();
    });

    it("still answers 403 for another user's address, never revealing its state", async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue({
        ...deactivated,
        userId: 'other-user',
      });

      await expect(service.quoteStandard('user-1', dto)).rejects.toMatchObject({
        status: 403,
      });
    });

    it('quotes an address whose state is active', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue({
        ...mockAddress,
        geoState: { isActive: true },
      });

      await expect(service.quoteStandard('user-1', dto)).resolves.toBeDefined();
    });

    it('quotes an address with no state code (no state to check)', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue({
        ...mockAddress,
        stateCode: null,
        geoState: null,
      });

      await expect(service.quoteStandard('user-1', dto)).resolves.toBeDefined();
    });

    it('refuses a standard and a campaign quote when the LGA is deactivated', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue({
        ...mockAddress,
        lgaId: 'lga-1',
        geoState: { isActive: true },
        lga: { isActive: false },
      });

      await expectNotDeliverable(service.quoteStandard('user-1', dto));
      await expectNotDeliverable(
        service.quoteCampaign('user-1', 'camp-1', dto),
      );
      expect(resolver.resolveAddress).not.toHaveBeenCalled();
    });

    it('quotes an address whose LGA is active, or that has no LGA', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue({
        ...mockAddress,
        lgaId: 'lga-1',
        geoState: { isActive: true },
        lga: { isActive: true },
      });
      await expect(service.quoteStandard('user-1', dto)).resolves.toBeDefined();

      (prisma.address.findUnique as jest.Mock).mockResolvedValue({
        ...mockAddress,
        geoState: { isActive: true },
        lga: null,
      });
      await expect(service.quoteStandard('user-1', dto)).resolves.toBeDefined();
    });

    it('reads the state in the same query as the address', async () => {
      await service.quoteStandard('user-1', dto);

      expect(prisma.address.findUnique).toHaveBeenCalledTimes(1);
      expect(prisma.address.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            geoState: {
              select: {
                isActive: true,
                lgas: {
                  where: { isActive: true },
                  select: { id: true },
                  take: 1,
                },
              },
            },
            lga: { select: { isActive: true } },
          }),
        }),
      );
    });
  });

  describe('address outside every shipping zone (TTW-086)', () => {
    const dto = {
      shippingAddressId: 'addr-1',
      items: [{ variantId: 'var-1', quantity: 1 }],
    };

    async function expectNotCovered(promise: Promise<unknown>) {
      const error: unknown = await promise.then(
        () => undefined,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(BadRequestException);
      const body = (error as BadRequestException).getResponse();
      expect(body).toMatchObject({
        code: 'SHIPPING_ADDRESS_NOT_COVERED',
        message: expect.stringContaining("We don't deliver to this address"),
      });
    }

    it('refuses a standard quote when no zone matches the address', async () => {
      (resolver.resolveAddress as jest.Mock).mockResolvedValue(null);

      await expectNotCovered(service.quoteStandard('user-1', dto));
      expect(rateEngine.quoteWithOptions).not.toHaveBeenCalled();
    });

    it('refuses a campaign quote when no zone matches the address', async () => {
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
        id: 'cp-1',
        prices: [{ amount: 10000 }],
      });
      (resolver.resolveAddress as jest.Mock).mockResolvedValue(null);

      await expectNotCovered(service.quoteCampaign('user-1', 'camp-1', dto));
    });

    it('refuses a quote when the zone has no active rate', async () => {
      (rateEngine.quoteWithOptions as jest.Mock).mockResolvedValue(null);

      await expectNotCovered(service.quoteStandard('user-1', dto));
    });

    it('logs the reason and coarse location only, never the street or city', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      try {
        (resolver.resolveAddress as jest.Mock).mockResolvedValueOnce(null);
        await expectNotCovered(service.quoteStandard('user-1', dto));
        (rateEngine.quoteWithOptions as jest.Mock).mockResolvedValueOnce(null);
        await expectNotCovered(service.quoteStandard('user-1', dto));

        const lines = warn.mock.calls.map(([line]) => String(line));
        expect(lines).toHaveLength(2);
        expect(lines[0]).toContain('reason=NO_ZONE');
        expect(lines[0]).toContain('state=LA');
        expect(lines[1]).toContain('reason=NO_RATE');
        expect(lines[1]).toContain('zone=zone-1');
        for (const line of lines) {
          expect(line).not.toContain(mockAddress.addressLine1);
          expect(line).not.toContain(mockAddress.city);
          expect(line).not.toContain(mockAddress.userId);
        }
      } finally {
        warn.mockRestore();
      }
    });

    it('keeps an explicit ₦0 rate set by an admin', async () => {
      (rateEngine.quoteWithOptions as jest.Mock).mockResolvedValue(
        withOptions(shippingBreakdownWithFee(0)),
      );

      const result = await service.quoteStandard('user-1', dto);

      expect(result.shippingFee).toBe(0);
      expect(result.shippingBreakdown).toMatchObject({ appliedFee: 0 });
    });

    it('applies the matching zone rate to the total', async () => {
      (rateEngine.quoteWithOptions as jest.Mock).mockResolvedValue(
        withOptions(shippingBreakdownWithFee(2000)),
      );

      const result = await service.quoteStandard('user-1', dto);

      expect(result.shippingFee).toBe(2000);
      // Inclusive VAT: merchandise 5000 + shipping 2000.
      expect(result.totalAmount).toBe(7000);
    });

    describe('TTW-153: the customer chooses a service level', () => {
      it('asks the engine for the level the customer chose', async () => {
        await service.quoteStandard('user-1', {
          ...dto,
          serviceLevel: 'EXPRESS',
        });

        expect(rateEngine.quoteWithOptions).toHaveBeenCalledWith(
          expect.objectContaining({ serviceLevel: 'EXPRESS' }),
        );
      });

      it('asks for no level when the customer chose none', async () => {
        await service.quoteStandard('user-1', dto);

        const request = (rateEngine.quoteWithOptions as jest.Mock).mock
          .calls[0][0] as { serviceLevel?: string };
        expect(request.serviceLevel).toBeUndefined();
      });

      it('charges the selected option and returns every option', async () => {
        (rateEngine.quoteWithOptions as jest.Mock).mockResolvedValue(
          withOptions(shippingBreakdownWithFee(2000), [
            { serviceLevel: 'EXPRESS', fee: 5000 },
          ]),
        );

        const result = await service.quoteStandard('user-1', dto);

        expect(result.shippingFee).toBe(2000);
        expect(result.totalAmount).toBe(7000);
        expect(
          result.shippingOptions.map((o) => [
            o.serviceLevel,
            o.fee,
            o.isSelected,
          ]),
        ).toEqual([
          ['STANDARD', 2000, true],
          ['EXPRESS', 5000, false],
        ]);
      });

      it('passes the level to a campaign quote too', async () => {
        (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
          id: 'cp-1',
          prices: [{ amount: 10000 }],
        });

        await service.quoteCampaign('user-1', 'camp-1', {
          ...dto,
          serviceLevel: 'EXPRESS',
        });

        expect(rateEngine.quoteWithOptions).toHaveBeenCalledWith(
          expect.objectContaining({ serviceLevel: 'EXPRESS' }),
        );
      });
    });
  });

  describe('missing site settings (TTW-084)', () => {
    beforeEach(() => {
      (prisma.siteSettings.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
        id: 'cp-1',
        prices: [{ amount: 9050 }],
      });
      (prisma.discountCampaign.findMany as jest.Mock).mockResolvedValue([]);
    });

    it('refuses a standard quote instead of pricing at 0% VAT', async () => {
      await expect(
        service.quoteStandard('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('refuses a campaign quote instead of pricing at 0% VAT', async () => {
      await expect(
        service.quoteCampaign('user-1', 'camp-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        }),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('reads the default settings row by its fixed id and keeps configuration details out of the client message', async () => {
      await expect(
        service.quoteStandard('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        }),
      ).rejects.toThrow(
        'Pricing is temporarily unavailable. Please try again later.',
      );
      expect(prisma.siteSettings.findUnique).toHaveBeenCalledWith({
        where: { id: 'default' },
      });
    });
  });

  describe('quoteCampaign status guards', () => {
    it('should throw when campaign is not active', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        id: 'camp-1',
        status: CampaignStatus.PAUSED,
        endDate: null,
      });

      await expect(
        service.quoteCampaign('user-1', 'camp-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw when campaign endDate has passed', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        id: 'camp-1',
        status: CampaignStatus.ACTIVE,
        endDate: new Date(Date.now() - 60_000),
      });

      await expect(
        service.quoteCampaign('user-1', 'camp-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getMinCampaignProductPrice', () => {
    it('should return 0 when product has no variants', async () => {
      (prisma.productVariant.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.getMinCampaignProductPrice(
        'prod-1',
        null,
        'NGN',
      );
      expect(result).toBe(0);
    });

    it('should return max of variant base + view surcharge across variants', async () => {
      const variantA = {
        id: 'var-a',
        productId: 'prod-1',
        prices: [{ amount: 5000 }],
        product: { prices: [] },
      };
      const variantB = {
        id: 'var-b',
        productId: 'prod-1',
        prices: [],
        product: { prices: [{ amount: 4000 }] },
      };
      (prisma.productVariant.findMany as jest.Mock).mockResolvedValue([
        variantA,
        variantB,
      ]);
      (prisma.designView.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.getMinCampaignProductPrice(
        'prod-1',
        null,
        'NGN',
      );
      expect(result).toBe(5000);
    });
  });

  describe('view surcharge when a variant row and a product row both exist (TTW-220)', () => {
    const productRow = { variantId: null, surchargeAmount: 1000 };
    const variantRow = { variantId: 'var-a', surchargeAmount: 400 };
    const otherVariantRow = { variantId: 'var-b', surchargeAmount: 9999 };

    /** A design with a free first view and a second view carrying `rules`. */
    function designWith(rules: unknown[]) {
      (prisma.designView.findMany as jest.Mock).mockResolvedValue([
        { id: 'dv-1', productView: { pricingRules: [productRow] } },
        { id: 'dv-2', productView: { pricingRules: rules } },
      ]);
    }
    const surchargeFor = (variantId: string) =>
      (
        service as unknown as {
          computeViewSurchargeForDesign: (
            variantId: string,
            productId: string,
            designId: string | null,
            currency: string,
          ) => Promise<number>;
        }
      ).computeViewSurchargeForDesign(variantId, 'prod-1', 'design-1', 'NGN');

    it.each([
      ['product row first', [productRow, variantRow]],
      ['variant row first', [variantRow, productRow]],
    ])('the variant row wins (%s)', async (_label, rules) => {
      designWith(rules);
      expect(await surchargeFor('var-a')).toBe(400);
    });

    it('gives the same price on 20 repeated reads in either row order', async () => {
      const seen = new Set<number>();
      for (let i = 0; i < 20; i++) {
        designWith(i % 2 ? [productRow, variantRow] : [variantRow, productRow]);
        seen.add(await surchargeFor('var-a'));
      }
      expect([...seen]).toEqual([400]);
    });

    it('a variant row of 0 still wins over a positive product row', async () => {
      designWith([productRow, { variantId: 'var-a', surchargeAmount: 0 }]);
      expect(await surchargeFor('var-a')).toBe(0);
    });

    it('uses the product row for a variant that has no row of its own', async () => {
      designWith([otherVariantRow, productRow]);
      expect(await surchargeFor('var-a')).toBe(1000);
    });

    it('never uses another variant row when there is no product row', async () => {
      designWith([otherVariantRow]);
      expect(await surchargeFor('var-a')).toBe(0);
    });

    it('prices a product with only a product row, or only a variant row, as before', async () => {
      designWith([productRow]);
      expect(await surchargeFor('var-a')).toBe(1000);
      designWith([variantRow]);
      expect(await surchargeFor('var-a')).toBe(400);
    });
  });

  describe('buildPublicCampaignOffers', () => {
    const baseSource = {
      id: 'cp-1',
      productId: 'prod-1',
      designId: 'design-1',
      product: {
        id: 'prod-1',
        name: 'Tee',
        slug: 'tee',
        description: 'A tee',
        status: 'ACTIVE' as const,
        options: [
          {
            id: 'opt-size',
            code: 'size',
            name: 'Size',
            sortOrder: 0,
            values: [
              {
                id: 'ov-s',
                valueCode: 'S',
                displayName: 'Small',
                sortOrder: 0,
                metadata: null,
              },
              {
                id: 'ov-xl',
                valueCode: 'XL',
                displayName: 'XL',
                sortOrder: 1,
                metadata: null,
              },
            ],
          },
        ],
        variants: [
          {
            id: 'var-s',
            isAvailable: true,
            inventory: {
              trackInventory: true,
              stockOnHand: 5,
              reserved: 0,
            },
            optionValues: [
              {
                optionId: 'opt-size',
                optionValueId: 'ov-s',
                option: { id: 'opt-size', code: 'size', sortOrder: 0 },
                optionValue: {
                  id: 'ov-s',
                  valueCode: 'S',
                  displayName: 'Small',
                  sortOrder: 0,
                  upcharges: [],
                },
              },
            ],
          },
          {
            id: 'var-xl',
            isAvailable: true,
            inventory: {
              trackInventory: true,
              stockOnHand: 2,
              reserved: 0,
            },
            optionValues: [
              {
                optionId: 'opt-size',
                optionValueId: 'ov-xl',
                option: { id: 'opt-size', code: 'size', sortOrder: 0 },
                optionValue: {
                  id: 'ov-xl',
                  valueCode: 'XL',
                  displayName: 'XL',
                  sortOrder: 1,
                  upcharges: [{ amount: 500 }],
                },
              },
            ],
          },
        ],
      },
      design: {
        id: 'design-1',
        name: 'Crest',
        thumbnailUrl: 'https://cdn.example/crest.png',
        moderationStatus: 'APPROVED' as const,
      },
      prices: [{ amount: 5000, currency: 'NGN' }],
    };

    it('builds offers with base+upcharge minor amounts matching quote pre-discount', async () => {
      const offers = service.buildPublicCampaignOffers([baseSource], 'NGN');
      expect(offers).toHaveLength(1);
      expect(offers[0].baseAmountMinor).toBe(500_000);
      expect(offers[0].variants).toHaveLength(2);
      const xl = offers[0].variants.find((v) => v.id === 'var-xl')!;
      expect(xl.unitAmountMinor).toBe(550_000);
      expect(xl.available).toBe(true);
      expect(JSON.stringify(offers)).not.toMatch(
        /moderationNotes|sku|stockOnHand/i,
      );

      (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
        id: 'cp-1',
        prices: [{ amount: 5000 }],
      });
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue({
        ...mockVariant,
        id: 'var-xl',
        optionValues: [
          {
            option: { name: 'Size', code: 'size' },
            optionValue: {
              displayName: 'XL',
              valueCode: 'XL',
              upcharges: [{ amount: 500 }],
            },
          },
        ],
      });
      (prisma.discountCampaign.findMany as jest.Mock).mockResolvedValue([]);

      const quote = await service.quoteCampaign('user-1', 'camp-1', {
        shippingAddressId: 'addr-1',
        items: [
          {
            variantId: 'var-xl',
            designId: 'design-1',
            quantity: 1,
          },
        ],
      });

      const displayMajor = xl.unitAmountMinor / 100;
      expect(
        quote.items[0].unitBasePrice +
          quote.items[0].pricingBreakdown.optionValueUpcharge,
      ).toBe(displayMajor);
      expect(quote.items[0].unitFinalPrice).toBe(displayMajor);
    });

    it('excludes non-ACTIVE product, unapproved design, unpriced, and fully unavailable offers', () => {
      const inactive = {
        ...baseSource,
        id: 'cp-inactive',
        product: { ...baseSource.product, status: 'DRAFT' as const },
      };
      const unapproved = {
        ...baseSource,
        id: 'cp-unapproved',
        design: {
          id: 'design-1',
          name: 'Crest',
          thumbnailUrl: 'https://cdn.example/crest.png',
          moderationStatus: 'PENDING' as const,
        },
      };
      const unpriced = {
        ...baseSource,
        id: 'cp-unpriced',
        prices: [],
      };
      const unavailable = {
        ...baseSource,
        id: 'cp-oos',
        product: {
          ...baseSource.product,
          variants: baseSource.product.variants.map((v) => ({
            ...v,
            isAvailable: false,
          })),
        },
      };

      const offers = service.buildPublicCampaignOffers(
        [inactive, unapproved, unpriced, unavailable, baseSource],
        'NGN',
      );
      expect(offers.map((o) => o.campaignProductId)).toEqual(['cp-1']);
    });

    it('marks tracked out-of-stock variants unavailable without exposing counts', () => {
      const oos = {
        ...baseSource,
        product: {
          ...baseSource.product,
          variants: [
            {
              ...baseSource.product.variants[0],
              inventory: {
                trackInventory: true,
                stockOnHand: 1,
                reserved: 1,
              },
            },
            baseSource.product.variants[1],
          ],
        },
      };
      const offers = service.buildPublicCampaignOffers([oos], 'NGN');
      expect(offers[0].variants.find((v) => v.id === 'var-s')!.available).toBe(
        false,
      );
      expect(offers[0].variants.find((v) => v.id === 'var-xl')!.available).toBe(
        true,
      );
      expect(JSON.stringify(offers[0])).not.toMatch(/stockOnHand|reserved/);
    });

    it('buildOwnerDraftPreviewOffers allows pending designs and watermarks DRAFT', () => {
      const pending = {
        ...baseSource,
        design: {
          ...baseSource.design,
          moderationStatus: 'PENDING' as const,
        },
      };
      const offers = service.buildOwnerDraftPreviewOffers([pending], 'NGN');
      expect(offers).toHaveLength(1);
      expect(offers[0].purchasable).toBe(false);
      expect(offers[0].previewWatermark).toBe('DRAFT');
      expect(offers[0].design.moderationStatus).toBe('PENDING');
      expect(JSON.stringify(offers[0])).not.toMatch(
        /organizerCost|costBasis|moderationNotes/,
      );
    });

    it('buildOwnerDraftPreviewOffers excludes REJECTED designs', () => {
      const rejected = {
        ...baseSource,
        design: {
          ...baseSource.design,
          moderationStatus: 'REJECTED' as const,
        },
      };
      expect(service.buildOwnerDraftPreviewOffers([rejected], 'NGN')).toEqual(
        [],
      );
    });
  });

  describe('bulk tier on the product total (TTW-095)', () => {
    const tiers = [
      { minQuantity: 1, maxQuantity: 19, pricePerUnit: 5000 },
      { minQuantity: 20, maxQuantity: 49, pricePerUnit: 4500 },
      { minQuantity: 50, maxQuantity: null, pricePerUnit: 4000 },
    ];

    /** A variant of `productId` priced 5000, with the product tiers unless told otherwise. */
    function variantOf(
      id: string,
      productId: string,
      extra: {
        upcharge?: number;
        ownTiers?: typeof tiers;
        productTiers?: typeof tiers;
      } = {},
    ) {
      return {
        ...mockVariant,
        id,
        productId,
        name: id,
        sku: `SKU-${id}`,
        optionValues: [
          {
            ...mockVariant.optionValues[0],
            optionValue: {
              ...mockVariant.optionValues[0].optionValue,
              upcharges: extra.upcharge ? [{ amount: extra.upcharge }] : [],
            },
          },
        ],
        product: {
          ...mockVariant.product,
          bulkPricingTiers: extra.productTiers ?? tiers,
        },
        bulkPricing: extra.ownTiers ?? [],
      };
    }

    function useVariants(variants: ReturnType<typeof variantOf>[]) {
      (prisma.productVariant.findUnique as jest.Mock).mockImplementation(
        ({ where }: { where: { id: string } }) =>
          Promise.resolve(variants.find((v) => v.id === where.id) ?? null),
      );
      (prisma.productVariant.findMany as jest.Mock).mockImplementation(
        ({ where }: { where: { id: { in: string[] } } }) =>
          Promise.resolve(
            variants
              .filter((v) => where.id.in.includes(v.id))
              .map((v) => ({ id: v.id, productId: v.productId })),
          ),
      );
    }

    const quote = (items: { variantId: string; quantity: number }[]) =>
      service.quoteStandard('user-1', { shippingAddressId: 'addr-1', items });

    it('gives 20 S + 20 M + 20 L the 60-piece price (review row 8.5)', async () => {
      useVariants([
        variantOf('s', 'prod-1'),
        variantOf('m', 'prod-1'),
        variantOf('l', 'prod-1'),
      ]);
      const result = await quote([
        { variantId: 's', quantity: 20 },
        { variantId: 'm', quantity: 20 },
        { variantId: 'l', quantity: 20 },
      ]);
      expect(result.items.map((i) => i.unitFinalPrice)).toEqual([
        4000, 4000, 4000,
      ]);
    });

    it('keeps the size upcharge on top of the tier', async () => {
      useVariants([
        variantOf('s', 'prod-1'),
        variantOf('xl', 'prod-1', { upcharge: 300 }),
      ]);
      const result = await quote([
        { variantId: 's', quantity: 30 },
        { variantId: 'xl', quantity: 30 },
      ]);
      expect(result.items.map((i) => i.unitFinalPrice)).toEqual([4000, 4300]);
    });

    it('keeps two products separate: each reads its own total', async () => {
      useVariants([variantOf('a', 'prod-1'), variantOf('b', 'prod-2')]);
      const result = await quote([
        { variantId: 'a', quantity: 20 },
        { variantId: 'b', quantity: 10 },
      ]);
      expect(result.items.map((i) => i.unitFinalPrice)).toEqual([4500, 5000]);
    });

    it('adds up two lines of the same variant', async () => {
      useVariants([variantOf('a', 'prod-1')]);
      const result = await quote([
        { variantId: 'a', quantity: 10 },
        { variantId: 'a', quantity: 10 },
      ]);
      expect(result.items.map((i) => i.unitFinalPrice)).toEqual([4500, 4500]);
    });

    it('gives the same price whatever the order of the lines', async () => {
      useVariants([variantOf('s', 'prod-1'), variantOf('m', 'prod-1')]);
      const a = await quote([
        { variantId: 's', quantity: 5 },
        { variantId: 'm', quantity: 15 },
      ]);
      const b = await quote([
        { variantId: 'm', quantity: 15 },
        { variantId: 's', quantity: 5 },
      ]);
      expect(a.items.map((i) => i.unitFinalPrice)).toEqual([4500, 4500]);
      expect(b.items.map((i) => i.unitFinalPrice)).toEqual([4500, 4500]);
    });

    it('applies no tier below the first threshold of the total', async () => {
      useVariants([variantOf('s', 'prod-1'), variantOf('m', 'prod-1')]);
      const result = await quote([
        { variantId: 's', quantity: 9 },
        { variantId: 'm', quantity: 10 },
      ]);
      expect(result.items.map((i) => i.unitFinalPrice)).toEqual([5000, 5000]);
    });

    it("a variant's own tiers keep reading that variant's own quantity", async () => {
      useVariants([
        variantOf('s', 'prod-1', { ownTiers: tiers }),
        variantOf('m', 'prod-1'),
      ]);
      const result = await quote([
        { variantId: 's', quantity: 5 },
        { variantId: 'm', quantity: 20 },
      ]);
      // S: its own tiers, 5 pieces. M: the product tiers, 25 pieces in total.
      expect(result.items.map((i) => i.unitFinalPrice)).toEqual([5000, 4500]);
    });
  });

  describe("a variant's price difference stays on top of the tier (TTW-240)", () => {
    const tiers = [
      { minQuantity: 1, maxQuantity: 19, pricePerUnit: 5000 },
      { minQuantity: 20, maxQuantity: null, pricePerUnit: 4500 },
    ];

    function variant(opts: {
      price: number | null;
      productPrice: number | null;
      ownTiers?: typeof tiers;
      upcharge?: number;
    }) {
      return {
        ...mockVariant,
        optionValues: [
          {
            ...mockVariant.optionValues[0],
            optionValue: {
              ...mockVariant.optionValues[0].optionValue,
              upcharges: opts.upcharge ? [{ amount: opts.upcharge }] : [],
            },
          },
        ],
        prices: opts.price === null ? [] : [{ amount: opts.price }],
        product: {
          ...mockVariant.product,
          prices:
            opts.productPrice === null ? [] : [{ amount: opts.productPrice }],
          bulkPricingTiers: tiers,
        },
        bulkPricing: opts.ownTiers ?? [],
      };
    }

    async function unitPrice(v: ReturnType<typeof variant>, quantity: number) {
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue(v);
      (prisma.productVariant.findMany as jest.Mock).mockResolvedValue([
        { id: v.id, productId: v.productId },
      ]);
      const result = await service.quoteStandard('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: v.id, quantity }],
      });
      return result.items[0].unitFinalPrice;
    }

    it('keeps a dearer variant premium: 20 black T-shirts cost 4,500 + 500', async () => {
      expect(
        await unitPrice(variant({ price: 5500, productPrice: 5000 }), 20),
      ).toBe(5000);
    });

    it('keeps a negative difference too', async () => {
      expect(
        await unitPrice(variant({ price: 4800, productPrice: 5000 }), 20),
      ).toBe(4300);
    });

    it('prices a variant with its own tiers by them alone, no difference added', async () => {
      expect(
        await unitPrice(
          variant({ price: 5500, productPrice: 5000, ownTiers: tiers }),
          20,
        ),
      ).toBe(4500);
    });

    it('applies the tier as before when the product has no product price', async () => {
      expect(
        await unitPrice(variant({ price: 5500, productPrice: null }), 20),
      ).toBe(4500);
    });

    it('still adds the size upcharge on top', async () => {
      expect(
        await unitPrice(
          variant({ price: 5500, productPrice: 5000, upcharge: 300 }),
          20,
        ),
      ).toBe(5300);
    });

    it('leaves the variant price alone while the tier equals the product price', async () => {
      expect(
        await unitPrice(variant({ price: 5500, productPrice: 5000 }), 1),
      ).toBe(5500);
    });

    it('refuses a quote that would price at zero or less, with a stable code', async () => {
      await expect(
        unitPrice(variant({ price: 100, productPrice: 5000 }), 20),
      ).rejects.toMatchObject({
        response: { code: 'BULK_TIER_PRICE_NOT_POSITIVE' },
      });
    });
  });

  describe('discounts at every scope (TTW-096)', () => {
    type Row = Record<string, unknown>;
    const base = {
      type: 'PERCENTAGE',
      status: 'ACTIVE',
      code: null,
      valuePercent: null,
      valueAmount: null,
      currency: null,
      minOrderAmount: null,
      maxRedemptions: null,
      redeemedCount: 0,
      variants: [],
      products: [],
    };
    const variantPct = (pct: number, extra: Row = {}): Row => ({
      ...base,
      id: 'dv',
      scope: 'VARIANT',
      valuePercent: pct,
      variants: [{ variantId: 'var-1' }],
      ...extra,
    });
    const productPct = (pct: number, extra: Row = {}): Row => ({
      ...base,
      id: 'dp',
      scope: 'PRODUCT',
      valuePercent: pct,
      products: [{ productId: 'prod-1' }],
      ...extra,
    });
    const orderPct = (pct: number, extra: Row = {}): Row => ({
      ...base,
      id: 'do',
      scope: 'ORDER',
      valuePercent: pct,
      ...extra,
    });
    const orderFixed = (amount: number, extra: Row = {}): Row => ({
      ...base,
      id: 'do',
      scope: 'ORDER',
      type: 'FIXED',
      valueAmount: amount,
      currency: 'NGN',
      ...extra,
    });

    const quote = (quantity = 2, discountCode?: string) =>
      service.quoteStandard('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity }],
        ...(discountCode ? { discountCode } : {}),
      });
    const withDiscounts = (rows: Row[]) =>
      (prisma.discount.findMany as jest.Mock).mockResolvedValue(rows);

    it('applies a variant discount to the unit price and reports it', async () => {
      withDiscounts([variantPct(10)]);
      const result = await quote(2);
      expect(result.items[0].unitDiscountAmount).toBe(500);
      expect(result.items[0].unitFinalPrice).toBe(4500);
      expect(result.discountAmount).toBe(1000);
      expect(result.appliedDiscounts).toEqual([
        { discountId: 'dv', amountApplied: 1000 },
      ]);
      expect(result.subtotalAmount - result.discountAmount).toBe(
        result.items[0].lineTotal,
      );
    });

    it('applies a product discount and an order discount', async () => {
      withDiscounts([productPct(10)]);
      expect((await quote(1)).items[0].unitFinalPrice).toBe(4500);
      withDiscounts([orderPct(20)]);
      expect((await quote(1)).items[0].unitFinalPrice).toBe(4000);
    });

    it('cascades variant, then product, then order on the reduced price', async () => {
      withDiscounts([orderPct(10), productPct(10), variantPct(10)]);
      const result = await quote(1);
      expect(result.items[0].unitFinalPrice).toBe(3645);
      expect(result.discountAmount).toBe(1355);
      expect(result.appliedDiscounts).toEqual([
        { discountId: 'dv', amountApplied: 500 },
        { discountId: 'dp', amountApplied: 450 },
        { discountId: 'do', amountApplied: 405 },
      ]);
    });

    it('takes a FIXED amount off each unit, capped at the price left', async () => {
      withDiscounts([orderFixed(500)]);
      const result = await quote(3);
      expect(result.items[0].unitDiscountAmount).toBe(500);
      expect(result.discountAmount).toBe(1500);
      withDiscounts([orderFixed(9000)]);
      expect((await quote(1)).items[0].unitFinalPrice).toBe(0);
    });

    it('ignores a discount that is not linked to anything in the cart', async () => {
      withDiscounts([
        variantPct(10, { variants: [{ variantId: 'other' }] }),
        productPct(10, { products: [{ productId: 'other' }] }),
        orderPct(10, { variants: [{ variantId: 'var-1' }] }),
      ]);
      expect((await quote(1)).items[0].unitDiscountAmount).toBe(0);
    });

    it('skips an automatic discount below its minimum order amount', async () => {
      withDiscounts([orderPct(10, { minOrderAmount: 20000 })]);
      expect((await quote(2)).items[0].unitDiscountAmount).toBe(0);
      expect((await quote(4)).items[0].unitDiscountAmount).toBe(500);
    });

    it('checks the minimum against the subtotal before any discount', async () => {
      withDiscounts([variantPct(50), orderPct(10, { minOrderAmount: 10000 })]);
      // 2 x 5000 = 10000 before discounts: the minimum is met.
      expect((await quote(2)).appliedDiscounts).toHaveLength(2);
    });

    it('skips an automatic discount whose limit is reached', async () => {
      withDiscounts([orderPct(10, { maxRedemptions: 5, redeemedCount: 5 })]);
      expect((await quote(1)).items[0].unitDiscountAmount).toBe(0);
    });

    it('applies a coded discount only with its code, ignoring case and spaces', async () => {
      withDiscounts([orderPct(10, { code: 'SAVE10' })]);
      expect((await quote(1)).items[0].unitDiscountAmount).toBe(0);
      expect((await quote(1, '  save10 ')).items[0].unitDiscountAmount).toBe(
        500,
      );
    });

    it('refuses an unknown code, and a code that does not apply to the cart', async () => {
      withDiscounts([orderPct(10, { code: 'SAVE10' })]);
      await expect(quote(1, 'NOPE')).rejects.toMatchObject({
        response: { code: 'DISCOUNT_CODE_INVALID' },
      });
      withDiscounts([
        productPct(10, { code: 'P', products: [{ productId: 'other' }] }),
      ]);
      await expect(quote(1, 'P')).rejects.toMatchObject({
        response: { code: 'DISCOUNT_CODE_INVALID' },
      });
    });

    it('refuses a code whose minimum is not met or whose limit is reached', async () => {
      withDiscounts([orderPct(10, { code: 'BIG', minOrderAmount: 99999 })]);
      await expect(quote(1, 'BIG')).rejects.toMatchObject({
        response: { code: 'DISCOUNT_MINIMUM_NOT_MET' },
      });
      withDiscounts([
        orderPct(10, { code: 'ONCE', maxRedemptions: 1, redeemedCount: 1 }),
      ]);
      await expect(quote(1, 'ONCE')).rejects.toMatchObject({
        response: { code: 'DISCOUNT_EXHAUSTED' },
      });
    });

    it('keeps a code that applies on top of automatic discounts', async () => {
      withDiscounts([variantPct(10), orderPct(10, { code: 'SAVE10' })]);
      const result = await quote(1, 'SAVE10');
      expect(result.items[0].unitFinalPrice).toBe(4050);
    });

    it('never applies BULK discounts or other currencies', async () => {
      withDiscounts([
        orderPct(10, { type: 'BULK' }),
        orderFixed(500, { currency: 'USD' }),
      ]);
      expect((await quote(1)).items[0].unitDiscountAmount).toBe(0);
    });

    describe('campaign discounts', () => {
      const campaignDiscount = (extra: Row = {}) => ({
        discountId: 'd1',
        discount: {
          ...base,
          id: 'd1',
          scope: 'CAMPAIGN',
          valuePercent: 10,
          ...extra,
        },
      });
      const campaignQuote = (discountCode?: string) => {
        (prisma.campaignProduct.findFirst as jest.Mock).mockResolvedValue({
          id: 'cp-1',
          prices: [{ amount: 10000 }],
        });
        return service.quoteCampaign('user-1', 'camp-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
          ...(discountCode ? { discountCode } : {}),
        });
      };
      const withCampaign = (extra: Row = {}) =>
        (prisma.discountCampaign.findMany as jest.Mock).mockResolvedValue([
          campaignDiscount(extra),
        ]);

      it('reports the discount it applied', async () => {
        withCampaign();
        expect((await campaignQuote()).appliedDiscounts).toEqual([
          { discountId: 'd1', amountApplied: 1000 },
        ]);
      });

      it('checks the minimum, the limit and the code', async () => {
        withCampaign({ minOrderAmount: 50000 });
        expect((await campaignQuote()).discountAmount).toBe(0);
        withCampaign({ maxRedemptions: 1, redeemedCount: 1 });
        expect((await campaignQuote()).discountAmount).toBe(0);
        withCampaign({ code: 'FUND' });
        expect((await campaignQuote()).discountAmount).toBe(0);
        expect((await campaignQuote('fund')).discountAmount).toBe(1000);
        await expect(campaignQuote('WRONG')).rejects.toMatchObject({
          response: { code: 'DISCOUNT_CODE_INVALID' },
        });
      });
    });
  });
});
