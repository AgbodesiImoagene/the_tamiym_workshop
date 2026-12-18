import path from 'node:path';
import { expect, type APIRequestContext } from '@playwright/test';
import { attachStrictPageGuards, authDir, test as base, urls } from '../fixtures/test';
import { createAdminApi } from '../fixtures/admin-api';

/** TTW-346: the admin discount list shows ten discounts at a time, against the real API and database. */
const test = base.extend<{ admin: APIRequestContext }>({
  admin: async ({}, use) => {
    const admin = await createAdminApi();
    await use(admin);
    await admin.dispose();
  },
});

test.describe('Admin discount list pagination @comprehensive @admin', () => {
  test('more than ten discounts are split into pages and an edit started on page 2 survives', async ({
    browser,
    admin,
  }) => {
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    const page = await context.newPage();
    const assertClean = attachStrictPageGuards(page);
    try {
      const stamp = Date.now();
      // INACTIVE discounts never clash with the one-active-per-subject rule.
      for (let i = 0; i < 11; i += 1) {
        const res = await admin.post('admin/discounts', {
          data: {
            code: `TTW346-${stamp}-${String(i).padStart(2, '0')}`,
            type: 'PERCENTAGE',
            scope: 'ORDER',
            status: 'INACTIVE',
            valuePercent: 5,
          },
        });
        expect(res.ok(), await res.text()).toBe(true);
      }

      await page.goto('/admin/pricing/discounts');
      const pager = page.getByRole('navigation', { name: 'Discount list pagination' });
      await expect(pager).toContainText(/Page 1 of \d+/);
      await expect(pager.getByRole('button', { name: 'Previous' })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(10);

      await pager.getByRole('button', { name: 'Next' }).click();
      await expect(pager).toContainText(/Page 2 of \d+/);
      await expect(pager.getByRole('button', { name: 'Previous' })).toBeEnabled();

      // Edit a discount that is only on page 2.
      await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
      await expect(page.getByText('Edit discount', { exact: true })).toBeVisible();
      const code = page.getByLabel('Code', { exact: true });
      await expect(code).toHaveValue(/^TTW346-/);
      const original = await code.inputValue();

      // The edit survives a page change.
      await pager.getByRole('button', { name: 'Previous' }).click();
      await expect(pager).toContainText(/Page 1 of \d+/);
      await expect(page.getByText('Edit discount', { exact: true })).toBeVisible();
      await expect(code).toHaveValue(original);

      // ... and shows the saved value after saving.
      const renamed = `${original}-X`;
      await code.fill(renamed);
      await page.getByRole('button', { name: 'Save discount' }).click();
      await expect(page.getByText('Discount updated.')).toBeVisible();
      await expect(code).toHaveValue(renamed);
      await pager.getByRole('button', { name: 'Next' }).click();
      await expect(page.getByText(renamed, { exact: true })).toBeVisible();
      assertClean();
    } finally {
      await context.close();
    }
  });
});
