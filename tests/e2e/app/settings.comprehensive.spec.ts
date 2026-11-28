import { expect } from '@playwright/test';
import { test } from '../fixtures/test';
import { assertVisibleControlsEnabled } from '../fixtures/interactions';
import { describeViewportMatrix } from '../fixtures/viewport-suite';

describeViewportMatrix('Customer settings forms @comprehensive @app', () => {
  test('settings page exposes personal, password, and shipping forms', async ({ customerPage }) => {
    await customerPage.goto('/dashboard/settings');
    await expect(customerPage.getByRole('heading', { name: /Settings/i })).toBeVisible();

    await expect(customerPage.getByLabel('First Name')).toBeVisible();
    await expect(customerPage.getByLabel('Surname')).toBeVisible();
    // Exact: the "Show previous password" / "Show new password" buttons also contain the label.
    await expect(customerPage.getByLabel('Previous Password', { exact: true })).toBeVisible();
    await expect(customerPage.getByLabel('New Password', { exact: true })).toBeVisible();
    await expect(customerPage.getByLabel('Street Address')).toBeVisible();
    // TTW-192: the state and the LGA are chosen from lists, not typed.
    await expect(customerPage.getByLabel('State')).not.toHaveJSProperty('tagName', 'INPUT');
    await expect(customerPage.getByLabel('LGA')).not.toHaveJSProperty('tagName', 'INPUT');

    // TTW-091 removed the demo photo; TTW-263 brought back a real picture block. A customer
    // with no picture sees the initials and a working button, never a demo photo.
    const personalForm = customerPage
      .locator('form')
      .filter({ has: customerPage.getByLabel('First Name') });
    await expect(personalForm.getByRole('img')).toHaveCount(0);
    await expect(customerPage.getByRole('img', { name: /profile picture/i })).toHaveCount(0);
    await expect(
      customerPage.getByRole('button', { name: 'Update Profile Picture' })
    ).toBeEnabled();

    const saveButtons = customerPage.getByRole('button', { name: 'Save' });
    expect(await saveButtons.count()).toBeGreaterThanOrEqual(1);
    await assertVisibleControlsEnabled(customerPage.locator('main'));
  });

  test('shipping address is saved with a state code and an LGA chosen from the lists', async ({
    customerPage,
  }) => {
    // The customer's address is shared with checkout-idempotency.spec.ts and both
    // viewports save the same address, so the test reads the save response instead of
    // reloading the page.
    const addressesLoaded = customerPage.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && /\/v1\/users\/addresses$/.test(response.url())
    );
    await customerPage.goto('/dashboard/settings');
    const saved = (await (await addressesLoaded).json()) as Array<{ addressLine1: string }>;
    // The form fills itself once the saved address is rendered; typing before that
    // would be overwritten.
    if (saved.length > 0) {
      await expect(customerPage.getByLabel('Street Address')).toHaveValue(saved[0].addressLine1);
    }

    const state = customerPage.getByLabel('State');
    const lga = customerPage.getByLabel('LGA');
    await expect(state).toBeEnabled();
    await customerPage.getByLabel('City').fill('Ikeja');
    await customerPage.getByLabel('Street Address').fill('1 Settings Street');
    // CI seeds only Lagos (with the LGA Ikeja) and Abuja (no LGA): seed:e2e.
    await state.selectOption({ label: 'Lagos' });
    await expect(lga).toBeEnabled();
    await expect(lga.locator('option', { hasText: 'Ikeja' })).toHaveCount(1);
    await lga.selectOption({ label: 'Ikeja' });
    // Choosing another state clears the LGA, and Lagos's LGAs are no longer offered.
    await state.selectOption({ label: 'Abuja Federal Capital Territory' });
    await expect(lga).toHaveValue('');
    await expect(lga.locator('option', { hasText: 'Ikeja' })).toHaveCount(0);
    await state.selectOption({ label: 'Lagos' });
    await expect(lga).toHaveValue('');
    await expect(lga.locator('option', { hasText: 'Ikeja' })).toHaveCount(1);
    await lga.selectOption({ label: 'Ikeja' });

    const addressForm = customerPage.getByLabel('Street Address').locator('xpath=ancestor::form');
    const savedResponse = customerPage.waitForResponse(
      (response) =>
        ['PATCH', 'POST'].includes(response.request().method()) &&
        /\/v1\/users\/addresses(\/[^/]+)?$/.test(response.url())
    );
    await addressForm.getByRole('button', { name: 'Save' }).click();
    const response = await savedResponse;

    expect(response.status()).toBeLessThan(300);
    const sent = response.request().postDataJSON() as Record<string, unknown>;
    expect(sent).toMatchObject({ state: 'Lagos', stateCode: 'LA' });
    expect(sent.lgaId).toEqual(expect.any(String));
    const body = (await response.json()) as { state: string; stateCode: string; lgaId: string };
    expect(body).toMatchObject({ state: 'Lagos', stateCode: 'LA', lgaId: sent.lgaId });
  });

  test('profile page reuses settings form controls', async ({ customerPage }) => {
    await customerPage.goto('/dashboard/profile');
    await expect(customerPage.getByRole('heading', { name: /Profile/i })).toBeVisible();
    await expect(customerPage.getByLabel('First Name')).toBeVisible();
    // TTW-091 removed the demo photo; TTW-263 brought back a real picture block. A customer
    // with no picture sees the initials and a working button, never a demo photo.
    await expect(customerPage.getByRole('img', { name: 'Profile', exact: true })).toHaveCount(0);
    await expect(customerPage.getByRole('img', { name: /profile picture/i })).toHaveCount(0);
    await expect(
      customerPage.getByRole('button', { name: 'Upload Profile Picture' })
    ).toBeEnabled();
    await assertVisibleControlsEnabled(customerPage.locator('main'));
  });

  // TTW-229: the chevron at the top of the page goes back in this site's history.
  test('back button returns to the page the customer came from', async ({ customerPage }) => {
    await customerPage.goto('/dashboard');
    await customerPage.locator('main a[href$="/dashboard/settings"]').first().click();
    await expect(customerPage).toHaveURL(/\/dashboard\/settings/);

    await customerPage.getByRole('button', { name: 'Go back' }).click();
    await expect(customerPage).toHaveURL(/\/dashboard\/?$/);

    // It stepped back (no new history entry): the settings page is still ahead.
    await customerPage.goForward();
    await expect(customerPage).toHaveURL(/\/dashboard\/settings/);
  });

  test('back button goes to the dashboard when the page was opened directly', async ({
    customerPage,
  }) => {
    // A direct visit has no earlier page of this site: going back would leave the app.
    // Each path gets a fresh tab (same login) so that no earlier page of the site exists.
    for (const path of ['/dashboard/settings', '/dashboard/profile']) {
      const page = await customerPage.context().newPage();
      await page.goto(path);
      await page.getByRole('button', { name: 'Go back' }).click();
      await expect(page).toHaveURL(/\/dashboard\/?$/);
      await page.close();
    }
  });
});
