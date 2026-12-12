import { createAdminApi } from '../fixtures/admin-api';
import { expect, test } from '../fixtures/test';

/**
 * TTW-334: the admin activity journal. The API rules (permission, readable families, masking,
 * paging) are covered by `apps/api/test/admin-activity-journal.e2e-spec.ts`; these journeys check
 * what a Super admin and an Admin manager see in the console, with real seeded accounts.
 */
test.describe('Admin activity journal @comprehensive @admin', () => {
  test('a Super admin finds a change in the journal and reads its values', async ({
    adminPage,
  }) => {
    const admin = await createAdminApi();
    const roleName = `PW journal ${Date.now()}`;
    let roleId: string | undefined;
    try {
      const created = await admin.post('admin/roles', {
        data: { name: roleName, permissions: ['admins.invite'] },
      });
      expect(created.status(), await created.text()).toBe(201);
      roleId = ((await created.json()) as { id: string }).id;

      await adminPage.goto('/admin/activity-log');
      await expect(adminPage.getByRole('link', { name: /Activity journal/ })).toBeVisible();
      await expect(adminPage.getByTestId('activity-list')).toBeVisible();

      const row = adminPage
        .getByTestId('activity-row')
        .filter({ hasText: 'Role created' })
        .filter({ hasText: roleId.slice(0, 8) });
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: /^Open Role created/ }).click();

      const drawer = adminPage.getByRole('dialog');
      await expect(drawer.getByText('Role created').first()).toBeVisible();
      await expect(drawer.getByTestId('activity-changes')).toContainText('name');
      await expect(drawer.getByTestId('activity-changes')).toContainText(roleName);
      // The IP address and the device are never shown.
      await expect(drawer).not.toContainText(/Mozilla|Chrome|::1|127\.0\.0\.1/);

      await drawer
        .getByRole('button', { name: /^Show only this/ })
        .last()
        .click();
      await expect(adminPage.getByTestId('activity-narrow')).toContainText('History of');
      await expect(adminPage.getByTestId('activity-row')).not.toHaveCount(0);
      await adminPage.getByRole('button', { name: 'Clear' }).click();
      await expect(adminPage.getByTestId('activity-narrow')).toHaveCount(0);
    } finally {
      if (roleId) await admin.delete(`admin/roles/${roleId}`);
      await admin.dispose();
    }
  });

  test('the area and date filters narrow the list, and an empty result says so', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/activity-log');
    await expect(adminPage.getByTestId('activity-list')).toBeVisible();

    await adminPage.getByLabel('From').fill('2099-01-01');
    await adminPage.getByLabel('To').fill('2099-01-02');
    await adminPage.getByRole('button', { name: 'Apply' }).click();
    await expect(adminPage.getByText('No activity found')).toBeVisible();

    await adminPage.getByLabel('To').fill('2098-01-01');
    await adminPage.getByRole('button', { name: 'Apply' }).click();
    await expect(
      adminPage.getByRole('alert').filter({ hasText: 'The start date must be on or before' })
    ).toBeVisible();

    await adminPage.getByRole('button', { name: 'Reset' }).click();
    await expect(adminPage.getByTestId('activity-row').first()).toBeVisible();
  });

  test('an Admin manager has no journal entry in the menu and gets a no-access page', async ({
    adminManagerPage,
  }) => {
    await adminManagerPage.goto('/admin/team');
    await expect(adminManagerPage.getByRole('button', { name: 'Invite an admin' })).toBeVisible();
    await expect(adminManagerPage.getByRole('link', { name: /Activity journal/ })).toHaveCount(0);

    await adminManagerPage.goto('/admin/activity-log');
    await expect(adminManagerPage.getByTestId('activity-no-access')).toBeVisible();
    await expect(adminManagerPage.getByTestId('activity-row')).toHaveCount(0);
  });
});
