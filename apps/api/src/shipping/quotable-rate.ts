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
  serviceLevel: string,
  now: Date,
  currency: CurrencyCode = CurrencyCode.NGN,
) {
  return {
    where: {
      zoneId: Array.isArray(zoneId) ? { in: zoneId } : zoneId,
      provider: ShippingRateProvider.INTERNAL,
      currency,
      serviceLevel,
      isActive: true,
      OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }],
      AND: [{ OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }] }],
    },
    orderBy: [{ priority: 'asc' as const }, { createdAt: 'desc' as const }],
  };
}

/** The service level a quote asks for until customers can choose (TTW-304). */
export const DEFAULT_SERVICE_LEVEL = 'STANDARD';
