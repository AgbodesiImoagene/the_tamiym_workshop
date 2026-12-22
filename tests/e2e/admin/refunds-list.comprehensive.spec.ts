import { expect } from '@playwright/test';
import { test } from '../fixtures/test';

/**
 * TTW-367: the admin "Refunds" page lists the refunds of every order from the real API.
 * It reads the refund of the seeded refunded order and changes nothing.
 */
test.describe('Admin refunds list @comprehensive @admin', () => {
  test('the menu leads to the refund list, which shows the seeded refund with its order link', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin');
    // The Orders entry also says "Refunds and status": anchor on the entry's own name.
    await adminPage.getByRole('link', { name: /^Refunds Follow customer refunds/ }).click();
    await expect(adminPage).toHaveURL(/\/admin\/refunds/);
    await expect(adminPage.getByRole('heading', { name: 'Refunds', level: 1 })).toBeVisible();

    const row = adminPage.getByRole('row', { name: /refund_e2e_refunded_order/ });
    await expect(row).toBeVisible();
    await expect(row).toContainText('Customer requested a size correction');
    await expect(row).toContainText('SUCCEEDED');

    await row.getByRole('link', { name: /e2e-order-refunded/ }).click();
    await expect(adminPage).toHaveURL(/\/admin\/orders\/e2e-order-refunded/);
  });

  test('the status filter and the search run on the server, and reset the page', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/refunds?page=1');
    const pager = adminPage.getByRole('navigation', { name: 'Refunds pagination' });
    await expect(pager).toBeVisible();

    await adminPage.getByLabel('Refund status').selectOption('FAILED');
    await expect(adminPage).toHaveURL(/status=FAILED/);
    await expect(adminPage).not.toHaveURL(/page=/);
    await expect(adminPage.getByRole('row', { name: /refund_e2e_refunded_order/ })).toHaveCount(0);

    await adminPage.getByLabel('Refund status').selectOption('ALL');
    await adminPage.getByLabel('Customer or order').fill('refund_e2e_refunded_order');
    await expect(adminPage.getByRole('row', { name: /refund_e2e_refunded_order/ })).toBeVisible();

    await adminPage.getByLabel('Customer or order').fill('no-such-refund-anywhere');
    await expect(adminPage.getByText('No refunds match these filters')).toBeVisible();
  });
});
