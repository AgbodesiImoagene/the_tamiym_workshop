import { apiClient } from './api';

/** TTW-334: one entry of the admin activity journal, as `GET /admin/audit-logs` returns it. */
export interface ActivityEntry {
  id: string;
  occurredAt: string;
  eventName: string;
  family: string;
  action: string;
  outcome: string;
  source: string;
  actor: { id: string; displayName: string; role: string } | null;
  entityType: string;
  entityId: string;
  targetType: string | null;
  targetId: string | null;
  before: unknown;
  after: unknown;
  metadata: unknown;
  changedFields: string[];
  note: string | null;
  requestId: string | null;
  truncated: boolean;
}

export interface ActivityPage {
  items: ActivityEntry[];
  nextCursor: string | null;
}

export interface ActivityFilters {
  family?: string;
  actorUserId?: string;
  entityType?: string;
  entityId?: string;
  targetType?: string;
  targetId?: string;
  from?: string;
  to?: string;
}

export const ACTIVITY_PAGE_SIZE = 25;

/** The readable families of the API (`AUDIT_JOURNAL_FAMILIES`), in the words of the screen. */
export const ACTIVITY_FAMILIES = [
  { value: 'admin', label: 'Admin team, orders and payouts' },
  { value: 'catalog', label: 'Catalog and prices' },
  { value: 'shipping', label: 'Shipping' },
  { value: 'discount', label: 'Discounts' },
  { value: 'inventory', label: 'Stock' },
  { value: 'campaign', label: 'Campaigns' },
  { value: 'organizer', label: 'Organisers' },
  { value: 'notification', label: 'Notifications' },
  { value: 'refund', label: 'Refunds' },
] as const;

const EVENT_LABELS: Record<string, string> = {
  'catalog.product_price.set': 'Product price set',
  'catalog.product_price.update': 'Product price changed',
  'catalog.product_price.delete': 'Product price removed',
  'catalog.variant_price.set': 'Variant price set',
  'catalog.variant_price.update': 'Variant price changed',
  'catalog.variant_price.delete': 'Variant price removed',
  'catalog.bulk_tier.create': 'Bulk tier added',
  'catalog.bulk_tier.update': 'Bulk tier changed',
  'catalog.bulk_tier.delete': 'Bulk tier removed',
  'catalog.option_value_upcharge.set': 'Option surcharge set',
  'catalog.option_value_upcharge.delete': 'Option surcharge removed',
  'catalog.view_surcharge.set': 'Print-area surcharge set',
  'catalog.view_surcharge.delete': 'Print-area surcharge removed',
  'catalog.variant.availability': 'Variant availability changed',
  'discount.create': 'Discount created',
  'discount.update': 'Discount changed',
  'discount.status_change': 'Discount switched on or off',
  'inventory.stock.update': 'Stock changed',
  'admin.role.created': 'Role created',
  'admin.role.updated': 'Role changed',
  'admin.role.deleted': 'Role deleted',
  'admin.user.admin_role_assigned': 'Admin role assigned',
  'admin.user.mfa_reset': 'Two-factor authentication reset',
  'admin.user.deleted': 'Account deleted',
  'admin.invitation.created': 'Admin invited',
  'admin.invitation.revoked': 'Invitation withdrawn',
  'admin.order.refund.initiated': 'Refund started',
  'admin.order.status.updated': 'Order status changed',
  'admin.site-settings.updated': 'Site settings changed',
};

const OBJECT_LABELS: Record<string, string> = {
  ProductPrice: 'Product price',
  VariantPrice: 'Variant price',
  BulkPricing: 'Bulk tier',
  Discount: 'Discount',
  InventoryItem: 'Stock',
  ProductVariant: 'Variant',
  Product: 'Product',
  CampaignProductPrice: 'Campaign offer price',
  AdminRole: 'Admin role',
  OptionValueUpcharge: 'Option surcharge',
};

function capitalise(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1) : text;
}

/** A sentence for an event, never the raw code. Unknown events are spelled out from their name. */
export function eventLabel(eventName: string): string {
  const known = EVENT_LABELS[eventName];
  if (known) return known;
  return capitalise(eventName.split('.').join(' ').replace(/[_-]/g, ' ').trim());
}

function words(typeName: string): string {
  return capitalise(
    typeName
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .trim()
  );
}

export function describeObject(entityType: string, entityId: string) {
  const shortId = entityId.length > 10 ? `${entityId.slice(0, 8)}…` : entityId;
  return { type: OBJECT_LABELS[entityType] ?? words(entityType), shortId };
}

export function describeActor(entry: Pick<ActivityEntry, 'actor' | 'source'>): string {
  if (entry.actor) return entry.actor.displayName;
  return entry.source === 'ADMIN_API' || entry.source === 'PUBLIC_API'
    ? 'Deleted account'
    : 'System';
}

/** How a stored value reads on screen. */
export function formatValue(value: unknown): string {
  if (value === null || value === undefined) return 'None';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') return value === '' ? 'Empty' : value;
  if (typeof value === 'number') return String(value);
  return JSON.stringify(value);
}

/** What the API puts in place of a field that is too large (see `TOO_LARGE` in the API). */
export const TOO_LARGE = '[Too large to show]';

export interface ChangeRow {
  field: string;
  before: string;
  after: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** The fields that changed, with the value before and after, for the list and the detail. */
export function changeRows(entry: Pick<ActivityEntry, 'before' | 'after' | 'changedFields'>) {
  const before = asRecord(entry.before);
  const after = asRecord(entry.after);
  const fields = entry.changedFields.length
    ? entry.changedFields
    : [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  const beforeCut = entry.before === TOO_LARGE;
  const afterCut = entry.after === TOO_LARGE;
  return fields.map<ChangeRow>((field) => ({
    field,
    before: beforeCut ? 'Too large to show' : formatValue(before[field]),
    after: afterCut ? 'Too large to show' : formatValue(after[field]),
  }));
}

/** Two calendar days (yyyy-mm-dd) as the API range: the whole of the first day to the end of the last. */
export function dateRangeToIso(from: string, to: string): { from?: string; to?: string } {
  const range: { from?: string; to?: string } = {};
  if (from) range.from = new Date(`${from}T00:00:00`).toISOString();
  if (to) {
    const end = new Date(`${to}T00:00:00`);
    end.setDate(end.getDate() + 1);
    range.to = end.toISOString();
  }
  return range;
}

export function buildActivityQuery(filters: ActivityFilters, cursor?: string | null): string {
  const params: string[] = [];
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.push(`${key}=${encodeURIComponent(value)}`);
  }
  if (cursor) params.push(`cursor=${encodeURIComponent(cursor)}`);
  params.push(`limit=${ACTIVITY_PAGE_SIZE}`);
  return `?${params.join('&')}`;
}

export async function getActivityPage(filters: ActivityFilters, cursor?: string | null) {
  return apiClient.get<ActivityPage>(`/admin/audit-logs${buildActivityQuery(filters, cursor)}`);
}
