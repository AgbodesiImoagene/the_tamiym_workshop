import type { Locator, Page } from '@playwright/test';
import { attachStrictPageGuards, expect, test } from '../fixtures/test';

/**
 * TTW-328 — an admin stock save must not overwrite what happened since the page was
 * loaded. Runs the real admin screen and the real API on a new product, so the seeded
 * catalogue is left untouched.
 *
 * Journey: create a product with one variant, set its stock (the page sends the figure it
 * saw), save only the threshold (no stock figure), then save from a page that went stale
 * because another admin changed the stock: the API answers 409, the screen reloads the
 * current figures and says so. "Reserved by open orders" is read-only throughout.
 * The race against real reservations (checkout, payment, cancel, expiry) is proven by
 * apps/api/test/inventory-admin-update.e2e-spec.ts on real Postgres.
 */
const inventoryRoute = /\/admin\/inventory\/variant\/[^/]+$/;

/**
 * The screen reloads the product and its variants after a save, and resets its fields from
 * them: typing before that ends would be overwritten. Wait for the variants, then for quiet.
 */
async function settledAfterSave(page: Page, variantsReloaded: Promise<unknown>) {
  await variantsReloaded;
  await page.waitForLoadState('networkidle');
}

const variantsReload = (page: Page) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      /\/admin\/products\/[^/]+\/variants$/.test(response.url())
  );

function variantCard(page: Page): Locator {
  return page.locator('[data-slot="card"]').filter({ hasText: 'Variants, prices & stock' });
}

function field(card: Locator, label: string): Locator {
  return card.getByText(label, { exact: true }).locator('..').getByRole('textbox');
}

test.describe('Admin variant stock edit @comprehensive @admin', () => {
  test('sends the figure it saw, refuses a stale page, keeps Reserved read-only', async ({
    context,
  }) => {
    const page = await context.newPage();
    const other = await context.newPage();
    // The browser logs the expected 409 of the inventory route as a console error.
    const allowConflict = (message: { location(): { url: string } }) =>
      inventoryRoute.test(message.location().url);
    const assertClean = attachStrictPageGuards(page, { allowConsoleError: allowConflict });
    const assertOtherClean = attachStrictPageGuards(other, { allowConsoleError: allowConflict });
    try {
      await page.goto('/admin/catalog/products/new');
      await page.locator('#np-name').fill(`TTW-328 stock ${Date.now()}`);
      await page.getByRole('button', { name: 'Create product' }).click();
      await expect(page).toHaveURL(/\/admin\/catalog\/products\/(?!new)[^/]+$/);
      const productUrl = page.url();

      const options = page.locator('[data-slot="card"]').filter({ hasText: 'Options & values' });
      await options.getByPlaceholder('code', { exact: true }).fill('size');
      await options.getByPlaceholder('Name', { exact: true }).fill('Size');
      await options.getByRole('button', { name: 'Add option' }).click();
      const valueName = options.getByPlaceholder('Display name', { exact: true });
      await expect(valueName).toBeVisible();
      await options.getByPlaceholder('code', { exact: true }).first().fill('m');
      await valueName.fill('Medium');
      await options.getByRole('button', { name: 'Add value' }).click();
      await expect(valueName).toHaveValue('');

      const card = variantCard(page);
      const stock = field(card, 'Stock on hand');
      const reserved = field(card, 'Reserved by open orders');
      const threshold = field(card, 'Low-stock threshold');
      await expect(reserved).toHaveAttribute('readonly', '');

      // First save: the variant has no stock row yet, so the page expects 0.
      await stock.fill('10');
      const first = page.waitForRequest(
        (request) => request.method() === 'PATCH' && inventoryRoute.test(request.url())
      );
      const firstResponse = page.waitForResponse(
        (response) => response.request().method() === 'PATCH' && inventoryRoute.test(response.url())
      );
      const firstReload = variantsReload(page);
      await card.getByRole('button', { name: 'Save inventory' }).click();
      const firstBody = (await first).postDataJSON() as Record<string, unknown>;
      expect(firstBody).toMatchObject({ stockOnHand: 10, expectedStockOnHand: 0 });
      expect(firstBody).not.toHaveProperty('reserved');
      expect((await firstResponse).status()).toBe(200);
      // Typing before the reload ends would be overwritten by it.
      await settledAfterSave(page, firstReload);
      await expect(stock).toHaveValue('10');

      // Saving only the threshold sends no stock figure and leaves the stock alone.
      await threshold.fill('3');
      const second = page.waitForRequest(
        (request) => request.method() === 'PATCH' && inventoryRoute.test(request.url())
      );
      const secondResponse = page.waitForResponse(
        (response) => response.request().method() === 'PATCH' && inventoryRoute.test(response.url())
      );
      const secondReload = variantsReload(page);
      await card.getByRole('button', { name: 'Save inventory' }).click();
      const secondBody = (await second).postDataJSON() as Record<string, unknown>;
      expect(secondBody).toEqual({ lowStockThreshold: 3 });
      expect((await secondResponse).status()).toBe(200);
      await settledAfterSave(page, secondReload);
      await expect(stock).toHaveValue('10');
      await expect(threshold).toHaveValue('3');

      // Another admin changes the stock while this page is still open at 10.
      await other.goto(productUrl);
      const otherStock = field(variantCard(other), 'Stock on hand');
      await expect(otherStock).toHaveValue('10');
      await otherStock.fill('20');
      const otherSaved = other.waitForResponse(
        (response) => response.request().method() === 'PATCH' && inventoryRoute.test(response.url())
      );
      await variantCard(other).getByRole('button', { name: 'Save inventory' }).click();
      expect((await otherSaved).status()).toBe(200);

      // The stale page saves its own figure: refused, nothing overwritten, figures reloaded.
      await stock.fill('5');
      const dialogMessage = new Promise<string>((resolve) => {
        page.once('dialog', async (dialog) => {
          const message = dialog.message();
          await dialog.accept();
          resolve(message);
        });
      });
      const stale = page.waitForResponse(
        (response) => response.request().method() === 'PATCH' && inventoryRoute.test(response.url())
      );
      await card.getByRole('button', { name: 'Save inventory' }).click();
      expect((await stale).status()).toBe(409);
      expect(await dialogMessage).toContain('The stock changed since this page was loaded');
      await expect(stock).toHaveValue('20');
      await expect(reserved).toHaveValue('0');

      // The other admin's figure is what the database holds.
      await page.reload();
      await expect(field(variantCard(page), 'Stock on hand')).toHaveValue('20');
    } finally {
      assertClean();
      assertOtherClean();
    }
  });
});
