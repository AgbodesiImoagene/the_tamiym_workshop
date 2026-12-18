import path from 'node:path';
import { expect, type APIRequestContext } from '@playwright/test';
import { attachStrictPageGuards, authDir, test as base, urls } from '../fixtures/test';
import { createAdminApi } from '../fixtures/admin-api';

/** TTW-348: the admin role list shows ten roles at a time, against the real API and database. */
const test = base.extend<{ admin: APIRequestContext }>({
  admin: async ({}, use) => {
    const admin = await createAdminApi();
    await use(admin);
    await admin.dispose();
  },
});

test.describe('Admin role list pagination @comprehensive @admin', () => {
  test('more than ten roles are split into pages', async ({ browser, admin }) => {
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    const page = await context.newPage();
    const assertClean = attachStrictPageGuards(page);
    const createdIds: string[] = [];
    try {
      const stamp = Date.now();
      for (let i = 0; i < 11; i += 1) {
        const res = await admin.post('admin/roles', {
          data: {
            name: `TTW348 ${stamp} ${String(i).padStart(2, '0')}`,
            description: 'Pagination test',
            permissions: ['admins.invite'],
          },
        });
        expect(res.ok(), await res.text()).toBe(true);
        createdIds.push(((await res.json()) as { id: string }).id);
      }

      await page.goto('/admin/team/roles');
      const pager = page.getByRole('navigation', { name: 'Role list pagination' });
      await expect(pager).toContainText(/Page 1 of \d+/);
      await expect(pager.getByRole('button', { name: 'Previous' })).toBeDisabled();
      await expect(page.getByRole('button', { name: /^(Edit|Delete) TTW348/ })).not.toHaveCount(0);

      await pager.getByRole('button', { name: 'Next' }).click();
      await expect(pager).toContainText(/Page 2 of \d+/);
      await expect(pager.getByRole('button', { name: 'Previous' })).toBeEnabled();
      await expect(pager.getByRole('button', { name: 'Next' })).toBeDisabled();

      await pager.getByRole('button', { name: 'Previous' }).click();
      await expect(pager).toContainText(/Page 1 of \d+/);
      assertClean();
    } finally {
      for (const id of createdIds) await admin.delete(`admin/roles/${id}`);
      await context.close();
    }
  });
});
