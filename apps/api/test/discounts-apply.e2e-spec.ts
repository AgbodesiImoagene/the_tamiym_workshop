import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { PricingService } from '../src/pricing/pricing.service';
import { OrdersService } from '../src/orders/orders.service';
import {
  CurrencyCode,
  ProductStatus,
  ShippingRateProvider,
  ShippingRuleMatchType,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import { ensureLga } from './utils/geo-fixtures';

/**
 * TTW-038: quotes and order creation run the real Prisma query shape against
 * Postgres. Mocked unit tests cannot catch an invalid `select`/`include` pair.
 * Tax settings are pinned (VAT 0, inclusive) because `seed:e2e` writes 7.5%
 * into the same database; the previous row is restored afterwards.
 */
describe('Discounts applied at checkout (e2e, TTW-096)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let pricing: PricingService;
  let orders: OrdersService;
  let previousTaxSettings: Awaited<ReturnType<typeof readTaxSettings>>;

  const PINNED_TAX_SETTINGS = {
    vatRate: 0,
    pricesIncludeVat: true,
    vatAppliesToShipping: true,
    currency: CurrencyCode.NGN,
  };

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    pricing = app.get(PricingService);
    orders = app.get(OrdersService);
    previousTaxSettings = await readTaxSettings();
    await prisma.siteSettings.upsert({
      where: { id: 'default' },
      update: PINNED_TAX_SETTINGS,
      create: { id: 'default', ...PINNED_TAX_SETTINGS },
    });
  });

  afterAll(async () => {
    if (previousTaxSettings) {
      await prisma.siteSettings.update({
        where: { id: 'default' },
        data: previousTaxSettings,
      });
    }
    await closeE2eApp(app);
  });

  function readTaxSettings() {
    return prisma.siteSettings.findUnique({
      where: { id: 'default' },
      select: {
        vatRate: true,
        pricesIncludeVat: true,
        vatAppliesToShipping: true,
        currency: true,
      },
    });
  }

  async function seedPurchasableVariant(suffix: string, stockOnHand = 10) {
    const passwordHash = await bcrypt.hash('TestPassword1!', 10);
    const customer = await prisma.user.create({
      data: {
        email: `quote-cust-${suffix}@example.com`,
        passwordHash,
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        firstName: 'Quote',
        lastName: 'Cust',
      },
    });
    const category = await prisma.category.create({
      data: { name: `Quote Cat ${suffix}`, slug: `quote-cat-${suffix}` },
    });
    const product = await prisma.product.create({
      data: {
        name: `Quote Product ${suffix}`,
        slug: `quote-product-${suffix}`,
        status: ProductStatus.ACTIVE,
        categoryId: category.id,
        prices: { create: { currency: CurrencyCode.NGN, amount: 5000 } },
      },
    });
    const variant = await prisma.productVariant.create({
      data: {
        productId: product.id,
        name: 'Default',
        sku: `SKU-QUOTE-${suffix}`,
      },
    });
    await prisma.inventoryItem.create({
      data: {
        variantId: variant.id,
        stockOnHand,
        reserved: 0,
        trackInventory: true,
        lowStockThreshold: 0,
      },
    });

    await prisma.geoState.upsert({
      where: { code: 'LA' },
      update: { isActive: true },
      create: { code: 'LA', name: 'Lagos', isActive: true },
    });
    const zone = await prisma.shippingZone.create({
      data: { name: `Quote Lagos ${suffix}`, isActive: true },
    });
    await prisma.shippingZoneRule.create({
      data: {
        zoneId: zone.id,
        countryCode: 'NG',
        matchType: ShippingRuleMatchType.ADMIN1,
        matchValue: 'LA',
        priority: 100,
        isActive: true,
      },
    });
    await prisma.shippingRate.create({
      data: {
        zoneId: zone.id,
        provider: ShippingRateProvider.INTERNAL,
        serviceLevel: 'STANDARD',
        currency: CurrencyCode.NGN,
        flatFee: 2000,
        priority: 100,
        isActive: true,
        minDeliveryDays: 2,
        maxDeliveryDays: 4,
      },
    });
    const address = await prisma.address.create({
      data: {
        userId: customer.id,
        addressLine1: '1 Quote Street',
        city: 'Ikeja',
        state: 'Lagos',
        stateCode: 'LA',
        lgaId: (await ensureLga(prisma)).id,
        countryCode: 'NG',
        country: 'Nigeria',
      },
    });

    return { customer, product, variant, address };
  }

  /** A discount on one variant only, so other sessions' quotes never see it. */
  async function seedVariantDiscount(
    variantId: string,
    extra: { code: string; maxRedemptions?: number },
  ) {
    return prisma.discount.create({
      data: {
        code: extra.code,
        type: 'PERCENTAGE',
        scope: 'VARIANT',
        status: 'ACTIVE',
        valuePercent: 10,
        maxRedemptions: extra.maxRedemptions,
        variants: { create: { variantId } },
      },
    });
  }

  const redeemedCount = async (id: string) =>
    (await prisma.discount.findUniqueOrThrow({ where: { id } })).redeemedCount;

  it('applies a coded variant discount only with its code, and stores it on the order', async () => {
    const suffix = `d096-${Date.now()}`;
    const { customer, variant, address } = await seedPurchasableVariant(suffix);
    const discount = await seedVariantDiscount(variant.id, {
      code: `CODE-${suffix}`,
    });
    const request = {
      shippingAddressId: address.id,
      items: [{ variantId: variant.id, quantity: 2 }],
    };

    const without = await pricing.quoteStandard(customer.id, request);
    expect(without.items[0].unitFinalPrice).toBe(5000);

    const withCode = await pricing.quoteStandard(customer.id, {
      ...request,
      discountCode: ` code-${suffix.toLowerCase()} `,
    });
    expect(withCode.items[0].unitFinalPrice).toBe(4500);

    const order = await orders.create(customer.id, {
      ...request,
      discountCode: `CODE-${suffix}`,
    });
    expect(Number(order.discountAmount)).toBe(1000);
    const rows = await prisma.orderDiscount.findMany({
      where: { orderId: order.id },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].discountId).toBe(discount.id);
    expect(Number(rows[0].amountApplied)).toBe(1000);
    expect(await redeemedCount(discount.id)).toBe(1);
  });

  it('lets only one of two concurrent orders take the last use', async () => {
    const suffix = `d096-race-${Date.now()}`;
    const { customer, variant, address } = await seedPurchasableVariant(suffix);
    const discount = await seedVariantDiscount(variant.id, {
      code: `RACE-${suffix}`,
      maxRedemptions: 1,
    });
    const place = () =>
      orders.create(customer.id, {
        shippingAddressId: address.id,
        items: [{ variantId: variant.id, quantity: 1 }],
        discountCode: `RACE-${suffix}`,
      });

    const results = await Promise.allSettled([place(), place()]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );
    expect(failed?.reason?.response?.code).toMatch(/DISCOUNT_EXHAUSTED/);
    expect(await redeemedCount(discount.id)).toBe(1);
    expect(
      await prisma.orderDiscount.count({
        where: { discountId: discount.id },
      }),
    ).toBe(1);
  });

  it('gives the use back once when the unpaid order is cancelled', async () => {
    const suffix = `d096-cancel-${Date.now()}`;
    const { customer, variant, address } = await seedPurchasableVariant(suffix);
    const discount = await seedVariantDiscount(variant.id, {
      code: `BACK-${suffix}`,
      maxRedemptions: 1,
    });
    const order = await orders.create(customer.id, {
      shippingAddressId: address.id,
      items: [{ variantId: variant.id, quantity: 1 }],
      discountCode: `BACK-${suffix}`,
    });
    expect(await redeemedCount(discount.id)).toBe(1);

    await orders.cancelMyOrder(customer.id, order.id);
    expect(await redeemedCount(discount.id)).toBe(0);
    const row = await prisma.orderDiscount.findFirstOrThrow({
      where: { orderId: order.id },
    });
    expect(row.releasedAt).not.toBeNull();

    // The use is free again for another order.
    await orders.create(customer.id, {
      shippingAddressId: address.id,
      items: [{ variantId: variant.id, quantity: 1 }],
      discountCode: `BACK-${suffix}`,
    });
    expect(await redeemedCount(discount.id)).toBe(1);
  });
});
