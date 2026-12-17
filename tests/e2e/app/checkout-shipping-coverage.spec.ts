import path from 'node:path';
import {
  addZoneArea,
  addZoneRate,
  createAdminApi,
  createShippingZone,
  deleteShippingZone,
  stateCodeByName,
} from '../fixtures/admin-api';
import { addClassicTeeToCart } from '../fixtures/cart';
import { authDir, expect, test, urls, attachStrictPageGuards } from '../fixtures/test';

/**
 * TTW-086 — an address outside every shipping zone is refused with a clear
 * message instead of a ₦0 delivery fee, the cart survives, and a covered
 * address quotes again.
 *
 * Quotes hit the real API. The checkout does not let a customer pick a state we
 * do not deliver to (TTW-301), so the refusal is reached as a customer still can:
 * the zone of Zamfara (a state used by this journey alone) is removed while the
 * checkout is open. Lagos is covered by seed:e2e. The organiser account is used
 * because checkout saves the form as the primary address, and the customer
 * account's address is shared with checkout-idempotency.spec.ts, which runs
 * in parallel.
 *
 * The refused quote is a deliberate 400, which Chromium logs as a console
 * error. The strict guard tolerates that one line for POST /v1/orders/quote
 * only; any other console error still fails the test.
 */
const REFUSAL =
  "We don't deliver to this address yet. Check the state and LGA, or use another delivery address. Your cart is saved.";

test.describe('Checkout shipping coverage @app @journey', () => {
  // Both journeys save the organiser's primary address, so they run one after the other.
  // The TTW-153 journey comes first: a failure of the older one cannot skip it.
  test.describe.configure({ mode: 'serial' });

  /**
   * TTW-153 — the customer chooses a delivery option. The zone (Gombe, used by this
   * journey alone) offers STANDARD ₦1,500 and EXPRESS ₦4,000; choosing Express prices
   * the quote again, and the order is created, and charged, with Express.
   */
  test('offers the delivery options of the zone, prices the chosen one, and orders with it (TTW-153)', async ({
    browser,
  }) => {
    const admin = await createAdminApi();
    const zone = await createShippingZone(admin, `TTW-153 zone ${Date.now()}`);
    const context = await browser.newContext({
      baseURL: urls.app,
      storageState: path.join(authDir, 'organiser.json'),
    });
    try {
      await addZoneArea(admin, zone.id, await stateCodeByName(admin, 'Gombe'));
      await addZoneRate(admin, zone.id, 1500);
      const express = await admin.post(`admin/shipping-zones/${zone.id}/rates`, {
        data: {
          serviceLevel: 'express',
          currency: 'NGN',
          flatFee: 4000,
          priority: 100,
          minDeliveryDays: 1,
          maxDeliveryDays: 2,
        },
      });
      expect(express.ok(), await express.text()).toBe(true);

      const page = await context.newPage();
      const quotes: Array<{ serviceLevel?: string }> = [];
      page.on('request', (request) => {
        if (request.method() === 'POST' && /\/v1\/orders\/quote$/.test(request.url())) {
          quotes.push(request.postDataJSON() as { serviceLevel?: string });
        }
      });

      await addClassicTeeToCart(page);
      const addressesLoaded = page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' && /\/v1\/users\/addresses$/.test(response.url())
      );
      await page.goto('/dashboard/checkout');
      await addressesLoaded;
      await page.getByLabel('Recipient Name').fill('Options Tester');
      await page.getByLabel('Phone').fill('+2348012345678');
      await page.getByLabel('Street Address').fill('1 Options Street');
      await page.getByLabel('City').fill('Gombe');
      await page.getByLabel('State').selectOption({ label: 'Gombe' });
      // Gombe has no LGA in the e2e database; a full database lists them, so choose the first.
      const lgaChoices = page.getByLabel('LGA').locator('option:not([value=""])');
      if ((await lgaChoices.count()) > 0) {
        await page.getByLabel('LGA').selectOption({ index: 1 });
      }
      await page.getByRole('button', { name: 'Review quote' }).click();

      // Both options, with their delivery days; the default is Standard.
      const standard = page.getByRole('radio', { name: /Standard/ });
      const expressOption = page.getByRole('radio', { name: /Express/ });
      await expect(standard).toBeChecked();
      await expect(standard).toHaveAccessibleName(/1,500/);
      await expect(expressOption).toHaveAccessibleName(/4,000/);
      await expect(expressOption).toHaveAccessibleName(/1-2 days/);
      expect(quotes[0].serviceLevel).toBeUndefined();

      // Choosing Express prices the quote again with it.
      await expressOption.check();
      await expect(expressOption).toBeChecked();
      await expect.poll(() => quotes.at(-1)?.serviceLevel).toBe('EXPRESS');
      await expect(page.getByRole('button', { name: 'Place order and pay' })).toBeEnabled();

      // The order is created with Express and charged its price.
      const orderRequest = page.waitForRequest(
        (request) => request.method() === 'POST' && /\/v1\/orders$/.test(request.url())
      );
      const orderResponse = page.waitForResponse(
        (response) => response.request().method() === 'POST' && /\/v1\/orders$/.test(response.url())
      );
      await page.getByRole('button', { name: 'Place order and pay' }).click();
      expect((await orderRequest).postDataJSON()).toMatchObject({ serviceLevel: 'EXPRESS' });
      const order = (await (await orderResponse).json()) as {
        shippingFee: string | number;
        shippingBreakdown?: { serviceLevel?: string };
      };
      expect(Number(order.shippingFee)).toBe(4000);
      expect(order.shippingBreakdown?.serviceLevel).toBe('EXPRESS');
    } finally {
      await context.close();
      await deleteShippingZone(admin, zone.id);
      await admin.dispose();
    }
  });

  test('refuses an uncovered state, keeps the cart, then quotes a covered state', async ({
    browser,
  }) => {
    const admin = await createAdminApi();
    const zone = await createShippingZone(admin, `TTW-086 zone ${Date.now()}`);
    const context = await browser.newContext({
      baseURL: urls.app,
      storageState: path.join(authDir, 'organiser.json'),
    });
    try {
      await addZoneArea(admin, zone.id, await stateCodeByName(admin, 'Zamfara'));
      await addZoneRate(admin, zone.id, 1500);

      const page = await context.newPage();
      const assertClean = attachStrictPageGuards(page, {
        allowConsoleError: (message) =>
          message.text().includes('status of 400') &&
          /\/v1\/orders\/quote$/.test(message.location().url),
      });

      const quoteStatuses: number[] = [];
      page.on('response', (response) => {
        if (response.request().method() === 'POST' && /\/v1\/orders\/quote$/.test(response.url())) {
          quoteStatuses.push(response.status());
        }
      });
      const refusal = page.getByRole('alert').filter({ hasText: REFUSAL });

      // The page prefills the form once the saved addresses load; typing before
      // that would be overwritten.
      async function openCheckout() {
        const addressesLoaded = page.waitForResponse(
          (response) =>
            response.request().method() === 'GET' && /\/v1\/users\/addresses$/.test(response.url())
        );
        await page.goto('/dashboard/checkout');
        const saved = (await (await addressesLoaded).json()) as unknown[];
        if (saved.length > 0) {
          await expect(page.getByText(/saved address\(es\) found/)).toBeVisible();
        }
      }

      await addClassicTeeToCart(page);

      await openCheckout();
      await page.getByLabel('Recipient Name').fill('Coverage Tester');
      await page.getByLabel('Phone').fill('+2348012345678');
      await page.getByLabel('Street Address').fill('1 Coverage Street');
      await page.getByLabel('City').fill('Abuja');
      // TTW-087: the state is chosen from our list, so it cannot be misspelled.
      await expect(page.getByLabel('State')).not.toHaveJSProperty('tagName', 'INPUT');
      await page.getByLabel('State').selectOption({ label: 'Zamfara' });
      // We stop delivering there while the customer is still on the page.
      await deleteShippingZone(admin, zone.id);
      await page.getByRole('button', { name: 'Review quote' }).click();

      await expect(refusal).toBeVisible();
      await expect(page.getByText('Quote first')).toHaveCount(2);
      await expect(page.getByRole('button', { name: 'Place order and pay' })).toBeDisabled();
      expect(quoteStatuses).toEqual([400]);

      await page.goto('/dashboard/cart');
      await expect(page.getByRole('heading', { name: 'Classic Tee' })).toBeVisible();

      await openCheckout();
      await page.getByLabel('City').fill('Ikeja');
      await page.getByLabel('State').selectOption({ label: 'Lagos' });
      await page.getByLabel('LGA').selectOption({ label: 'Ikeja' });
      // TTW-301: the reloaded list no longer offers the state we stopped delivering to.
      await expect(
        page.getByLabel('State').locator('option', { hasText: 'Zamfara - Not delivered yet' })
      ).toBeDisabled();
      await page.getByRole('button', { name: 'Review quote' }).click();

      await expect(page.getByRole('button', { name: 'Place order and pay' })).toBeEnabled();
      await expect(refusal).toHaveCount(0);
      await expect(page.getByText('Quote first')).toHaveCount(0);
      expect(quoteStatuses).toEqual([400, 200]);

      assertClean();
    } finally {
      await context.close();
      await deleteShippingZone(admin, zone.id);
      await admin.dispose();
    }
  });
});
