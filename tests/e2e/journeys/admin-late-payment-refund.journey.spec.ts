import { createHmac } from 'node:crypto';
import { test, expect, urls } from '../fixtures/test';

/**
 * TTW-329 (and TTW-244): a payment that arrives after the order was cancelled is refunded
 * from the admin screen. No first-party route is faked: Paystack's signed charge.success
 * goes to the real webhook, and the refund goes through the real admin API and database.
 * Only api.paystack.co is replaced, inside the API process (paystack-refund-stub.cjs).
 *
 * The test changes the seeded cancelled order for good, so it needs a freshly seeded
 * database (same note as the admin shipment journey).
 */
const ORDER_ID = 'e2e-order-cancelled';
const PAYMENT_REFERENCE = 'pay_e2e_cancelled';
const TOTAL = 8500;

test.describe('Admin late payment refund @journey @admin @critical', () => {
  test('records the late payment, preselects it and starts the refund', async ({
    api,
    adminPage,
  }) => {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    expect(secret, 'PAYSTACK_SECRET_KEY signs the test webhook').toBeTruthy();
    const payload = JSON.stringify({
      event: 'charge.success',
      data: {
        reference: PAYMENT_REFERENCE,
        amount: TOTAL * 100,
        currency: 'NGN',
        status: 'success',
      },
    });
    const webhook = await api.post(`${urls.api}/v1/webhooks/paystack`, {
      headers: {
        'content-type': 'application/json',
        'x-paystack-signature': createHmac('sha512', secret!).update(payload).digest('hex'),
      },
      data: payload,
    });
    expect(webhook.status()).toBeLessThan(300);

    await adminPage.goto(`/admin/orders/${ORDER_ID}`);
    await expect(adminPage.getByLabel('Refund amount')).toHaveValue(String(TOTAL));
    await expect(adminPage.getByLabel('Refund reason')).toHaveValue(
      'LATE_PAYMENT_AFTER_CANCELLATION'
    );
    await adminPage.getByRole('button', { name: 'Initiate refund' }).click();

    await expect(
      adminPage.getByText('Refund processing. Money settles when Paystack confirms.')
    ).toBeVisible();
    await expect(adminPage.getByText('LATE_PAYMENT_AFTER_CANCELLATION')).toBeVisible();
    // Not settled yet: the order stays cancelled and nothing is prefilled a second time.
    await expect(adminPage.getByTestId('admin-order-status')).toContainText(/cancelled/i);
    await expect(adminPage.getByLabel('Refund amount')).toHaveValue('');
  });
});
