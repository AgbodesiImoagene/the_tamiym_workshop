/**
 * TTW-334: which audit events the admin activity journal may show. By event-name family (the part
 * before the first dot). Everything else stays in `audit_logs` but is never readable through the
 * journal: `auth.*` (sign-ins, sessions), `privacy.*`, `webhook.*`, `system.*`, `customer.*`.
 * Adding a family is a decision to make on purpose: `audit-journal.spec.ts` lists the families
 * present in the code.
 */
export const AUDIT_JOURNAL_FAMILIES = [
  'admin',
  'catalog',
  'shipping',
  'discount',
  'inventory',
  'campaign',
  'organizer',
  'notification',
  'refund',
] as const;

export type AuditJournalFamily = (typeof AUDIT_JOURNAL_FAMILIES)[number];

export function familyOfEvent(eventName: string): string {
  const dot = eventName.indexOf('.');
  return dot === -1 ? eventName : eventName.slice(0, dot);
}

export function isJournalEvent(eventName: string): boolean {
  return (AUDIT_JOURNAL_FAMILIES as readonly string[]).includes(
    familyOfEvent(eventName),
  );
}

/** Top-level keys whose value differs between `before` and `after` (sorted). */
export function changedFields(before: unknown, after: unknown): string[] {
  const asRecord = (v: unknown): Record<string, unknown> =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : {};
  const b = asRecord(before);
  const a = asRecord(after);
  const keys = new Set([...Object.keys(b), ...Object.keys(a)]);
  return [...keys]
    .filter((key) => JSON.stringify(b[key]) !== JSON.stringify(a[key]))
    .sort();
}
