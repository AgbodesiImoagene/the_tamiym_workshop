import { type BrowserContext, type Page } from '@playwright/test';
import { createAdminApi } from '../fixtures/admin-api';
import { originForSurface } from '../fixtures/api';
import { expect, test, urls } from '../fixtures/test';

/**
 * TTW-290: "Order this design" saves what the canvas shows and takes its picture again before
 * opening the product page, whether or not the auto-save had time to run.
 */
const TEE_PRODUCT_ID = 'e2e-product-classic-tee';
const headers = { Origin: originForSurface('CUSTOMER') };

async function savedState(context: BrowserContext, designId: string) {
  const design = await context.request.get(`${urls.api}/v1/designs/${designId}`, { headers });
  expect(design.ok(), await design.text()).toBeTruthy();
  const { designData, moderationStatus } = (await design.json()) as {
    designData: { views: Record<string, { fabricJson: { objects: Array<{ text?: string }> } }> };
    moderationStatus: string;
  };
  const picture = await context.request.get(`${urls.api}/v1/designs/${designId}/thumbnail`, {
    headers,
  });
  expect(picture.ok(), `thumbnail of ${designId}`).toBeTruthy();
  return {
    moderationStatus,
    designData,
    texts: Object.values(designData.views).flatMap((view) =>
      view.fabricJson.objects.map((object) => object.text)
    ),
    picture: (await picture.body()).toString('base64'),
  };
}

async function addText(page: Page, text: string) {
  await expect(page.getByRole('button', { name: 'Add to canvas' })).toBeEnabled();
  await page.getByPlaceholder('Enter text…').fill(text);
  await page.getByRole('button', { name: 'Add to canvas' }).click();
}

/** A new design with one text, saved with its picture. Returns its id. */
async function saveNewDesign(page: Page) {
  await page.goto(`/dashboard/design/new/${TEE_PRODUCT_ID}`);
  await addText(page, 'FIRST');
  const uploaded = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/thumbnail')
  );
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await uploaded).ok()).toBeTruthy();
  await page.waitForURL(/\/dashboard\/design\/[^/]+\/edit/);
  await expect(page.getByRole('link', { name: 'Order this design' })).toBeVisible();
  return page.url().split('/design/')[1].split('/')[0];
}

async function order(page: Page) {
  await page.getByRole('link', { name: 'Order this design' }).click();
  await page.waitForURL(/\/dashboard\/products\/.+designId=/);
  await expect(page.getByText('Ordering your design')).toBeVisible();
}

test.describe('Order from the workshop @comprehensive @app', () => {
  test.use({ customerAuthState: 'customer-design-order' });

  test('refreshes the picture after an automatic save', async ({ customerPage: page }) => {
    const designId = await saveNewDesign(page);
    const before = await savedState(page.context(), designId);

    const autoSaved = page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' &&
        response.url().endsWith(`/designs/${designId}`) &&
        (response.request().postData() ?? '').includes('SECOND')
    );
    await addText(page, 'SECOND');
    expect((await autoSaved).ok()).toBeTruthy();
    await order(page);

    const after = await savedState(page.context(), designId);
    expect(after.texts).toEqual(['FIRST', 'SECOND']);
    expect(after.picture, 'the picture shows the new text').not.toBe(before.picture);
  });

  test('keeps a change made just before ordering', async ({ customerPage: page }) => {
    const designId = await saveNewDesign(page);
    const before = await savedState(page.context(), designId);

    await addText(page, 'LAST');
    // At once: the automatic save has not run yet.
    await order(page);

    const after = await savedState(page.context(), designId);
    expect(after.texts).toEqual(['FIRST', 'LAST']);
    expect(after.picture, 'the picture shows the new text').not.toBe(before.picture);
  });

  test('leaves an approved design as it was approved', async ({ customerPage: page }) => {
    const designId = await saveNewDesign(page);
    const admin = await createAdminApi();
    try {
      const approved = await admin.patch(`admin/designs/${designId}/moderation`, {
        data: { status: 'APPROVED' },
      });
      expect(approved.ok(), await approved.text()).toBeTruthy();
    } finally {
      await admin.dispose();
    }
    const before = await savedState(page.context(), designId);
    expect(before.moderationStatus).toBe('APPROVED');

    // Opened afresh and ordered at once, before anything else could save it.
    await page.goto(`/dashboard/design/${designId}/edit`);
    await order(page);

    expect(await savedState(page.context(), designId)).toEqual(before);
  });
});
