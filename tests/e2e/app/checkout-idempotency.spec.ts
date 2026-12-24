import { expect } from '@playwright/test';
import { addClassicTeeToCart } from '../fixtures/cart';
import { test } from '../fixtures/test';

/**
 * TTW-037 — a retry after a failed payment initiation reuses the same order
 * and keeps the cart until payment settles.
 *
 * Order creation and quoting hit the real API. Only payment initiation is
 * intercepted: the first call fails at the network layer, the second returns a
 * simulated Paystack session (ordinary CI never calls live Paystack).
 */
// TTW-231: its own customer, because checkout saves the address and parallel journeys must not share it.
test.use({ customerAuthState: 'customer-checkout-idempotency' });

test.describe('Customer checkout retry @app @journey', () => {
  test('re-clicking after a payment initiation failure creates one order', async ({
    customerPage,
    paystack,
  }) => {
    const createdOrderIds: string[] = [];
    customerPage.on('response', async (response) => {
      if (response.request().method() === 'POST' && /\/v1\/orders$/.test(response.url())) {
        const body = (await response.json().catch(() => null)) as { id?: string } | null;
        if (body?.id) createdOrderIds.push(body.id);
      }
    });

    let initiateCalls = 0;
    await customerPage.route('**/v1/orders/*/initiate-payment', async (route) => {
      initiateCalls += 1;
      if (initiateCalls === 1) {
        // Dropped connection; the strict page guard tolerates cancellations only
        // (net::ERR_ABORTED on Chromium, where this spec runs).
        await route.abort('aborted');
        return;
      }
      const orderId = route.request().url().split('/orders/')[1].split('/')[0];
      const session = paystack.initializeTransaction(`ord-${orderId}`);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...session, attemptOutcome: session.outcome }),
      });
    });
    await customerPage.route('https://checkout.paystack.test/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Paystack test</h1>' })
    );

    await addClassicTeeToCart(customerPage);

    await customerPage.goto('/dashboard/checkout');
    await expect(customerPage.getByLabel('City')).toHaveValue('Ikeja');
    await customerPage.getByRole('button', { name: 'Review quote' }).click();
    const placeOrder = customerPage.getByRole('button', { name: 'Place order and pay' });
    await expect(placeOrder).toBeEnabled();

    await placeOrder.click();
    await expect(customerPage.getByRole('button', { name: 'Place order and pay' })).toBeEnabled();
    await expect(customerPage.getByText('Classic Tee').first()).toBeVisible();

    await placeOrder.click();
    await customerPage.waitForURL(/checkout\.paystack\.test/);

    expect(initiateCalls).toBe(2);
    expect(createdOrderIds).toHaveLength(2);
    expect(new Set(createdOrderIds).size).toBe(1);

    await customerPage.goto('/dashboard/cart');
    await expect(customerPage.getByRole('heading', { name: 'Classic Tee' })).toBeVisible();
    // TTW-389: the cart keeps its lines, says an unpaid order exists, sends the customer to pay
    // that same order, and no longer offers a second checkout until the cart is edited.
    await expect(customerPage.getByText('You have an unpaid order for these items')).toBeVisible();
    await expect(customerPage.getByRole('link', { name: 'Pay now' })).toHaveAttribute(
      'href',
      `/orders/${createdOrderIds[0]}/confirm`
    );
    await expect(customerPage.getByRole('button', { name: 'Proceed to checkout' })).toBeDisabled();
    await expect(customerPage.getByRole('link', { name: 'Proceed to checkout' })).toHaveCount(0);
  });
});
