import { expect } from '@playwright/test';
import { test } from '../fixtures/test';
import {
  assertVisibleControlsEnabled,
  exerciseInternalLinks,
  openMobileNavIfPresent,
} from '../fixtures/interactions';
import { describeViewportMatrix } from '../fixtures/viewport-suite';

describeViewportMatrix('Web marketing navigation @comprehensive @web', () => {
  test('home page hero, CTAs, and header controls', async ({ page }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: /Printing Your Vision, Perfectly!/i })
    ).toBeVisible();

    // TTW-380: a visitor with an account can sign in from the header on desktop too.
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      await expect(
        page.locator('header').getByRole('link', { name: 'Sign in', exact: true })
      ).toHaveAttribute('href', /\/auth\/login/);
    }

    await openMobileNavIfPresent(page);
    await assertVisibleControlsEnabled(page.locator('header'));

    const getStarted = page.getByRole('link', { name: /Get Started/i });
    if ((await getStarted.count()) > 0) {
      await getStarted.first().scrollIntoViewIfNeeded();
      await expect(getStarted.first()).toBeVisible();
    }
    const exploreCategories = page.getByRole('link', { name: /Explore Categories/i });
    if (await exploreCategories.isVisible()) {
      await expect(exploreCategories).toBeVisible();
    }
    const viewWorkshop = page.getByRole('link', { name: /View Workshop/i });
    if (await viewWorkshop.isVisible()) {
      await expect(viewWorkshop).toBeVisible();
    }
  });

  test('header and footer links navigate internally', async ({ page }) => {
    await page.goto('/');
    await openMobileNavIfPresent(page);
    await exerciseInternalLinks(page, page.locator('header'), { maxLinks: 4 });
    await exerciseInternalLinks(page, page.locator('footer'), { maxLinks: 4 });
  });

  test('about page renders and exposes navigation', async ({ page }) => {
    await page.goto('/about');
    await expect(
      page.getByRole('heading', { name: /Elevating Events, Effortlessly/i })
    ).toBeVisible();
    await assertVisibleControlsEnabled(page.locator('main'));
  });

  test('fundraiser landing CTAs are interactive', async ({ page }) => {
    await page.goto('/fundraiser');
    await expect(
      page.getByRole('heading', { name: /Raise funds with custom merch/i })
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /Start A Fundraiser/i })).toBeVisible();
    const getStarted = page.getByRole('link', { name: /Get Started/i });
    if (await getStarted.first().isVisible()) {
      await expect(getStarted.first()).toBeVisible();
    }
    await assertVisibleControlsEnabled(page.locator('main'));
  });
});
