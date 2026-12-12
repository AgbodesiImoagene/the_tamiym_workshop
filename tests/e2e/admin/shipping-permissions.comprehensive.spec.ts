import { expect, type APIRequestContext } from '@playwright/test';
import { test as base } from '../fixtures/test';
import {
  addZoneRate,
  createAdminApi,
  createShippingZone,
  deleteShippingZone,
  type TestShippingZone,
} from '../fixtures/admin-api';

/**
 * TTW-324: shipping writes need `shipping.manage`. The seeded Admin manager does not hold it, so it
 * sees zones and rates but none of the controls that change them; the seeded Super admin sees all.
 * The API refusals (403 on all 11 writes) are covered by
 * `apps/api/test/admin-shipping-permissions.e2e-spec.ts`.
 */
const test = base.extend<{ admin: APIRequestContext; zone: TestShippingZone }>({
  admin: async ({}, use) => {
    const admin = await createAdminApi();
    await use(admin);
    await admin.dispose();
  },
  zone: async ({ admin }, use, testInfo) => {
    const name = `TTW-324 zone w${testInfo.parallelIndex}-${Date.now()}`;
    const zone = await createShippingZone(admin, name);
    try {
      await addZoneRate(admin, zone.id, 1500);
      await use(zone);
    } finally {
      await deleteShippingZone(admin, zone.id);
    }
  },
});

test.describe('Admin shipping permissions @comprehensive @admin', () => {
  test('an Admin manager sees the zone list but cannot create a zone (TTW-324)', async ({
    adminManagerPage,
    zone,
  }) => {
    await adminManagerPage.goto('/admin/shipping/zones');
    await expect(
      adminManagerPage.getByText('You can view shipping but not change it.')
    ).toBeVisible();
    await expect(adminManagerPage.getByRole('button', { name: 'Create zone' })).toHaveCount(0);
    await expect(adminManagerPage.getByText('Operational note')).toHaveCount(0);
    await expect(adminManagerPage.getByRole('link', { name: 'Open zone' }).first()).toBeVisible();
  });

  test('an Admin manager reads a zone and its rates but has no control to change them (TTW-324)', async ({
    adminManagerPage,
    zone,
  }) => {
    await adminManagerPage.goto(`/admin/shipping/zones/${zone.id}`);
    await expect(
      adminManagerPage.getByText('You can view shipping but not change it.')
    ).toBeVisible();
    await expect(adminManagerPage.getByText(zone.name).first()).toBeVisible();
    await expect(adminManagerPage.getByText('STANDARD').first()).toBeVisible();

    for (const name of [
      /Edit STANDARD rate/i,
      /Delete STANDARD rate/i,
      'Save zone',
      'Delete zone',
      'Add coverage area',
      'Add shipping rate',
    ]) {
      await expect(adminManagerPage.getByRole('button', { name })).toHaveCount(0);
    }
    await expect(adminManagerPage.getByText('Edit zone')).toHaveCount(0);
    await expect(adminManagerPage.getByText('Add coverage area')).toHaveCount(0);
    await expect(adminManagerPage.getByText('Add shipping rate')).toHaveCount(0);
  });

  test('a Super admin keeps every control (TTW-324)', async ({ adminPage, zone }) => {
    await adminPage.goto(`/admin/shipping/zones/${zone.id}`);
    await expect(adminPage.getByRole('button', { name: /Edit STANDARD rate/i })).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Save zone' })).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Delete zone' })).toBeVisible();
    await expect(adminPage.getByText('You can view shipping but not change it.')).toHaveCount(0);

    await adminPage.goto('/admin/shipping/zones');
    await expect(adminPage.getByRole('button', { name: 'Create zone' })).toBeVisible();
  });
});
