/**
 * TTW-329: the admin refund form. Which reasons an order accepts is decided by the API
 * (`refundOptions`); this file only words them and handles the answer.
 */

/** "Meaning" column of docs/orders/ttw-041-interim-policy.md. */
const REFUND_REASON_LABELS: Record<string, string> = {
  CHANGE_OF_MIND: 'Customer / goodwill change of mind',
  DEFECT_OR_NOT_AS_DESCRIBED: 'Quality / description remedy',
  PRODUCTION_FAILURE: 'Platform production fault',
  CARRIER_LOSS_OR_DAMAGE: 'Carrier lost/damaged (ops-confirmed)',
  ADDRESS_FAILURE_PLATFORM: 'Address/delivery failure attributed to us',
  DUPLICATE_OR_PRICING_ERROR: 'Duplicate charge / pricing error',
  ADMIN_GOODWILL: 'Explicit admin goodwill',
  LATE_PAYMENT_AFTER_CANCELLATION: 'Money captured after the order was cancelled',
};

export function refundReasonLabel(code: string): string {
  return REFUND_REASON_LABELS[code] ?? code;
}

/** Statuses after which a further click on the button means another refund. */
const FINAL_FOR_THIS_REQUEST = new Set(['PROCESSING', 'SUCCEEDED', 'FAILED']);

/**
 * Whether the next submit needs a new idempotency key. The API replays the same refund for
 * a known key, so the key is kept whenever the outcome is uncertain (409, 5xx, network) or
 * the refund still waits to be driven again (INITIATED, NEEDS_ATTENTION). A 400 is a
 * refusal: nothing is pending under that key.
 */
export function shouldRenewRefundKey(answer: {
  status?: string;
  errorStatusCode?: number;
}): boolean {
  if (answer.status !== undefined) return FINAL_FOR_THIS_REQUEST.has(answer.status);
  return answer.errorStatusCode === 400;
}

/** The API's refusal, as a sentence. Validation errors arrive as a list. */
export function refundErrorMessage(error: { message?: string | string[] }): string {
  const message = Array.isArray(error.message) ? error.message.join(', ') : error.message;
  return message || 'Refund could not be initiated.';
}
