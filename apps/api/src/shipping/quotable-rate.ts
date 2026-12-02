import { CurrencyCode, ShippingRateProvider } from '../generated/prisma/enums';

/**
 * TTW-303: the one rule that says which shipping rate a quote uses. The quote
 * (`InternalZoneRateProvider`) and the admin zone page (the "Used for quotes"
 * badge) both read it, so they cannot disagree. Among the active rates of the
 * zone, currency and service level that are inside their dates, the lowest
 * `priority` wins; the newest rate breaks a tie.
 */
export function quotableRateQuery(
  zoneId: string | string[],
  serviceLevel: string | null,
  now: Date,
  currency: CurrencyCode = CurrencyCode.NGN,
) {
  return {
    where: {
      zoneId: Array.isArray(zoneId) ? { in: zoneId } : zoneId,
      provider: ShippingRateProvider.INTERNAL,
      currency,
      // null = every service level of the zone (TTW-153: the customer chooses).
      ...(serviceLevel === null ? {} : { serviceLevel }),
      isActive: true,
      OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }],
      AND: [{ OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] }],
    },
    orderBy: [{ priority: 'asc' as const }, { createdAt: 'desc' as const }],
  };
}

/** The service level a quote uses when the customer does not choose one (TTW-153). */
export const DEFAULT_SERVICE_LEVEL = 'STANDARD';

/** Service level names are stored in capitals: letters, digits, space, `_` and `-`, up to 30. */
export const SERVICE_LEVEL_PATTERN = /^[A-Z0-9][A-Z0-9 _-]{0,29}$/;

/**
 * TTW-153: the one way a service level name is written, by the admin when a
 * rate is saved and by the customer when one is chosen. A blank name is none.
 */
export function normalizeServiceLevel(
  raw: string | null | undefined,
): string | undefined {
  const name = raw?.trim().toUpperCase();
  return name ? name : undefined;
}
