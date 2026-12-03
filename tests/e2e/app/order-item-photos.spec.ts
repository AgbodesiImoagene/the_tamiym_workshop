import { expect } from '@playwright/test';
import { test } from '../fixtures/test';
import { E2E_ORDER_PROCESSING_ID } from '../fixtures/seed-data';

/**
 * TTW-306 — the customer order page shows the photo of each ordered product.
 *
 * The seeded hoodie has a photo shared by all its variants, so the item of the seeded order shows
 * it as a picture named after the product and the variant.
 */
test.describe('Customer sees the product photos of an order @app @journey', () => {
  test('an ordered item shows the photo of its product', async ({ customerPage }) => {
    await customerPage.goto(`/dashboard/orders/${E2E_ORDER_PROCESSING_ID}`);
    await expect(customerPage.getByRole('heading', { name: 'Items' })).toBeVisible();
    const photo = customerPage.getByTestId('order-item-photo').first();
    await expect(photo).toBeVisible();
    await expect(photo.getByRole('img')).toBeVisible();
  });
});
