import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures/test';

/** TTW-296: below 1024px the sidebar hides behind a "Menu" button, so the page comes first. */

const SMALL = [
  { name: 'tablet-834', viewport: { width: 834, height: 1194 } },
  { name: 'mobile-393', viewport: { width: 393, height: 851 } },
];

const menuButton = (page: Page) => page.getByRole('button', { name: 'Menu', exact: true });
const sidebar = (page: Page) => page.locator('aside');

async function openProducts(page: Page) {
  await page.goto('/admin/catalog/products');
  await expect(page.getByRole('heading', { name: /^Products$/ })).toBeVisible();
}

test.describe('Admin mobile menu @comprehensive @admin', () => {
  for (const { name, viewport } of SMALL) {
    test.describe(`@viewport:${name}`, () => {
      test.beforeEach(async ({ adminPage }) => {
        await adminPage.setViewportSize(viewport);
      });

      test('shows the page first and keeps the menu closed', async ({ adminPage }) => {
        await openProducts(adminPage);
        await expect(adminPage.getByRole('heading', { name: /^Products$/ })).toBeInViewport();
        await expect(sidebar(adminPage)).toBeHidden();
        await expect(menuButton(adminPage)).toHaveAttribute('aria-expanded', 'false');
        const overflow = await adminPage.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect(overflow).toBe(0);
      });

      test('opens, marks the current page, and closes with Escape', async ({ adminPage }) => {
        await openProducts(adminPage);
        await menuButton(adminPage).click();
        await expect(menuButton(adminPage)).toHaveAttribute('aria-expanded', 'true');
        await expect(sidebar(adminPage)).toBeVisible();
        await expect(sidebar(adminPage).locator('[aria-current="page"]')).toContainText('Catalog');

        await adminPage.keyboard.press('Escape');
        await expect(sidebar(adminPage)).toBeHidden();
        await expect(menuButton(adminPage)).toBeFocused();
      });

      test('closes from the backdrop', async ({ adminPage }) => {
        await openProducts(adminPage);
        await menuButton(adminPage).click();
        await expect(sidebar(adminPage)).toBeVisible();
        const backdrop = adminPage.getByRole('button', { name: 'Close menu' });
        const box = (await backdrop.boundingBox())!;
        // The drawer covers the left edge: click the backdrop on the right.
        await backdrop.click({ position: { x: box.width - 10, y: 200 } });
        await expect(sidebar(adminPage)).toBeHidden();
        await expect(menuButton(adminPage)).toBeFocused();
      });

      test('closes when the link of the current page is followed', async ({ adminPage }) => {
        await openProducts(adminPage);
        await menuButton(adminPage).click();
        await sidebar(adminPage).locator('[aria-current="page"]').click();
        await expect(sidebar(adminPage)).toBeHidden();
        await expect(adminPage.getByRole('heading', { name: /^Products$/ })).toBeInViewport();
      });

      test('reaches another workspace and shows it first', async ({ adminPage }) => {
        await openProducts(adminPage);
        await menuButton(adminPage).click();
        await sidebar(adminPage)
          .getByRole('link', { name: /Orders/ })
          .click();
        await expect(adminPage).toHaveURL(/\/admin\/orders/);
        await expect(
          adminPage.getByRole('heading', { name: /Orders workspace/i })
        ).toBeInViewport();
        await expect(sidebar(adminPage)).toBeHidden();
      });
    });
  }

  test('desktop keeps the sidebar and shows no Menu button', async ({ adminPage }) => {
    await adminPage.setViewportSize({ width: 1440, height: 900 });
    await openProducts(adminPage);
    await expect(sidebar(adminPage)).toBeVisible();
    await expect(menuButton(adminPage)).toBeHidden();
  });
});
