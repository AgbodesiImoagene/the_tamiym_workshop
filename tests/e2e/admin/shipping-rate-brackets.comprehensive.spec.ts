import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { apiLogin, createApiContext } from '../fixtures/api';
import {
  addZoneArea,
  addZoneRate,
  createAdminApi,
  createShippingZone,
  deleteShippingZone,
  listZoneRates,
  stateCodeByName,
  type TestShippingZone,
} from '../fixtures/admin-api';
import { e2eUsers } from '../fixtures/identities';
import { test as base } from '../fixtures/test';

/**
 * TTW-098: an admin makes a rate depend on the number of items from the
 * screen, and a shopper with a larger order is quoted a higher delivery fee.
 * Real API and database; the quote is read as the shopper would.
 *
 * The zone is thrown away after the test and covers Yobe, a state seeded for
 * this spec alone, so no other spec's coverage changes.
 */
const TEE_WHITE_LARGE_VARIANT_ID = 'e2e-variant-tee-white-l';

const test = base.extend<{ admin: APIRequestContext; zone: TestShippingZone }>({
  admin: async ({}, use) => {
    const admin = await createAdminApi();
    await use(admin);
    await admin.dispose();
  },
  zone: async ({ admin }, use, testInfo) => {
    const name = `TTW-098 zone w${testInfo.parallelIndex}-${Date.now()}`;
    const zone = await createShippingZone(admin, name);
    try {
      await use(zone);
    } finally {
      await deleteShippingZone(admin, zone.id);
    }
  },
});

/**
 * "Fee depends on" of the rate being edited. Since TTW-303 the create form has
 * one too, so the role and name alone match two menus; the edit form's id starts
 * with `edit-`.
 */
const editedRateBasis = (page: Page) => page.locator('[id^="edit-"][id$="-basis"]');

type ZoneRateMarks = {
  priority: number;
  serviceLevel: string;
  bracketBasis: string | null;
  offeredAtCheckout: boolean;
};

async function shippingFeeFor(
  customerApi: APIRequestContext,
  csrfToken: string,
  addressId: string,
  quantity: number
) {
  const res = await customerApi.post('orders/quote', {
    headers: { 'x-csrf-token': csrfToken },
    data: {
      shippingAddressId: addressId,
      items: [{ variantId: TEE_WHITE_LARGE_VARIANT_ID, quantity }],
    },
  });
  expect(res.ok(), await res.text()).toBe(true);
  return Number(((await res.json()) as { shippingFee: number | string }).shippingFee);
}

test.describe('Admin shipping rate brackets @comprehensive @admin', () => {
  test('an admin sets a bracket by items and a larger order pays more (TTW-098)', async ({
    adminPage,
    admin,
    zone,
  }) => {
    await addZoneArea(admin, zone.id, await stateCodeByName(admin, 'Yobe'));
    await addZoneRate(admin, zone.id, 1500);

    const customerApi = await createApiContext('CUSTOMER');
    let addressId: string | null = null;
    let csrf = '';
    try {
      const { csrfToken } = await apiLogin(
        customerApi,
        e2eUsers.customer.email,
        e2eUsers.customer.password,
        'CUSTOMER'
      );
      csrf = csrfToken;
      // TTW-221: a Nigerian state that has LGAs needs one on the address, or the quote answers
      // 400 ADDRESS_LGA_REQUIRED. The zone maps the whole state, so any of its LGAs will do.
      const lgasRes = await customerApi.get('geo/states/YO/lgas');
      expect(lgasRes.ok(), await lgasRes.text()).toBe(true);
      const [lga] = (await lgasRes.json()) as Array<{ id: string }>;
      expect(lga, 'Yobe has LGAs in the test database').toBeDefined();
      const created = await customerApi.post('users/addresses', {
        headers: { 'x-csrf-token': csrfToken },
        data: {
          addressLine1: '1 Bracket Road',
          city: 'Damaturu',
          state: 'Yobe',
          stateCode: 'YO',
          lgaId: lga!.id,
          country: 'Nigeria',
          isDefault: false,
        },
      });
      expect(created.status(), await created.text()).toBe(201);
      addressId = ((await created.json()) as { id: string }).id;

      // Before: one item or five items, the same fee.
      expect(await shippingFeeFor(customerApi, csrfToken, addressId, 1)).toBe(1500);
      expect(await shippingFeeFor(customerApi, csrfToken, addressId, 5)).toBe(1500);

      await adminPage.goto(`/admin/shipping/zones/${zone.id}`);
      await adminPage.getByRole('button', { name: /Edit STANDARD rate/i }).click();
      await editedRateBasis(adminPage).click();
      await adminPage.getByRole('option', { name: 'By number of items' }).click();
      await adminPage.getByRole('button', { name: 'Add bracket' }).click();
      await adminPage.getByLabel('From (items)').fill('5');
      await adminPage.getByLabel('Fee from here').fill('4000');
      await adminPage.getByRole('button', { name: 'Save rate' }).click();
      await expect(adminPage.getByRole('status')).toContainText('Shipping rate updated');

      // The bracket is stored, shown on the rate, and used by the quote.
      await expect(adminPage.getByRole('list', { name: 'STANDARD brackets' })).toContainText(
        'From 5 items'
      );
      const [rate] = await listZoneRates(admin, zone.id);
      expect(rate).toMatchObject({ bracketBasis: 'QUANTITY' });
      expect(await shippingFeeFor(customerApi, csrfToken, addressId, 1)).toBe(1500);
      expect(await shippingFeeFor(customerApi, csrfToken, addressId, 5)).toBe(4000);

      // Back to a flat fee: the larger order pays the flat fee again.
      await adminPage.getByRole('button', { name: /Edit STANDARD rate/i }).click();
      await editedRateBasis(adminPage).click();
      await adminPage.getByRole('option', { name: 'Flat fee only' }).click();
      await adminPage.getByRole('button', { name: 'Save rate' }).click();
      await expect(adminPage.getByRole('list', { name: 'STANDARD brackets' })).toHaveCount(0);
      expect(await shippingFeeFor(customerApi, csrfToken, addressId, 5)).toBe(1500);
    } finally {
      if (addressId) {
        await customerApi.delete(`users/addresses/${addressId}`, {
          headers: { 'x-csrf-token': csrf },
        });
      }
      await customerApi.dispose();
    }
  });

  test('refuses an incomplete bracket and saves nothing (TTW-098)', async ({
    adminPage,
    admin,
    zone,
  }) => {
    await addZoneRate(admin, zone.id, 1500);
    await adminPage.goto(`/admin/shipping/zones/${zone.id}`);

    await adminPage.getByRole('button', { name: /Edit STANDARD rate/i }).click();
    await editedRateBasis(adminPage).click();
    await adminPage.getByRole('option', { name: 'By total weight' }).click();
    await adminPage.getByRole('button', { name: 'Add bracket' }).click();
    await adminPage.getByLabel('From (g)').fill('5000');
    await adminPage.getByRole('button', { name: 'Save rate' }).click();

    await expect(
      adminPage.getByRole('alert').filter({ hasText: 'Fill in every bracket.' })
    ).toBeVisible();
    const [rate] = await listZoneRates(admin, zone.id);
    expect(rate).not.toMatchObject({ bracketBasis: 'WEIGHT_GRAMS' });
  });
  test('an admin creates a rate with brackets from the screen and sees which rate customers are offered (TTW-303, TTW-153)', async ({
    adminPage,
    admin,
    zone,
  }) => {
    // No area: this zone covers no state, so it cannot change another test's quote.
    await addZoneRate(admin, zone.id, 1500); // priority 100

    const readRates = async () => {
      const res = await admin.get(`admin/shipping-zones/${zone.id}`);
      expect(res.ok(), await res.text()).toBe(true);
      return ((await res.json()) as { rates: ZoneRateMarks[] }).rates;
    };

    await adminPage.goto(`/admin/shipping/zones/${zone.id}`);
    await expect(adminPage.getByText('Offered at checkout')).toHaveCount(1);

    // A bracket that is not complete: the page says why the button stays off.
    await adminPage.getByLabel('Flat fee', { exact: true }).fill('2000');
    await adminPage.getByLabel('Priority', { exact: true }).fill('5');
    await adminPage.getByRole('combobox', { name: 'Fee depends on' }).click();
    await adminPage.getByRole('option', { name: 'By number of items' }).click();
    await adminPage.getByRole('button', { name: 'Add bracket' }).click();
    await adminPage.getByLabel('From (items)').fill('3');
    await expect(
      adminPage.getByRole('alert').filter({ hasText: 'Fill in every bracket.' })
    ).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Add shipping rate' })).toBeDisabled();

    await adminPage.getByLabel('Fee from here').fill('2500');
    await adminPage.getByRole('button', { name: 'Add shipping rate' }).click();
    await expect(adminPage.getByRole('status')).toContainText('Shipping rate added');

    // The new rate has its bracket and took the offer from the old one, on screen and in the API.
    await expect(adminPage.getByRole('list', { name: 'STANDARD brackets' })).toContainText(
      'From 3 items'
    );
    await expect(adminPage.getByText('Offered at checkout')).toHaveCount(1);
    let rates = await readRates();
    expect(rates.find((r) => r.priority === 5)).toMatchObject({
      offeredAtCheckout: true,
      bracketBasis: 'QUANTITY',
    });
    expect(rates.find((r) => r.priority === 100)).toMatchObject({ offeredAtCheckout: false });

    // A name typed in lower case is written in capitals, and the rate is offered too: customers choose.
    await adminPage.getByLabel('Service level').fill('express');
    await expect(adminPage.getByLabel('Service level')).toHaveValue('EXPRESS');
    await adminPage.getByLabel('Flat fee', { exact: true }).fill('9000');
    await adminPage.getByLabel('Priority', { exact: true }).fill('1');
    await adminPage.getByRole('button', { name: 'Add shipping rate' }).click();
    await expect(adminPage.getByText('Offered at checkout')).toHaveCount(2);
    await expect(adminPage.getByText('Not offered to customers yet')).toHaveCount(0);
    rates = await readRates();
    expect(rates.find((r) => r.serviceLevel === 'EXPRESS')).toMatchObject({
      offeredAtCheckout: true,
    });
    expect(rates.find((r) => r.priority === 5)).toMatchObject({ offeredAtCheckout: true });

    // Switching the rate off stops offering it.
    await adminPage.getByRole('button', { name: /Edit EXPRESS rate/i }).click();
    await adminPage.getByRole('checkbox', { name: 'Rate is active' }).uncheck();
    await adminPage.getByRole('button', { name: 'Save rate' }).click();
    await expect(adminPage.getByText('Offered at checkout')).toHaveCount(1);
    rates = await readRates();
    expect(rates.find((r) => r.serviceLevel === 'EXPRESS')).toMatchObject({
      offeredAtCheckout: false,
    });
  });
});
