import { attachStrictPageGuards, expect, test } from '../fixtures/test';

/**
 * TTW-332 — editing options must not silently delete variant data, and new
 * variants start unavailable. Runs the real admin screen and the real API on a
 * new product, so the seeded catalogue is left untouched.
 *
 * Journey: add a size option with two values, give one variant a price, then
 * add a second option. The API answers 409, the screen lists what would be
 * lost, Cancel keeps everything, Confirm applies it. The variants created next
 * are unavailable until "Enable new variants" is used.
 */
test.describe('Admin option edits and variant data @comprehensive @admin', () => {
  test('warns before losing a price, and new variants start unavailable', async ({ context }) => {
    const page = await context.newPage();
    // The browser logs the expected 409 of the options route as a console error.
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (message) =>
        /\/admin\/products\/[^/]+\/options$/.test(message.location().url),
    });
    try {
      await page.goto('/admin/catalog/products/new');
      await page.locator('#np-name').fill(`TTW-332 variants ${Date.now()}`);
      await page.getByRole('button', { name: 'Create product' }).click();
      await expect(page).toHaveURL(/\/admin\/catalog\/products\/(?!new)[^/]+$/);

      const options = page.locator('[data-slot="card"]').filter({ hasText: 'Options & values' });
      const variants = page
        .locator('[data-slot="card"]')
        .filter({ hasText: 'Variants, prices & stock' });

      // A first option with two values: two variants, created unavailable.
      await options.getByPlaceholder('code', { exact: true }).fill('size');
      await options.getByPlaceholder('Name', { exact: true }).fill('Size');
      await options.getByRole('button', { name: 'Add option' }).click();
      const valueName = options.getByPlaceholder('Display name', { exact: true });
      await expect(valueName).toBeVisible();
      for (const [code, name] of [
        ['s', 'Small'],
        ['m', 'Medium'],
      ]) {
        await options.getByPlaceholder('code', { exact: true }).first().fill(code);
        await valueName.fill(name);
        await options.getByRole('button', { name: 'Add value' }).click();
        await expect(valueName).toHaveValue('');
      }
      const notice = page.getByTestId('new-variants-notice');
      await expect(notice).toContainText('2 new variants were created unavailable');

      // Give one variant its own price: this is what a careless edit would destroy.
      await variants.getByPlaceholder('amount').first().fill('5000');
      const priced = page.waitForResponse(
        (response) => response.request().method() === 'POST' && /\/prices$/.test(response.url())
      );
      await variants.getByRole('button', { name: 'Upsert price' }).first().click();
      expect((await priced).ok()).toBeTruthy();

      // A second option would make every existing variant stale: the API refuses first.
      const newOptionCode = options.getByPlaceholder('code', { exact: true }).last();
      await newOptionCode.fill('finish');
      await options.getByPlaceholder('Name', { exact: true }).fill('Finish');
      const refused = page.waitForResponse(
        (response) => response.request().method() === 'POST' && /\/options$/.test(response.url())
      );
      await options.getByRole('button', { name: 'Add option' }).click();
      expect((await refused).status()).toBe(409);

      const dialog = page.getByRole('dialog');
      await expect(dialog).toContainText('Add option: this will remove data');
      const list = dialog.getByTestId('variant-data-loss');
      await expect(list).toContainText('Will be deleted');
      await expect(list).toContainText('₦5,000');

      // Cancel: nothing was written, the option does not exist and the price is still there.
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).toBeHidden();
      await page.reload();
      await expect(
        page.locator('[data-slot="card"]').filter({ hasText: 'Variants, prices & stock' })
      ).toContainText('₦5,000');
      await expect(options.getByText('Finish', { exact: true })).toHaveCount(0);

      // Confirm: the same change is applied, exactly as listed.
      await options.getByPlaceholder('code', { exact: true }).last().fill('finish');
      await options.getByPlaceholder('Name', { exact: true }).fill('Finish');
      await options.getByRole('button', { name: 'Add option' }).click();
      await expect(dialog).toContainText('Add option: this will remove data');
      const created = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          /\/options\?confirmPlanHash=[0-9a-f]{64}$/.test(response.url())
      );
      await dialog.getByRole('button', { name: 'Confirm and apply' }).click();
      expect((await created).status()).toBe(201);
      await expect(dialog).toBeHidden();

      // New values on the new option create new variants: unavailable until enabled.
      await options.getByPlaceholder('code', { exact: true }).nth(1).fill('matte');
      await options.getByPlaceholder('Display name', { exact: true }).last().fill('Matte');
      await options.getByRole('button', { name: 'Add value' }).last().click();
      await expect(page.getByTestId('new-variants-notice')).toContainText(
        '2 new variants were created unavailable'
      );

      // Enable them, knowing they have no own price and no tracked stock.
      await page.getByRole('button', { name: 'Enable new variants…' }).click();
      const enableDialog = page.getByRole('dialog');
      await expect(enableDialog.getByTestId('not-ready-variants')).toContainText('no own price');
      const enabled = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' && /\/variants\/enable$/.test(response.url())
      );
      await enableDialog
        .getByRole('button', { name: /^Enable all 2, including 2 not ready/ })
        .click();
      expect((await enabled).ok()).toBeTruthy();
      await expect(page.getByTestId('new-variants-notice')).toHaveCount(0);
    } finally {
      assertClean();
    }
  });
});
