/**
 * TTW-153: the delivery options of a quote (one per service level the zone
 * offers) and how they are written for the customer.
 */
export interface ShippingOption {
  serviceLevel: string;
  fee: number;
  currency: string;
  minDeliveryDays: number | null;
  maxDeliveryDays: number | null;
  /** The option the totals of the quote are computed with. */
  isSelected: boolean;
}

/** "EXPRESS" -> "Express", "NEXT DAY-2" -> "Next day-2": names are stored in capitals. */
export function serviceLevelLabel(serviceLevel: string): string {
  const lower = serviceLevel.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/** "3-5 days", "2 days", "1 day"; null when the admin gave no estimate. */
export function deliveryDaysText(min: number | null, max: number | null): string | null {
  if (min == null && max == null) return null;
  const low = min ?? max!;
  const high = max ?? min!;
  if (low === high) return `${low} ${low === 1 ? 'day' : 'days'}`;
  return `${low}-${high} days`;
}

/** The service level the quote's totals use, when the quote lists its options. */
export function selectedServiceLevel(
  options: ShippingOption[] | undefined | null
): string | undefined {
  return options?.find((option) => option.isSelected)?.serviceLevel;
}
