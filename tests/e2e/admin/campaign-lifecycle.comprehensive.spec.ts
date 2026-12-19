import { expect } from '@playwright/test';
import { test } from '../fixtures/test';
import { createAdminApi } from '../fixtures/admin-api';
import { urls } from '../fixtures/identities';
import { E2E_CAMPAIGN_SLUG_LIFECYCLE } from '../fixtures/seed-data';

/**
 * TTW-140 and TTW-141 on a campaign that passes every readiness check: pause then resume from the
 * admin screen, end it and see the public archive page, then extend it and see it on sale again.
 * Whatever happens, the campaign is put back live at the end.
 */
test.describe('Campaign lifecycle: resume, end, archive, extend @comprehensive @admin', () => {
  test('pause and resume, then end, archive and extend (TTW-140, TTW-141)', async ({
    adminPage,
  }) => {
    const admin = await createAdminApi();
    // TTW-355: the list is paged and searchable; ask for the seeded campaign by its slug.
    const list = await admin.get(`admin/campaigns?q=${E2E_CAMPAIGN_SLUG_LIFECYCLE}&limit=50`);
    const { items: campaigns } = (await list.json()) as {
      items: Array<{ id: string; slug: string; endDate: string | null }>;
    };
    const campaign = campaigns.find((entry) => entry.slug === E2E_CAMPAIGN_SLUG_LIFECYCLE);
    expect(campaign, 'the seeded lifecycle campaign').toBeTruthy();
    const id = campaign!.id;
    // Extensions must go past the end date the campaign has now, so work from it: a rerun on the same
    // database, or a Playwright retry, still extends.
    const startEnd = campaign!.endDate ? new Date(campaign!.endDate) : new Date();
    const dayAfter = (from: Date, days: number) =>
      new Date(from.getTime() + days * 86_400_000).toISOString().slice(0, 10);
    const publicUrl = `${urls.web}/fundraiser/${E2E_CAMPAIGN_SLUG_LIFECYCLE}`;
    const stateOf = async () => {
      const response = await admin.get(`admin/campaigns?q=${E2E_CAMPAIGN_SLUG_LIFECYCLE}&limit=50`);
      return (
        (await response.json()) as {
          items: Array<{ id: string; status: string; endDate: string | null }>;
        }
      ).items.find((entry) => entry.id === id);
    };
    const statusOf = async () => (await stateOf())?.status;

    try {
      // Paused: the screen offers Resume, and Resume puts the campaign live again.
      expect(
        (await admin.patch(`admin/campaigns/${id}/status`, { data: { status: 'PAUSED' } })).ok()
      ).toBeTruthy();
      await adminPage.goto(`/admin/campaigns/${id}`);
      await adminPage.getByRole('button', { name: 'Resume campaign' }).click();
      await expect(adminPage.getByText('Campaign resumed.')).toBeVisible();
      await expect(adminPage.getByRole('button', { name: 'Resume campaign' })).toHaveCount(0);
      expect(await statusOf()).toBe('ACTIVE');

      // Ended: the public page is an archive with a summary and nothing to buy.
      expect(
        (await admin.patch(`admin/campaigns/${id}/status`, { data: { status: 'ENDED' } })).ok()
      ).toBeTruthy();
      const publicPage = await adminPage.context().newPage();
      await publicPage.goto(publicUrl);
      await expect(publicPage.getByTestId('fundraiser-archive-summary')).toContainText(
        'Campaign ended'
      );
      await expect(publicPage.getByRole('button', { name: /Add to cart/i })).toHaveCount(0);
      await expect(publicPage.getByText('Campaign products')).toHaveCount(0);
      await expect(publicPage.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);

      // Extended from the admin screen: back on sale.
      await adminPage.goto(`/admin/campaigns/${id}`);
      await adminPage.getByLabel('New end date').fill(dayAfter(startEnd, 30));
      await adminPage.getByRole('button', { name: 'Extend campaign' }).click();
      await expect(adminPage.getByText('Campaign extended.')).toBeVisible();
      expect(await statusOf()).toBe('ACTIVE');

      await publicPage.reload();
      await expect(publicPage.getByText('Campaign products')).toBeVisible();
      await expect(publicPage.getByTestId('fundraiser-archive-summary')).toHaveCount(0);
      await publicPage.close();
    } finally {
      // Put the shared campaign back live, whatever happened, and check that it worked.
      const now = await stateOf();
      const base = now?.endDate ? new Date(now.endDate) : new Date();
      if (now?.status === 'PAUSED') {
        expect((await admin.post(`admin/campaigns/${id}/resume`)).ok()).toBeTruthy();
      }
      if (now?.status === 'ENDED') {
        const restored = await admin.post(`admin/campaigns/${id}/extend`, {
          data: { endDate: `${dayAfter(base, 30)}T23:59:59.000Z` },
        });
        expect(restored.ok()).toBeTruthy();
      }
      expect(await statusOf()).toBe('ACTIVE');
      await admin.dispose();
    }
  });
});
