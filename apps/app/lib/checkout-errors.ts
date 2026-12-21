/**
 * TTW-086: the API refuses an address outside every shipping zone with this
 * stable code. The checkout shows its own wording and keeps the cart.
 */
export const SHIPPING_ADDRESS_NOT_COVERED = 'SHIPPING_ADDRESS_NOT_COVERED';

export const SHIPPING_NOT_COVERED_MESSAGE =
  "We don't deliver to this address yet. Check the state and LGA, or use another delivery address. Your cart is saved.";

export function isShippingNotCovered(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === SHIPPING_ADDRESS_NOT_COVERED
  );
}

/**
 * TTW-217: the API refuses a saved address whose state was deactivated after it
 * was saved. The checkout shows the owner wording and keeps the cart.
 */
export const ADDRESS_STATE_NOT_DELIVERABLE = 'ADDRESS_STATE_NOT_DELIVERABLE';

export const ADDRESS_STATE_NOT_DELIVERABLE_MESSAGE = 'We do not deliver to this area.';

export function isAddressStateNotDeliverable(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === ADDRESS_STATE_NOT_DELIVERABLE
  );
}

/**
 * TTW-221: the API asks for an LGA when a Nigerian address in a state that has
 * LGAs has none. The checkout shows this wording and keeps the cart.
 */
export const ADDRESS_LGA_REQUIRED = 'ADDRESS_LGA_REQUIRED';

export const ADDRESS_LGA_REQUIRED_MESSAGE =
  'Choose your LGA (local government area) for this address, then try again. Your cart is saved.';

export function isAddressLgaRequired(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === ADDRESS_LGA_REQUIRED
  );
}

/**
 * TTW-299: the API refuses a cart line whose variant was changed, removed or
 * switched off after it was added. The error carries the variant id, which the
 * checkout turns into the cart line's name. TTW-361: the same goes for a line
 * that has no price yet.
 */
const UNAVAILABLE_LINE_CODES = [
  'VARIANT_NOT_FOUND',
  'VARIANT_NOT_AVAILABLE',
  'PRODUCT_NOT_AVAILABLE',
  'VARIANT_NOT_PRICED',
];

/** The variant id of the refused cart line, or null when the error is something else. */
export function unavailableLineVariantId(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const { code, variantId } = error as { code?: unknown; variantId?: unknown };
  if (typeof code !== 'string' || !UNAVAILABLE_LINE_CODES.includes(code)) return null;
  return typeof variantId === 'string' ? variantId : '';
}

/**
 * TTW-153: the delivery option the customer chose is not offered (an admin
 * switched it off, or it does not reach this address). Nothing is created: the
 * checkout forgets the choice and the customer reviews the quote again.
 */
export const SHIPPING_SERVICE_LEVEL_NOT_OFFERED = 'SHIPPING_SERVICE_LEVEL_NOT_OFFERED';

export const SERVICE_LEVEL_NOT_OFFERED_MESSAGE =
  'This delivery option is not available for your address. Review your quote and choose another one.';

export function isServiceLevelNotOffered(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === SHIPPING_SERVICE_LEVEL_NOT_OFFERED
  );
}

/** TTW-096: the API refuses a discount code it cannot apply, with one of these codes. */
const DISCOUNT_CODE_ERRORS: Record<string, string> = {
  DISCOUNT_CODE_INVALID: 'This discount code is not valid for your order.',
  DISCOUNT_MINIMUM_NOT_MET: 'Your order is below the minimum amount for this discount code.',
  DISCOUNT_EXHAUSTED: 'This discount code has already been used the maximum number of times.',
};

/**
 * The customer-facing message of a refused discount code, or null for any other error.
 * `hadCode: false` (an automatic discount ran out when the order was placed) never
 * mentions a code the customer did not type.
 */
export function discountCodeErrorMessage(
  error: unknown,
  options: { hadCode?: boolean } = {}
): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const code = (error as { code?: unknown }).code;
  if (typeof code !== 'string') return null;
  if (code === 'DISCOUNT_EXHAUSTED' && options.hadCode === false) {
    return 'A discount on your order is no longer available.';
  }
  return DISCOUNT_CODE_ERRORS[code] ?? null;
}
