import path from 'node:path';
import { expect, type APIRequestContext } from '@playwright/test';
import { attachStrictPageGuards, authDir, test as base, urls } from '../fixtures/test';
import {
  addZoneArea,
  createAdminApi,
  createShippingZone,
  deleteShippingZone,
  listZoneAreas,
  stateCodeByName,
  type TestShippingZone,
} from '../fixtures/admin-api';
import {
  E2E_EXCEPTION_LGA_ONE,
  E2E_EXCEPTION_LGA_TWO,
  E2E_EXCEPTION_STATE_NAME,
} from '../fixtures/seed-data';

/**
 * TTW-242: one place, one active zone, against the real API and database.
 *
 * Ebonyi (with two LGAs) belongs to this spec alone, so the tests run one after
 * the other. Each zone has a name unique to the run and is removed afterwards.
 */
const test = base.extend<{
  admin: APIRequestContext;
  holder: TestShippingZone;
  zone: TestShippingZone;
}>({
  admin: async ({}, use) => {
    const admin = await createAdminApi();
    await use(admin);
    await admin.dispose();
  },
  holder: async ({ admin }, use) => {
    const zone = await createShippingZone(admin, `TTW-242 holder ${Date.now()}`);
    try {
      await use(zone);
    } finally {
      await deleteShippingZone(admin, zone.id);
    }
  },
  zone: async ({ admin }, use) => {
    const zone = await createShippingZone(admin, `TTW-242 zone ${Date.now()}`);
    try {
      await use(zone);
    } finally {
      await deleteShippingZone(admin, zone.id);
    }
  },
});

test.describe.configure({ mode: 'serial' });

async function lgaIdByName(admin: APIRequestContext, stateCode: string, name: string) {
  const res = await admin.get(`admin/geo/states/${stateCode}/lgas`);
  const lgas = (await res.json()) as Array<{ id: string; name: string }>;
  const lga = lgas.find((candidate) => candidate.name === name);
  if (!lga) throw new Error(`LGA "${name}" is not in the test database`);
  return lga.id;
}

test.describe('Admin zones: one place, one zone @comprehensive @admin', () => {
  test('a state held by another zone is labelled, cannot be added whole, and an LGA exception needs a confirmation', async ({
    browser,
    admin,
    holder,
    zone,
  }) => {
    // The two 409s are the confirmations this test provokes; the guard allows
    // those requests (adding an area, removing one) and nothing else.
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    const adminPage = await context.newPage();
    const assertClean = attachStrictPageGuards(adminPage, {
      allowConsoleError: (message) =>
        message.text().includes('status of 409') &&
        /\/v1\/admin\/shipping-zones\/[^/]+\/areas(\/[^/?]+)?$/.test(message.location().url),
    });
    try {
      const stateCode = await stateCodeByName(admin, E2E_EXCEPTION_STATE_NAME);
      await addZoneArea(admin, holder.id, stateCode);

      await adminPage.goto(`/admin/shipping/zones/${zone.id}`);
      await expect(adminPage.getByText(zone.name, { exact: true })).toBeVisible();

      // The state is labelled with the zone that holds it, and the whole state cannot be added.
      await adminPage.locator('#stateCode').click();
      await adminPage
        .getByRole('option', { name: `${E2E_EXCEPTION_STATE_NAME} — In zone ${holder.name}` })
        .click();
      await expect(adminPage.getByRole('button', { name: /Add coverage area/i })).toBeDisabled();
      await expect(adminPage.getByRole('note')).toContainText(`already in zone ${holder.name}`);
      expect(await listZoneAreas(admin, zone.id)).toEqual([]);

      // An LGA of that state is an exception: it is announced, then confirmed.
      await adminPage.locator('#lgaId').click();
      await adminPage.getByRole('option', { name: E2E_EXCEPTION_LGA_ONE, exact: true }).click();
      await expect(adminPage.getByRole('note')).toContainText('will have a different price');
      await adminPage.getByRole('button', { name: /Add coverage area/i }).click();

      const confirmation = adminPage.getByRole('alertdialog');
      await expect(confirmation).toContainText('different price from the rest of');
      await expect(confirmation).toContainText(holder.name);
      // Nothing is written before the admin confirms.
      expect(await listZoneAreas(admin, zone.id)).toEqual([]);
      await confirmation.getByRole('button', { name: 'Yes, continue' }).click();

      await expect(adminPage.getByRole('status')).toContainText('Zone area added.');
      expect(await listZoneAreas(admin, zone.id)).toHaveLength(1);
      await expect(
        adminPage.getByText(
          `Exception: the state of ${E2E_EXCEPTION_STATE_NAME} is in zone ${holder.name}`
        )
      ).toBeVisible();

      // The rule list no longer shows a priority.
      await expect(adminPage.getByText('ADMIN2 ·', { exact: false })).toBeVisible();
      await expect(adminPage.getByText('NG · Active', { exact: true })).toBeVisible();
      await expect(adminPage.getByText(/NG · Priority/)).toHaveCount(0);

      // The zone that holds the state says that one LGA has a different price.
      await adminPage.goto(`/admin/shipping/zones/${holder.id}`);
      await expect(adminPage.getByRole('note')).toContainText(
        `1 LGA has a different price (${E2E_EXCEPTION_LGA_ONE}, zone ${zone.name})`
      );

      // Removing the exception changes the price of that LGA back: it asks first.
      await adminPage.goto(`/admin/shipping/zones/${zone.id}`);
      await adminPage
        .getByRole('button', { name: new RegExp(`Remove ${E2E_EXCEPTION_STATE_NAME}`) })
        .click();
      await adminPage.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
      const change = adminPage.getByRole('alertdialog');
      await expect(change).toContainText('would change zone');
      await expect(change).toContainText(holder.name);
      await change.getByRole('button', { name: 'Yes, continue' }).click();
      await expect(adminPage.getByRole('status')).toContainText('removed from this zone');
      expect(await listZoneAreas(admin, zone.id)).toEqual([]);
      assertClean();
    } finally {
      await context.close();
    }
  });

  test('an LGA already in another active zone is labelled and cannot be chosen', async ({
    adminPage,
    admin,
    holder,
    zone,
  }) => {
    const stateCode = await stateCodeByName(admin, E2E_EXCEPTION_STATE_NAME);
    const lgaId = await lgaIdByName(admin, stateCode, E2E_EXCEPTION_LGA_ONE);
    const placed = await admin.post(`admin/shipping-zones/${holder.id}/areas`, {
      data: { stateCode, lgaId },
    });
    expect(placed.ok()).toBe(true);

    await adminPage.goto(`/admin/shipping/zones/${zone.id}`);
    await adminPage.locator('#stateCode').click();
    await adminPage.getByRole('option', { name: E2E_EXCEPTION_STATE_NAME, exact: true }).click();
    await adminPage.locator('#lgaId').click();

    const taken = adminPage.getByRole('option', {
      name: `${E2E_EXCEPTION_LGA_ONE} — In zone ${holder.name}`,
    });
    await expect(taken).toHaveAttribute('aria-disabled', 'true');
    await expect(
      adminPage.getByRole('option', { name: E2E_EXCEPTION_LGA_TWO, exact: true })
    ).not.toHaveAttribute('aria-disabled', 'true');
    expect(await listZoneAreas(admin, zone.id)).toEqual([]);
  });

  test('the API refuses a second active zone for the same state and names the zone', async ({
    admin,
    holder,
    zone,
  }) => {
    const stateCode = await stateCodeByName(admin, E2E_EXCEPTION_STATE_NAME);
    await addZoneArea(admin, holder.id, stateCode);
    const refused = await admin.post(`admin/shipping-zones/${zone.id}/areas`, {
      data: { stateCode },
    });
    expect(refused.status()).toBe(409);
    const body = (await refused.json()) as { code?: string; message?: string };
    expect(body.code).toBe('SHIPPING_PLACE_ALREADY_IN_ZONE');
    expect(body.message).toContain(holder.name);
    expect(await listZoneAreas(admin, zone.id)).toEqual([]);
  });
});
