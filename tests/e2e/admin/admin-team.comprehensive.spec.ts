import { expect, e2eUsers, test } from '../fixtures/test';

/**
 * TTW-312: the Admin team page lists admins only. These checks never change a role:
 * a role change revokes the target's sessions, which would break specs sharing seeded accounts.
 */
test.describe('Admin team @comprehensive @admin', () => {
  test('lists admins only and protects the signed-in admin row', async ({ adminPage }) => {
    await adminPage.goto('/admin/team');
    await expect(adminPage.getByRole('heading', { name: 'Admin team', level: 1 })).toBeVisible();

    const adminsTable = adminPage.getByRole('table');
    await expect(adminsTable.getByText(e2eUsers.admin.email)).toBeVisible();
    await expect(adminsTable.getByText(e2eUsers.customer.email)).toHaveCount(0);
    await expect(adminsTable.getByText(e2eUsers.organiser.email)).toHaveCount(0);

    const ownRow = adminsTable.getByRole('row').filter({ hasText: e2eUsers.admin.email });
    await expect(ownRow.getByText('(you)')).toBeVisible();
    await expect(ownRow.getByRole('button', { name: 'Remove admin access' })).toHaveCount(0);
  });

  test('add an admin asks for confirmation and Cancel changes nothing', async ({ adminPage }) => {
    await adminPage.goto('/admin/team');
    await adminPage.getByLabel('Search accounts').fill(e2eUsers.customer.email);
    await adminPage.getByRole('button', { name: 'Search', exact: true }).click();

    const candidate = adminPage.getByRole('listitem').filter({ hasText: e2eUsers.customer.email });
    await expect(candidate).toBeVisible();
    await candidate.getByRole('button', { name: 'Make admin' }).click();
    await expect(candidate.getByRole('button', { name: 'Confirm' })).toBeVisible();
    await candidate.getByRole('button', { name: 'Cancel' }).click();
    await expect(candidate.getByRole('button', { name: 'Make admin' })).toBeVisible();

    await expect(adminPage.getByRole('table').getByText(e2eUsers.customer.email)).toHaveCount(0);
  });

  test('searching for an admin does not offer them as a candidate', async ({ adminPage }) => {
    await adminPage.goto('/admin/team');
    await adminPage.getByLabel('Search accounts').fill(e2eUsers.admin.email);
    await adminPage.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(adminPage.getByText('No non-admin account matches this search.')).toBeVisible();
  });
});
