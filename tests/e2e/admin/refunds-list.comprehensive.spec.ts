import { expect } from '@playwright/test';
import { test, attachStrictPageGuards } from '../fixtures/test';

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

  test('the status filter has a Stuck choice, kept in the address, and a settled refund is not stuck (TTW-370)', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/refunds');
    const seeded = adminPage.getByRole('row', { name: /refund_e2e_refunded_order/ });
    await expect(seeded).toBeVisible();
    // The seeded refund is settled: it carries no Stuck badge.
    await expect(seeded.getByText('STUCK', { exact: true })).toHaveCount(0);

    await adminPage.getByLabel('Refund status').selectOption('stuck');
    await expect(adminPage).toHaveURL(/status=stuck/);
    // Nothing settled is ever stuck, however old.
    await expect(seeded).toHaveCount(0);

    await adminPage.getByLabel('Refund status').selectOption('ALL');
    await expect(adminPage).not.toHaveURL(/status=/);
    await expect(seeded).toBeVisible();

    // A status the list does not offer is dropped from the address: the list loads, no error.
    await adminPage.goto('/admin/refunds?status=MADE_UP');
    await expect(seeded).toBeVisible();
    await expect(adminPage.getByLabel('Refund status')).toHaveValue('ALL');
  });

  test('the reason filter keeps the seeded refund only under its own reason (TTW-369)', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/refunds');
    const seeded = adminPage.getByRole('row', { name: /refund_e2e_refunded_order/ });
    await expect(seeded).toBeVisible();

    // The seeded refund has no reason code in its column and none in its text: it has no reason.
    await adminPage.getByLabel('Reason', { exact: true }).selectOption('ADMIN_GOODWILL');
    await expect(adminPage).toHaveURL(/reasonCode=ADMIN_GOODWILL/);
    await expect(adminPage.getByText('No refunds match these filters')).toBeVisible();

    await adminPage.getByLabel('Reason', { exact: true }).selectOption('ALL');
    await expect(adminPage).not.toHaveURL(/reasonCode=/);
    await expect(seeded).toBeVisible();

    // A reason the API does not know is dropped from the address: no error, the list loads.
    await adminPage.goto('/admin/refunds?reasonCode=MADE_UP');
    await expect(seeded).toBeVisible();
    await expect(adminPage.getByLabel('Reason', { exact: true })).toHaveValue('ALL');
  });

  test('the period filter runs on the server, shows a clear message for a reversed period and ignores a bad day (TTW-371)', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/refunds');
    const seeded = adminPage.getByRole('row', { name: /refund_e2e_refunded_order/ });
    await expect(seeded).toBeVisible();

    // A period in the far future holds no refund; the address keeps it and the page resets.
    await adminPage.getByLabel('From', { exact: true }).fill('2099-01-01');
    await expect(adminPage).toHaveURL(/from=2099-01-01/);
    await expect(adminPage.getByText('No refunds match these filters')).toBeVisible();

    // A period in the far past, ending before the refund.
    await adminPage.getByLabel('From', { exact: true }).fill('');
    await expect(adminPage).not.toHaveURL(/from=/);
    await adminPage.getByLabel('To', { exact: true }).fill('2000-01-01');
    await expect(adminPage).toHaveURL(/to=2000-01-01/);
    await expect(adminPage).not.toHaveURL(/from=/);
    await expect(adminPage.getByText('No refunds match these filters')).toBeVisible();

    // Clearing both gives the seeded refund back.
    await adminPage.getByLabel('To', { exact: true }).fill('');
    await expect(seeded).toBeVisible();

    // A reversed period is explained and sends no request that would fail.
    await adminPage.goto('/admin/refunds?from=2026-03-11&to=2026-03-10');
    await expect(
      adminPage.getByRole('alert').filter({ hasText: 'The first day must be on or before' })
    ).toBeVisible();

    // A day the API would refuse is ignored: the list still loads, with no error.
    await adminPage.goto('/admin/refunds?from=2026-02-30&to=yesterday');
    await expect(seeded).toBeVisible();
    await expect(adminPage.getByLabel('From', { exact: true })).toHaveValue('');
  });

  test('a row opens the refund detail, which keeps the list filters on the way back (TTW-368)', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/refunds?status=SUCCEEDED');
    const row = adminPage.getByRole('row', { name: /refund_e2e_refunded_order/ });
    await expect(row).toBeVisible();

    // The whole row is clickable; a click on the cell text, not on a link, opens the detail.
    await row.getByText('Customer requested a size correction').click();
    await expect(adminPage).toHaveURL(/\/admin\/refunds\/e2e-refund-refunded-order\?from=/);
    await expect(adminPage.getByRole('heading', { name: 'Refund detail', level: 1 })).toBeVisible();

    await expect(adminPage.getByText('refund_e2e_refunded_order')).toBeVisible();
    await expect(adminPage.getByText('Customer requested a size correction')).toBeVisible();
    await expect(adminPage.getByText('No reason code')).toBeVisible();
    await expect(adminPage.getByText('This is the only refund of the order.')).toBeVisible();
    await expect(adminPage.getByRole('link', { name: 'e2e-order-refunded' })).toHaveAttribute(
      'href',
      '/admin/orders/e2e-order-refunded'
    );

    await adminPage.getByRole('link', { name: 'Back to refunds' }).click();
    await expect(adminPage).toHaveURL(/\/admin\/refunds\?status=SUCCEEDED/);
    await expect(adminPage.getByLabel('Refund status')).toHaveValue('SUCCEEDED');
  });

  test('the Details link of a row opens the same refund (keyboard path)', async ({ adminPage }) => {
    await adminPage.goto('/admin/refunds');
    await adminPage
      .getByRole('link', { name: /Details of refund e2e-refund-refunded-order/ })
      .click();
    await expect(adminPage).toHaveURL(/\/admin\/refunds\/e2e-refund-refunded-order/);
  });

  test('an unknown refund says so and leads back to the list (TTW-368)', async ({ context }) => {
    const page = await context.newPage();
    const assertClean = attachStrictPageGuards(page, {
      // The 404 of the unknown refund is the point of this test.
      allowConsoleError: (message) =>
        message.text().includes('status of 404') &&
        message.location().url.includes('/v1/admin/refunds/no-such-refund'),
    });
    await page.goto('/admin/refunds/no-such-refund');
    await expect(page.getByRole('heading', { name: 'Refund not found' })).toBeVisible();
    await page.getByRole('link', { name: 'Back to refunds' }).click();
    await expect(page).toHaveURL(/\/admin\/refunds$/);
    assertClean();
  });

  test('a "from" that is not a query string cannot send the admin elsewhere (TTW-368)', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/refunds/e2e-refund-refunded-order?from=%2F%2Fevil.example%2Fx');
    const back = adminPage.getByRole('link', { name: 'Back to refunds' });
    await expect(back).toHaveAttribute('href', /^\/admin\/refunds(\?|$)/);
  });
});
