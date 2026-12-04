import path from 'node:path';
import { expect, type APIRequestContext } from '@playwright/test';
import { attachStrictPageGuards, authDir, test as base, urls } from '../fixtures/test';
import { createAdminApi, createShippingZone, deleteShippingZone } from '../fixtures/admin-api';

/** TTW-310: the admin zone list shows ten zones at a time, against the real API and database. */
const test = base.extend<{ admin: APIRequestContext }>({
  admin: async ({}, use) => {
    const admin = await createAdminApi();
    await use(admin);
    await admin.dispose();
  },
});

test.describe('Admin zone list pagination @comprehensive @admin', () => {
  test('more than ten zones are split into pages and the admin can move between them', async ({
    browser,
    admin,
  }) => {
    const created: string[] = [];
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    const page = await context.newPage();
    const assertClean = attachStrictPageGuards(page);
    try {
      const stamp = Date.now();
      for (let i = 0; i < 11; i += 1) {
        const zone = await createShippingZone(
          admin,
          `TTW-310 zone ${stamp} ${String(i).padStart(2, '0')}`
        );
        created.push(zone.id);
      }

      await page.goto('/admin/shipping/zones');
      const pager = page.getByRole('navigation', { name: 'Zone list pagination' });
      await expect(pager).toContainText(/Page 1 of \d+/);
      await expect(pager.getByRole('button', { name: 'Previous' })).toBeDisabled();
      await expect(page.getByRole('link', { name: 'Open zone' })).toHaveCount(10);

      await pager.getByRole('button', { name: 'Next' }).click();
      await expect(pager).toContainText(/Page 2 of \d+/);
      await expect(pager.getByRole('button', { name: 'Previous' })).toBeEnabled();
      expect(await page.getByRole('link', { name: 'Open zone' }).count()).toBeGreaterThan(0);

      await pager.getByRole('button', { name: 'Previous' }).click();
      await expect(pager).toContainText(/Page 1 of \d+/);
      assertClean();
    } finally {
      for (const id of created) await deleteShippingZone(admin, id);
      await context.close();
    }
  });
});
