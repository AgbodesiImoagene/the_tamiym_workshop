import path from 'node:path';
import { createAdminApi } from '../fixtures/admin-api';
import { attachStrictPageGuards, authDir, e2eUsers, expect, test, urls } from '../fixtures/test';

/**
 * TTW-316: the Admin team page invites admins instead of promoting accounts. The API rules
 * (limits, expiry, concurrency, audit) are covered by TTW-315's own tests; these journeys check
 * what an admin sees and does on the page. Nothing here changes an existing account.
 */
test.describe('Admin team: invitations @comprehensive @admin', () => {
  test('invite, see it pending with its expiry, then revoke it', async ({ adminPage }) => {
    const email = `invited.${Date.now()}@tamiym.test`;
    // The API allows 10 invitations per hour per admin, shared with the other specs: this test
    // always leaves its invitation revoked, even when an assertion fails half-way.
    try {
      await adminPage.goto('/admin/team');

      // "Make admin" and the candidate search no longer exist.
      await expect(adminPage.getByRole('button', { name: 'Make admin' })).toHaveCount(0);
      await expect(adminPage.getByLabel('Search accounts')).toHaveCount(0);

      await adminPage.getByRole('button', { name: 'Invite an admin' }).click();
      await adminPage.getByLabel('Email', { exact: true }).fill(email);
      await adminPage.getByLabel('First name').fill('Ife');
      await adminPage.getByLabel('Last name').fill('Balogun');
      await adminPage.getByLabel('Role', { exact: true }).selectOption({ label: 'Admin manager' });
      await adminPage
        .getByLabel('Reason for inviting this person')
        .fill('Playwright journey TTW-316');
      await adminPage.getByRole('button', { name: 'Send invitation' }).click();

      await expect(adminPage.getByRole('status')).toContainText(`Invitation sent to ${email}`);
      // TTW-318: the page shows the Invitations tab, with the new pending invitation in a row.
      const pending = adminPage.getByRole('row').filter({ hasText: email });
      await expect(pending).toBeVisible();
      await expect(pending).toContainText('Ife Balogun');
      await expect(pending).toContainText('Admin manager');
      await expect(pending).toContainText('Expires');
      // The invitee is not an admin yet: the Admins tab does not list them.
      await adminPage.getByRole('tab', { name: /Admins/ }).click();
      await expect(adminPage.getByRole('table').getByText(email)).toHaveCount(0);
      await adminPage.getByRole('tab', { name: /Invitations/ }).click();
      await expect(pending).toBeVisible();

      // TTW-319: Revoke is in the details drawer of the row.
      await pending.getByRole('button', { name: `View details for ${email}` }).click();
      await adminPage
        .getByRole('dialog', { name: 'Invitation details' })
        .getByRole('button', { name: 'Revoke invitation' })
        .click();
      await expect(adminPage.getByRole('row').filter({ hasText: email })).toHaveCount(0);
    } finally {
      const admin = await createAdminApi();
      try {
        const list = await admin.get('admin/admin-invitations');
        const rows = (await list.json()) as Array<{ id: string; email: string }>;
        for (const row of rows.filter((r) => r.email === email)) {
          await admin.delete(`admin/admin-invitations/${row.id}`);
        }
      } finally {
        await admin.dispose();
      }
    }
  });

  test('a short reason is refused on the page before anything is sent', async ({ adminPage }) => {
    await adminPage.goto('/admin/team');
    await adminPage.getByRole('button', { name: 'Invite an admin' }).click();
    await adminPage.getByLabel('Email', { exact: true }).fill(`short.${Date.now()}@tamiym.test`);
    await adminPage.getByLabel('First name').fill('Ife');
    await adminPage.getByLabel('Last name').fill('Balogun');
    await adminPage.getByLabel('Role', { exact: true }).selectOption({ label: 'Admin manager' });
    await adminPage.getByLabel('Reason for inviting this person').fill('too short');
    await adminPage.getByRole('button', { name: 'Send invitation' }).click();
    await expect(
      adminPage.getByRole('alert').filter({ hasText: 'The reason must be' })
    ).toContainText('The reason must be 10–500 characters.');
  });

  test('an address that already has an account is refused with the API message', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    const page = await context.newPage();
    // The browser logs the expected 409 as a console error; allow that one request only.
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (msg) => msg.location().url.includes('/admin/admin-invitations'),
    });
    try {
      await page.goto('/admin/team');
      await page.getByRole('button', { name: 'Invite an admin' }).click();
      await page.getByLabel('Email', { exact: true }).fill(e2eUsers.customer.email);
      await page.getByLabel('First name').fill('Ife');
      await page.getByLabel('Last name').fill('Balogun');
      await page.getByLabel('Role', { exact: true }).selectOption({ label: 'Admin manager' });
      await page.getByLabel('Reason for inviting this person').fill('Playwright journey TTW-316');
      await page.getByRole('button', { name: 'Send invitation' }).click();

      await expect(page.getByRole('alert').filter({ hasText: /already/i })).toContainText(
        'This email address already belongs to an account.'
      );
      // Nothing was created: close the dialog and look at the Invitations tab.
      await page.keyboard.press('Escape');
      await page.getByRole('tab', { name: /Invitations/ }).click();
      await expect(page.getByRole('row').filter({ hasText: e2eUsers.customer.email })).toHaveCount(
        0
      );
      assertClean();
    } finally {
      await context.close();
    }
  });
});
