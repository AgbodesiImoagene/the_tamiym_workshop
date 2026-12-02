import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { ShippingAdminService } from '../src/shipping/shipping-admin.service';
import { InternalZoneRateProvider } from '../src/shipping/internal-zone-rate-provider.service';
import { ShippingRateEngine } from '../src/shipping/shipping-rate-engine.service';
import {
  CurrencyCode,
  ShippingRuleMatchType,
} from '../src/generated/prisma/enums';

/**
 * TTW-303: the "Used for quotes" mark of the admin zone page must name the very
 * rate a quote charges. Real Postgres, production AppModule: the admin read and
 * the quote provider run side by side on the same rows.
 */
describe('Shipping rate "offered at checkout" mark (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let shippingAdmin: ShippingAdminService;
  let provider: InternalZoneRateProvider;
  let engine: ShippingRateEngine;
  const zoneIds: string[] = [];
  const suffix = `${Date.now()}`;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    shippingAdmin = app.get(ShippingAdminService);
    provider = app.get(InternalZoneRateProvider);
    engine = app.get(ShippingRateEngine);
  });

  afterAll(async () => {
    await prisma.shippingZone.deleteMany({ where: { id: { in: zoneIds } } });
    await closeE2eApp(app);
  });

  async function zoneWithRates(
    name: string,
    rates: Array<{
      key: string;
      serviceLevel?: string;
      priority: number;
      isActive?: boolean;
      effectiveFrom?: Date;
      effectiveTo?: Date;
      createdAt?: Date;
    }>,
  ) {
    const zone = await prisma.shippingZone.create({
      data: { name: `Mark ${name} ${suffix}`, isActive: true },
    });
    zoneIds.push(zone.id);
    const ids: Record<string, string> = {};
    for (const r of rates) {
      const created = await prisma.shippingRate.create({
        data: {
          zoneId: zone.id,
          serviceLevel: r.serviceLevel ?? 'STANDARD',
          currency: CurrencyCode.NGN,
          flatFee: 1000,
          priority: r.priority,
          isActive: r.isActive ?? true,
          effectiveFrom: r.effectiveFrom ?? null,
          effectiveTo: r.effectiveTo ?? null,
          ...(r.createdAt ? { createdAt: r.createdAt } : {}),
        },
      });
      ids[r.key] = created.id;
    }
    return { zone, ids };
  }

  const quoteRequest = (zoneId: string) => ({
    destination: {
      countryCode: 'NG',
      zoneId,
      zoneName: 'Mark',
      ruleId: 'rule',
      matchType: ShippingRuleMatchType.ADMIN1,
      matchValue: 'LA',
      matchContext: null,
      resolutionMethod: 'RULE_ADMIN1',
      confidence: 'medium' as const,
    },
    currency: 'NGN',
    vatAppliedToShipping: false,
    shipment: {
      totalQuantity: 1,
      totalWeightGrams: 100,
      packageLengthMm: null,
      packageWidthMm: null,
      packageHeightMm: null,
      lineItems: [],
    },
  });

  const quotedRateId = async (zoneId: string) => {
    const quote = await engine.quoteWithOptions(quoteRequest(zoneId));
    return quote?.selected.rateId ?? null;
  };

  const marks = async (zoneId: string) => {
    const zone = await shippingAdmin.getZone(zoneId);
    return Object.fromEntries(
      zone.rates.map((r) => [r.id, r.offeredAtCheckout]),
    );
  };

  /** What a customer would be offered: one rate id per service level (TTW-153). */
  const offeredRateIds = async (zoneId: string) => {
    const { offers } = await provider.listOffers(quoteRequest(zoneId));
    return offers.map((o) => o.rateId).sort();
  };

  it('marks the lowest-priority rate of each service level, and the customer is offered exactly those', async () => {
    const day = 86_400_000;
    const { zone, ids } = await zoneWithRates('mixed', [
      { key: 'high', priority: 20 },
      { key: 'winner', priority: 10 },
      { key: 'inactive', priority: 1, isActive: false },
      { key: 'express', priority: 1, serviceLevel: 'EXPRESS' },
      { key: 'express2', priority: 5, serviceLevel: 'EXPRESS' },
      { key: 'future', priority: 2, effectiveFrom: new Date(Date.now() + day) },
      { key: 'expired', priority: 3, effectiveTo: new Date(Date.now() - day) },
    ]);

    expect(await marks(zone.id)).toEqual({
      [ids.high]: false,
      [ids.winner]: true,
      [ids.inactive]: false,
      [ids.express]: true,
      [ids.express2]: false,
      [ids.future]: false,
      [ids.expired]: false,
    });
    expect(await offeredRateIds(zone.id)).toEqual(
      [ids.winner, ids.express].sort(),
    );
    // With no choice, the quote uses STANDARD.
    expect(await quotedRateId(zone.id)).toBe(ids.winner);
  });

  it('breaks a priority tie with the newest rate, as the quote does', async () => {
    const { zone, ids } = await zoneWithRates('tie', [
      { key: 'older', priority: 50, createdAt: new Date('2026-01-01') },
      { key: 'newer', priority: 50, createdAt: new Date('2026-06-01') },
    ]);

    const result = await marks(zone.id);
    expect(result[ids.newer]).toBe(true);
    expect(result[ids.older]).toBe(false);
    expect(await quotedRateId(zone.id)).toBe(ids.newer);
  });

  it('marks no rate when none can be quoted, and the quote finds none', async () => {
    const { zone, ids } = await zoneWithRates('none', [
      { key: 'off', priority: 10, isActive: false },
      { key: 'off2', priority: 10, serviceLevel: 'EXPRESS', isActive: false },
    ]);

    const result = await marks(zone.id);
    expect(result[ids.off]).toBe(false);
    expect(result[ids.off2]).toBe(false);
    expect(await offeredRateIds(zone.id)).toEqual([]);
    expect(await quotedRateId(zone.id)).toBeNull();
  });

  it('quotes the cheapest offer when the zone has no STANDARD rate', async () => {
    const { zone, ids } = await zoneWithRates('no-standard', [
      { key: 'express', priority: 10, serviceLevel: 'EXPRESS' },
    ]);

    expect((await marks(zone.id))[ids.express]).toBe(true);
    expect(await quotedRateId(zone.id)).toBe(ids.express);
  });

  it('puts the mark on the zone list and on the zone update too', async () => {
    const { zone, ids } = await zoneWithRates('reads', [
      { key: 'a', priority: 30 },
      { key: 'b', priority: 5 },
    ]);

    const listed = (await shippingAdmin.listZones()).find(
      (z) => z.id === zone.id,
    );
    expect(
      listed?.rates.filter((r) => r.offeredAtCheckout).map((r) => r.id),
    ).toEqual([ids.b]);

    const updated = await shippingAdmin.updateZone(zone.id, {
      name: `Mark reads renamed ${suffix}`,
    });
    expect(
      updated.rates.filter((r) => r.offeredAtCheckout).map((r) => r.id),
    ).toEqual([ids.b]);
  });

  it('marks no rate on a deactivated zone, which no quote reaches', async () => {
    const { zone, ids } = await zoneWithRates('off', [
      { key: 'a', priority: 10 },
    ]);
    await prisma.shippingZone.update({
      where: { id: zone.id },
      data: { isActive: false },
    });

    expect((await marks(zone.id))[ids.a]).toBe(false);
    const listed = (await shippingAdmin.listZones()).find(
      (z) => z.id === zone.id,
    );
    expect(listed?.rates.some((r) => r.offeredAtCheckout)).toBe(false);
  });
});
