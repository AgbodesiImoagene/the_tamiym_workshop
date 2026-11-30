import { expect, test } from '../fixtures/test';

/**
 * TTW-292: the product page of a saved design shows every side that holds artwork, drawn from the
 * saved design.
 */
const HOODIE_PRODUCT_ID = 'e2e-product-campus-hoodie';

test.describe('Design sides on the product page @comprehensive @app', () => {
  test.use({ customerAuthState: 'customer-design-order' });

  test('shows the front and the back of a design with artwork on both', async ({
    customerPage: page,
  }) => {
    const addText = async (text: string) => {
      await expect(page.getByRole('button', { name: 'Add to canvas' })).toBeEnabled();
      await page.getByPlaceholder('Enter text…').fill(text);
      await page.getByRole('button', { name: 'Add to canvas' }).click();
      await expect(page.getByRole('button', { name: `Select ${text}` })).toBeVisible();
    };

    await page.goto(`/dashboard/design/new/${HOODIE_PRODUCT_ID}`);
    await addText('ON THE FRONT');
    await page.getByRole('tab', { name: /Back/ }).click();
    await addText('BEHIND');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForURL(/\/dashboard\/design\/[^/]+\/edit/);
    await page.getByRole('link', { name: 'Order this design' }).click();
    await page.waitForURL(/designId=/);

    const front = page.getByRole('img', { name: 'Your design: My Design, Front' });
    await expect(front).toBeVisible();
    const loaded = (picture: typeof front) =>
      expect
        .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(1);
    await loaded(front);
    const frontSource = await front.getAttribute('src');

    await page.getByRole('button', { name: 'Show your design: Back' }).click();
    const back = page.getByRole('img', { name: 'Your design: My Design, Back' });
    await loaded(back);
    expect(await back.getAttribute('src')).not.toBe(frontSource);
  });
});
