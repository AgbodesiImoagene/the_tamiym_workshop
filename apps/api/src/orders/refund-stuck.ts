import { RefundStatus } from '../generated/prisma/enums';
import type { Prisma } from '../generated/prisma/client';

/** TTW-370: hours after which a refund still in flight is stuck, when the setting is missing or unusable. */
export const REFUND_STUCK_AFTER_HOURS_DEFAULT = 24;

const HOUR_MS = 60 * 60 * 1000;

/** Longer than a year is not a delay anyone means, and would overflow the dates of the filter. */
const MAX_STUCK_AFTER_HOURS = 24 * 365;

/**

 * The delay of the setting `REFUND_STUCK_AFTER_HOURS`, in milliseconds. A missing, non-numeric,
 * non-positive or longer-than-a-year value falls back to the default, so a bad setting cannot break the
 * list or the job. A tiny positive value is taken as it is: it flags every refund in flight.
 */
export function refundStuckAfterMs(raw: unknown): number {
  const hours =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw)
        : NaN;
  return (
    (Number.isFinite(hours) && hours > 0 && hours <= MAX_STUCK_AFTER_HOURS
      ? hours
      : REFUND_STUCK_AFTER_HOURS_DEFAULT) * HOUR_MS
  );
}

/**
 * TTW-370: the one rule. A refund is stuck when Paystack needs something from us (`NEEDS_ATTENTION`, at any
 * age), or when it is `INITIATED` or `PROCESSING` and was created more than `afterMs` ago. A settled or
 * failed refund is never stuck. The age is `createdAt`: `updatedAt` moves with every webhook and would
 * hide a refund that keeps changing without ever settling.
 */
export function isRefundStuck(
  refund: { status: RefundStatus; createdAt: Date },
  now: Date,
  afterMs: number,
): boolean {
  if (refund.status === RefundStatus.NEEDS_ATTENTION) return true;
  if (
    refund.status === RefundStatus.INITIATED ||
    refund.status === RefundStatus.PROCESSING
  ) {
    return refund.createdAt.getTime() < now.getTime() - afterMs;
  }
  return false;
}

/** The same rule as a database filter (list filter and alert job), so none of them can disagree. */
export function stuckRefundWhere(
  now: Date,
  afterMs: number,
): Prisma.RefundWhereInput {
  return {
    OR: [
      { status: RefundStatus.NEEDS_ATTENTION },
      {
        status: { in: [RefundStatus.INITIATED, RefundStatus.PROCESSING] },
        createdAt: { lt: new Date(now.getTime() - afterMs) },
      },
    ],
  };
}

const MAX_ALERT_EMAILS = 20;
const EMAIL_SHAPE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/**
 * The addresses of `REFUND_STUCK_ALERT_EMAILS`: a list separated by commas, semicolons or spaces. Lower-cased,
 * without duplicates, anything that does not look like an address is dropped, 20 at most. A value that is
 * not text gives no address.
 */
export function refundStuckAlertEmails(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  const found = new Set<string>();
  for (const part of raw.split(/[\s,;]+/)) {
    const email = part.trim().toLowerCase();
    if (EMAIL_SHAPE.test(email)) found.add(email);
  }
  return [...found].slice(0, MAX_ALERT_EMAILS);
}
