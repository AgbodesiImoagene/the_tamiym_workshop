import { expect, test } from '@playwright/test';
import { createAdminApi } from '../fixtures/admin-api';
import { latestAdminInvitationLink } from '../fixtures/admin-invitation-link';
import { E2E_PASSWORD, urls } from '../fixtures/identities';

/**
 * TTW-315: an admin invites a NEW address; the invitee opens the emailed link, chooses a password,
 * signs in to the admin console and reaches TOTP enrolment. The link works once.
 *
 * The invitation is created through the real admin API (the invite UI is TTW-316). The link is
 * read from the queued mail job (see `latestAdminInvitationLink`). The API's own rules (limits,
 * concurrency, expiry, CSRF exemption, audit) are covered by
 * `apps/api/test/admin-invitations.e2e-spec.ts` against real Postgres and Redis.
 */
test.describe('Admin invitation @comprehensive @admin', () => {
  test('invitee sets a password, signs in and reaches TOTP enrolment; the link works once', async ({
    browser,
  }) => {
    const email = `invitee.${Date.now()}@tamiym.test`;
    const admin = await createAdminApi();
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    try {
      const created = await admin.post('admin/admin-invitations', {
        data: {
          email,
          firstName: 'Nia',
          lastName: 'Okoro',
          reason: 'Playwright journey for TTW-315',
          adminRoleId: 'admin_role_admin_manager',
        },
      });
      expect(created.status(), await created.text()).toBe(201);
      const link = await latestAdminInvitationLink(email);
      expect(new URL(link).hash).toMatch(/^#token=/);
      expect(new URL(link).search).toBe('');

      await page.goto(link);
      await expect(page.getByText('Choose your password', { exact: true })).toBeVisible();
      // The token is read once and taken out of the address bar and history.
      await expect(page).toHaveURL(/\/auth\/accept-invite$/);

      // A weak password is refused before anything is sent.
      await page.getByLabel('Password', { exact: true }).fill('weak');
      await page.getByLabel('Confirm password', { exact: true }).fill('weak');
      await page.getByRole('button', { name: 'Create my account' }).click();
      await expect(page.getByText('Password must be at least 8 characters')).toBeVisible();

      await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
      await page.getByLabel('Confirm password', { exact: true }).fill(E2E_PASSWORD);
      await page.getByRole('button', { name: 'Create my account' }).click();
      await expect(page.getByText('Your account is ready', { exact: true })).toBeVisible();

      // Sign-in path: password step, then TOTP enrolment (no session yet).
      await page.getByRole('link', { name: 'Sign in' }).click();
      await expect(page).toHaveURL(/\/auth\/login/);
      await page.getByPlaceholder('admin@tamiym.com').fill(email);
      await page.locator('input[type="password"]').fill(E2E_PASSWORD);
      await page.getByRole('button', { name: /^Continue$/i }).click();
      await expect(page.getByText('Set up authenticator')).toBeVisible({ timeout: 15_000 });

      // The link works once.
      // The page cannot know the link is spent until the API says so: it shows the form, and the
      // submit is refused with the same invalid-link screen.
      await page.goto(link);
      await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
      await page.getByLabel('Confirm password', { exact: true }).fill(E2E_PASSWORD);
      await page.getByRole('button', { name: 'Create my account' }).click();
      await expect(page.getByText('Link not valid', { exact: true })).toBeVisible();
    } finally {
      // Leave the shared e2e data as a harmless customer, like a sign-up (best effort).
      try {
        const found = await admin.get(`admin/users?q=${encodeURIComponent(email)}&role=ADMIN`);
        const [user] = (await found.json()) as Array<{ id: string }>;
        if (user) await admin.patch(`admin/users/${user.id}/role`, { data: { role: 'CUSTOMER' } });
      } catch {
        // Cleanup must not hide the test result.
      }
      await admin.dispose();
      await context.close();
    }
  });

  test('a page opened without a token, or with a made-up one, shows the same invalid-link screen', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    try {
      await page.goto('/auth/accept-invite');
      await expect(page.getByText('Link not valid', { exact: true })).toBeVisible();

      // A new navigation, as when a link is opened from an email (a hash-only change would not reload).
      await page.goto('/auth/login');
      await page.goto(`/auth/accept-invite#token=${'0'.repeat(64)}`);
      await page.getByLabel('Password', { exact: true }).fill(E2E_PASSWORD);
      await page.getByLabel('Confirm password', { exact: true }).fill(E2E_PASSWORD);
      await page.getByRole('button', { name: 'Create my account' }).click();
      await expect(page.getByText('Link not valid', { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
