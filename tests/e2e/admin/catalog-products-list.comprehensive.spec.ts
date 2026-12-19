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
    await expect(adminPage).toHaveURL(/\/admin\/catalog\/categories$/);
    await expect(adminPage.getByRole('button', { name: 'Create category' })).toBeVisible();
    await expect(adminPage.getByRole('link', { name: 'Products', exact: true })).toBeVisible();
    await assertVisibleControlsEnabled(adminPage.locator('main'));
  });

  test('search, status and category filters narrow the list', async ({ adminPage }) => {
    await adminPage.goto('/admin/catalog/products');
    const count = adminPage.getByRole('navigation', { name: 'Products pagination' });
    await expect(count).toContainText(/1–\d+ of \d+ products?/);
    const total = Number(/of (\d+)/.exec((await count.textContent()) ?? '')?.[1]);

    // Search: a single product, matched by slug.
    await adminPage.getByRole('searchbox', { name: 'Search products' }).fill('bulk-item-03-e2e');
    await expect(count).toContainText('1–1 of 1 product');
    await expect(adminPage.getByTestId('product-row')).toHaveCount(1);
    await adminPage.getByRole('searchbox', { name: 'Search products' }).fill('zzz-no-such-product');
    await expect(adminPage.getByText('No product matches these filters')).toBeVisible();
    await adminPage.getByRole('button', { name: 'Clear filters' }).click();
    await expect(count).toContainText(`of ${total}`);

    // Status: none of the seeded bulk products is archived, so Archived plus their slug matches
    // nothing. (Other specs and journeys may leave archived products of their own in the shared
    // database, so "Archived alone is empty" is not a fact this test can rely on.)
    const search = adminPage.getByRole('searchbox', { name: 'Search products' });
    await search.fill('bulk-item');
    await adminPage.getByRole('combobox', { name: 'Status' }).click();
    await adminPage.getByRole('option', { name: 'Archived' }).click();
    await expect(adminPage.getByText('No product matches these filters')).toBeVisible();
    await search.fill('');
    await adminPage.getByRole('combobox', { name: 'Status' }).click();
    await adminPage.getByRole('option', { name: 'Active' }).click();
    const rows = adminPage.getByTestId('product-row');
    await expect(rows.first()).toBeVisible();
    for (let i = 0; i < (await rows.count()); i += 1) {
      await expect(rows.nth(i)).toContainText('Active');
    }

    // Category: only the "Bulk Catalogue" products remain.
    await adminPage.getByRole('combobox', { name: 'Status' }).click();
    await adminPage.getByRole('option', { name: 'All statuses' }).click();
    await adminPage.getByRole('combobox', { name: 'Category' }).click();
    await adminPage.getByRole('option', { name: 'Bulk Catalogue' }).click();
    await expect(count).toContainText(/of \d+ products?/);
    for (let i = 0; i < (await rows.count()); i += 1) {
      await expect(rows.nth(i)).toContainText('Bulk Catalogue');
    }
    await expect(rows.first()).toContainText('Bulk');
  });

  test('pagination moves through pages and stays within bounds', async ({ adminPage }) => {
    await adminPage.goto('/admin/catalog/products');
    const count = adminPage.getByRole('navigation', { name: 'Products pagination' });
    await expect(count).toContainText(/of \d+/);
    const total = Number(/of (\d+)/.exec((await count.textContent()) ?? '')?.[1]);
    test.skip(total <= PAGE_SIZE, 'needs more than one page of products');
    const lastPage = Math.ceil(total / PAGE_SIZE);

    const rows = adminPage.getByTestId('product-row');
    const next = adminPage.getByRole('button', { name: 'Next', exact: true });
    await expect(rows).toHaveCount(PAGE_SIZE);
    await expect(adminPage.getByRole('button', { name: 'Previous', exact: true })).toBeDisabled();
    const firstOnPage1 = await rows.first().textContent();

    await next.click();
    await expect(count).toContainText(`${PAGE_SIZE + 1}–`);
    expect(await rows.first().textContent()).not.toBe(firstOnPage1);

    // Last page: Next is disabled and the range ends at the total.
    for (let page = 2; page < lastPage; page += 1) await next.click();
    await expect(adminPage.getByText(`Page ${lastPage} of ${lastPage}`)).toBeVisible();
    await expect(next).toBeDisabled();
    await expect(count).toContainText(`–${total} of ${total}`);

    // A filter that still spans several pages sends the reader back to page 1.
    await adminPage.getByRole('searchbox', { name: 'Search products' }).fill('bulk-item');
    await expect(adminPage.getByText(new RegExp(`Page 1 of \\d+`))).toBeVisible();
    await expect(count).toContainText('1–');

    // A search that fits on one page leaves Next disabled.
    await adminPage.getByRole('searchbox', { name: 'Search products' }).fill('bulk-item-03-e2e');
    await expect(count).toContainText('Page 1 of 1');
    await expect(next).toBeDisabled();
  });

  test('a product opens from its row', async ({ adminPage }) => {
    await adminPage.goto('/admin/catalog/products');
    const first = adminPage.getByTestId('product-row').first();
    await expect(first).toBeVisible();
    await first.getByRole('link', { name: /Edit product/i }).click();
    await expect(adminPage).toHaveURL(/\/admin\/catalog\/products\/[^/]+$/);
  });
});
