import { createAdminApi } from '../fixtures/admin-api';
import { expect, test } from '../fixtures/test';

/** Seed id of the Admin manager account (apps/api/scripts/seed-e2e-dummy-data.ts). */
const MANAGER_USER_ID = 'e2e-user-admin-manager';
const ADMIN_MANAGER_ROLE_ID = 'admin_role_admin_manager';

/**
 * TTW-317: admin roles and permissions. The API rules (anti-escalation, last role manager,
 * concurrency, audit) are covered by `apps/api/test/admin-roles.e2e-spec.ts`; these journeys check
 * what a Super admin and a limited admin see and can do in the console, with real accounts.
 */
test.describe('Admin roles and permissions @comprehensive @admin', () => {
  // The last test changes the seeded Admin manager's role, which the others rely on.
  test.describe.configure({ mode: 'serial' });

  test('a Super admin creates, edits and deletes a custom role', async ({ adminPage }) => {
    const name = `PW role ${Date.now()}`;
    await adminPage.goto('/admin/team/roles');

    await expect(adminPage.getByText('Super admin', { exact: false }).first()).toBeVisible();
    await expect(adminPage.getByText('Admin manager').first()).toBeVisible();
    // System roles cannot be edited or deleted.
    await expect(adminPage.getByRole('button', { name: 'Edit Super admin' })).toHaveCount(0);
    await expect(adminPage.getByRole('button', { name: 'Delete Admin manager' })).toHaveCount(0);

    await adminPage.getByRole('button', { name: 'New role' }).click();
    await adminPage.getByLabel('Name').fill(name);
    await adminPage.getByRole('button', { name: 'Save role' }).click();
    await expect(
      adminPage.getByRole('alert').filter({ hasText: 'Choose at least one permission' })
    ).toBeVisible();

    await adminPage.getByLabel('admins.invite').check();
    await adminPage.getByRole('button', { name: 'Save role' }).click();
    const row = adminPage.getByRole('listitem').filter({ hasText: name });
    await expect(row).toContainText('admins.invite');

    await row.getByRole('button', { name: `Edit ${name}` }).click();
    await adminPage.getByLabel('admins.reset_mfa').check();
    await adminPage.getByRole('button', { name: 'Save role' }).click();
    await expect(row).toContainText('admins.reset_mfa');

    await row.getByRole('button', { name: `Delete ${name}` }).click();
    await row.getByRole('button', { name: 'Confirm delete' }).click();
    await expect(adminPage.getByRole('listitem').filter({ hasText: name })).toHaveCount(0);
  });

  test('a Super admin sees every admin with a role they can change', async ({ adminPage }) => {
    await adminPage.goto('/admin/team');
    await expect(adminPage.getByRole('columnheader', { name: 'Role' })).toBeVisible();
    await adminPage.getByRole('textbox', { name: 'Search admins' }).fill('manager.e2e@tamiym.test');
    await adminPage.getByRole('button', { name: 'Search admins' }).click();
    await adminPage
      .getByRole('button', { name: 'View details for manager.e2e@tamiym.test' })
      .click();
    await expect(
      adminPage.getByRole('combobox', { name: /^Role of manager\.e2e@tamiym\.test$/ })
    ).toHaveValue(ADMIN_MANAGER_ROLE_ID);
  });

  test('an Admin manager can invite but only with roles they fully hold, and cannot edit roles', async ({
    adminManagerPage,
  }) => {
    await adminManagerPage.goto('/admin/team');
    await adminManagerPage.getByRole('button', { name: 'Invite an admin' }).click();
    const role = adminManagerPage.getByLabel('Role', { exact: true });
    // Wait for the roles to be loaded before asserting what is absent.
    await expect(role.locator('option', { hasText: 'Admin manager' })).toHaveCount(1);
    const options = await role.locator('option').allTextContents();
    expect(options).toContain('Admin manager');
    expect(options).not.toContain('Super admin');

    await adminManagerPage.goto('/admin/team/roles');
    await expect(adminManagerPage.getByText("You don't have access to edit roles")).toBeVisible();
    await expect(adminManagerPage.getByRole('button', { name: 'New role' })).toHaveCount(0);
  });

  test('a role change applies to a signed-in admin without signing in again', async ({
    adminManagerPage,
  }) => {
    const admin = await createAdminApi();
    const roleName = `PW reset only ${Date.now()}`;
    let roleId: string | undefined;
    try {
      await adminManagerPage.goto('/admin/team');
      await expect(adminManagerPage.getByRole('button', { name: 'Invite an admin' })).toBeVisible();

      const created = await admin.post('admin/roles', {
        data: { name: roleName, permissions: ['admins.reset_mfa'] },
      });
      expect(created.status(), await created.text()).toBe(201);
      roleId = ((await created.json()) as { id: string }).id;
      const assigned = await admin.put(`admin/admins/${MANAGER_USER_ID}/role`, {
        data: { roleId },
      });
      expect(assigned.status(), await assigned.text()).toBe(200);

      // Same browser session, no sign-in: inviting is gone and the refusal is explained.
      await adminManagerPage.reload();
      await adminManagerPage.getByRole('tab', { name: /Invitations/ }).click();
      await expect(
        adminManagerPage.getByText("You don't have access to invite admins")
      ).toBeVisible();
      await expect(adminManagerPage.getByRole('button', { name: 'Invite an admin' })).toHaveCount(
        0
      );
    } finally {
      await admin.put(`admin/admins/${MANAGER_USER_ID}/role`, {
        data: { roleId: ADMIN_MANAGER_ROLE_ID },
      });
      if (roleId) await admin.delete(`admin/roles/${roleId}`);
      await admin.dispose();
    }
  });
});
