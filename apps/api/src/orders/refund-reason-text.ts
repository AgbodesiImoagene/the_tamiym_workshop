import {
  REFUND_REASON_CODES,
  type RefundReasonCode,
} from './resolution-policy';

export interface SplitRefundReason {
  reasonCode: RefundReasonCode | null;
  note: string | null;
}

/**
 * TTW-368: `Refund.reason` holds `CODE: note` (the code, then the note) when the refund was started
 * from the admin, or only a note for text that has no code (older or seeded rows). A code is taken
 * only at the very start, followed by the end of the text or by `:`; nothing is ever guessed.
 */
export function splitRefundReason(
  text: string | null | undefined,
): SplitRefundReason {
  const trimmed = text?.trim();
  if (!trimmed) return { reasonCode: null, note: null };
  for (const code of REFUND_REASON_CODES) {
    if (trimmed === code) return { reasonCode: code, note: null };
    if (trimmed.startsWith(`${code}:`)) {
      const note = trimmed.slice(code.length + 1).trim();
      return { reasonCode: code, note: note || null };
    }
  }
  return { reasonCode: null, note: trimmed };
}

/**
 * TTW-369: the code of a refund comes from its own column; the text is read only for refunds that have
 * none. The note is whatever follows a leading `CODE:` in the text, or the whole text when it carries none.
 */
export function refundReasonParts(row: {
  reasonCode: RefundReasonCode | null;
  reason: string | null | undefined;
}): SplitRefundReason {
  const fromText = splitRefundReason(row.reason);
  if (!row.reasonCode) return fromText;
  return { reasonCode: row.reasonCode, note: fromText.note };
}
