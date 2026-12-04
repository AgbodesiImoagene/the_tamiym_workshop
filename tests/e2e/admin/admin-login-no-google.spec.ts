import { test, expect } from '@playwright/test';
import { urls } from '../fixtures/identities';

/**
 * TTW-113 — The admin login page offers email + password only.
 * The "Sign in with Google" button was removed (client decision, 2026-11-24).
 *
 * Fresh browser context (no storageState) so the login form is shown.
 */
test.describe('Admin login without Google @smoke @admin', () => {
  test('shows no Google sign-in control', async ({ browser }) => {
    const context = await browser.newContext({ baseURL: urls.admin });
    const page = await context.newPage();

    await page.goto('/auth/login');
    await expect(page.getByText('Admin sign in')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Continue$/i })).toBeVisible();

    await expect(page.getByRole('link', { name: /google/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /google/i })).toHaveCount(0);
    await expect(page.getByText(/google/i)).toHaveCount(0);

    await context.close();
  });
});
