import {
  expect,
  request,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { originForSurface } from '../fixtures/api';
import { createAdminApi } from '../fixtures/admin-api';
import { latestAdminInvitationLink } from '../fixtures/admin-invitation-link';
import { latestEmailChangeLink } from '../fixtures/admin-email-change-link';
import { E2E_PASSWORD, e2eUsers, urls } from '../fixtures/identities';
import { generateTotpCode } from '../fixtures/totp';

/**
 * TTW-351: an admin changes their own sign-in email from My account.
 *
 * Every test works with a throw-away admin (invited, then enrolled in two-factor through the real
 * sign-in screens), never the seeded one: confirming a change ends every session of the account
 * and changes its email, which would break the specs that share the seeded admin. The link is read
 * from the queued mail job (see `latestEmailChangeLink`). The API's own rules (concurrency, expiry,
 * enumeration, credential events, CSRF exemption, audit) are covered by
 * `apps/api/test/admin-email-change.e2e-spec.ts` against real Postgres and Redis.
 */

interface ThrowawayAdmin {
  email: string;
  secret: string;
  context: BrowserContext;
  page: Page;
}

const uniqueEmail = (label: string) =>
  `${label}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@tamiym.test`;

/** Invite, accept through the API, then sign in and enrol two-factor in the console. */
async function createSignedInAdmin(browser: Browser): Promise<ThrowawayAdmin> {
  const email = uniqueEmail('changer');
  const admin = await createAdminApi();
  try {
    const created = await admin.post('admin/admin-invitations', {
      data: {
        email,
        firstName: 'Cleo',
        lastName: 'Changer',
        reason: 'Playwright journey for TTW-351',
        adminRoleId: 'admin_role_admin_manager',
      },
    });
    expect(created.status(), await created.text()).toBe(201);
  } finally {
    await admin.dispose();
  }

  const link = await latestAdminInvitationLink(email);
  const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token');
  const anonymous = await request.newContext({
    baseURL: `${urls.api}/v1/`,
    extraHTTPHeaders: { Accept: 'application/json', Origin: originForSurface('ADMIN') },
  });
  try {
    const accepted = await anonymous.post('auth/admin/accept-invitation', {
      data: { token, password: E2E_PASSWORD },
    });
    expect(accepted.status(), await accepted.text()).toBe(200);
  } finally {
    await anonymous.dispose();
  }

  const context = await browser.newContext({
    baseURL: urls.admin,
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  await page.goto('/auth/login');
  await page.getByPlaceholder('admin@tamiym.com').fill(email);
  await page.locator('input[type="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: /^Continue$/i }).click();
  await expect(page.getByText('Set up authenticator')).toBeVisible({ timeout: 15_000 });
  const secret = (
    await page
      .locator('span.font-mono')
      .filter({ hasText: /^[A-Z2-7]+=*$/i })
      .first()
      .textContent()
  )?.trim();
  expect(secret, 'enrolment secret visible').toBeTruthy();
  await page.getByPlaceholder('123456').fill(generateTotpCode(secret!));
  await page.getByRole('button', { name: /Enable MFA and sign in/i }).click();
  await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 20_000 });
  return { email, secret: secret!, context, page };
}

/** Best effort: the throw-away admin is deleted (TTW-320), whichever address it ended with. */
async function deleteAdmin(emails: string[]): Promise<void> {
  const admin = await createAdminApi();
  try {
    for (const email of emails) {
      const found = await admin.get(`admin/users?q=${encodeURIComponent(email)}&role=ADMIN`);
      if (!found.ok()) continue;
      const [user] = (await found.json()) as Array<{ id: string }>;
      if (user) await admin.delete(`admin/users/admins/${user.id}`);
    }
  } catch {
    // Cleanup must not hide the test result.
  } finally {
    await admin.dispose();
  }
}

async function fillEmailForm(page: Page, newEmail: string, totp: string, password = E2E_PASSWORD) {
  await page.goto('/admin/account');
  await expect(page.getByRole('heading', { name: 'My account', level: 1 })).toBeVisible();
  await page.getByLabel('New email address').fill(newEmail);
  await page.getByLabel('Current password').first().fill(password);
  await page.getByLabel('Authenticator code').fill(totp);
}

/** A link opened as from an email: a fresh browser with no session of its own. */
async function openLinkFresh(browser: Browser, link: string) {
  const context = await browser.newContext({
    baseURL: urls.admin,
    storageState: { cookies: [], origins: [] },
  });
  const page = await context.newPage();
  await page.goto(link);
  return { context, page };
}

test.describe('Admin email change @comprehensive @admin', () => {
  test('requests a change, confirms it from the emailed link, and signs in with the new address', async ({
    browser,
  }) => {
    const admin = await createSignedInAdmin(browser);
    const newEmail = uniqueEmail('changed');
    try {
      await fillEmailForm(admin.page, newEmail, generateTotpCode(admin.secret));
      await admin.page.getByRole('button', { name: 'Send confirmation link' }).click();
      await expect(admin.page.getByRole('status').filter({ hasText: newEmail })).toBeVisible();
      await expect(admin.page.getByRole('button', { name: 'Cancel the change' })).toBeVisible();

      // Nothing changed yet: the account still signs in with its old address.
      await admin.page.reload();
      await expect(admin.page.getByLabel('Email', { exact: true })).toHaveValue(admin.email);

      const link = await latestEmailChangeLink(newEmail);
      expect(new URL(link).hash).toMatch(/^#token=/);
      expect(new URL(link).search).toBe('');

      const fresh = await openLinkFresh(browser, link);
      try {
        await expect(fresh.page.getByText('Confirm your new email', { exact: true })).toBeVisible();
        // The token is read once and taken out of the address bar and history.
        await expect(fresh.page).toHaveURL(/\/auth\/confirm-email-change$/);
        await fresh.page.getByRole('button', { name: 'Confirm this address' }).click();
        await expect(fresh.page.getByText('Email address changed', { exact: true })).toBeVisible();

        // The link works once.
        // A new navigation, as when a link is opened from an email (a hash-only change would not reload).
        await fresh.page.goto('/auth/login');
        await fresh.page.goto(link);
        await fresh.page.getByRole('button', { name: 'Confirm this address' }).click();
        await expect(fresh.page.getByText('Link not valid', { exact: true })).toBeVisible();
      } finally {
        await fresh.context.close();
      }

      // Every session ended: the first browser is sent back to sign in.
      await admin.page.goto('/admin/account');
      await expect(admin.page).toHaveURL(/\/auth\/login/, { timeout: 20_000 });

      // The old address no longer signs in; the new one does, with the same password and authenticator.
      await admin.page.getByPlaceholder('admin@tamiym.com').fill(admin.email);
      await admin.page.locator('input[type="password"]').fill(E2E_PASSWORD);
      await admin.page.getByRole('button', { name: /^Continue$/i }).click();
      // Refused: the product error box shows and the second step never appears.
      await expect(admin.page.locator('[role="alert"].border-red-200')).toBeVisible({
        timeout: 15_000,
      });
      await expect(admin.page.getByText('Two-factor authentication')).toHaveCount(0);

      await admin.page.goto('/auth/login');
      await admin.page.getByPlaceholder('admin@tamiym.com').fill(newEmail);
      await admin.page.locator('input[type="password"]').fill(E2E_PASSWORD);
      await admin.page.getByRole('button', { name: /^Continue$/i }).click();
      await expect(admin.page.getByText('Two-factor authentication')).toBeVisible({
        timeout: 15_000,
      });
      await admin.page.getByPlaceholder('123456').fill(generateTotpCode(admin.secret));
      await admin.page.getByRole('button', { name: /Verify and sign in/i }).click();
      await expect(admin.page).toHaveURL(/\/admin\/?$/, { timeout: 20_000 });
      await admin.page.goto('/admin/account');
      await expect(admin.page.getByLabel('Email', { exact: true })).toHaveValue(newEmail);
    } finally {
      await admin.context.close();
      await deleteAdmin([newEmail, admin.email]);
    }
  });

  test('a wrong authenticator code or password is refused and nothing is pending', async ({
    browser,
  }) => {
    const admin = await createSignedInAdmin(browser);
    const newEmail = uniqueEmail('refused');
    try {
      await fillEmailForm(admin.page, newEmail, '000000');
      await admin.page.getByRole('button', { name: 'Send confirmation link' }).click();
      await expect(admin.page.getByText('The authenticator code is incorrect')).toBeVisible();

      await admin.page.getByLabel('Current password').first().fill('Wr0ng!Passw0rd');
      await admin.page.getByLabel('Authenticator code').fill(generateTotpCode(admin.secret));
      await admin.page.getByRole('button', { name: 'Send confirmation link' }).click();
      await expect(admin.page.getByText('Current password is incorrect')).toBeVisible();

      await expect(admin.page.getByRole('button', { name: 'Cancel the change' })).toHaveCount(0);
      await expect(latestEmailChangeLink(newEmail, 2_000)).rejects.toThrow(/no email-change link/);
    } finally {
      await admin.context.close();
      await deleteAdmin([admin.email]);
    }
  });

  test('cancelling the change makes its link useless', async ({ browser }) => {
    const admin = await createSignedInAdmin(browser);
    const newEmail = uniqueEmail('cancelled');
    try {
      await fillEmailForm(admin.page, newEmail, generateTotpCode(admin.secret));
      await admin.page.getByRole('button', { name: 'Send confirmation link' }).click();
      const link = await latestEmailChangeLink(newEmail);
      await admin.page.getByRole('button', { name: 'Cancel the change' }).click();
      await expect(admin.page.getByRole('button', { name: 'Cancel the change' })).toHaveCount(0);

      const fresh = await openLinkFresh(browser, link);
      try {
        await fresh.page.getByRole('button', { name: 'Confirm this address' }).click();
        await expect(fresh.page.getByText('Link not valid', { exact: true })).toBeVisible();
      } finally {
        await fresh.context.close();
      }
      // The admin is still signed in and still has the old address.
      await admin.page.goto('/admin/account');
      await expect(admin.page.getByLabel('Email', { exact: true })).toHaveValue(admin.email);
    } finally {
      await admin.context.close();
      await deleteAdmin([admin.email]);
    }
  });

  test('an address that already has an account looks the same, but no link is sent to it', async ({
    browser,
  }) => {
    const admin = await createSignedInAdmin(browser);
    const taken = e2eUsers.customer.email;
    try {
      await fillEmailForm(admin.page, taken, generateTotpCode(admin.secret));
      await admin.page.getByRole('button', { name: 'Send confirmation link' }).click();
      // The same pending line as for a free address.
      await expect(admin.page.getByRole('status').filter({ hasText: taken })).toBeVisible();
      await expect(admin.page.getByRole('button', { name: 'Cancel the change' })).toBeVisible();
      await expect(latestEmailChangeLink(taken, 2_000)).rejects.toThrow(/no email-change link/);
    } finally {
      await admin.context.close();
      await deleteAdmin([admin.email]);
    }
  });

  test('a confirmation page opened without a token, or with a made-up one, shows the same invalid-link screen', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    try {
      await page.goto('/auth/confirm-email-change');
      await expect(page.getByText('Link not valid', { exact: true })).toBeVisible();

      // A new navigation, as when a link is opened from an email (a hash-only change would not reload).
      await page.goto('/auth/login');
      await page.goto(`/auth/confirm-email-change#token=${'0'.repeat(64)}`);
      await page.getByRole('button', { name: 'Confirm this address' }).click();
      await expect(page.getByText('Link not valid', { exact: true })).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
