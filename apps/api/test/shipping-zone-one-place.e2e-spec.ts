import { ConflictException, INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { ShippingAdminService } from '../src/shipping/shipping-admin.service';
import { ShippingDestinationResolver } from '../src/shipping/shipping-destination-resolver.service';
import {
  CurrencyCode,
  ShippingRateProvider,
  ShippingRuleMatchType,
} from '../src/generated/prisma/enums';
import type { CanonicalShippingAddress } from '../src/shipping/shipping.types';

const IN_ZONE = 'SHIPPING_PLACE_ALREADY_IN_ZONE';
const EXCEPTION = 'SHIPPING_EXCEPTION_NEEDS_CONFIRMATION';
const WOULD_CHANGE = 'SHIPPING_PLACES_WOULD_CHANGE_ZONE';
const NAME_TAKEN = 'SHIPPING_ZONE_NAME_TAKEN';
const ACK = { acknowledgePriceChange: true };

/**
 * TTW-242: one place, one active zone. Real Postgres through the production
 * service: sequential and concurrent duplicates, exceptions, reactivation and
 * the fixed LGA-before-state order. Each test owns its states.
 */
describe('Shipping zones: one place, one zone (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: ShippingAdminService;
  let resolver: ShippingDestinationResolver;
  const suffix = `${Date.now()}`;
  let seq = 0;
  const zoneIds: string[] = [];
  const stateCodes: string[] = [];

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    admin = app.get(ShippingAdminService);
    resolver = app.get(ShippingDestinationResolver);
  });

  afterAll(async () => {
    await prisma.shippingZone.deleteMany({ where: { id: { in: zoneIds } } });
    await prisma.geoLga.deleteMany({
      where: { stateCode: { in: stateCodes } },
    });
    await prisma.geoState.deleteMany({ where: { code: { in: stateCodes } } });
    await closeE2eApp(app);
  });

  const makeState = async (label: string) => {
    const code = `O${suffix.slice(-6)}${++seq}`;
    const name = `One ${label} ${code}`;
    await prisma.geoState.create({ data: { code, name, isActive: true } });
    stateCodes.push(code);
    return { code, name };
  };
  const makeLga = (stateCode: string, name: string) =>
    prisma.geoLga.create({ data: { stateCode, name, isActive: true } });
  const makeZone = async (label: string, withRate = true) => {
    const zone = await admin.createZone({
      name: `${label} ${suffix}-${++seq}`,
    });
    zoneIds.push(zone.id);
    if (withRate) {
      await prisma.shippingRate.create({
        data: {
          zoneId: zone.id,
          provider: ShippingRateProvider.INTERNAL,
          serviceLevel: 'STANDARD',
          currency: CurrencyCode.NGN,
          flatFee: 1000,
          priority: 100,
          isActive: true,
        },
      });
    }
    return zone;
  };
  const stateRule = (code: string, extra = {}) => ({
    countryCode: 'NG',
    matchType: ShippingRuleMatchType.ADMIN1,
    matchValue: code,
    ...extra,
  });
  const lgaRule = (stateCode: string, lgaId: string, extra = {}) => ({
    countryCode: 'NG',
    matchType: ShippingRuleMatchType.ADMIN2,
    matchValue: lgaId,
    matchContext: stateCode,
    ...extra,
  });
  const addressIn = (
    state: { code: string; name: string },
    lga?: { id: string; name: string },
  ): CanonicalShippingAddress => ({
    id: 'one-place',
    addressLine1: '1 Street',
    addressLine2: null,
    city: 'Some City',
    state: state.name,
    postalCode: null,
    country: 'Nigeria',
    countryCode: 'NG',
    locality: null,
    dependentLocality: null,
    administrativeAreaLevel1: state.name,
    administrativeAreaLevel2: lga?.name ?? null,
    stateCode: state.code,
    lgaId: lga?.id ?? null,
  });
  const zoneOf = async (a: CanonicalShippingAddress) =>
    (await resolver.resolveAddress(a))?.zoneId ?? null;

  /** The 409 body of a refused call, or null when it went through. */
  const refusal = async (promise: Promise<unknown>) => {
    try {
      await promise;
      return null;
    } catch (error) {
      if (error instanceof ConflictException) {
        return error.getResponse() as Record<string, any>;
      }
      throw error;
    }
  };

  describe('the same place in two active zones', () => {
    it('refuses a second zone for a state, through the rule route, and names the zone', async () => {
      const state = await makeState('a');
      const a = await makeZone('A');
      const b = await makeZone('B');
      await admin.createRule(a.id, stateRule(state.code));
      const body = await refusal(admin.createRule(b.id, stateRule(state.code)));
      expect(body?.code).toBe(IN_ZONE);
      expect(JSON.stringify(body)).toContain(a.name);
      expect(
        await prisma.shippingZoneRule.count({ where: { zoneId: b.id } }),
      ).toBe(0);
    });

    it('refuses a second zone for a state, through the areas route', async () => {
      const state = await makeState('b');
      const a = await makeZone('A');
      const b = await makeZone('B');
      await admin.createArea(a.id, { stateCode: state.code });
      const body = await refusal(
        admin.createArea(b.id, { stateCode: state.code }),
      );
      expect(body?.code).toBe(IN_ZONE);
      expect(
        await prisma.shippingZoneArea.count({ where: { zoneId: b.id } }),
      ).toBe(0);
    });

    it('refuses a second zone for an LGA', async () => {
      const state = await makeState('c');
      const lga = await makeLga(state.code, 'Ikeja');
      const a = await makeZone('A');
      const b = await makeZone('B');
      await admin.createRule(a.id, lgaRule(state.code, lga.id));
      const body = await refusal(
        admin.createRule(b.id, lgaRule(state.code, lga.id), ACK),
      );
      expect(body?.code).toBe(IN_ZONE);
    });

    it('lets exactly one of two concurrent creations through', async () => {
      const state = await makeState('d');
      const a = await makeZone('A');
      const b = await makeZone('B');
      const results = await Promise.allSettled([
        admin.createArea(a.id, { stateCode: state.code }),
        admin.createRule(b.id, stateRule(state.code)),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const loser = results.find(
        (r) => r.status === 'rejected',
      ) as PromiseRejectedResult;
      expect(loser.reason).toBeInstanceOf(ConflictException);
      expect(
        await prisma.shippingZoneRule.count({
          where: { matchValue: state.code, isActive: true },
        }),
      ).toBe(1);
    });

    it('lets exactly one of ten concurrent creations through', async () => {
      const state = await makeState('e');
      const zones = await Promise.all(
        Array.from({ length: 10 }, () => makeZone('C')),
      );
      const results = await Promise.allSettled(
        zones.map((z) => admin.createRule(z.id, stateRule(state.code))),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(
        await prisma.shippingZoneRule.count({
          where: { matchValue: state.code },
        }),
      ).toBe(1);
    });

    it('does not count a rule of an inactive zone or an inactive rule', async () => {
      const state = await makeState('f');
      const off = await makeZone('Off');
      await admin.updateZone(off.id, { isActive: false });
      await admin.createRule(off.id, stateRule(state.code));
      const second = await makeZone('Second');
      await admin.createRule(
        second.id,
        stateRule(state.code, { isActive: false }),
      );
      const third = await makeZone('Third');
      await expect(
        admin.createRule(third.id, stateRule(state.code)),
      ).resolves.toBeDefined();
    });

    it('refuses to move a rule onto a place another active zone holds', async () => {
      const s1 = await makeState('g1');
      const s2 = await makeState('g2');
      const a = await makeZone('A');
      const b = await makeZone('B');
      await admin.createRule(a.id, stateRule(s1.code));
      const mine = await admin.createRule(b.id, stateRule(s2.code));
      const body = await refusal(
        admin.updateRule(
          mine.id,
          { matchValue: s1.code },
          { acknowledgeCoverageLoss: true },
        ),
      );
      expect(body?.code).toBe(IN_ZONE);
    });

    it('refuses to switch on a rule whose place another active zone now holds', async () => {
      const state = await makeState('h');
      const a = await makeZone('A');
      const b = await makeZone('B');
      const off = await admin.createRule(
        a.id,
        stateRule(state.code, { isActive: false }),
      );
      await admin.createRule(b.id, stateRule(state.code));
      const body = await refusal(admin.updateRule(off.id, { isActive: true }));
      expect(body?.code).toBe(IN_ZONE);
    });
  });

  describe('zones that go away or come back', () => {
    it('frees the places of a deactivated zone and of a deleted zone', async () => {
      const state = await makeState('i');
      const a = await makeZone('A');
      await admin.createArea(a.id, { stateCode: state.code });
      await admin.updateZone(
        a.id,
        { isActive: false },
        { acknowledgeCoverageLoss: true },
      );
      const b = await makeZone('B');
      await admin.createArea(b.id, { stateCode: state.code });
      await admin.deleteZone(b.id, { acknowledgeCoverageLoss: true });
      const c = await makeZone('C');
      await expect(
        admin.createArea(c.id, { stateCode: state.code }),
      ).resolves.toBeDefined();
    });

    it('refuses to reactivate a zone whose place was taken, naming the zone that holds it', async () => {
      const state = await makeState('j');
      const old = await makeZone('Old');
      await admin.createArea(old.id, { stateCode: state.code });
      await admin.updateZone(
        old.id,
        { isActive: false },
        { acknowledgeCoverageLoss: true },
      );
      const fresh = await makeZone('Fresh');
      await admin.createArea(fresh.id, { stateCode: state.code });
      const body = await refusal(admin.updateZone(old.id, { isActive: true }));
      expect(body?.code).toBe(IN_ZONE);
      expect(JSON.stringify(body)).toContain(fresh.name);
      const stored = await prisma.shippingZone.findUniqueOrThrow({
        where: { id: old.id },
      });
      expect(stored.isActive).toBe(false);
      expect(await zoneOf(addressIn(state))).toBe(fresh.id);
    });

    it('reactivates a zone whose places are still free', async () => {
      const state = await makeState('k');
      const a = await makeZone('A');
      await admin.createArea(a.id, { stateCode: state.code });
      await admin.updateZone(
        a.id,
        { isActive: false },
        { acknowledgeCoverageLoss: true },
      );
      await admin.updateZone(a.id, { isActive: true });
      expect(await zoneOf(addressIn(state))).toBe(a.id);
      const b = await makeZone('B');
      const body = await refusal(
        admin.createArea(b.id, { stateCode: state.code }),
      );
      expect(body?.code).toBe(IN_ZONE);
    });

    it('lists the LGAs that change zone when their zone is deactivated, deleted or loses the rule, and does nothing without confirmation', async () => {
      const state = await makeState('l');
      const lga = await makeLga(state.code, 'Epe');
      const stateZone = await makeZone('State zone');
      const lgaZone = await makeZone('Island zone');
      await admin.createRule(stateZone.id, stateRule(state.code));
      const exceptionRule = await admin.createRule(
        lgaZone.id,
        lgaRule(state.code, lga.id),
        ACK,
      );
      for (const attempt of [
        () =>
          admin.updateZone(
            lgaZone.id,
            { isActive: false },
            { acknowledgeCoverageLoss: true },
          ),
        () => admin.deleteZone(lgaZone.id, { acknowledgeCoverageLoss: true }),
        () =>
          admin.deleteRule(exceptionRule.id, { acknowledgeCoverageLoss: true }),
      ]) {
        const body = await refusal(attempt());
        expect(body?.code).toBe(WOULD_CHANGE);
        expect(body?.changes).toEqual([
          expect.objectContaining({
            lgaName: 'Epe',
            fromZoneName: lgaZone.name,
            toZoneName: stateZone.name,
          }),
        ]);
      }
      expect(await zoneOf(addressIn(state, lga))).toBe(lgaZone.id);
      await admin.updateZone(
        lgaZone.id,
        { isActive: false },
        { acknowledgeCoverageLoss: true, acknowledgePriceChange: true },
      );
      expect(await zoneOf(addressIn(state, lga))).toBe(stateZone.id);
    });

    it('refuses to reactivate an exception zone without a confirmation', async () => {
      const state = await makeState('m');
      const lga = await makeLga(state.code, 'Badagry');
      const stateZone = await makeZone('State zone');
      const lgaZone = await makeZone('Exception zone');
      await admin.createRule(stateZone.id, stateRule(state.code));
      await admin.createRule(lgaZone.id, lgaRule(state.code, lga.id), ACK);
      await admin.updateZone(
        lgaZone.id,
        { isActive: false },
        { acknowledgeCoverageLoss: true, acknowledgePriceChange: true },
      );
      expect(
        (await refusal(admin.updateZone(lgaZone.id, { isActive: true })))?.code,
      ).toBe(EXCEPTION);
      await expect(
        admin.updateZone(lgaZone.id, { isActive: true }, ACK),
      ).resolves.toBeDefined();
    });
  });

  describe('an LGA exception', () => {
    it('needs a confirmation, through the rule route and the areas route', async () => {
      const state = await makeState('n');
      const lga = await makeLga(state.code, 'Ikorodu');
      const lga2 = await makeLga(state.code, 'Surulere');
      const stateZone = await makeZone('State zone');
      const lgaZone = await makeZone('LGA zone');
      await admin.createRule(stateZone.id, stateRule(state.code));
      const viaRule = await refusal(
        admin.createRule(lgaZone.id, lgaRule(state.code, lga.id)),
      );
      expect(viaRule?.code).toBe(EXCEPTION);
      expect(viaRule?.exceptions).toEqual([
        expect.objectContaining({
          lgaName: 'Ikorodu',
          stateZoneName: stateZone.name,
          lgaZoneName: lgaZone.name,
        }),
      ]);
      const viaArea = await refusal(
        admin.createArea(lgaZone.id, { stateCode: state.code, lgaId: lga2.id }),
      );
      expect(viaArea?.code).toBe(EXCEPTION);
      expect(
        await prisma.shippingZoneRule.count({ where: { zoneId: lgaZone.id } }),
      ).toBe(0);
      expect(
        await prisma.shippingZoneArea.count({ where: { zoneId: lgaZone.id } }),
      ).toBe(0);
    });

    it('wins over its state with the confirmation, through either route, without any priority', async () => {
      const state = await makeState('o');
      const lga = await makeLga(state.code, 'Mushin');
      const lga2 = await makeLga(state.code, 'Oshodi');
      const stateZone = await makeZone('State zone');
      const lgaZone = await makeZone('LGA zone');
      await admin.createRule(stateZone.id, stateRule(state.code));
      await admin.createRule(lgaZone.id, lgaRule(state.code, lga.id), ACK);
      await admin.createArea(
        lgaZone.id,
        { stateCode: state.code, lgaId: lga2.id },
        ACK,
      );
      expect(await zoneOf(addressIn(state, lga))).toBe(lgaZone.id);
      expect(await zoneOf(addressIn(state, lga2))).toBe(lgaZone.id);
      expect(await zoneOf(addressIn(state))).toBe(stateZone.id);
    });

    it('needs no confirmation inside the zone that holds the state', async () => {
      const state = await makeState('p');
      const lga = await makeLga(state.code, 'Yaba');
      const zone = await makeZone('Same zone');
      await admin.createRule(zone.id, stateRule(state.code));
      await expect(
        admin.createRule(zone.id, lgaRule(state.code, lga.id)),
      ).resolves.toBeDefined();
    });

    it('needs a confirmation too when a state is added to a zone while its LGAs are in other zones', async () => {
      const state = await makeState('q');
      const lga = await makeLga(state.code, 'Apapa');
      const lgaZone = await makeZone('LGA first');
      const stateZone = await makeZone('State later');
      await admin.createRule(lgaZone.id, lgaRule(state.code, lga.id));
      const body = await refusal(
        admin.createRule(stateZone.id, stateRule(state.code)),
      );
      expect(body?.code).toBe(EXCEPTION);
      expect(body?.exceptions).toEqual([
        expect.objectContaining({ lgaName: 'Apapa' }),
      ]);
      await expect(
        admin.createRule(stateZone.id, stateRule(state.code), ACK),
      ).resolves.toBeDefined();
    });

    it('is not touched by the priority a client still sends', async () => {
      const state = await makeState('r');
      const lga = await makeLga(state.code, 'Agege');
      const stateZone = await makeZone('State zone');
      const lgaZone = await makeZone('LGA zone');
      await admin.createRule(stateZone.id, {
        ...stateRule(state.code),
        priority: 0,
      } as never);
      await admin.createRule(
        lgaZone.id,
        { ...lgaRule(state.code, lga.id), priority: 999 } as never,
        ACK,
      );
      expect(await zoneOf(addressIn(state, lga))).toBe(lgaZone.id);
    });
  });

  describe('legacy areas and zones without a rate', () => {
    it('removes the area with its rule, and the rule with its area, so no hidden path stays', async () => {
      const state = await makeState('s');
      const zone = await makeZone('A');
      const area = await admin.createArea(zone.id, { stateCode: state.code });
      const rule = await prisma.shippingZoneRule.findFirstOrThrow({
        where: { zoneId: zone.id },
      });
      await admin.deleteRule(rule.id, { acknowledgeCoverageLoss: true });
      expect(
        await prisma.shippingZoneArea.findUnique({ where: { id: area.id } }),
      ).toBeNull();
      expect(await zoneOf(addressIn(state))).toBeNull();
    });

    it('does not resolve through an area that has no rule', async () => {
      const state = await makeState('t');
      const zone = await makeZone('A');
      await prisma.shippingZoneArea.create({
        data: { zoneId: zone.id, stateCode: state.code },
      });
      expect(await zoneOf(addressIn(state))).toBeNull();
    });

    it('ignores a zone with no active rate: its LGA falls back to the state zone that can quote', async () => {
      const state = await makeState('u');
      const lga = await makeLga(state.code, 'Kosofe');
      const stateZone = await makeZone('State zone');
      const noRate = await makeZone('No rate', false);
      await admin.createRule(stateZone.id, stateRule(state.code));
      await admin.createRule(noRate.id, lgaRule(state.code, lga.id), ACK);
      expect(await zoneOf(addressIn(state, lga))).toBe(stateZone.id);
    });
  });

  describe('review fixes', () => {
    it('warns that the rest of a state loses delivery when its zone goes, although an LGA exception still delivers', async () => {
      const state = await makeState('w');
      const lga = await makeLga(state.code, 'Ojo');
      const stateZone = await makeZone('State zone');
      const lgaZone = await makeZone('LGA zone');
      await admin.createRule(stateZone.id, stateRule(state.code));
      await admin.createRule(lgaZone.id, lgaRule(state.code, lga.id), ACK);
      const body = await refusal(admin.deleteZone(stateZone.id));
      expect(body?.code).toBe('SHIPPING_COVERAGE_WOULD_BE_LOST');
      expect(body?.uncoveredStates).toEqual([
        expect.objectContaining({ code: state.code }),
      ]);
      await expect(
        admin.deleteZone(stateZone.id, { acknowledgeCoverageLoss: true }),
      ).resolves.toBeUndefined();
    });

    it('ignores a zone whose only rate is outside its dates, as the coverage guard does', async () => {
      const state = await makeState('x');
      const lga = await makeLga(state.code, 'Eti-Osa');
      const stateZone = await makeZone('State zone');
      const lgaZone = await makeZone('Expired zone', false);
      await prisma.shippingRate.create({
        data: {
          zoneId: lgaZone.id,
          provider: ShippingRateProvider.INTERNAL,
          serviceLevel: 'STANDARD',
          currency: CurrencyCode.NGN,
          effectiveTo: new Date(Date.now() - 86_400_000),
          flatFee: 10,
          priority: 100,
          isActive: true,
        },
      });
      await admin.createRule(stateZone.id, stateRule(state.code));
      await admin.createRule(lgaZone.id, lgaRule(state.code, lga.id), ACK);
      expect(await zoneOf(addressIn(state, lga))).toBe(stateZone.id);
    });

    it('does not blame another zone when an inactive duplicate rule is refused', async () => {
      const state = await makeState('y');
      const lga = await makeLga(state.code, 'Amuwo');
      const zone = await makeZone('A');
      await admin.createRule(
        zone.id,
        lgaRule(state.code, lga.id, { isActive: false }),
      );
      const error = await admin
        .createRule(zone.id, lgaRule(state.code, lga.id, { isActive: false }))
        .then(
          () => null,
          (e: unknown) => e,
        );
      expect(error).not.toBeNull();
      expect(error).not.toBeInstanceOf(ConflictException);
    });
  });

  describe('zone names', () => {
    it('refuses a second zone with the same name, whatever the case and the spaces', async () => {
      const name = `Unique name ${suffix}`;
      const first = await admin.createZone({ name });
      zoneIds.push(first.id);
      for (const other of [
        name,
        name.toUpperCase(),
        `  ${name.toLowerCase()} `,
      ]) {
        expect((await refusal(admin.createZone({ name: other })))?.code).toBe(
          NAME_TAKEN,
        );
      }
    });

    it('refuses to rename a zone to a name in use, and lets it keep its own name', async () => {
      const a = await makeZone('Rename A');
      const b = await makeZone('Rename B');
      expect(
        (await refusal(admin.updateZone(b.id, { name: a.name.toUpperCase() })))
          ?.code,
      ).toBe(NAME_TAKEN);
      await expect(
        admin.updateZone(a.id, { name: a.name.toUpperCase() }),
      ).resolves.toBeDefined();
    });

    it('lets exactly one of two concurrent creations of a name through', async () => {
      const name = `Race name ${suffix}`;
      const results = await Promise.allSettled([
        admin.createZone({ name }),
        admin.createZone({ name: name.toUpperCase() }),
      ]);
      for (const r of results)
        if (r.status === 'fulfilled') zoneIds.push(r.value.id);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    });
  });

  describe('city and postal rules', () => {
    it('require a state', async () => {
      const zone = await makeZone('A');
      for (const matchType of [
        ShippingRuleMatchType.CITY,
        ShippingRuleMatchType.POSTAL_CODE,
        ShippingRuleMatchType.POSTAL_PREFIX,
      ]) {
        await expect(
          admin.createRule(zone.id, {
            countryCode: 'NG',
            matchType,
            matchValue: '100001',
          }),
        ).rejects.toThrow(/state/i);
      }
    });

    it('cannot be in two active zones, and the same city of two states is allowed', async () => {
      const s1 = await makeState('v1');
      const s2 = await makeState('v2');
      const a = await makeZone('A');
      const b = await makeZone('B');
      const city = (code: string, value = 'Springfield') => ({
        countryCode: 'NG',
        matchType: ShippingRuleMatchType.CITY,
        matchValue: value,
        matchContext: code,
      });
      await admin.createRule(a.id, city(s1.code));
      expect(
        (await refusal(admin.createRule(b.id, city(s1.code, ' springfield '))))
          ?.code,
      ).toBe(IN_ZONE);
      await expect(
        admin.createRule(b.id, city(s2.code)),
      ).resolves.toBeDefined();
    });
  });
});
