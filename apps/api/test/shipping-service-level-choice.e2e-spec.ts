import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { OrdersService } from '../src/orders/orders.service';
import { PricingService } from '../src/pricing/pricing.service';
import { ShippingAdminService } from '../src/shipping/shipping-admin.service';
import {
  CurrencyCode,
  ProductStatus,
  ShippingRuleMatchType,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-153: the customer chooses a service level. Runs the production AppModule
 * against real Postgres: the options of a quote, the price charged and frozen
 * for the chosen level, a level that is switched off, and the idempotency of
 * the order (a key replays only the same choice, and two simultaneous requests
 * with the same key make one order).
 */
describe('Customer chooses a delivery option (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let orders: OrdersService;
  let pricing: PricingService;
  let shippingAdmin: ShippingAdminService;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    orders = app.get(OrdersService);
    pricing = app.get(PricingService);
    shippingAdmin = app.get(ShippingAdminService);
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  async function seedShopper(suffix: string, weightGrams: number | null) {
    const customer = await prisma.user.create({
      data: {
        email: `svl-cust-${suffix}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        firstName: 'Svl',
        lastName: 'Cust',
      },
    });
    const category = await prisma.category.create({
      data: { name: `Svl Cat ${suffix}`, slug: `svl-cat-${suffix}` },
    });
    const product = await prisma.product.create({
      data: {
        name: `Svl Product ${suffix}`,
        slug: `svl-product-${suffix}`,
        status: ProductStatus.ACTIVE,
        categoryId: category.id,
        weightGrams,
        prices: { create: { currency: CurrencyCode.NGN, amount: 5000 } },
      },
    });
    const variant = await prisma.productVariant.create({
      data: {
        productId: product.id,
        name: 'Default',
        sku: `SKU-SVL-${suffix}`,
      },
    });
    await prisma.inventoryItem.create({
      data: {
        variantId: variant.id,
        stockOnHand: 200,
        reserved: 0,
        trackInventory: true,
        lowStockThreshold: 0,
      },
    });
    const city = `Svl City ${suffix}`;
    const zone = await prisma.shippingZone.create({
      data: { name: `Svl Zone ${suffix}`, isActive: true },
    });
    await prisma.shippingZoneRule.create({
      data: {
        zoneId: zone.id,
        countryCode: 'NG',
        matchType: ShippingRuleMatchType.CITY,
        matchValue: city,
        priority: 100,
        isActive: true,
      },
    });
    const address = await prisma.address.create({
      data: {
        userId: customer.id,
        addressLine1: '1 Service Level Street',
        city,
        state: `State ${city}`,
        stateCode: null,
        countryCode: 'NG',
        country: 'Nigeria',
      },
    });
    return { customer, variant, zone, address };
  }

  type Shopper = Awaited<ReturnType<typeof seedShopper>>;

  const request = (s: Shopper, serviceLevel?: string, quantity = 1) => ({
    shippingAddressId: s.address.id,
    items: [{ variantId: s.variant.id, quantity }],
    ...(serviceLevel ? { serviceLevel } : {}),
  });

  /** A shopper whose zone offers STANDARD 1500 and EXPRESS 4000. */
  async function shopperWithTwoLevels(name: string) {
    const shopper = await seedShopper(`${name}-${Date.now()}`, 500);
    const standard = await shippingAdmin.createRate(shopper.zone.id, {
      flatFee: 1500,
      minDeliveryDays: 3,
      maxDeliveryDays: 5,
    });
    const express = await shippingAdmin.createRate(shopper.zone.id, {
      serviceLevel: 'express',
      flatFee: 4000,
      minDeliveryDays: 1,
      maxDeliveryDays: 2,
    });
    return { shopper, standard, express };
  }

  it('saves a service level in capitals and lists one option per level on the quote', async () => {
    const { shopper, express } = await shopperWithTwoLevels('opts');
    expect(express.serviceLevel).toBe('EXPRESS');

    const quote = await pricing.quoteStandard(
      shopper.customer.id,
      request(shopper),
    );

    expect(quote.shippingFee).toBe(1500);
    expect(quote.shippingOptions).toEqual([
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

  it('charges the chosen level on the quote, and the total follows', async () => {
    const { shopper } = await shopperWithTwoLevels('total');
    const standard = await pricing.quoteStandard(
      shopper.customer.id,
      request(shopper),
    );
    const express = await pricing.quoteStandard(
      shopper.customer.id,
      request(shopper, 'EXPRESS'),
    );

    expect(express.shippingFee).toBe(4000);
    expect(express.shippingBreakdown).toMatchObject({
      serviceLevel: 'EXPRESS',
    });
    expect(express.totalAmount).toBeGreaterThan(standard.totalAmount);
    expect(express.shippingOptions.filter((o) => o.isSelected)).toHaveLength(1);
  });

  it('creates the order at the chosen level price and freezes it', async () => {
    const { shopper, express } = await shopperWithTwoLevels('freeze');

    const created = await orders.create(
      shopper.customer.id,
      request(shopper, 'EXPRESS'),
    );

    expect(Number(created.shippingFee)).toBe(4000);
    expect(created.shippingBreakdown).toMatchObject({
      serviceLevel: 'EXPRESS',
      appliedFee: 4000,
      rateId: express.id,
    });

    await shippingAdmin.updateRate(express.id, { flatFee: 9999 });
    const frozen = await prisma.order.findUniqueOrThrow({
      where: { id: created.id },
    });
    expect(Number(frozen.shippingFee)).toBe(4000);
  });

  it('keeps STANDARD for an order that chooses nothing', async () => {
    const { shopper } = await shopperWithTwoLevels('default');
    const created = await orders.create(shopper.customer.id, request(shopper));
    expect(Number(created.shippingFee)).toBe(1500);
    expect(created.shippingBreakdown).toMatchObject({
      serviceLevel: 'STANDARD',
    });
  });

  it('applies the brackets of the chosen level', async () => {
    const shopper = await seedShopper(`brk-lvl-${Date.now()}`, 500);
    await shippingAdmin.createRate(shopper.zone.id, { flatFee: 1500 });
    await shippingAdmin.createRate(shopper.zone.id, {
      serviceLevel: 'EXPRESS',
      flatFee: 4000,
      bracketBasis: 'QUANTITY',
      brackets: [{ minValue: 3, fee: 3000 }],
    });

    expect(
      (
        await pricing.quoteStandard(
          shopper.customer.id,
          request(shopper, 'EXPRESS', 1),
        )
      ).shippingFee,
    ).toBe(4000);
    expect(
      (
        await pricing.quoteStandard(
          shopper.customer.id,
          request(shopper, 'EXPRESS', 3),
        )
      ).shippingFee,
    ).toBe(3000);
  });

  it('refuses a level an admin switched off, writes no order, and stops offering it', async () => {
    const { shopper, express } = await shopperWithTwoLevels('off');
    await shippingAdmin.updateRate(express.id, { isActive: false });

    const error: unknown = await orders
      .create(shopper.customer.id, request(shopper, 'EXPRESS'))
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    expect(
      (error as { getResponse?: () => unknown }).getResponse?.(),
    ).toMatchObject({
      code: 'SHIPPING_SERVICE_LEVEL_NOT_OFFERED',
    });
    expect(
      await prisma.order.count({ where: { userId: shopper.customer.id } }),
    ).toBe(0);

    const quote = await pricing.quoteStandard(
      shopper.customer.id,
      request(shopper),
    );
    expect(quote.shippingOptions.map((o) => o.serviceLevel)).toEqual([
      'STANDARD',
    ]);
  });

  it('quotes the cheapest offer when the zone has no STANDARD rate', async () => {
    const shopper = await seedShopper(`nostd-${Date.now()}`, 500);
    await shippingAdmin.createRate(shopper.zone.id, {
      serviceLevel: 'EXPRESS',
      flatFee: 4000,
    });
    await shippingAdmin.createRate(shopper.zone.id, {
      serviceLevel: 'ECONOMY',
      flatFee: 900,
    });

    const quote = await pricing.quoteStandard(
      shopper.customer.id,
      request(shopper),
    );
    expect(quote.shippingBreakdown).toMatchObject({ serviceLevel: 'ECONOMY' });
    expect(quote.shippingFee).toBe(900);
  });

  it('offers, and orders with, rates saved before names were written in capitals', async () => {
    const shopper = await seedShopper(`legacy-${Date.now()}`, 500);
    // Written straight in the table, as an older admin screen saved them.
    await prisma.shippingRate.createMany({
      data: [
        { zoneId: shopper.zone.id, serviceLevel: 'Standard', flatFee: 1500 },
        { zoneId: shopper.zone.id, serviceLevel: 'express', flatFee: 4000 },
      ],
    });

    const quote = await pricing.quoteStandard(
      shopper.customer.id,
      request(shopper),
    );
    expect(quote.shippingOptions.map((o) => [o.serviceLevel, o.fee])).toEqual([
      ['STANDARD', 1500],
      ['EXPRESS', 4000],
    ]);

    const created = await orders.create(
      shopper.customer.id,
      request(shopper, 'EXPRESS'),
    );
    expect(Number(created.shippingFee)).toBe(4000);
    expect(created.shippingBreakdown).toMatchObject({
      serviceLevel: 'EXPRESS',
    });
  });

  describe('idempotency', () => {
    it('replays the same order for the same key and the same level', async () => {
      const { shopper } = await shopperWithTwoLevels('replay');
      const key = `svl-key-${Date.now()}`;
      const first = await orders.create(shopper.customer.id, {
        ...request(shopper, 'EXPRESS'),
        idempotencyKey: key,
      });
      const second = await orders.create(shopper.customer.id, {
        ...request(shopper, 'EXPRESS'),
        idempotencyKey: key,
      });
      expect(second.id).toBe(first.id);
    });

    it('refuses the same key with another level, and keeps the first order', async () => {
      const { shopper } = await shopperWithTwoLevels('mismatch');
      const key = `svl-key-${Date.now()}`;
      const first = await orders.create(shopper.customer.id, {
        ...request(shopper, 'EXPRESS'),
        idempotencyKey: key,
      });

      const error: unknown = await orders
        .create(shopper.customer.id, {
          ...request(shopper),
          idempotencyKey: key,
        })
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      expect(
        (error as { getResponse?: () => unknown }).getResponse?.(),
      ).toMatchObject({
        code: 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH',
      });
      expect(
        await prisma.order.count({ where: { userId: shopper.customer.id } }),
      ).toBe(1);
      expect(
        Number(
          (await prisma.order.findUniqueOrThrow({ where: { id: first.id } }))
            .shippingFee,
        ),
      ).toBe(4000);
    });

    it('makes one order when two requests with the same key and level arrive together', async () => {
      const { shopper } = await shopperWithTwoLevels('race');
      const key = `svl-key-${Date.now()}`;
      const send = () =>
        orders.create(shopper.customer.id, {
          ...request(shopper, 'EXPRESS'),
          idempotencyKey: key,
        });

      const results = await Promise.all([send(), send(), send()]);

      expect(new Set(results.map((r) => r.id)).size).toBe(1);
      expect(
        await prisma.order.count({ where: { userId: shopper.customer.id } }),
      ).toBe(1);
      expect(results.every((r) => Number(r.shippingFee) === 4000)).toBe(true);
    });
  });
});
