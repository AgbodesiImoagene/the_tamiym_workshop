import { expect } from '@playwright/test';
import { test } from '../fixtures/test';
import { assertVisibleControlsEnabled } from '../fixtures/interactions';

const PAGE_SIZE = 10;

test.describe('Admin products list @comprehensive @admin', () => {
  test('toolbar leads to new product and new category, with category tabs', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/catalog/products');
    const toolbar = adminPage.getByRole('toolbar', { name: 'Product list tools' });
    await expect(toolbar.getByRole('link', { name: 'New product' })).toBeVisible();
    await expect(toolbar.getByRole('link', { name: 'New category' })).toBeVisible();
    await expect(adminPage.getByRole('link', { name: 'Categories', exact: true })).toBeVisible();

    await toolbar.getByRole('link', { name: 'New category' }).click();
    await expect(adminPage).toHaveURL(/\/admin\/catalog\/categories\?new=1/);
    await expect(adminPage.getByRole('button', { name: 'Create category' })).toBeVisible();
    await expect(adminPage.getByRole('link', { name: 'Products', exact: true })).toBeVisible();
    await assertVisibleControlsEnabled(adminPage.locator('main'));
  });

  test('search, status filter and clear filters', async ({ adminPage }) => {
    await adminPage.goto('/admin/catalog/products');
    const count = adminPage.getByTestId('product-count');
    await expect(count).toContainText(/Showing 1–\d+ of \d+/);

    await adminPage.getByRole('searchbox', { name: 'Search products' }).fill('zzz-no-such-product');
    await expect(adminPage.getByText('No product matches these filters')).toBeVisible();
    await adminPage.getByRole('button', { name: 'Clear filters' }).click();
    await expect(count).toContainText(/Showing 1–\d+ of \d+/);

    await adminPage.getByRole('combobox', { name: 'Status' }).click();
    await adminPage.getByRole('option', { name: 'Archived' }).click();
    const rows = adminPage.getByTestId('product-row');
    const n = await rows.count();
    for (let i = 0; i < n; i += 1) await expect(rows.nth(i)).toContainText('Archived');
  });

  test('pagination moves through pages and stays within bounds', async ({ adminPage }) => {
    await adminPage.goto('/admin/catalog/products');
    const count = adminPage.getByTestId('product-count');
    await expect(count).toContainText(/of \d+/);
    const total = Number(/of (\d+)/.exec((await count.textContent()) ?? '')?.[1]);
    test.skip(total <= PAGE_SIZE, 'needs more than one page of products');

    const rows = adminPage.getByTestId('product-row');
    await expect(rows).toHaveCount(PAGE_SIZE);
    await expect(adminPage.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    const firstOnPage1 = await rows.first().textContent();

    await adminPage.getByRole('button', { name: 'Next page' }).click();
    await expect(count).toContainText(`Showing ${PAGE_SIZE + 1}–`);
    expect(await rows.first().textContent()).not.toBe(firstOnPage1);

    // A search that fits on one page returns to page 1 and hides the pager.
    await adminPage.getByRole('searchbox', { name: 'Search products' }).fill('zzz-no-such-product');
    await expect(adminPage.getByRole('button', { name: 'Next page' })).toHaveCount(0);
  });

  test('the name of a product opens it', async ({ adminPage }) => {
    await adminPage.goto('/admin/catalog/products');
    const first = adminPage.getByTestId('product-row').first();
    await expect(first).toBeVisible();
    await first.getByRole('link', { name: /Edit product/i }).click();
    await expect(adminPage).toHaveURL(/\/admin\/catalog\/products\/[^/]+$/);
  });
});
