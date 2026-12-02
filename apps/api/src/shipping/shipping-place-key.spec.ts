import { ShippingRuleMatchType } from '../generated/prisma/enums';
import {
  compareRuleSpecificity,
  placeKeyOf,
  zoneNameKey,
} from './shipping-place-key';

const rule = (
  matchType: ShippingRuleMatchType,
  matchValue: string,
  matchContext: string | null = null,
  countryCode = 'NG',
) => ({ countryCode, matchType, matchValue, matchContext });

/** TTW-242: one key per place, so the database can refuse a second active zone. */
describe('placeKeyOf', () => {
  it('gives a state and an LGA of the same state different keys', () => {
    expect(placeKeyOf(rule(ShippingRuleMatchType.ADMIN1, 'LA'))).not.toBe(
      placeKeyOf(rule(ShippingRuleMatchType.ADMIN2, 'lga-1', 'LA')),
    );
  });

  it('gives the same key to the same place written differently', () => {
    expect(placeKeyOf(rule(ShippingRuleMatchType.ADMIN1, ' la '))).toBe(
      placeKeyOf(rule(ShippingRuleMatchType.ADMIN1, 'LA')),
    );
    expect(
      placeKeyOf(rule(ShippingRuleMatchType.CITY, 'Ikeja  City', 'la')),
    ).toBe(placeKeyOf(rule(ShippingRuleMatchType.CITY, 'ikeja city', 'LA')));
    expect(
      placeKeyOf(rule(ShippingRuleMatchType.POSTAL_CODE, '100 001', 'LA')),
    ).toBe(placeKeyOf(rule(ShippingRuleMatchType.POSTAL_CODE, '100001', 'LA')));
  });

  it('keeps the same city of two states apart', () => {
    expect(
      placeKeyOf(rule(ShippingRuleMatchType.CITY, 'Ikeja', 'LA')),
    ).not.toBe(placeKeyOf(rule(ShippingRuleMatchType.CITY, 'Ikeja', 'OG')));
  });

  it('keeps two countries apart', () => {
    expect(
      placeKeyOf(rule(ShippingRuleMatchType.ADMIN1, 'LA', null, 'NG')),
    ).not.toBe(
      placeKeyOf(rule(ShippingRuleMatchType.ADMIN1, 'LA', null, 'GH')),
    );
  });
});

describe('zoneNameKey', () => {
  it('ignores case and surrounding or repeated spaces', () => {
    expect(zoneNameKey('  Île  de Lagos ')).toBe(zoneNameKey('île de lagos'));
  });
});

describe('compareRuleSpecificity', () => {
  const order = (rules: ReturnType<typeof rule>[]) =>
    [...rules].sort(compareRuleSpecificity).map((r) => r.matchType);

  it('puts the LGA before its state, whatever the input order', () => {
    const lga = rule(ShippingRuleMatchType.ADMIN2, 'lga-1', 'LA');
    const state = rule(ShippingRuleMatchType.ADMIN1, 'LA');
    expect(order([state, lga])).toEqual(['ADMIN2', 'ADMIN1']);
    expect(order([lga, state])).toEqual(['ADMIN2', 'ADMIN1']);
  });

  it('puts the most specific kind first, a longer postal prefix before a shorter one', () => {
    const sorted = [
      rule(ShippingRuleMatchType.ADMIN1, 'LA'),
      rule(ShippingRuleMatchType.POSTAL_PREFIX, '10', 'LA'),
      rule(ShippingRuleMatchType.POSTAL_PREFIX, '1000', 'LA'),
      rule(ShippingRuleMatchType.POSTAL_CODE, '100001', 'LA'),
    ].sort(compareRuleSpecificity);
    expect(sorted.map((r) => r.matchValue)).toEqual([
      '100001',
      '1000',
      '10',
      'LA',
    ]);
  });
});
