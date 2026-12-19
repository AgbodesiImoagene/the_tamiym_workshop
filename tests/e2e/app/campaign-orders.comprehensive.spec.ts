import { expect, type Page } from '@playwright/test';
import path from 'node:path';
import { attachStrictPageGuards, authDir, test } from '../fixtures/test';
import { urls } from '../fixtures/identities';
import { E2E_CAMPAIGN_SLUG_ACTIVE } from '../fixtures/seed-data';

/**
 * TTW-139: an organiser sees the orders of their own campaign, without buyer personal data, and
 * nobody else can open them.
 */
test.describe('Organiser campaign orders @comprehensive @app', () => {
  /**
   * The API tells the two surfaces apart by the request Origin, so call it from the page itself
   * (a bare request context would carry no Origin and be refused).
   */
  async function apiGet(page: Page, path: string) {
    return page.evaluate(
      async ({ api, path }) => {
        const response = await fetch(`${api}/v1${path}`, { credentials: 'include' });
        return { status: response.status, body: await response.json().catch(() => null) };
      },
      { api: urls.api, path }
    );
  }

  async function activeCampaignId(page: Page): Promise<string> {
    await page.goto('/dashboard/fundraiser');
    // TTW-356: /campaigns is paged (no search), so walk the pages until the seeded one shows up.
    for (let pageNumber = 1; ; pageNumber += 1) {
      const response = await apiGet(page, `/campaigns?page=${pageNumber}&limit=50`);
      expect(response.status).toBe(200);
      const body = response.body as {
        items: Array<{ id: string; slug: string }>;
        totalPages: number;
      };
      const campaign = body.items.find((entry) => entry.slug === E2E_CAMPAIGN_SLUG_ACTIVE);
      if (campaign) return campaign.id;
      expect(pageNumber, 'the seeded active campaign').toBeLessThan(body.totalPages);
    }
  }

  test('the organiser sees their orders and the paid total (TTW-139)', async ({
    organiserPage,
  }) => {
    const id = await activeCampaignId(organiserPage);

    await organiserPage.goto(`/dashboard/fundraiser/${id}`);
    await organiserPage.getByRole('link', { name: 'View orders' }).click();

    await expect(organiserPage.getByRole('heading', { name: 'Campaign orders' })).toBeVisible();
    await expect(organiserPage.getByTestId('campaign-orders-summary')).toContainText('Paid orders');
    await expect(organiserPage.getByTestId('campaign-order-row').first()).toBeVisible();
    await expect(organiserPage.getByText('Paid', { exact: true }).first()).toBeVisible();

    // No buyer personal data on the screen.
    const body = (await organiserPage.getByTestId('campaign-orders').innerText()).toLowerCase();
    expect(body).not.toContain('@');
    expect(body).not.toContain('customer.e2e');
  });

  test("another user cannot open an organiser's orders (TTW-139)", async ({
    organiserPage,
    browser,
  }) => {
    const id = await activeCampaignId(organiserPage);

    // The refusal is expected, so this page may log the browser's 403 console line.
    const context = await browser.newContext({
      baseURL: urls.app,
      storageState: path.join(authDir, 'customer.json'),
    });
    try {
      const page = await context.newPage();
      const assertClean = attachStrictPageGuards(page, {
        allowConsoleError: (message) => message.text().includes('status of 403'),
      });

      await page.goto('/dashboard');
      expect((await apiGet(page, `/campaigns/${id}/orders`)).status).toBe(403);

      await page.goto(`/dashboard/fundraiser/${id}/orders`);
      await expect(page.getByTestId('campaign-orders-error')).toContainText('could not be loaded');
      await expect(page.getByTestId('campaign-order-row')).toHaveCount(0);
      assertClean();
    } finally {
      await context.close();
    }
  });
});
