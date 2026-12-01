import { expect, test } from '../fixtures/test';

/**
 * TTW-297: a product with an option other than colour and size (here Fit) shows one distinct row
 * per variant on the product page, and the cart receives the variant that was chosen.
 */
const FIT_TEE_PRODUCT_ID = 'e2e-product-fit-tee';

test.describe('Product with a third option @comprehensive @app', () => {
  test('tells the fits apart and adds the chosen one to the cart', async ({
    customerPage: page,
  }) => {
    await page.goto(`/dashboard/products/${FIT_TEE_PRODUCT_ID}`);
    await expect(page.getByRole('heading', { name: 'Fit Tee', level: 1 })).toBeVisible();

    // One row per variant, named by its size and its fit: no two rows look alike.
    const slim = page.getByLabel('Quantity for Medium · Slim');
    const regular = page.getByLabel('Quantity for Medium · Regular');
    await expect(slim).toBeVisible();
    await expect(regular).toBeVisible();

    const addToCart = page.getByRole('button', { name: 'Add to cart' });
    await expect(addToCart).toBeDisabled();
    await regular.fill('2');
    await expect(addToCart).toBeEnabled();
    await addToCart.click();
    await expect(page.getByRole('status')).toHaveText(/2 items were added to your cart/i);

    // The cart holds the Regular variant only.
    await page.getByRole('link', { name: 'Go to cart' }).click();
    await expect(page).toHaveURL(/\/dashboard\/cart/);
    await expect(page.getByRole('heading', { name: 'Fit Tee' })).toHaveCount(1);
    await expect(page.getByText(/Fit: Regular/)).toBeVisible();
    await expect(page.getByText(/Fit: Slim/)).toHaveCount(0);
  });
});
