import { request } from '@playwright/test';
import { createAdminApi } from '../fixtures/admin-api';
import { originForSurface } from '../fixtures/api';
import { latestAdminInvitationLink } from '../fixtures/admin-invitation-link';
import { E2E_PASSWORD, urls } from '../fixtures/identities';
import { e2eUsers, expect, test } from '../fixtures/test';

const ADMIN_MANAGER_ROLE_ID = 'admin_role_admin_manager';

/**
 * TTW-319: "Invite an admin" sits in the table toolbar, and each row opens a details drawer from
 * the right. Only the TTW-320 journey confirms a deletion, and only on a throw-away admin it
 * creates itself (never a seeded one); the invitation journey creates one invitation (the API allows 10 an hour per admin, shared with
 * other specs) and always leaves it revoked.
 */
const SEEDED_ADMINS = '/admin/team?q=e2e%40tamiym.test';

/** A real, throw-away admin: invited through the API and accepted with the emailed link. */
async function createThrowawayAdmin(
  admin: Awaited<ReturnType<typeof createAdminApi>>,
  email: string
) {
  const created = await admin.post('admin/admin-invitations', {
    data: {
      email,
      firstName: 'Temp',
      lastName: 'Admin',
      reason: 'Playwright journey TTW-320',
      adminRoleId: ADMIN_MANAGER_ROLE_ID,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const token = new URLSearchParams(
    new URL(await latestAdminInvitationLink(email)).hash.slice(1)
  ).get('token');
  const anonymous = await request.newContext({
    baseURL: `${urls.api}/v1/`,
    extraHTTPHeaders: { Accept: 'application/json', Origin: originForSurface('ADMIN') },
  });
  try {
    const accepted = await anonymous.post('auth/admin/accept-invitation', {
      data: { token, password: E2E_PASSWORD },
    });
    expect(accepted.ok(), await accepted.text()).toBe(true);
  } finally {
    await anonymous.dispose();
  }
  const found = await admin.get(`admin/users/admins?q=${encodeURIComponent(email)}`);
  const [row] = ((await found.json()) as { items: Array<{ id: string }> }).items;
  expect(row).toBeDefined();
}

test.describe('Admin team: toolbar and drawer @comprehensive @admin', () => {
  test('the invite button is in the table toolbar of both tabs, not in the page header', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/team');
    const toolbar = adminPage.getByRole('group', { name: 'Table tools' });
    await expect(toolbar.getByRole('button', { name: 'Invite an admin' })).toBeVisible();
    await expect(toolbar.getByRole('search')).toBeVisible();
    await expect(
      adminPage.getByRole('banner').getByRole('button', { name: 'Invite an admin' })
    ).toHaveCount(0);
    await expect(adminPage.getByRole('button', { name: 'Invite an admin' })).toHaveCount(1);

    await adminPage.getByRole('tab', { name: /Invitations/ }).click();
    await expect(
      adminPage
        .getByRole('group', { name: 'Table tools' })
        .getByRole('button', { name: 'Invite an admin' })
    ).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Invite an admin' })).toHaveCount(1);
  });

  test('a row opens a drawer with the admin details; Escape closes it and focus comes back', async ({
    adminPage,
  }) => {
    await adminPage.goto(SEEDED_ADMINS);
    const row = adminPage.getByRole('row').filter({ hasText: e2eUsers.admin.email });
    await expect(row).toBeVisible();
    // Rows carry no action button any more, only "View details".
    await expect(row.getByRole('button', { name: 'Delete admin account' })).toHaveCount(0);

    await row.getByRole('cell').first().click();
    const drawer = adminPage.getByRole('dialog', { name: 'Admin details' });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText(e2eUsers.admin.email)).toBeVisible();
    for (const label of ['Status', 'Two-factor', 'Last sign-in', 'Joined']) {
      await expect(drawer.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(adminPage).toHaveURL(/[?&]detail=/);
    // The signed-in admin cannot remove themselves, not even from the drawer.
    await expect(drawer.getByRole('button', { name: 'Delete admin account' })).toHaveCount(0);
    await expect(drawer.getByText(/your own account/i)).toBeVisible();

    await adminPage.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(adminPage).not.toHaveURL(/detail=/);
    await expect(
      row.getByRole('button', { name: `View details for ${e2eUsers.admin.email}` })
    ).toBeFocused();
  });

  test('the View details button opens one drawer; a refresh keeps it and Back closes it', async ({
    adminPage,
  }) => {
    await adminPage.goto(SEEDED_ADMINS);
    await adminPage
      .getByRole('button', { name: `View details for ${e2eUsers.admin.email}` })
      .click();
    await expect(adminPage.getByRole('dialog', { name: 'Admin details' })).toHaveCount(1);

    await adminPage.reload();
    await expect(adminPage.getByRole('dialog', { name: 'Admin details' })).toBeVisible();

    await adminPage.goBack();
    await expect(adminPage.getByRole('dialog', { name: 'Admin details' })).toHaveCount(0);
  });

  test('another admin can be removed from the drawer, after a confirmation (Cancel changes nothing)', async ({
    adminPage,
  }) => {
    // The shared test database holds hundreds of admins: search for the seeded ones.
    await adminPage.goto(SEEDED_ADMINS);
    // Wait until we know who "you" are: before that nobody is removable.
    await expect(adminPage.getByText('(you)')).toBeVisible();
    const others = adminPage
      .getByRole('row')
      .filter({ has: adminPage.getByRole('button', { name: /^View details for / }) })
      .filter({ hasNotText: '(you)' });
    const first = others.first();
    await expect(first).toBeVisible();
    const email = (await first.getByRole('cell').first().innerText()).split('\n')[0];

    await first.getByRole('button', { name: `View details for ${email}` }).click();
    const drawer = adminPage.getByRole('dialog', { name: 'Admin details' });
    await drawer.getByRole('button', { name: 'Delete admin account' }).click();
    const confirm = adminPage.getByRole('alertdialog');
    await expect(confirm).toContainText(`Delete the admin account of ${email}?`);
    await confirm.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirm).toHaveCount(0);
    // Nothing changed: the drawer is still open on the same admin.
    await expect(drawer).toContainText(email);
  });

  test('deleting an admin from the drawer removes the account, and the same address can be invited again (TTW-320)', async ({
    adminPage,
  }) => {
    const email = `throwaway.${Date.now()}@tamiym.test`;
    const admin = await createAdminApi();
    try {
      await createThrowawayAdmin(admin, email);
      await adminPage.goto(`/admin/team?q=${encodeURIComponent(email)}`);
      const row = adminPage.getByRole('row').filter({ hasText: email });
      await expect(row).toBeVisible();

      await row.getByRole('button', { name: `View details for ${email}` }).click();
      const drawer = adminPage.getByRole('dialog', { name: 'Admin details' });
      await drawer.getByRole('button', { name: 'Delete admin account' }).click();
      const confirm = adminPage.getByRole('alertdialog');
      await expect(confirm).toContainText(`Delete the admin account of ${email}?`);
      await expect(confirm).toContainText('cannot be restored');
      // Wait for the deletion itself: while a dialog is open the table is hidden from the
      // accessibility tree, so "no row" alone would pass before anything happened.
      const deletion = adminPage.waitForResponse(
        (res) => res.request().method() === 'DELETE' && res.url().includes('/admin/users/admins/')
      );
      await confirm.getByRole('button', { name: 'Delete admin account' }).click();
      expect((await deletion).status()).toBe(200);

      await expect(adminPage.getByRole('dialog', { name: 'Admin details' })).toHaveCount(0);
      await expect(adminPage.getByRole('table')).toBeVisible();
      await expect(adminPage.getByRole('row').filter({ hasText: email })).toHaveCount(0);

      // The account is gone from both lists, and it was never turned into a customer.
      const admins = await admin.get(`admin/users/admins?q=${encodeURIComponent(email)}`);
      expect(((await admins.json()) as { total: number }).total).toBe(0);
      const users = await admin.get(`admin/users?q=${encodeURIComponent(email)}`);
      expect((await users.json()) as unknown[]).toHaveLength(0);

      // The address is free again.
      const again = await admin.post('admin/admin-invitations', {
        data: {
          email,
          firstName: 'Temp',
          lastName: 'Admin',
          reason: 'Playwright journey TTW-320',
          adminRoleId: ADMIN_MANAGER_ROLE_ID,
        },
      });
      expect(again.status(), await again.text()).toBe(201);
    } finally {
      try {
        const list = await admin.get('admin/admin-invitations');
        const rows = (await list.json()) as Array<{ id: string; email: string }>;
        for (const r of rows.filter((x) => x.email === email)) {
          await admin.delete(`admin/admin-invitations/${r.id}`);
        }
      } finally {
        await admin.dispose();
      }
    }
  });

  test('an invitation opens a drawer with its details and can be revoked from it', async ({
    adminPage,
  }) => {
    const email = `drawer.${Date.now()}@tamiym.test`;
    const reason = 'Playwright journey TTW-319 drawer';
    const admin = await createAdminApi();
    try {
      const created = await admin.post('admin/admin-invitations', {
        data: {
          email,
          firstName: 'Ife',
          lastName: 'Balogun',
          reason,
          adminRoleId: ADMIN_MANAGER_ROLE_ID,
        },
      });
      expect(created.ok()).toBe(true);

      await adminPage.goto(`/admin/team?tab=invitations&q=${encodeURIComponent(email)}`);
      const row = adminPage.getByRole('row').filter({ hasText: email });
      await expect(row).toBeVisible();
      // The row keeps no Revoke button: it lives in the drawer.
      await expect(row.getByRole('button', { name: /Revoke/ })).toHaveCount(0);

      await row.getByRole('cell').first().click();
      const drawer = adminPage.getByRole('dialog', { name: 'Invitation details' });
      await expect(drawer).toBeVisible();
      await expect(drawer).toContainText(email);
      await expect(drawer).toContainText('Ife Balogun');
      await expect(drawer).toContainText(reason);
      for (const label of ['Status', 'Invited by', 'Sent', 'Expires']) {
        await expect(drawer.getByText(label, { exact: true })).toBeVisible();
      }
      // Not expired, so no Re-invite.
      await expect(drawer.getByRole('button', { name: 'Re-invite' })).toHaveCount(0);

      await drawer.getByRole('button', { name: 'Revoke invitation' }).click();
      await expect(adminPage.getByRole('row').filter({ hasText: email })).toHaveCount(0);
      await expect(adminPage.getByRole('dialog', { name: 'Invitation details' })).toHaveCount(0);
    } finally {
      try {
        const list = await admin.get('admin/admin-invitations');
        const rows = (await list.json()) as Array<{ id: string; email: string }>;
        for (const r of rows.filter((x) => x.email === email)) {
          await admin.delete(`admin/admin-invitations/${r.id}`);
        }
      } finally {
        await admin.dispose();
      }
    }
  });
});
