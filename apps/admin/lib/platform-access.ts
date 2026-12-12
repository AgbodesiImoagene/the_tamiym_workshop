/**
 * TTW-326: which analytics, notification, settings and user-list controls the signed-in admin is
 * offered. The API refuses the calls anyway; this only hides what would be refused. While the
 * permissions are loading or failed to load (`loaded` false) nothing is granted.
 */
export interface PlatformAccess {
  /** Figures on the overview and the campaign snapshot. */
  canViewAnalytics: boolean;
  /** CSV downloads (names and emails). */
  canExport: boolean;
  /** Alert routes and failed notifications. */
  canManageNotifications: boolean;
  /** Email to many customers and organisers. */
  canBroadcast: boolean;
  /** The site settings screen. */
  canManageSettings: boolean;
  /** Payout fields of the site settings (TTW-322 Q7): changing them also needs `payouts.approve`. */
  canChangePayoutSettings: boolean;
  /** The customers and organisers list. */
  canViewUsers: boolean;
  /** The admin list of the Admin team page. */
  canViewAdmins: boolean;
}

export function platformAccess(held: ReadonlySet<string>, loaded: boolean): PlatformAccess {
  const has = (code: string) => loaded && held.has(code);
  return {
    canViewAnalytics: has('analytics.view'),
    canExport: has('analytics.export'),
    canManageNotifications: has('notifications.manage'),
    canBroadcast: has('notifications.broadcast'),
    canManageSettings: has('settings.manage'),
    canChangePayoutSettings: has('settings.manage') && has('payouts.approve'),
    canViewUsers: has('users.view'),
    canViewAdmins: has('admins.view'),
  };
}

/** True when the admin holds at least one of `codes` (menu entries shown for several rights). */
export function holdsAny(held: ReadonlySet<string>, codes: readonly string[]): boolean {
  return codes.some((code) => held.has(code));
}
