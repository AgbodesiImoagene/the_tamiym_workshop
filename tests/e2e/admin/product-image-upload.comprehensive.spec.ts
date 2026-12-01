import { expect, test } from '../fixtures/test';

/**
 * TTW-298 — a file chosen in "Catalog media" is uploaded and shows as an image row, with no CSRF
 * error. Each run works on a new product so the seeded catalogue is left untouched.
 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test.describe('Admin product image upload @comprehensive @admin', () => {
  test('a chosen file is uploaded and shows as an image row', async ({ adminPage }) => {
    const alerts: string[] = [];
    adminPage.on('dialog', (dialog) => {
      alerts.push(dialog.message());
      void dialog.dismiss();
    });

    await adminPage.goto('/admin/catalog/products/new');
    await adminPage.locator('#np-name').fill(`TTW-298 upload ${Date.now()}`);
    await adminPage.getByRole('button', { name: 'Create product' }).click();
    await expect(adminPage).toHaveURL(/\/admin\/catalog\/products\/(?!new)[^/]+$/);

    const media = adminPage.locator('[data-slot="card"]').filter({ hasText: 'Catalog media' });
    await expect(media.getByText('No images yet.')).toBeVisible();

    const uploaded = adminPage.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && /\/images\/upload$/.test(response.url())
    );
    await media
      .locator('input[type="file"]')
      .setInputFiles({ name: 'ttw-298.png', mimeType: 'image/png', buffer: PNG });
    const response = await uploaded;

    expect(response.status()).toBe(201);
    await expect(media.getByRole('combobox', { name: 'Image variant' })).toBeVisible();
    await expect(media.getByText('No images yet.')).toHaveCount(0);
    expect(alerts).toEqual([]);
  });

  test('a queued import says so, and its row says it has no picture yet', async ({ adminPage }) => {
    await adminPage.goto('/admin/catalog/products/new');
    await adminPage.locator('#np-name').fill(`TTW-298 import ${Date.now()}`);
    await adminPage.getByRole('button', { name: 'Create product' }).click();
    await expect(adminPage).toHaveURL(/\/admin\/catalog\/products\/(?!new)[^/]+$/);

    const media = adminPage.locator('[data-slot="card"]').filter({ hasText: 'Catalog media' });
    await media.getByPlaceholder('https://…').fill('https://example.com/ttw-298.png');
    await media.getByRole('button', { name: 'Queue import' }).click();

    await expect(media.getByRole('status')).toContainText('Import queued');
    await expect(media.getByText('No picture yet')).toBeVisible();
    await expect(media.getByPlaceholder('https://…')).toHaveValue('');
  });
});
