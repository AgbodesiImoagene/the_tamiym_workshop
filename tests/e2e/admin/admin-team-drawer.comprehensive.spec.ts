import { createAdminApi } from '../fixtures/admin-api';
import { e2eUsers, expect, test } from '../fixtures/test';

/**
 * TTW-319: "Invite an admin" sits in the table toolbar, and each row opens a details drawer from
 * the right. These journeys never confirm a removal (it would sign a seeded admin out); the
 * invitation journey creates one invitation (the API allows 10 an hour per admin, shared with
 * other specs) and always leaves it revoked.
 */
const SEEDED_ADMINS = '/admin/team?q=e2e%40tamiym.test';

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
    await expect(row.getByRole('button', { name: 'Remove admin access' })).toHaveCount(0);

    await row.getByRole('cell').first().click();
    const drawer = adminPage.getByRole('dialog', { name: 'Admin details' });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByText(e2eUsers.admin.email)).toBeVisible();
    for (const label of ['Status', 'Two-factor', 'Last sign-in', 'Joined']) {
      await expect(drawer.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(adminPage).toHaveURL(/[?&]detail=/);
    // The signed-in admin cannot remove themselves, not even from the drawer.
    await expect(drawer.getByRole('button', { name: 'Remove admin access' })).toHaveCount(0);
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
    await drawer.getByRole('button', { name: 'Remove admin access' }).click();
    const confirm = adminPage.getByRole('alertdialog');
    await expect(confirm).toContainText(`Remove admin access for ${email}?`);
    await confirm.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirm).toHaveCount(0);
    // Nothing changed: the drawer is still open on the same admin.
    await expect(drawer).toContainText(email);
  });

  test('an invitation opens a drawer with its details and can be revoked from it', async ({
    adminPage,
  }) => {
    const email = `drawer.${Date.now()}@tamiym.test`;
    const reason = 'Playwright journey TTW-319 drawer';
    const admin = await createAdminApi();
    try {
      const created = await admin.post('admin/admin-invitations', {
        data: { email, firstName: 'Ife', lastName: 'Balogun', reason },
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
