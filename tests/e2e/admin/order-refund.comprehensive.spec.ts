import type { Page } from '@playwright/test';
import { test, expect, attachStrictPageGuards } from '../fixtures/test';
import { E2E_ORDER_PAID_ID, E2E_ORDER_PENDING_ID } from '../fixtures/seed-data';

/**
 * TTW-329: starting a refund from the admin order page. The order, the offered reasons and
 * the refusal come from the real API. The accepted refund is answered by the test, because
 * the real route calls api.paystack.co (covered by admin-refund-from-order.e2e-spec.ts).
 * Nothing here changes the seeded orders.
 */
const REFUND_ROUTE = /\/v1\/admin\/orders\/[^/]+\/refund$/;

const refundButton = (page: Page) => page.getByRole('button', { name: 'Initiate refund' });
const reasonSelect = (page: Page) => page.getByLabel('Refund reason');

test.describe('Admin order refund @comprehensive @admin', () => {
  test('requires a reason and sends it, with a new key for the next refund', async ({ page }) => {
    const bodies: Array<Record<string, unknown>> = [];
    await page.route(REFUND_ROUTE, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      bodies.push(route.request().postDataJSON() as Record<string, unknown>);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: {
          'access-control-allow-origin': new URL(page.url()).origin,
          'access-control-allow-credentials': 'true',
        },
        body: JSON.stringify({ id: 'refund-ui', status: 'PROCESSING', amount: 2500 }),
      });
    });
    await page.goto(`/admin/orders/${E2E_ORDER_PAID_ID}`);

    await page.getByLabel('Refund amount').fill('2500');
    await expect(refundButton(page)).toBeDisabled();

    const offered = await reasonSelect(page).locator('option').allTextContents();
    expect(offered).toContain('Quality / description remedy');
    // Not allowed before dispatch (TTW-041).
    expect(offered).not.toContain('Carrier lost/damaged (ops-confirmed)');

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      await page.getByLabel('Refund amount').fill('2500');
      await reasonSelect(page).selectOption('DEFECT_OR_NOT_AS_DESCRIBED');
      await page.getByLabel('Note').fill('Torn seam');
      await refundButton(page).click();
      await expect(page.getByText(/Money settles when Paystack confirms/)).toBeVisible();
      await expect(page.getByLabel('Refund amount')).toHaveValue('');
    }

    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toMatchObject({
      amount: 2500,
      reasonCode: 'DEFECT_OR_NOT_AS_DESCRIBED',
      reason: 'Torn seam',
    });
    expect(bodies[1].idempotencyKey).not.toBe(bodies[0].idempotencyKey);
  });

  test('shows the refusal of the API', async ({ context }) => {
    const page = await context.newPage();
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (message) =>
        message.text().includes('status of 400') && REFUND_ROUTE.test(message.location().url),
    });
    await page.goto(`/admin/orders/${E2E_ORDER_PAID_ID}`);
    // More than was captured: refused before any provider call.
    await page.getByLabel('Refund amount').fill('999999');
    await reasonSelect(page).selectOption('ADMIN_GOODWILL');
    await refundButton(page).click();
    await expect(page.getByText(/Refund amount must be between 0 and/)).toBeVisible();
    assertClean();
  });

  test('explains why an unpaid order cannot be refunded', async ({ page }) => {
    await page.goto(`/admin/orders/${E2E_ORDER_PENDING_ID}`);
    await expect(page.getByTestId('refund-blocked')).toHaveText(
      'Unpaid orders are not refundable; cancel instead.'
    );
    await expect(page.getByLabel('Refund amount')).toBeDisabled();
    await expect(reasonSelect(page)).toBeDisabled();
    await expect(refundButton(page)).toBeDisabled();
  });
});
