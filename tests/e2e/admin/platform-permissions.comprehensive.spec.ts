import { expect, test } from '../fixtures/test';

/**
 * TTW-326: figures and CSV files, notifications, site settings and the user list each need their
 * own right. The seeded Admin manager holds none of them (only `admins.view` among the new rights):
 * it sees no Users, Notifications or Settings entry, no figures or CSV buttons on the overview, is
 * told it has no access by URL, and still reads the Admin team. The seeded Super admin keeps
 * everything. The API refusals (403 on every guarded route, payout fields of the site settings) are
 * covered by `apps/api/test/admin-platform-permissions.e2e-spec.ts`.
 */
test.describe('Admin platform permissions @comprehensive @admin', () => {
  test('an Admin manager has no Users, Notifications or Settings entry, and keeps Admin team (TTW-326)', async ({
    adminManagerPage,
  }) => {
    await adminManagerPage.goto('/admin/team');
    await expect(adminManagerPage.getByRole('link', { name: /^Admin team/ })).toBeVisible();
    for (const name of [/^Users/, /^Notifications/, /^Settings/]) {
      await expect(adminManagerPage.getByRole('link', { name })).toHaveCount(0);
    }
    // The admin list itself needs `admins.view`, which the Admin manager holds.
    await expect(adminManagerPage.getByTestId('admins-no-access')).toHaveCount(0);
    await expect(adminManagerPage.getByRole('tab', { name: 'Admins' })).toBeVisible();
  });

  test('an Admin manager sees no figures and no CSV button on the overview (TTW-326)', async ({
    adminManagerPage,
  }) => {
    await adminManagerPage.goto('/admin');
    await expect(
      adminManagerPage.getByRole('heading', { name: 'Operations overview' })
    ).toBeVisible();
    await expect(adminManagerPage.getByText('Overview period & exports')).toHaveCount(0);
    await expect(adminManagerPage.getByText('Financial posture')).toHaveCount(0);
    await expect(adminManagerPage.getByText('Total orders')).toHaveCount(0);
    await expect(adminManagerPage.getByRole('button', { name: /CSV/ })).toHaveCount(0);
  });

  test('an Admin manager is told there is no access to settings, users and notifications by URL (TTW-326)', async ({
    adminManagerPage,
  }) => {
    for (const path of ['/admin/settings/site', '/admin/users', '/admin/notifications/failed']) {
      await adminManagerPage.goto(path);
      await expect(adminManagerPage.getByTestId('no-access')).toBeVisible();
    }
    await adminManagerPage.goto('/admin/notifications');
    await expect(adminManagerPage.getByTestId('no-access')).toBeVisible();
    await expect(adminManagerPage.getByText('Notification routes', { exact: true })).toHaveCount(0);
    await expect(adminManagerPage.getByText('Broadcast email', { exact: true })).toHaveCount(0);
  });

  test('a Super admin keeps every entry, the figures, and editable payout settings (TTW-326)', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin');
    for (const name of [/^Users/, /^Notifications/, /^Settings/, /^Admin team/]) {
      await expect(adminPage.getByRole('link', { name })).toBeVisible();
    }
    await expect(adminPage.getByText('Overview period & exports')).toBeVisible();
    await expect(adminPage.getByText('Total orders')).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Download campaigns CSV' })).toBeVisible();

    await adminPage.goto('/admin/settings/site');
    await expect(adminPage.getByLabel('Payout cadence (days)')).toBeEditable();
    await expect(adminPage.getByTestId('payout-fields-read-only')).toHaveCount(0);

    await adminPage.goto('/admin/notifications');
    await expect(adminPage.getByText('Notification routes', { exact: true })).toBeVisible();
    await expect(adminPage.getByText('Broadcast email', { exact: true })).toBeVisible();
    await adminPage.goto('/admin/users');
    await expect(adminPage.getByTestId('no-access')).toHaveCount(0);
  });
});
