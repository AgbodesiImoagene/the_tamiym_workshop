/**
 * TTW-317: the one typed list of admin permissions and the built-in roles.
 *
 * A permission is a code `area.action`. Admins hold permissions only through one named admin role
 * (`AdminRole`). Admin management (TTW-317), orders, refunds, shipments and invoices (TTW-321),
 * payouts and reconciliation (TTW-322), catalog, pricing and stock writes (TTW-323), shipping (TTW-324)
 * and campaign decisions, organiser applications and moderation (TTW-325), analytics, notifications,
 * site settings and user lists (TTW-326) are covered; the few routes still guarded by `@Roles(ADMIN)`
 * alone are declared "any admin" in `admin-route-permissions.ts`, each with its reason.
 *
 * The two system roles are also inserted by the TTW-317 migration (same ids and permission codes).
 * Adding a permission means: add it here, add a migration that gives it to the system roles that
 * should hold it. `admin-roles.e2e-spec.ts` fails when the database and this file disagree.
 */
export const ADMIN_PERMISSIONS = {
  'admins.invite': 'Invite new admins by email and manage pending invitations',
  'admins.view':
    'See the admin team: emails, last sign-in and two-factor status',
  'admins.manage': "Change an admin's role",
  'admins.reset_mfa': "Reset an admin's two-factor authentication",
  'users.view': 'See the list of customers and organisers',
  'users.manage': 'Change the role of customers and organisers',
  'users.delete': 'Delete and restore customer and organiser accounts',
  'roles.manage': 'Create, edit and delete admin roles',
  'orders.view': 'See orders, their shipments and invoices',
  'orders.manage':
    'Move orders forward, cancel unpaid orders and manage shipments (needs "See orders" to use the screens)',
  'orders.refund': 'Refund orders (needs "See orders" to use the screens)',
  'payouts.view': 'See payout runs and the preview of eligible balances',
  'payouts.prepare':
    'Prepare a payment without sending it: create a payout run, request a manual adjustment (needs "See payouts" to use the screens)',
  'payouts.approve':
    'Release or authorise money: approve, execute and retry payouts, approve manual adjustments, verify or suspend bank accounts, change a campaign payout policy',
  'reconciliation.view': 'See and export reconciliation runs and findings',
  'reconciliation.manage':
    'Start a reconciliation check, acknowledge a finding and request a repair',
  'reconciliation.approve':
    'Approve (and so apply) a repair requested by someone else',
  'audit.view':
    'Read the admin activity journal: who changed what, when, with the values before and after',
  'catalog.manage':
    'Create, edit and delete products, categories, options, variants, photos and the design workshop setup of a product. Also changes weight and package size, which feed shipping fees',
  'pricing.manage':
    'Change prices, option and view surcharges, bulk pricing and discounts',
  'inventory.manage':
    'Change stock on hand, reserved stock, the low-stock threshold, stock tracking and availability',
  'shipping.manage':
    'Create, change and delete shipping zones, areas, delivery rules and rates',
  'campaigns.review':
    'Approve, reject, resume, pause and stop campaigns, and approve or reject organiser applications',
  'moderation.manage':
    'Approve, flag or reject designs and uploaded images, and resolve moderation appeals',
  'analytics.view': 'See sales, money and campaign figures',
  'analytics.export':
    "Download order and campaign CSV files (they hold customers' and organisers' personal data)",
  'notifications.manage':
    'Manage admin alert routes (who is told about what) and failed notifications',
  'notifications.broadcast': 'Send an email to many customers and organisers',
  'settings.manage':
    'See and change the site settings: VAT, payout rules and invoice details (payout fields also need "Approve payouts")',
} as const;

export type AdminPermission = keyof typeof ADMIN_PERMISSIONS;

export const ADMIN_PERMISSION_CODES = Object.keys(
  ADMIN_PERMISSIONS,
) as AdminPermission[];

export function isAdminPermission(value: unknown): value is AdminPermission {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(ADMIN_PERMISSIONS, value)
  );
}

export const SUPER_ADMIN_ROLE_ID = 'admin_role_super_admin';
export const ADMIN_MANAGER_ROLE_ID = 'admin_role_admin_manager';

export const SYSTEM_ADMIN_ROLES = [
  {
    id: SUPER_ADMIN_ROLE_ID,
    name: 'Super admin',
    description: 'Every permission. Existing admins were given this role.',
    permissions: ADMIN_PERMISSION_CODES,
  },
  {
    id: ADMIN_MANAGER_ROLE_ID,
    name: 'Admin manager',
    description:
      'Invites admins, assigns roles and resets two-factor authentication. Cannot edit roles.',
    permissions: [
      'admins.invite',
      'admins.manage',
      'admins.reset_mfa',
      'admins.view',
    ],
  },
] as const satisfies ReadonlyArray<{
  id: string;
  name: string;
  description: string;
  permissions: readonly AdminPermission[];
}>;

/** The permission that makes someone a holder who must never disappear (last-holder rule). */
export const ROLE_MANAGEMENT_PERMISSION: AdminPermission = 'roles.manage';

export function hasPermission(
  held: ReadonlySet<string> | readonly string[],
  needed: AdminPermission,
): boolean {
  return Array.isArray(held)
    ? held.includes(needed)
    : (held as ReadonlySet<string>).has(needed);
}

/**
 * Anti-escalation: nobody grants or assigns what they do not hold. Returns the permissions of
 * `target` that `actorHeld` lacks (empty = allowed).
 */
export function missingPermissions(
  actorHeld: ReadonlySet<string>,
  target: readonly string[],
): string[] {
  return target.filter((code) => !actorHeld.has(code));
}
