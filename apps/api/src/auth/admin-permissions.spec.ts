import {
  ADMIN_MANAGER_ROLE_ID,
  ADMIN_PERMISSION_CODES,
  SUPER_ADMIN_ROLE_ID,
  SYSTEM_ADMIN_ROLES,
  hasPermission,
  isAdminPermission,
  missingPermissions,
} from './admin-permissions';

describe('admin permissions (TTW-317)', () => {
  it('uses unique area.action codes', () => {
    expect(new Set(ADMIN_PERMISSION_CODES).size).toBe(
      ADMIN_PERMISSION_CODES.length,
    );
    for (const code of ADMIN_PERMISSION_CODES) {
      expect(code).toMatch(/^[a-z]+\.[a-z_]+$/);
    }
  });

  it('gives Super admin every permission', () => {
    const superAdmin = SYSTEM_ADMIN_ROLES.find(
      (r) => r.id === SUPER_ADMIN_ROLE_ID,
    );
    expect([...(superAdmin?.permissions ?? [])].sort()).toEqual(
      [...ADMIN_PERMISSION_CODES].sort(),
    );
  });

  it('never lets Admin manager edit roles or users', () => {
    const manager = SYSTEM_ADMIN_ROLES.find(
      (r) => r.id === ADMIN_MANAGER_ROLE_ID,
    );
    expect(manager?.permissions).toEqual([
      'admins.invite',
      'admins.manage',
      'admins.reset_mfa',
      'admins.view',
    ]);
  });

  it('knows the seven TTW-326 codes: Super admin holds all, Admin manager only admins.view', () => {
    const codes = [
      'analytics.view',
      'analytics.export',
      'notifications.manage',
      'notifications.broadcast',
      'settings.manage',
      'users.view',
      'admins.view',
    ];
    for (const code of codes) {
      expect(isAdminPermission(code)).toBe(true);
      const holders = SYSTEM_ADMIN_ROLES.filter((r) =>
        (r.permissions as readonly string[]).includes(code),
      ).map((r) => r.id);
      expect(holders).toEqual(
        code === 'admins.view'
          ? [SUPER_ADMIN_ROLE_ID, ADMIN_MANAGER_ROLE_ID]
          : [SUPER_ADMIN_ROLE_ID],
      );
    }
  });

  it('knows shipping.manage (TTW-324) and gives it to Super admin only', () => {
    expect(isAdminPermission('shipping.manage')).toBe(true);
    const holders = SYSTEM_ADMIN_ROLES.filter((r) =>
      (r.permissions as readonly string[]).includes('shipping.manage'),
    ).map((r) => r.id);
    expect(holders).toEqual([SUPER_ADMIN_ROLE_ID]);
  });

  it('knows campaigns.review and moderation.manage (TTW-325) and gives them to Super admin only', () => {
    for (const code of ['campaigns.review', 'moderation.manage']) {
      expect(isAdminPermission(code)).toBe(true);
      const holders = SYSTEM_ADMIN_ROLES.filter((r) =>
        (r.permissions as readonly string[]).includes(code),
      ).map((r) => r.id);
      expect(holders).toEqual([SUPER_ADMIN_ROLE_ID]);
    }
  });

  it('only accepts known codes', () => {
    expect(isAdminPermission('admins.invite')).toBe(true);
    expect(isAdminPermission('billing.delete')).toBe(false);
    expect(isAdminPermission('toString')).toBe(false);
    expect(isAdminPermission(42)).toBe(false);
  });

  it('hasPermission works on sets and arrays', () => {
    expect(hasPermission(new Set(['admins.invite']), 'admins.invite')).toBe(
      true,
    );
    expect(hasPermission([], 'admins.invite')).toBe(false);
  });

  it('missingPermissions lists what the actor lacks (anti-escalation)', () => {
    const held = new Set(['admins.invite']);
    expect(missingPermissions(held, ['admins.invite'])).toEqual([]);
    expect(missingPermissions(held, ['admins.invite', 'roles.manage'])).toEqual(
      ['roles.manage'],
    );
  });
});
