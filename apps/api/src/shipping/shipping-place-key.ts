import { ShippingRuleMatchType } from '../generated/prisma/enums';
import { canonicalCountryCode } from './country-code';

/** TTW-242: stable error codes of the one-place-one-zone rule. */
export const SHIPPING_PLACE_ALREADY_IN_ZONE = 'SHIPPING_PLACE_ALREADY_IN_ZONE';
export const SHIPPING_EXCEPTION_NEEDS_CONFIRMATION =
  'SHIPPING_EXCEPTION_NEEDS_CONFIRMATION';
export const SHIPPING_PLACES_WOULD_CHANGE_ZONE =
  'SHIPPING_PLACES_WOULD_CHANGE_ZONE';
export const SHIPPING_ZONE_NAME_TAKEN = 'SHIPPING_ZONE_NAME_TAKEN';

type PlaceRule = {
  countryCode: string;
  matchType: ShippingRuleMatchType;
  matchValue: string;
  matchContext: string | null;
};

const text = (value: string | null | undefined) =>
  (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const postal = (value: string | null | undefined) =>
  (value ?? '').replace(/\s+/g, '').toLowerCase();

/**
 * The place a rule covers, as one string. It is stored on the rule while the
 * rule and its zone are both active, under a unique index: the database then
 * refuses a second active zone for the same place, even for two requests at
 * the same time.
 */
export function placeKeyOf(rule: PlaceRule): string {
  const country = (
    canonicalCountryCode(rule.countryCode) ?? rule.countryCode
  ).toUpperCase();
  const isPostal =
    rule.matchType === ShippingRuleMatchType.POSTAL_CODE ||
    rule.matchType === ShippingRuleMatchType.POSTAL_PREFIX;
  return [
    country,
    rule.matchType,
    isPostal ? postal(rule.matchValue) : text(rule.matchValue),
    text(rule.matchContext),
  ].join('|');
}

/** Unique, case-insensitive zone name. */
export function zoneNameKey(name: string): string {
  return text(name);
}

const RANK: Record<ShippingRuleMatchType, number> = {
  [ShippingRuleMatchType.POSTAL_CODE]: 0,
  [ShippingRuleMatchType.POSTAL_PREFIX]: 1,
  [ShippingRuleMatchType.CITY]: 2,
  [ShippingRuleMatchType.ADMIN2]: 3,
  [ShippingRuleMatchType.ADMIN1]: 4,
};

/**
 * The fixed match order (TTW-242): the most specific kind of place first (a
 * postal code, a longer postal prefix, a city, an LGA, then a state). No
 * editable number takes part.
 */
export function compareRuleSpecificity(
  a: { matchType: ShippingRuleMatchType; matchValue: string },
  b: { matchType: ShippingRuleMatchType; matchValue: string },
): number {
  const byKind = RANK[a.matchType] - RANK[b.matchType];
  if (byKind !== 0) return byKind;
  if (a.matchType === ShippingRuleMatchType.POSTAL_PREFIX) {
    return postal(b.matchValue).length - postal(a.matchValue).length;
  }
  return 0;
}
