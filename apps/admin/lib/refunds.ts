import { RefundStatus } from '@tamiym/types';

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

/** TTW-369: the codes offered by the reason filter of the refund list, in the policy order. */
export function refundReasonCodeOptions(): { code: string; label: string }[] {
  return Object.entries(REFUND_REASON_LABELS).map(([code, label]) => ({ code, label }));
}

/** TTW-369: a reason code from the address, kept only when the API knows it. */
export function refundReasonCodeParam(value: string | null | undefined): string | undefined {
  return value && Object.hasOwn(REFUND_REASON_LABELS, value) ? value : undefined;
}

/** TTW-370: the choices of the status filter of the refund list; "open" and "stuck" are groups the API knows. */
export function refundStatusFilters(): { value: string; label: string }[] {
  return [
    { value: 'ALL', label: 'ALL' },
    { value: 'open', label: 'Still in flight' },
    { value: 'stuck', label: 'Stuck (needs attention or late)' },
    ...Object.values(RefundStatus).map((value) => ({
      value,
      label: value.replaceAll('_', ' '),
    })),
  ];
}

/** A status from the address, kept only when the list offers it: anything else would only give a 400. */
export function refundStatusParam(value: string | null | undefined): string {
  return refundStatusFilters().some((option) => option.value === value) ? value! : 'ALL';
}

export function refundReasonLabel(code: string): string {
  return REFUND_REASON_LABELS[code] ?? code;
}

type RefundAnswer = { status?: string; providerRef?: string | null; errorStatusCode?: number };

/** Statuses that already tell what Paystack did with the request. */
const SETTLED_STATUSES = new Set(['PROCESSING', 'SUCCEEDED', 'FAILED']);

/** A refund id issued by Paystack; `driving:` is the API's own in-flight placeholder. */
function heldByProvider(providerRef: string | null | undefined): boolean {
  return Boolean(providerRef) && !providerRef!.startsWith('driving:');
}

/**
 * Whether the next submit needs a new idempotency key, i.e. the outcome of this one is known.
 *
 * The API replays the refund of a known key, and sends a NEEDS_ATTENTION one to Paystack
 * again. So once Paystack holds the refund the key is dropped. It is kept only while the
 * outcome is unknown (409, 5xx, network, or not yet received by Paystack). A 400 is a
 * refusal.
 */
export function shouldRenewRefundKey(answer: RefundAnswer): boolean {
  if (answer.status === undefined) return answer.errorStatusCode === 400;
  return SETTLED_STATUSES.has(answer.status) || heldByProvider(answer.providerRef);
}

/** What to tell the admin about an answered refund; null while the outcome is unknown. */
export function refundOutcomeNotice(result: {
  status: string;
  providerRef?: string | null;
}): { tone: 'success' | 'error'; text: string } | null {
  if (!shouldRenewRefundKey(result)) return null;
  if (result.status === 'SUCCEEDED') {
    return { tone: 'success', text: 'Refund confirmed by provider.' };
  }
  if (result.status === 'FAILED') {
    return {
      tone: 'error',
      text: 'Refund failed at Paystack. Check the Paystack dashboard before trying again.',
    };
  }
  if (result.status === 'NEEDS_ATTENTION') {
    return {
      tone: 'error',
      text: 'Paystack needs more information to complete this refund. Check the Paystack dashboard.',
    };
  }
  return { tone: 'success', text: 'Refund processing. Money settles when Paystack confirms.' };
}

/** A refund sent whose outcome is not known yet: it may only be retried exactly as it was. */
export type RefundAttempt = {
  key: string;
  amount: number;
  reasonCode: string;
  reason?: string;
};

const attemptStorageKey = (orderId: string) => `ttw_admin_refund_attempt:${orderId}`;

/** Kept in the tab, so a reload cannot turn a retry into a second refund. */
export function saveRefundAttempt(orderId: string, attempt: RefundAttempt): void {
  try {
    window.sessionStorage.setItem(attemptStorageKey(orderId), JSON.stringify(attempt));
  } catch {
    // Storage blocked: the page still holds the attempt until it is closed or reloaded.
  }
}

export function loadRefundAttempt(orderId: string): RefundAttempt | null {
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(attemptStorageKey(orderId)) ?? 'null');
    return typeof stored?.key === 'string' &&
      typeof stored.amount === 'number' &&
      typeof stored.reasonCode === 'string'
      ? (stored as RefundAttempt)
      : null;
  } catch {
    return null;
  }
}

/** Only the attempt that was answered: a late answer must not erase a newer one. */
export function clearRefundAttempt(orderId: string, key: string): void {
  try {
    if (loadRefundAttempt(orderId)?.key !== key) return;
    window.sessionStorage.removeItem(attemptStorageKey(orderId));
  } catch {
    // See saveRefundAttempt.
  }
}

/** The API's refusal, as a sentence. Validation errors arrive as a list. */
export function refundErrorMessage(error: { message?: string | string[] }): string {
  const message = Array.isArray(error.message) ? error.message.join(', ') : error.message;
  return message || 'Refund could not be initiated.';
}

/** The most of the list's query string the detail page keeps (a longer one is dropped). */
const MAX_FROM_LENGTH = 500;

/**
 * TTW-368: link from a refund row to its detail. The list's own query string rides along in `from`,
 * so "Back to refunds" can bring the admin back to the same filters and page.
 */
export function refundDetailHref(id: string, listQuery: string): string {
  const base = `/admin/refunds/${encodeURIComponent(id)}`;
  return listQuery ? `${base}?from=${encodeURIComponent(listQuery)}` : base;
}

/**
 * The list address for "Back to refunds". `from` comes from the address bar, so it is never used as
 * an address: it is parsed and written back as a query string on the fixed `/admin/refunds` path.
 */
export function refundsListHref(from: string | null | undefined): string {
  if (!from || from.length > MAX_FROM_LENGTH) return '/admin/refunds';
  const query = new URLSearchParams(from).toString();
  return query ? `/admin/refunds?${query}` : '/admin/refunds';
}

/** TTW-371: a day of the period filter, kept from the address only when the API would accept it. */
export function refundDayParam(value: string | null | undefined): string | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00.000Z`);
  // Same years as the API (2000 to 2100): a day it would refuse is never sent.
  const year = Number(value.slice(0, 4));
  return Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value ||
    year < 2000 ||
    year > 2100
    ? undefined
    : value;
}

/** TTW-371: why the period cannot be asked for, or null. Days are YYYY-MM-DD, so text order is day order. */
export function refundRangeError(from?: string, to?: string): string | null {
  return from && to && from > to ? 'The first day must be on or before the last day.' : null;
}
