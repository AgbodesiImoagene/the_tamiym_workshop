import { expect } from '@playwright/test';
import { test } from '../fixtures/test';

/**
 * TTW-102: a customer can remove what they added, undo and redo, reorder layers
 * and save the result, which is then found again after a reload.
 * Uses the seeded Classic Tee (`e2e-product-classic-tee`), which has one designable view.
 * TTW-284: the Campus Hoodie (`e2e-product-campus-hoodie`) has two, a front and a back.
 */
const TEE_PRODUCT_ID = 'e2e-product-classic-tee';
const HOODIE_PRODUCT_ID = 'e2e-product-campus-hoodie';
const ONE_PIXEL_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test.describe('Design workshop layers @app @critical', () => {
  test('add, delete, undo, redo, reorder and save', async ({ customerPage: page }) => {
    const first = `First ${Date.now()}`;
    const second = `Second ${Date.now()}`;

    await page.goto(`/dashboard/design/new/${TEE_PRODUCT_ID}`);
    const layers = page.getByRole('list', { name: 'Layers' });
    await expect(page.getByText('No layers yet')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeDisabled();

    // Add two text layers.
    for (const label of [first, second]) {
      await page.getByPlaceholder('Enter text…').fill(label);
      await page.getByRole('button', { name: 'Add to canvas' }).click();
      await expect(page.getByRole('button', { name: `Select ${label}` })).toBeVisible();
    }
    // The last one added is the top layer and is selected.
    await expect(layers.getByRole('listitem').first()).toContainText(second);
    await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeEnabled();

    // Delete the selected layer with the toolbar button, then undo and redo it.
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByRole('button', { name: `Select ${second}` })).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: `Select ${second}` })).toBeVisible();
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect(page.getByRole('button', { name: `Select ${second}` })).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: `Select ${second}` })).toBeVisible();

    // Delete the first layer from the layer list with the keyboard, then bring it back.
    await page.getByRole('button', { name: `Select ${first}` }).click();
    await page.keyboard.press('Delete');
    await expect(page.getByRole('button', { name: `Select ${first}` })).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByRole('button', { name: `Select ${first}` })).toBeVisible();

    // Reorder: move the first layer to the top.
    await page.getByRole('button', { name: `Move ${first} up` }).click();
    await expect(layers.getByRole('listitem').first()).toContainText(first);

    // Remove a layer from its own list entry.
    await page.getByRole('button', { name: `Delete ${second}` }).click();
    await expect(page.getByRole('button', { name: `Select ${second}` })).toHaveCount(0);

    // Save: the design sent to the API holds the one layer that is left, and only that one.
    const designName = `Layers ${Date.now()}`;
    await page.getByLabel('Design name').fill(designName);
    const created = page.waitForResponse(
      (response) => response.url().endsWith('/v1/designs') && response.request().method() === 'POST'
    );
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const sent = response.request().postDataJSON() as {
      designData: {
        views: Record<string, { layerCount: number; fabricJson: { objects: { text: string }[] } }>;
      };
    };
    const view = Object.values(sent.designData.views)[0];
    expect(view.layerCount).toBe(1);
    expect(view.fabricJson.objects.map((o) => o.text)).toEqual([first]);

    // The editor moves to the edit route and the layer is still there, then after a reload.
    await expect(page).toHaveURL(/\/dashboard\/design\/[^/]+\/edit/);
    await expect(page.getByRole('button', { name: `Select ${first}` })).toBeVisible();
    await expect(page.getByRole('button', { name: `Select ${second}` })).toHaveCount(0);

    await page.reload();
    await expect(page.getByLabel('Design name')).toHaveValue(designName);
    await expect(page.getByRole('button', { name: `Select ${first}` })).toBeVisible();
    await expect(page.getByRole('button', { name: `Select ${second}` })).toHaveCount(0);

    // A reopened design can be edited like a new one: its history starts at the saved state.
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
    await page.getByRole('button', { name: `Delete ${first}` }).click();
    await expect(page.getByRole('button', { name: `Select ${first}` })).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('button', { name: `Select ${first}` })).toBeVisible();
  });

  test('switch between product sides, keep the layers of each and save both', async ({
    customerPage: page,
  }) => {
    // The strict page guard of `customerPage` fails the test on any page error.
    const front = `Front ${Date.now()}`;
    const back = `Back ${Date.now()}`;
    const frontTab = page.getByRole('tab', { name: /Front/ });
    const backTab = page.getByRole('tab', { name: /Back/ });
    const layer = (label: string) => page.getByRole('button', { name: `Select ${label}` });
    const addText = async (label: string) => {
      await page.getByPlaceholder('Enter text…').fill(label);
      await page.getByRole('button', { name: 'Add to canvas' }).click();
      await expect(layer(label)).toBeVisible();
    };

    await page.goto(`/dashboard/design/new/${HOODIE_PRODUCT_ID}`);
    await addText(front);
    await backTab.click();
    await expect(page.getByText('No layers yet')).toBeVisible();
    await addText(back);

    for (let round = 0; round < 3; round++) {
      await frontTab.click();
      await expect(layer(front)).toBeVisible();
      await expect(layer(back)).toHaveCount(0);
      await expect(page.locator('canvas.lower-canvas')).toHaveCount(1);
      await backTab.click();
      await expect(layer(back)).toBeVisible();
      await expect(layer(front)).toHaveCount(0);
      await expect(page.locator('canvas.lower-canvas')).toHaveCount(1);
    }

    // Undo and redo act on the open side only.
    await page.getByRole('button', { name: `Delete ${back}` }).click();
    await expect(layer(back)).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(layer(back)).toBeVisible();
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect(layer(back)).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(layer(back)).toBeVisible();
    await frontTab.click();
    await expect(layer(front)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

    // A text retyped on the canvas is kept when the customer changes side without leaving it.
    // It sits at the centre of the print area: x 0.2 + 0.6 / 2, y 0.25 + 0.5 / 2 of 600 px.
    const retyped = `Retyped ${Date.now()}`;
    await page.locator('canvas.upper-canvas').dblclick({ position: { x: 300, y: 300 } });
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(retyped);
    await backTab.click();
    await expect(layer(back)).toBeVisible();
    await frontTab.click();
    await expect(layer(retyped)).toBeVisible();

    const created = page.waitForResponse(
      (response) => response.url().endsWith('/v1/designs') && response.request().method() === 'POST'
    );
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const sent = response.request().postDataJSON() as {
      designData: {
        views: Record<
          string,
          { productViewId: string; fabricJson: { objects: { text: string }[] } }
        >;
      };
    };
    const { views } = sent.designData;
    expect(views.front.productViewId).toBe('e2e-product-view-hoodie-front');
    expect(views.front.fabricJson.objects.map((o) => o.text)).toEqual([retyped]);
    expect(views.back.productViewId).toBe('e2e-product-view-hoodie-back');
    expect(views.back.fabricJson.objects.map((o) => o.text)).toEqual([back]);

    await expect(page).toHaveURL(/\/dashboard\/design\/[^/]+\/edit/);
    await page.reload();
    await expect(layer(retyped)).toBeVisible();
    await backTab.click();
    await expect(layer(back)).toBeVisible();
    await frontTab.click();
    await expect(layer(retyped)).toBeVisible();
  });

  test('save while a text is being typed on the canvas keeps what is shown', async ({
    customerPage: page,
  }) => {
    const stamp = Date.now();
    const layer = (label: string) => page.getByRole('button', { name: `Select ${label}` });
    // The text sits at the centre of the print area: x 0.2 + 0.6 / 2, y 0.25 + 0.5 / 2 of 600 px.
    const retype = async (label: string) => {
      await page.locator('canvas.upper-canvas').dblclick({ position: { x: 300, y: 300 } });
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type(label);
    };
    // Saves without leaving the text, and waits for the write that holds it.
    const save = async (method: 'POST' | 'PATCH', label: string) => {
      const written = page.waitForResponse(
        (response) =>
          response.url().includes('/v1/designs') &&
          response.request().method() === method &&
          (response.request().postData() ?? '').includes(label)
      );
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      expect((await written).ok()).toBeTruthy();
    };

    await page.goto(`/dashboard/design/new/${HOODIE_PRODUCT_ID}`);
    await page.getByPlaceholder('Enter text…').fill('Draft');
    await page.getByRole('button', { name: 'Add to canvas' }).click();
    await expect(layer('Draft')).toBeVisible();

    // A new design.
    const first = `Typed ${stamp}`;
    await retype(first);
    await save('POST', first);
    await expect(page).toHaveURL(/\/dashboard\/design\/[^/]+\/edit/);
    await page.reload();
    await expect(layer(first)).toBeEnabled();

    // An existing one.
    const second = `Retyped ${stamp}`;
    await retype(second);
    await save('PATCH', second);
    await page.reload();
    await expect(layer(second)).toBeEnabled();
  });

  // Plain `page`, signed in as the customer: the strict guard of `customerPage` would fail on the
  // download this test cuts on purpose. Nothing is saved: on the CI API an upload never becomes
  // ready, so a design holding it is refused (see the low-resolution spec).
  test('an image that cannot be downloaded again is kept, and the side says so', async ({
    page,
  }) => {
    const frontTab = page.getByRole('tab', { name: /Front/ });
    const backTab = page.getByRole('tab', { name: /Back/ });
    const image = page.getByRole('button', { name: 'Select Image' });
    const alert = page.getByRole('alert').filter({ hasText: 'Some artwork could not be loaded' });

    await page.goto(`/dashboard/design/new/${HOODIE_PRODUCT_ID}`);
    await page.getByRole('button', { name: 'Upload' }).click();
    await expect(page.getByRole('button', { name: 'Choose image' })).toBeEnabled();
    await page.locator('#image-tool-input').setInputFiles({
      name: 'dot.png',
      mimeType: 'image/png',
      buffer: Buffer.from(ONE_PIXEL_PNG, 'base64'),
    });
    await expect(image).toBeVisible();

    await backTab.click();
    await page.route('**/v1/design-assets/*/file**', (route) => route.abort());
    await frontTab.click();
    await expect(alert).toBeVisible();
    await expect(image).toBeVisible();
    await expect(page.getByRole('button', { name: 'Choose image' })).toBeDisabled();

    // The download works again: the next visit to the side loads it.
    await page.unroute('**/v1/design-assets/*/file**');
    await backTab.click();
    await expect(alert).toHaveCount(0);
    await frontTab.click();
    await expect(page.getByRole('button', { name: 'Choose image' })).toBeEnabled();
    await expect(image).toBeVisible();
    await expect(alert).toHaveCount(0);
  });
});
