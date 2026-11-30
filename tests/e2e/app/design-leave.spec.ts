import { type Page } from '@playwright/test';
import { expect, test } from '../fixtures/test';

/**
 * TTW-291: leaving the Design Workshop with work that "Save" has not kept asks first, whichever
 * way the customer leaves.
 */
const NEW_DESIGN = '/dashboard/design/new/e2e-product-classic-tee';
/** The hoodie has a product photo behind its front, which an option click puts back. */
const NEW_HOODIE_DESIGN = '/dashboard/design/new/e2e-product-campus-hoodie';

async function addText(page: Page, text: string) {
  await expect(page.getByRole('button', { name: 'Add to canvas' })).toBeEnabled();
  await page.getByPlaceholder('Enter text…').fill(text);
  await page.getByRole('button', { name: 'Add to canvas' }).click();
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeEnabled();
}

/** Opens the workshop from the design list (so that "back" has somewhere to go) and saves. */
async function savedDesignWithAChange(page: Page, newDesign = NEW_DESIGN) {
  await page.goto(newDesign);
  await addText(page, 'SAVED');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForURL(/\/dashboard\/design\/[^/]+\/edit/);
  await expect(page.getByRole('link', { name: 'Order this design' })).toBeVisible();
  const editUrl = page.url();
  await page.getByRole('link', { name: 'Back to Design Workshop' }).click();
  await page.waitForURL(/\/dashboard\/design$/);
  await page.locator(`a[href="${new URL(editUrl).pathname}"]`).click();
  await page.waitForURL(editUrl);
  await addText(page, 'NOT SAVED');
  return editUrl;
}

/** Answers every question the page asks, and remembers them. */
function answer(page: Page, leave: () => boolean) {
  const questions: string[] = [];
  page.on('dialog', (dialog) => {
    questions.push(dialog.type());
    void (leave() ? dialog.accept() : dialog.dismiss());
  });
  return questions;
}

test.describe('Leaving the workshop @comprehensive @app', () => {
  test.use({ customerAuthState: 'customer-design-order' });

  test('asks on the back arrow and the menu, and keeps the work on "Cancel"', async ({
    customerPage: page,
  }) => {
    const editUrl = await savedDesignWithAChange(page);
    let leave = false;
    const questions = answer(page, () => leave);

    await page.getByRole('link', { name: 'Back to Design Workshop' }).click();
    await expect.poll(() => questions.length).toBe(1);
    await page.getByRole('link', { name: 'Home' }).click();
    await expect.poll(() => questions.length).toBe(2);
    expect(page.url()).toBe(editUrl);
    await expect(page.getByRole('listitem').filter({ hasText: 'NOT SAVED' })).toBeVisible();

    leave = true;
    await page.getByRole('link', { name: 'Home' }).click();
    await page.waitForURL(/\/dashboard$/);
    expect(questions).toEqual(['confirm', 'confirm', 'confirm']);
  });

  test('asks on the browser back button', async ({ customerPage: page }) => {
    const editUrl = await savedDesignWithAChange(page);
    let leave = false;
    const questions = answer(page, () => leave);

    await page.evaluate(() => window.history.back());
    await expect.poll(() => questions.length).toBe(1);
    await expect(page.getByRole('listitem').filter({ hasText: 'NOT SAVED' })).toBeVisible();
    expect(page.url()).toBe(editUrl);

    leave = true;
    // A gesture of the customer between two refusals, as the browser asks for.
    await page.getByRole('heading', { name: 'Design Workshop' }).click();
    await page.evaluate(() => window.history.back());
    await page.waitForURL(/\/dashboard\/design$/);
  });

  test('lets the browser warn before a reload', async ({ customerPage: page }) => {
    await savedDesignWithAChange(page);
    const questions = answer(page, () => true);

    await page.reload();

    expect(questions).toEqual(['beforeunload']);
  });

  test('asks nothing after "Save", even once an option is picked', async ({
    customerPage: page,
  }) => {
    await savedDesignWithAChange(page, NEW_HOODIE_DESIGN);
    const questions = answer(page, () => false);
    const uploaded = page.waitForResponse(
      (response) => response.request().method() === 'POST' && response.url().endsWith('/thumbnail')
    );
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await uploaded).ok()).toBeTruthy();
    await expect(page.getByRole('link', { name: 'Order this design' })).toBeVisible();
    // Picking a product option loads the product picture again: the artwork has not changed.
    await page.getByRole('button', { name: 'Product Colors' }).click();
    await page.getByRole('button', { name: 'Medium', exact: true }).click();
    // The photo is a data URL: two frames later it is back on the canvas.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    );

    await page.getByRole('link', { name: 'Home' }).click();

    await page.waitForURL(/\/dashboard$/);
    expect(questions).toEqual([]);
  });
});
