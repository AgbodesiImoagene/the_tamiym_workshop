import path from 'node:path';
import { attachStrictPageGuards, authDir, e2eUsers, expect, test } from '../fixtures/test';
import { urls } from '../fixtures/identities';

/**
 * TTW-350: the signed-in admin edits their own profile and meets the password rules.
 * It never completes a password change: that ends every session of the seeded admin, which the
 * other specs share. The change itself is covered by the API tests and a manual walkthrough.
 */
test.describe('Admin my account @comprehensive @admin', () => {
  test('the account menu opens My account, where the email is read-only', async ({ adminPage }) => {
    attachStrictPageGuards(adminPage);
    await adminPage.goto('/admin');
    await adminPage.getByRole('button', { name: 'Account menu' }).click();
    await adminPage.getByRole('menuitem', { name: 'My account' }).click();

    await expect(adminPage).toHaveURL(/\/admin\/account$/);
    await expect(adminPage.getByRole('heading', { name: 'My account', level: 1 })).toBeVisible();
    // The sign-in email section also has a "New email address" field: match the label exactly.
    await expect(adminPage.getByLabel('Email', { exact: true })).toHaveValue(e2eUsers.admin.email);
    await expect(adminPage.getByLabel('Email', { exact: true })).toBeDisabled();
  });

  test('the profile form refuses an empty name and a phone without country code', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/account');
    const firstName = adminPage.getByLabel('First name');
    await expect(firstName).not.toHaveValue('');

    await firstName.fill('');
    await adminPage.getByLabel('Phone').fill('08012345678');
    await adminPage.getByRole('button', { name: 'Save profile' }).click();
    await expect(adminPage.getByText('Enter a first name.')).toBeVisible();
    await expect(
      adminPage.getByText('Enter the phone with its country code, for example +2348012345678.')
    ).toBeVisible();
  });

  test('the password form checks the rules and shows the API refusal of a wrong current password', async ({
    browser,
  }) => {
    // The API answers 400 on purpose for the wrong current password, which the shared page guard
    // would count as an error: this page only tolerates that one request.
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    const adminPage = await context.newPage();
    const assertClean = attachStrictPageGuards(adminPage, {
      allowConsoleError: (message) => message.location().url.endsWith('/v1/auth/change-password'),
    });
    try {
      await adminPage.goto('/admin/account');
      // The sign-in email form also asks for a current password: stay inside the password form.
      const passwordForm = adminPage.locator('form').filter({
        has: adminPage.getByRole('button', { name: 'Change password' }),
      });
      await passwordForm.getByLabel('Current password').fill('Wrong-password1!');
      await adminPage.getByLabel('New password', { exact: true }).fill('weak');
      await adminPage.getByLabel('Confirm new password').fill('other');
      await adminPage.getByRole('button', { name: 'Change password' }).click();
      await expect(adminPage.getByText(/Use at least 8 characters/)).toBeVisible();
      await expect(adminPage.getByText('The two passwords must match.')).toBeVisible();

      await adminPage.getByLabel('New password', { exact: true }).fill('Fresh-pass1!');
      await adminPage.getByLabel('Confirm new password').fill('Fresh-pass1!');
      await adminPage.getByRole('button', { name: 'Change password' }).click();
      await expect(adminPage.getByRole('alert').filter({ hasText: /incorrect/i })).toBeVisible();
      await expect(adminPage).toHaveURL(/\/admin\/account$/);
      assertClean();
    } finally {
      await context.close();
    }
  });
});
