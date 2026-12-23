import { type BrowserContext } from '@playwright/test';
import { originForSurface } from '../fixtures/api';
import { expect, test, urls } from '../fixtures/test';

/**
 * TTW-384, TTW-387 and TTW-384's admin buttons: the print shop gets a print file for each side
 * of an ordered design, even when the order was not placed from the product page that draws
 * it. The file made at checkout is frozen with the order; the admin downloads and prints it.
 *
 * The design is created through the API and the product page's own upload is cut, so the
 * checkout is the only thing that can make the file. Quote, order and the files are the real
 * API and the real object store (MinIO, see tests/e2e/README.md); only payment initiation is
 * answered with a simulated Paystack session, as in design-order.spec.ts.
 */
// The hoodie's front has a print area: only a face with one can have a print file.
const PRODUCT_ID = 'e2e-product-campus-hoodie';
const FRONT_VIEW_ID = 'e2e-product-view-hoodie-front';

async function createDesign(context: BrowserContext, csrfToken: string, name: string) {
  const created = await context.request.post(`${urls.api}/v1/designs`, {
    headers: { Origin: originForSurface('CUSTOMER'), 'x-csrf-token': csrfToken },
    data: {
      name,
      productId: PRODUCT_ID,
      designData: {
        version: 1,
        productId: PRODUCT_ID,
        views: {
          front: {
            productViewId: FRONT_VIEW_ID,
            fabricJson: { objects: [{ type: 'IText', text: name, left: 50, top: 50 }] },
            isUsed: true,
            layerCount: 1,
          },
        },
      },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  return (await created.json()) as { id: string; name: string };
}

test.describe('Print files of an ordered design @comprehensive @app @admin', () => {
  test.use({ customerAuthState: 'customer-design-order' });

  test('the checkout makes the missing print file, the order freezes it, and the admin downloads and prints it', async ({
    customerPage: page,
    adminPage,
    paystack,
  }) => {
    const stamp = Date.now();
    const context = page.context();
    const me = await context.request.get(`${urls.api}/v1/auth/me`, {
      headers: { Origin: originForSurface('CUSTOMER') },
    });
    expect(me.ok(), await me.text()).toBeTruthy();
    const csrfToken = ((await me.json()) as { csrf_token?: string }).csrf_token ?? '';
    const design = await createDesign(context, csrfToken, `Print file ${stamp}`);

    let orderId: string | undefined;
    page.on('response', async (response) => {
      if (response.request().method() === 'POST' && /\/v1\/orders$/.test(response.url())) {
        const body = (await response.json().catch(() => null)) as { id?: string } | null;
        if (body?.id) orderId = body.id;
      }
    });
    await page.route('**/v1/orders/*/initiate-payment', async (route) => {
      const id = route.request().url().split('/orders/')[1].split('/')[0];
      const session = paystack.initializeTransaction(`ord-${id}`);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...session, attemptOutcome: session.outcome }),
      });
    });
    await page.route('https://checkout.paystack.test/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Paystack test</h1>' })
    );

    // The product page's own upload is cut: the page must not stop the customer from ordering.
    await page.route('**/v1/designs/*/print-files/*', (route) => route.abort('aborted'));
    await page.goto('/dashboard/design');
    await page
      .getByRole('article')
      .filter({ hasText: design.name })
      .getByRole('link', { name: 'Order' })
      .click();
    await expect(page.getByText('Ordering your design')).toBeVisible();
    await page.getByLabel('Quantity for Medium').fill('1');
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await expect(page.getByText(/1 item was added to your cart/i)).toBeVisible();
    await page.unroute('**/v1/designs/*/print-files/*');

    // The checkout asks which files are missing, makes and sends them.
    const status = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/v1/designs/${design.id}/print-files`) && r.request().method() === 'GET'
    );
    const upload = page.waitForResponse(
      (r) =>
        r.url().includes(`/v1/designs/${design.id}/print-files/front`) &&
        r.request().method() === 'PUT'
    );
    await page.goto('/dashboard/checkout');
    expect((await status).status()).toBe(200);
    expect((await upload).status()).toBe(200);
    await expect(page.getByLabel('City')).toHaveValue('Ikeja');
    await page.getByRole('button', { name: 'Review quote' }).click();
    await expect(page.getByRole('button', { name: 'Place order and pay' })).toBeEnabled();
    await page.getByRole('button', { name: 'Place order and pay' }).click();
    await page.waitForURL(/checkout\.paystack\.test/);
    expect(orderId, 'order id from POST /v1/orders').toBeTruthy();

    // Admin: the face has a print file, and both buttons work on the real stored file.
    await adminPage.addInitScript(() => {
      // Print opens a hidden frame holding the picture; record that it loaded.
      (window as unknown as { __printFrames: number[] }).__printFrames = [];
      new MutationObserver((records) => {
        for (const record of records) {
          record.addedNodes.forEach((node) => {
            if (node instanceof HTMLIFrameElement && node.hasAttribute('data-print-frame')) {
              node.addEventListener('load', () => {
                const img = node.contentDocument?.querySelector('img');
                (window as unknown as { __printFrames: number[] }).__printFrames.push(
                  img ? img.naturalWidth : -1
                );
              });
            }
          });
        }
      }).observe(document, { childList: true, subtree: true });
    });
    await adminPage.goto(`/admin/orders/${orderId}`);
    const front = adminPage.getByTestId('print-side-front');
    await expect(
      front.getByText(/Print file: design only, cropped to the print area/)
    ).toBeVisible();

    const download = adminPage.waitForEvent('download');
    await front.getByRole('button', { name: 'Download print file (Front)' }).click();
    const saved = await download;
    expect(saved.suggestedFilename()).toBe('print-file-front.png');
    const path = await saved.path();
    const { readFileSync } = await import('node:fs');
    const bytes = readFileSync(path);
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');

    await front.getByRole('button', { name: 'Print (Front)' }).click();
    await expect
      .poll(() =>
        adminPage.evaluate(() => (window as unknown as { __printFrames: number[] }).__printFrames)
      )
      .toEqual([expect.any(Number)]);
    const [naturalWidth] = await adminPage.evaluate(
      () => (window as unknown as { __printFrames: number[] }).__printFrames
    );
    expect(naturalWidth).toBeGreaterThan(0);
    await expect(front.getByRole('alert')).toHaveCount(0);
  });
});
