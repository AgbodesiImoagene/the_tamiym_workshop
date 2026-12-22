/**
 * While a refund is being sent, `Refund.providerRef` holds the API's own placeholder
 * `driving:<refundId>` instead of a Paystack id (see `refunds.service.ts`, `hasProviderId`, which keeps
 * its own copy of this rule: it is on the money path and is moved here with TTW-369).
 */
export const IN_FLIGHT_PROVIDER_REF_PREFIX = 'driving:';

/** The reference an admin may see: a Paystack refund id, never the placeholder. */
export function publicProviderRef(
  providerRef: string | null | undefined,
): string | null {
  return providerRef && !providerRef.startsWith(IN_FLIGHT_PROVIDER_REF_PREFIX)
    ? providerRef
    : null;
}
