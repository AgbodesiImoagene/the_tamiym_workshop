import { attachStrictPageGuards, expect, test } from '../fixtures/test';

/**
 * TTW-362 — a product without a price cannot be put on sale. Runs the real admin screen
 * and API on a new product: activation is refused with the reason, then accepted once a
 * price is set, and the last price of the product on sale cannot be removed.
 * The product ends as a draft, so the catalogue other specs read is left as it was.
 */
test.describe('Admin product activation needs a price @comprehensive @admin', () => {
  test('refuses without a price, accepts with one, and keeps the last price', async ({
    context,
  }) => {
    const page = await context.newPage();
    // The browser logs the expected 400 of the refused writes as a console error.
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (message) => /\/admin\/products\//.test(message.location().url),
    });
    try {
      await page.goto('/admin/catalog/products/new');
      await page.locator('#np-status').click();
      await expect(page.getByRole('option', { name: 'Draft' })).toBeVisible();
      await expect(page.getByRole('option', { name: 'Active' })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await page.locator('#np-name').fill(`TTW-362 price ${Date.now()}`);
      await page.getByRole('button', { name: 'Create product' }).click();
      await expect(page).toHaveURL(/\/admin\/catalog\/products\/(?!new)[^/]+$/);

      const save = page.getByRole('button', { name: 'Save product' });
      const chooseStatus = async (name: string) => {
        await page.locator('#prod-status').click();
        await page.getByRole('option', { name, exact: true }).click();
      };
      await chooseStatus('Active');
      await save.click();
      await expect(page.getByText(/Set a price before making this product Active/)).toBeVisible();

      const prices = page.locator('[data-slot="card"]').filter({ hasText: 'Base prices' });
      await prices.getByRole('textbox').first().fill('5000');
      await prices.getByRole('button', { name: 'Upsert base price' }).click();
      await expect(prices.getByRole('button', { name: 'Remove' })).toBeVisible();

      await chooseStatus('Active');
      await save.click();
      await expect(page.getByText('Product saved.')).toBeVisible();

      await prices.getByRole('button', { name: 'Remove' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
      await expect(prices.getByRole('alert')).toContainText('This product is on sale');
      await page.screenshot({ path: test.info().outputPath('refused.png'), fullPage: true });

      await chooseStatus('Draft');
      await save.click();
      await expect(page.getByText('Product saved.')).toBeVisible();
      assertClean();
    } finally {
      await page.close();
    }
  });
});
