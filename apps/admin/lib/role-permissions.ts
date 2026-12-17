import type { AdminPermissionInfo } from './dashboard';

/** Heading of each permission area: the part of a code before the dot. Listed in display order. */
const AREA_LABELS: Record<string, string> = {
  admins: 'Admin team',
  roles: 'Roles',
  users: 'Customers & organisers',
  orders: 'Orders',
  payouts: 'Payouts',
  reconciliation: 'Reconciliation',
  catalog: 'Catalog',
  pricing: 'Pricing',
  inventory: 'Stock',
  shipping: 'Shipping',
  campaigns: 'Campaigns',
  moderation: 'Moderation',
  analytics: 'Analytics',
  notifications: 'Notifications',
  settings: 'Site settings',
  audit: 'Activity journal',
};

const areaOf = (code: string) => code.split('.')[0] ?? code;

/** An area the API adds later still gets a readable heading, after the known ones. */
export function areaLabel(area: string) {
  return AREA_LABELS[area] ?? area.charAt(0).toUpperCase() + area.slice(1);
}

export function groupPermissions(catalogue: readonly AdminPermissionInfo[]) {
  const groups = new Map<string, AdminPermissionInfo[]>();
  for (const permission of catalogue) {
    const area = areaOf(permission.code);
    groups.set(area, [...(groups.get(area) ?? []), permission]);
  }
  const order = Object.keys(AREA_LABELS);
  const rank = (area: string) => (order.includes(area) ? order.indexOf(area) : order.length);
  return [...groups]
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([area, permissions]) => ({ area, label: areaLabel(area), permissions }));
}
