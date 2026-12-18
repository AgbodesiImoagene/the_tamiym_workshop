import { createHash } from 'node:crypto';

/**
 * Order create idempotency (TTW-037): a key replays an order only for the same
 * request content. The fingerprint covers the lines, the delivery address as
 * stored when the request is made, the campaign and the order note.
 */
export const IDEMPOTENCY_KEY_REUSED = 'IDEMPOTENCY_KEY_REUSED';
export const IDEMPOTENCY_KEY_PAYLOAD_MISMATCH =
  'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH';

const FINGERPRINT_VERSION = 'v1';

export interface FingerprintAddress {
  id: string;
  recipientName?: string | null;
  phone?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  landmark?: string | null;
  instructions?: string | null;
}

export interface FingerprintInput {
  discountCode?: string | null;
  campaignId: string | null;
  address: FingerprintAddress | null;
  items: Array<{
    variantId: string;
    designId?: string | null;
    quantity: number;
  }>;
  /** Order note (TTW-197), already trimmed; null, undefined or blank means none. */
  customerNote?: string | null;
  /** Delivery option the customer chose (TTW-153); null, undefined or blank means none. */
  serviceLevel?: string | null;
}

export function computeOrderRequestFingerprint(
  input: FingerprintInput,
): string {
  const lines = input.items
    .map((item) => [item.variantId, item.designId ?? null, item.quantity])
    .map((line) => JSON.stringify(line))
    // Code-point order: independent of the process locale.
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const a = input.address;
  const address = a
    ? [
        a.id,
        a.recipientName ?? null,
        a.phone ?? null,
        a.addressLine1 ?? null,
        a.addressLine2 ?? null,
        a.city ?? null,
        a.state ?? null,
        a.postalCode ?? null,
        a.country ?? null,
        a.landmark ?? null,
        a.instructions ?? null,
      ]
    : null;
  // The note is appended only when there is one, so the digest of a request without
  // a note is the one computed before the note existed and stored fingerprints of
  // older orders stay valid (TTW-197).
  const base: unknown[] = [input.campaignId, address, lines];
  if (input.customerNote) {
    base.push(input.customerNote);
  }
  // Appended, tagged, only when the customer chose one (TTW-153), so a request
  // without one keeps its digest and cannot be confused with a note.
  if (input.serviceLevel) {
    base.push(['serviceLevel', input.serviceLevel]);
  }
  // Same for the discount code (TTW-096): a different code is a different request.
  if (input.discountCode) {
    base.push(['discountCode', input.discountCode.trim().toUpperCase()]);
  }
  const canonical = JSON.stringify(base);
  const digest = createHash('sha256').update(canonical).digest('hex');
  return `${FINGERPRINT_VERSION}:${digest}`;
}
