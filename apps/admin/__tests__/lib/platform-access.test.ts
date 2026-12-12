/** TTW-326: which analytics, notification, settings and user-list controls an admin is offered. */
import { holdsAny, platformAccess } from '@/lib/platform-access';

const held = (...codes: string[]) => new Set(codes);
const ALL_OFF = {
  canViewAnalytics: false,
  canExport: false,
  canManageNotifications: false,
  canBroadcast: false,
  canManageSettings: false,
  canChangePayoutSettings: false,
  canViewUsers: false,
  canViewAdmins: false,
};

describe('platformAccess', () => {
  it('offers nothing while the permissions are loading or failed to load', () => {
    expect(
      platformAccess(held('analytics.view', 'settings.manage', 'payouts.approve'), false)
    ).toEqual(ALL_OFF);
  });

  it('offers nothing without any of the rights', () => {
    expect(platformAccess(held('orders.view', 'payouts.approve'), true)).toEqual(ALL_OFF);
  });

  it('the rights do not imply each other', () => {
    expect(platformAccess(held('analytics.view'), true)).toEqual({
      ...ALL_OFF,
      canViewAnalytics: true,
    });
    expect(platformAccess(held('analytics.export'), true)).toEqual({
      ...ALL_OFF,
      canExport: true,
    });
    expect(platformAccess(held('users.manage'), true)).toEqual(ALL_OFF);
  });

  it('payout settings need both settings.manage and payouts.approve', () => {
    expect(platformAccess(held('settings.manage'), true).canChangePayoutSettings).toBe(false);
    expect(platformAccess(held('payouts.approve'), true).canChangePayoutSettings).toBe(false);
    expect(
      platformAccess(held('settings.manage', 'payouts.approve'), true).canChangePayoutSettings
    ).toBe(true);
  });
});

describe('holdsAny', () => {
  it('is true when one of the codes is held', () => {
    expect(
      holdsAny(held('notifications.broadcast'), ['notifications.manage', 'notifications.broadcast'])
    ).toBe(true);
  });
  it('is false when none is held, or when the list is empty', () => {
    expect(holdsAny(held('orders.view'), ['notifications.manage'])).toBe(false);
    expect(holdsAny(held('orders.view'), [])).toBe(false);
  });
});
