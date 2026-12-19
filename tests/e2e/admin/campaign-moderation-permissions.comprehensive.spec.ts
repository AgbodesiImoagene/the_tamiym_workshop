import { expect, type APIRequestContext } from '@playwright/test';
import { test as base } from '../fixtures/test';
import { createAdminApi } from '../fixtures/admin-api';

/**
 * TTW-325: campaign decisions need `campaigns.review`, design and media moderation needs
 * `moderation.manage`. The seeded Admin manager holds neither: it still reads campaigns, but sees no
 * control to decide on one, no Designs or Media tab, and is told it has no access by URL. The
 * seeded Super admin keeps everything. The API refusals (403 on every guarded route) are covered by
 * `apps/api/test/admin-campaign-moderation-permissions.e2e-spec.ts`.
 */
const test = base.extend<{ admin: APIRequestContext; campaignId: string }>({
  admin: async ({}, use) => {
    const admin = await createAdminApi();
    await use(admin);
    await admin.dispose();
  },
  campaignId: async ({ admin }, use) => {
    const response = await admin.get('admin/campaigns?limit=1');
    expect(response.ok()).toBeTruthy();
    const { items: campaigns } = (await response.json()) as { items: Array<{ id: string }> };
    expect(campaigns.length).toBeGreaterThan(0);
    await use(campaigns[0].id);
  },
});

test.describe('Admin campaign and moderation permissions @comprehensive @admin', () => {
  test('an Admin manager reads a campaign but has no control to decide on it (TTW-325)', async ({
    adminManagerPage,
    campaignId,
  }) => {
    await adminManagerPage.goto(`/admin/moderation/campaigns/${campaignId}`);
    await expect(
      adminManagerPage.getByText(/Your role can view this campaign but not decide on it/)
    ).toBeVisible();
    for (const name of ['Activate campaign', 'Reject campaign', 'Update status']) {
      await expect(adminManagerPage.getByRole('button', { name })).toHaveCount(0);
    }
  });

  test('an Admin manager has no Designs or Media tab and no access by URL (TTW-325)', async ({
    adminManagerPage,
  }) => {
    await adminManagerPage.goto('/admin/moderation/campaigns');
    await expect(
      adminManagerPage.getByRole('link', { name: 'Campaigns', exact: true })
    ).toBeVisible();
    await expect(adminManagerPage.getByRole('link', { name: 'Designs', exact: true })).toHaveCount(
      0
    );
    await expect(adminManagerPage.getByRole('link', { name: 'Media', exact: true })).toHaveCount(0);

    for (const path of ['/admin/moderation/designs', '/admin/moderation/media']) {
      await adminManagerPage.goto(path);
      await expect(
        adminManagerPage.getByText("You don't have access to moderate designs and images.")
      ).toBeVisible();
    }
  });

  test('a Super admin keeps every control (TTW-325)', async ({ adminPage, campaignId }) => {
    await adminPage.goto('/admin/moderation/campaigns');
    await expect(adminPage.getByRole('link', { name: 'Designs', exact: true })).toBeVisible();
    await expect(adminPage.getByRole('link', { name: 'Media', exact: true })).toBeVisible();

    await adminPage.goto(`/admin/moderation/campaigns/${campaignId}`);
    await expect(adminPage.getByRole('button', { name: 'Update status' })).toBeVisible();
    await expect(
      adminPage.getByText(/Your role can view this campaign but not decide on it/)
    ).toHaveCount(0);

    await adminPage.goto('/admin/moderation/designs');
    await expect(
      adminPage.getByText("You don't have access to moderate designs and images.")
    ).toHaveCount(0);
  });
});
