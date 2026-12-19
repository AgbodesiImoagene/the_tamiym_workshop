import { expect } from '@playwright/test';
import { test } from '../fixtures/test';
import { createAdminApi } from '../fixtures/admin-api';
import { E2E_CAMPAIGN_SLUG_ACTIVE } from '../fixtures/seed-data';

/**
 * TTW-140 / TTW-141: the admin campaign page offers Resume only for a paused campaign, and Extend for a
 * live or ended one. The paused and ended journeys run in `campaign-lifecycle.comprehensive.spec.ts`,
 * on a seeded campaign that passes the readiness checks (the campaign used here does not, so it is
 * only looked at, never paused or ended).
 */
test.describe('Admin campaign page controls @comprehensive @admin', () => {
  test('an active campaign offers Extend but no Resume (TTW-140, TTW-141)', async ({
    adminPage,
  }) => {
    const admin = await createAdminApi();
    const response = await admin.get(`admin/campaigns?q=${E2E_CAMPAIGN_SLUG_ACTIVE}&limit=50`);
    const { items: campaigns } = (await response.json()) as {
      items: Array<{ id: string; slug: string }>;
    };
    const campaign = campaigns.find((entry) => entry.slug === E2E_CAMPAIGN_SLUG_ACTIVE);
    await admin.dispose();
    expect(campaign, 'the seeded active campaign').toBeTruthy();

    await adminPage.goto(`/admin/campaigns/${campaign!.id}`);
    await expect(adminPage.getByRole('button', { name: 'Activate campaign' })).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Resume campaign' })).toHaveCount(0);

    const extend = adminPage.getByRole('button', { name: 'Extend campaign' });
    await expect(extend).toBeVisible();
    await expect(extend).toBeDisabled();
    await adminPage.getByLabel('New end date').fill('2099-01-01');
    await expect(extend).toBeEnabled();
  });
});
