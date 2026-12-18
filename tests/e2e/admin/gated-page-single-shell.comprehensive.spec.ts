import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';

/**
 * TTW-345: a page behind `PageAccessGate` keeps one admin shell. While the permissions load, and
 * after they arrive, the sidebar is never taken out of the page, and the signed-in user is checked
 * once. Access rules are unchanged: without the right, the no-access card shows inside the same
 * shell and the page sends no request of its own.
 */

/** Records, in the page, every moment the sidebar is absent after it has first appeared. */
async function watchSidebar(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __sidebarSeen: boolean; __sidebarGaps: number };
    w.__sidebarSeen = false;
    w.__sidebarGaps = 0;
    new MutationObserver(() => {
      const present = !!document.querySelector('#admin-sidebar');
      if (present) w.__sidebarSeen = true;
      else if (w.__sidebarSeen) w.__sidebarGaps += 1;
    }).observe(document, { subtree: true, childList: true });
  });
}

const sidebarGaps = (page: Page) =>
  page.evaluate(() => (window as unknown as { __sidebarGaps: number }).__sidebarGaps);

test.describe('Gated admin page, one shell @comprehensive @admin', () => {
  test('the sidebar stays mounted while the permissions load, and the user is checked once (TTW-345)', async ({
    adminPage,
  }) => {
    let meCalls = 0;
    await watchSidebar(adminPage);
    await adminPage.route('**/auth/me', async (route) => {
      meCalls += 1;
      await route.continue();
    });
    await adminPage.route('**/admin/me/permissions', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });

    await adminPage.goto('/admin/settings/site');
    await expect(adminPage.locator('#admin-sidebar')).toBeVisible();
    await expect(adminPage.getByLabel('VAT rate (%)')).toBeVisible();

    expect(await sidebarGaps(adminPage)).toBe(0);
    // React strict mode runs an effect twice in dev, so two calls at the same moment are one check.
    expect(meCalls).toBeLessThanOrEqual(2);
  });

  test('without the right, no-access shows inside the same shell and the page sends no request (TTW-345)', async ({
    adminManagerPage,
  }) => {
    const pageRequests: string[] = [];
    await watchSidebar(adminManagerPage);
    adminManagerPage.on('request', (request) => {
      if (request.url().includes('/admin/site-settings')) pageRequests.push(request.url());
    });

    await adminManagerPage.goto('/admin/settings/site');
    await expect(adminManagerPage.getByTestId('no-access')).toBeVisible();
    await expect(adminManagerPage.locator('#admin-sidebar')).toBeVisible();
    await expect(adminManagerPage.getByLabel('VAT rate (%)')).toHaveCount(0);

    expect(await sidebarGaps(adminManagerPage)).toBe(0);
    expect(pageRequests).toEqual([]);
  });
});
