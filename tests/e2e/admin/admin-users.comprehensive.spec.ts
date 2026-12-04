import { expect, e2eUsers, test } from '../fixtures/test';
import type { Page } from '@playwright/test';

/**
 * TTW-313: the Users page lists customers and organisers, never admins.
 * It never confirms a promotion: a role change revokes the target's sessions, which would break
 * specs sharing the seeded accounts.
 */
async function search(page: Page, text: string) {
  await page.getByLabel('Search', { exact: true }).fill(text);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
}

test.describe('Admin users @comprehensive @admin', () => {
  test('finds a customer and an organiser by email, but never an admin', async ({ adminPage }) => {
    await adminPage.goto('/admin/users');
    await expect(adminPage.getByRole('heading', { name: 'Users', level: 1 })).toBeVisible();

    await search(adminPage, e2eUsers.customer.email);
    const customerRow = adminPage.getByRole('row').filter({ hasText: e2eUsers.customer.email });
    await expect(customerRow).toBeVisible();
    await expect(customerRow.getByText('Customer', { exact: true })).toBeVisible();

    await search(adminPage, e2eUsers.organiser.email);
    const organiserRow = adminPage.getByRole('row').filter({ hasText: e2eUsers.organiser.email });
    await expect(organiserRow.getByText('Organizer', { exact: true })).toBeVisible();
    await expect(organiserRow.getByRole('button', { name: 'Make organizer' })).toHaveCount(0);

    await search(adminPage, e2eUsers.admin.email);
    await expect(adminPage.getByText('No account matches these filters.')).toBeVisible();
  });

  test('the role filter narrows the list', async ({ adminPage }) => {
    await adminPage.goto('/admin/users');
    await search(adminPage, e2eUsers.organiser.email);
    await expect(
      adminPage.getByRole('row').filter({ hasText: e2eUsers.organiser.email })
    ).toBeVisible();

    await adminPage.getByRole('combobox', { name: 'Role' }).click();
    await adminPage.getByRole('option', { name: 'Customers' }).click();
    await expect(adminPage.getByText('No account matches these filters.')).toBeVisible();

    await adminPage.getByRole('combobox', { name: 'Role' }).click();
    await adminPage.getByRole('option', { name: 'Organizers' }).click();
    await expect(
      adminPage.getByRole('row').filter({ hasText: e2eUsers.organiser.email })
    ).toBeVisible();
  });

  test('the list is paged with Previous and Next', async ({ adminPage }) => {
    await adminPage.goto('/admin/users');
    const pager = adminPage.getByRole('navigation', { name: 'Users pagination' });
    await expect(pager).toContainText(/Page 1 of \d+/);
    await expect(pager.getByRole('button', { name: 'Previous' })).toBeDisabled();
  });

  test('making an organiser needs a reason of at least 10 characters; Cancel changes nothing', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/users');
    await search(adminPage, e2eUsers.customer.email);
    const row = adminPage.getByRole('row').filter({ hasText: e2eUsers.customer.email });
    await row.getByRole('button', { name: 'Make organizer' }).click();

    const confirm = row.getByRole('button', { name: 'Confirm' });
    const reason = row.getByLabel(`Reason for making ${e2eUsers.customer.email} an organizer`);
    await expect(confirm).toBeDisabled();
    await reason.fill('too short');
    await expect(confirm).toBeDisabled();
    await reason.fill('Verified by phone, runs a local club.');
    await expect(confirm).toBeEnabled();

    await row.getByRole('button', { name: 'Cancel' }).click();
    await expect(reason).toHaveCount(0);
    await expect(row.getByText('Customer', { exact: true })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Make organizer' })).toBeVisible();
  });
});
