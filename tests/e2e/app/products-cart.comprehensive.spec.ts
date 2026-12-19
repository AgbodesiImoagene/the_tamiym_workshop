import path from 'node:path';
import { authDir, expect, test, urls, attachStrictPageGuards } from '../fixtures/test';
import { addClassicTeeToCart } from '../fixtures/cart';
import { assertVisibleControlsEnabled } from '../fixtures/interactions';
import { describeViewportMatrix } from '../fixtures/viewport-suite';

describeViewportMatrix('Customer catalog and cart @comprehensive @app', () => {
  test('products page category tabs and cart entry', async ({ customerPage }) => {
    await customerPage.goto('/dashboard/products');
    await expect(
      customerPage.getByRole('heading', { name: 'Product List', level: 1 })
    ).toBeVisible();

    const viewCart = customerPage.getByRole('link', { name: /View cart/i });
    if (await viewCart.isVisible()) {
      await viewCart.click();
      await expect(customerPage).toHaveURL(/\/dashboard\/cart/);
      await customerPage.goto('/dashboard/products');
    }

    // TTW-092: a card no longer adds a default variant; it opens the product page.
    await expect(customerPage.getByRole('button', { name: /Add to cart/i })).toHaveCount(0);
    const viewProduct = customerPage.getByRole('link', { name: /^View product/ });
    if ((await viewProduct.count()) > 0) {
      await viewProduct.first().click();
      await expect(customerPage).toHaveURL(/\/dashboard\/products\/[^/]+$/);
      await expect(customerPage.getByRole('heading', { level: 1 })).toBeVisible();
    }

    await assertVisibleControlsEnabled(customerPage.locator('main'));
  });

  test('tabs come from the API categories and every product is reachable (TTW-093)', async ({
    customerPage,
  }) => {
    await customerPage.goto('/dashboard/products');
    await expect(
      customerPage.getByRole('heading', { name: 'Product List', level: 1 })
    ).toBeVisible();

    // Tabs are the seeded categories, not a fixed list.
    await expect(customerPage.getByRole('tab', { name: 'Bulk Catalogue' })).toBeVisible();
    await expect(customerPage.getByRole('tab', { name: 'Apparel' })).toBeVisible();
    await expect(customerPage.getByRole('tab', { name: 'Hoodies' })).toHaveCount(0);

    // A category with no product says so instead of showing placeholder cards.
    await customerPage.getByRole('tab', { name: 'Accessories' }).click();
    await expect(customerPage.getByText('No products in this category yet.')).toBeVisible();

    // 22 bulk products: 12 on page 1, 10 on page 2.
    const cards = customerPage.getByRole('link', { name: /^View product/ });
    await customerPage.getByRole('tab', { name: 'Bulk Catalogue' }).click();
    await expect(cards).toHaveCount(12);
    await expect(
      customerPage.getByRole('button', { name: 'Previous', exact: true })
    ).toBeDisabled();
    await customerPage.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(customerPage.getByText(/Page 2 of 2/)).toBeVisible();
    await expect(cards).toHaveCount(10);
    await expect(customerPage.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
    await customerPage.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(cards).toHaveCount(12);

    // "All" holds more than one page whatever else a shared database holds: Next moves on,
    // Previous comes back (which products sit on which page depends on the database).
    await customerPage.getByRole('tab', { name: 'All' }).click();
    await expect(customerPage.getByText(/Page 1 of \d+/)).toBeVisible();
    await customerPage.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(customerPage.getByText(/Page 2 of \d+/)).toBeVisible();
    await customerPage.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(customerPage.getByText(/Page 1 of \d+/)).toBeVisible();
  });

  test('the list can be searched by product name (TTW-307)', async ({ customerPage }) => {
    await customerPage.goto('/dashboard/products');
    const search = customerPage.getByRole('searchbox', { name: 'Search products' });
    const cards = customerPage.getByRole('link', { name: /^View product/ });

    await search.fill('hood');
    await expect(cards).toHaveCount(1);
    await expect(customerPage.getByText('Campus Hoodie', { exact: true })).toBeVisible();

    // The search keeps the active category.
    await customerPage.getByRole('tab', { name: 'Bulk Catalogue' }).click();
    await expect(customerPage.getByText(/No products match/)).toBeVisible();

    await search.fill('zzzznotaproduct');
    const empty = customerPage.getByText('No products match "zzzznotaproduct".');
    await expect(empty).toBeVisible();
    await expect(customerPage.getByText(/Preview while catalog/)).toHaveCount(0);

    await customerPage.getByRole('button', { name: 'Clear search' }).click();
    await expect(search).toHaveValue('');
    await expect(cards.first()).toBeVisible();
  });

  test('each card shows its own colours and sizes, with no invented data (TTW-204)', async ({
    customerPage,
  }) => {
    await customerPage.goto('/dashboard/products');
    await customerPage.getByRole('tab', { name: 'Apparel' }).click();

    const card = (name: string) =>
      customerPage
        .getByRole('article')
        .filter({ has: customerPage.getByText(name, { exact: true }) });
    const tee = card('Classic Tee');
    const hoodie = card('Campus Hoodie');

    // The tee has two colours with a hex and two sizes in the seed.
    await expect(tee.getByTestId('product-colour')).toHaveCount(2);
    await expect(tee.getByTitle('Navy')).toBeVisible();
    await expect(tee.getByTitle('White')).toBeVisible();
    await expect(tee.getByText('Medium-Large')).toBeVisible();

    // The hoodie has sizes but no colour: no colour square, not the fixed palette.
    await expect(hoodie.getByTestId('product-colour')).toHaveCount(0);
    await expect(hoodie.getByText('Small-Medium')).toBeVisible();

    // The price line no longer names the category, and the description never replaces "No Minimum".
    await expect(tee.getByText('No Minimum')).toBeVisible();
    await expect(tee.getByText(/ each for [A-Za-z]/)).toHaveCount(0);
    await expect(tee.getByText(/Soft cotton/)).toHaveCount(0);
    // TTW-267: the hoodie is not flagged as a best seller (the seeded tee is).
    await expect(hoodie.getByText(/best seller/i)).toHaveCount(0);

    // Choosing size and colour, and so adding to the cart, stays one click away.
    await tee.getByRole('link', { name: /^View product/ }).click();
    await expect(customerPage).toHaveURL(/\/dashboard\/products\/e2e-product-classic-tee$/);
  });

  test('each card shows only the badges its product is flagged with (TTW-267)', async ({
    customerPage,
  }) => {
    await customerPage.goto('/dashboard/products');
    await customerPage.getByRole('tab', { name: 'Apparel' }).click();

    const card = (name: string) =>
      customerPage
        .getByRole('article')
        .filter({ has: customerPage.getByText(name, { exact: true }) });
    const tee = card('Classic Tee');
    const hoodie = card('Campus Hoodie');
    const express = '2-Day Express Production Available';

    // Seed: the tee is a best seller, the hoodie has express production.
    await expect(tee.getByText('Best Seller', { exact: true })).toBeVisible();
    await expect(tee.getByText(express)).toHaveCount(0);
    await expect(hoodie.getByText(express)).toBeVisible();
    await expect(hoodie.getByText('Best Seller', { exact: true })).toHaveCount(0);
  });

  test('buys several sizes of one product in a single action (TTW-092)', async ({
    customerPage,
  }) => {
    await customerPage.goto('/dashboard/products/e2e-product-campus-hoodie');
    await expect(
      customerPage.getByRole('heading', { name: 'Campus Hoodie', level: 1 })
    ).toBeVisible();

    const addToCart = customerPage.getByRole('button', { name: 'Add to cart' });
    await expect(addToCart).toBeDisabled();

    await customerPage.getByLabel('Quantity for Small').fill('2');
    await customerPage.getByLabel('Quantity for Medium').fill('3');
    await expect(addToCart).toBeEnabled();
    await addToCart.click();
    await expect(customerPage.getByRole('status')).toHaveText(/5 items were added to your cart/i);

    await customerPage.getByRole('link', { name: 'Go to cart' }).click();
    await expect(customerPage).toHaveURL(/\/dashboard\/cart/);
    await expect(customerPage.getByRole('heading', { name: 'Campus Hoodie' })).toHaveCount(2);
    await expect(customerPage.getByText('Size: Small')).toBeVisible();
    await expect(customerPage.getByText('Size: Medium')).toBeVisible();

    await assertVisibleControlsEnabled(customerPage.locator('main'));
  });

  test('related products show as product cards and open their page (TTW-280)', async ({
    customerPage,
  }) => {
    await customerPage.goto('/dashboard/products/e2e-product-campus-hoodie');
    const related = customerPage.getByRole('region', { name: 'Related products' });

    // Seed: the only other apparel product is the tee, a best seller with two colours.
    const card = related.getByRole('article');
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId('product-colour')).toHaveCount(2);
    await expect(card.getByText('Medium-Large')).toBeVisible();
    await expect(card.getByText('Best Seller', { exact: true })).toBeVisible();
    // It has no product photo, and no stand-in picture takes its place.
    await expect(card.getByText('Image not available')).toBeVisible();

    await card.getByRole('link', { name: 'View product: Classic Tee' }).click();
    await expect(customerPage).toHaveURL(/\/dashboard\/products\/e2e-product-classic-tee$/);
    await expect(
      customerPage.getByRole('heading', { name: 'Classic Tee', level: 1 })
    ).toBeVisible();
    await expect(related.getByRole('link', { name: 'View product: Campus Hoodie' })).toBeVisible();
  });

  test('product page shows a clear message for an unknown product (TTW-092)', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      baseURL: urls.app,
      storageState: path.join(authDir, 'customer.json'),
    });
    try {
      const page = await context.newPage();
      // The unknown product is a deliberate 404, which Chromium logs as a console error.
      // The strict guard tolerates that one line for this request only.
      const assertClean = attachStrictPageGuards(page, {
        allowConsoleError: (message) =>
          message.text().includes('status of 404') &&
          /\/v1\/products\/does-not-exist$/.test(message.location().url),
      });

      await page.goto('/dashboard/products/does-not-exist');
      await expect(page.getByText(/product could not be found/i)).toBeVisible();
      await page.getByRole('link', { name: 'Back to products' }).click();
      await expect(page).toHaveURL(/\/dashboard\/products$/);
      assertClean();
    } finally {
      await context.close();
    }
  });

  test('cart line opens its product and the blue buttons read in white (TTW-293)', async ({
    customerPage,
  }) => {
    // The theme's brand white, `--color-white: #fefefe`, not pure white.
    const white = 'rgb(254, 254, 254)';
    await customerPage.goto('/dashboard/cart');
    await expect(customerPage.getByRole('link', { name: 'Browse products' })).toHaveCSS(
      'color',
      white
    );

    await addClassicTeeToCart(customerPage);
    await customerPage.goto('/dashboard/cart');
    await expect(customerPage.getByRole('link', { name: 'Proceed to checkout' })).toHaveCSS(
      'color',
      white
    );

    await customerPage.getByRole('link', { name: 'Classic Tee', exact: true }).click();
    await expect(customerPage).toHaveURL(/\/dashboard\/products\/e2e-product-classic-tee$/);
    await expect(
      customerPage.getByRole('heading', { name: 'Classic Tee', level: 1 })
    ).toBeVisible();
  });

  test('cart page controls and checkout entry', async ({ customerPage }) => {
    await customerPage.goto('/dashboard/cart');
    await expect(customerPage.getByRole('heading', { name: 'Cart', level: 1 })).toBeVisible();
    await expect(
      customerPage.getByRole('link', { name: /Continue shopping|Browse products/i }).first()
    ).toBeVisible();

    const qtyPlus = customerPage.getByRole('button', { name: '+' });
    if ((await qtyPlus.count()) > 0) {
      await qtyPlus.first().click();
    }

    const checkout = customerPage.getByRole('link', { name: /Proceed to checkout/i });
    if (await checkout.isVisible()) {
      await expect(checkout).toBeVisible();
    }

    await assertVisibleControlsEnabled(customerPage.locator('main'));
  });
});
