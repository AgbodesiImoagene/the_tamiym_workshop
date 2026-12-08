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

const corsHeaders = (page: Page) => ({
  'access-control-allow-origin': new URL(page.url()).origin,
  'access-control-allow-credentials': 'true',
});

/** Answers the refund POSTs in order (the last answer repeats) and records their bodies. */
async function answerRefunds(page: Page, answers: Array<{ status: number; body: object }>) {
  const bodies: Array<Record<string, unknown>> = [];
  await page.route(REFUND_ROUTE, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const answer = answers[Math.min(bodies.length, answers.length - 1)];
    bodies.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({
      status: answer.status,
      contentType: 'application/json',
      headers: corsHeaders(page),
      body: JSON.stringify(answer.body),
    });
  });
  return bodies;
}

async function startRefund(page: Page, amount: string) {
  await page.getByLabel('Refund amount').fill(amount);
  await reasonSelect(page).selectOption('ADMIN_GOODWILL');
  await refundButton(page).click();
}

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

  test('keeps an unknown outcome, even after a reload, and retries the same refund', async ({
    context,
  }) => {
    const page = await context.newPage();
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (message) =>
        message.text().includes('status of 409') && REFUND_ROUTE.test(message.location().url),
    });
    const bodies = await answerRefunds(page, [
      {
        status: 409,
        body: { message: 'Refund provider is temporarily unavailable; retry the same request' },
      },
      { status: 200, body: { id: 'r', status: 'PROCESSING', providerRef: '991002' } },
      { status: 200, body: { id: 'r2', status: 'PROCESSING', providerRef: '991003' } },
    ]);
    await page.goto(`/admin/orders/${E2E_ORDER_PAID_ID}`);
    await startRefund(page, '2500');

    const unknown = page.getByTestId('refund-unresolved');
    await expect(unknown).toContainText('We do not know if this refund went through.');
    await expect(unknown).toContainText('temporarily unavailable');
    await expect(refundButton(page)).toBeDisabled();

    await page.reload();
    await expect(unknown).toBeVisible();
    await expect(page.getByLabel('Refund amount')).toBeDisabled();
    await unknown.getByRole('button', { name: 'Retry this refund' }).click();
    await expect(page.getByText(/Refund processing\./)).toBeVisible();
    await expect(unknown).toBeHidden();
    expect(bodies[1]).toEqual(bodies[0]);

    await startRefund(page, '2500');
    await expect.poll(() => bodies.length).toBe(3);
    expect(bodies[2].idempotencyKey).not.toBe(bodies[0].idempotencyKey);
    assertClean();
  });

  test('never sends again a refund Paystack already holds', async ({ page }) => {
    const bodies = await answerRefunds(page, [
      { status: 200, body: { id: 'r', status: 'NEEDS_ATTENTION', providerRef: '991004' } },
      { status: 200, body: { id: 'r2', status: 'FAILED', providerRef: '991005' } },
    ]);
    await page.goto(`/admin/orders/${E2E_ORDER_PAID_ID}`);
    await startRefund(page, '2500');
    await expect(page.getByText(/Paystack needs more information/)).toBeVisible();
    await startRefund(page, '2500');
    await expect(page.getByText(/Refund failed at Paystack\./)).toBeVisible();
    expect(bodies[1].idempotencyKey).not.toBe(bodies[0].idempotencyKey);
  });

  test('lets the admin drop an unresolved refund', async ({ context }) => {
    const page = await context.newPage();
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (message) => REFUND_ROUTE.test(message.location().url),
    });
    await answerRefunds(page, [{ status: 503, body: { message: 'down' } }]);
    await page.goto(`/admin/orders/${E2E_ORDER_PAID_ID}`);
    await startRefund(page, '2500');
    await page.getByRole('button', { name: 'Start a different refund' }).click();
    await expect(page.getByTestId('refund-unresolved')).toBeHidden();
    await expect(page.getByLabel('Refund amount')).toBeEnabled();
    // Nothing is left filled in, so one more click cannot send the same refund again.
    await expect(page.getByLabel('Refund amount')).toHaveValue('');
    await expect(reasonSelect(page)).toHaveValue('');
    await expect(refundButton(page)).toBeDisabled();
    assertClean();
  });

  test('keeps the order and the refund message when the reload of the order fails', async ({
    context,
  }) => {
    const page = await context.newPage();
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (message) => message.text().includes('status of 503'),
    });
    await answerRefunds(page, [{ status: 503, body: { message: 'down' } }]);
    await page.goto(`/admin/orders/${E2E_ORDER_PAID_ID}`);
    await expect(reasonSelect(page)).toBeEnabled();
    let orderReloads = 0;
    await page.route(`**/v1/admin/orders/${E2E_ORDER_PAID_ID}`, async (route) => {
      orderReloads += 1;
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        headers: corsHeaders(page),
        body: '{}',
      });
    });
    await startRefund(page, '2500');
    // React Query retries before it reports the error.
    await expect.poll(() => orderReloads, { timeout: 20_000 }).toBeGreaterThan(1);
    await expect(page.getByTestId('refund-unresolved')).toBeVisible();
    await expect(page.getByText('Order unavailable')).toBeHidden();
    assertClean();
  });
});
