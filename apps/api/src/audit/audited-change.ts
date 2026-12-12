import { Prisma } from '../generated/prisma/client';
import { changedFields } from './audit-journal';

/**
 * TTW-331: helpers shared by every admin change that writes a journal entry in the same
 * transaction as the change.
 */

/**
 * Serialises every change to one object (one lock key per table and parent, the same for create,
 * edit and delete) until the transaction ends, so the `before` of the next entry is the `after` of
 * the previous one. A row lock cannot do this for a row that does not exist yet. Lock order, to
 * avoid deadlocks: this lock first, then `InventoryItem`, then the variant (same as TTW-328).
 */
export async function lockForAudit(
  tx: Prisma.TransactionClient,
  table: string,
  id: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${table}), hashtext(${id}))`;
}

/** An amount as a 2-decimal string (`"1500.10"`), so the JSON never rounds. */
export function money(
  value: Prisma.Decimal | number | string | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  return new Prisma.Decimal(value).toFixed(2);
}

/**
 * True when two business snapshots differ. Both sides must already be normalised (built from
 * re-read rows by a snapshot builder: strings for amounts, ISO strings for dates, explicit `null`).
 * A save that changes nothing writes no entry.
 */
export function snapshotChanged(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
): boolean {
  if (before === null || after === null) return before !== after;
  return changedFields(before, after).length > 0;
}

/** `metadata` of an entry: the fields whose value differs. */
export function changeMetadata(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return { ...extra, changedFields: changedFields(before, after) };
}
