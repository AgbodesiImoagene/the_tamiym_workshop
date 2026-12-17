import type { Page } from '@playwright/test';
import { createAdminApi } from '../fixtures/admin-api';
import { clickAdminSidebarLink } from '../fixtures/interactions';
import { E2E_ORDER_PAID_ID } from '../fixtures/seed-data';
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

  test('Roles is its own sidebar entry, not a button of the Admin team page', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/team');
    await expect(adminPage.getByRole('button', { name: 'Invite an admin' })).toBeVisible();
    await expect(adminPage.locator('header').getByRole('link', { name: 'Roles' })).toHaveCount(0);

    await clickAdminSidebarLink(adminPage, '/admin/team/roles');
    await expect(adminPage.getByRole('heading', { name: 'Admin roles' })).toBeVisible();
    await expect(adminPage.locator('aside a[aria-current="page"]')).toHaveAttribute(
      'href',
      '/admin/team/roles'
    );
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

  // TTW-321 journeys live here, not in their own file: they also change the seeded Admin
  // manager's role, and Playwright only serialises tests inside one file.
  const sidebarOrders = (page: Page) =>
    page.locator('#admin-sidebar').getByRole('link', { name: /Orders/ });

  test('a Super admin keeps the Orders entry, the status block and the refund form', async ({
    adminPage,
  }) => {
    await adminPage.goto(`/admin/orders/${E2E_ORDER_PAID_ID}`);

    await expect(sidebarOrders(adminPage)).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Update order status' })).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Initiate refund' })).toBeVisible();
  });

  test('an Admin manager has no Orders entry and gets a no-access page on a direct address', async ({
    adminManagerPage,
  }) => {
    await adminManagerPage.goto('/admin');
    await expect(
      adminManagerPage.getByRole('heading', { name: 'Operations overview' }).first()
    ).toBeVisible();
    await expect(sidebarOrders(adminManagerPage)).toHaveCount(0);
    await expect(adminManagerPage.getByText('Orders needing intervention')).toHaveCount(0);
    await expect(adminManagerPage.getByText('Orders needing action')).toHaveCount(0);

    await adminManagerPage.goto('/admin/orders');
    await expect(adminManagerPage.getByTestId('orders-no-access')).toBeVisible();
    await expect(adminManagerPage.getByText('Order queue', { exact: true })).toHaveCount(0);

    await adminManagerPage.goto(`/admin/orders/${E2E_ORDER_PAID_ID}`);
    await expect(adminManagerPage.getByTestId('orders-no-access')).toBeVisible();
    await expect(adminManagerPage.getByText('Order summary', { exact: true })).toHaveCount(0);
  });

  test('each right adds its own controls, without signing in again', async ({
    adminManagerPage,
  }) => {
    const admin = await createAdminApi();
    const roleName = `PW orders ${Date.now()}`;
    let roleId: string | undefined;
    try {
      const created = await admin.post('admin/roles', {
        data: { name: roleName, permissions: ['orders.view'] },
      });
      expect(created.status(), await created.text()).toBe(201);
      roleId = ((await created.json()) as { id: string }).id;
      const assigned = await admin.put(`admin/admins/${MANAGER_USER_ID}/role`, {
        data: { roleId },
      });
      expect(assigned.status(), await assigned.text()).toBe(200);

      const setPermissions = async (permissions: string[]) => {
        const response = await admin.patch(`admin/roles/${roleId}`, { data: { permissions } });
        expect(response.status(), await response.text()).toBe(200);
      };
      const status = adminManagerPage.getByRole('button', { name: 'Update order status' });
      const refund = adminManagerPage.getByRole('button', { name: 'Initiate refund' });

      // See orders: the order is readable, nothing can be changed.
      await adminManagerPage.goto(`/admin/orders/${E2E_ORDER_PAID_ID}`);
      await expect(adminManagerPage.getByText('Order summary', { exact: true })).toBeVisible();
      await expect(sidebarOrders(adminManagerPage)).toBeVisible();
      await expect(adminManagerPage.getByRole('heading', { name: 'Actions' })).toHaveCount(0);
      await expect(status).toHaveCount(0);
      await expect(refund).toHaveCount(0);
      await expect(adminManagerPage.getByTestId('admin-shipments')).toBeVisible();
      await expect(adminManagerPage.getByRole('button', { name: /Mark as shipped/ })).toHaveCount(
        0
      );

      // Move orders forward: the status block shows, the refund does not.
      await setPermissions(['orders.view', 'orders.manage']);
      await adminManagerPage.reload();
      await expect(status).toBeVisible();
      await expect(refund).toHaveCount(0);

      // Refund orders: the refund form shows, the status block does not.
      await setPermissions(['orders.view', 'orders.refund']);
      await adminManagerPage.reload();
      await expect(refund).toBeVisible();
      await expect(status).toHaveCount(0);

      // Without "See orders" nothing is readable any more.
      await setPermissions(['orders.refund']);
      await adminManagerPage.reload();
      await expect(adminManagerPage.getByTestId('orders-no-access')).toBeVisible();
      await expect(refund).toHaveCount(0);
    } finally {
      await admin.put(`admin/admins/${MANAGER_USER_ID}/role`, {
        data: { roleId: ADMIN_MANAGER_ROLE_ID },
      });
      if (roleId) await admin.delete(`admin/roles/${roleId}`);
      await admin.dispose();
    }
  });

  // TTW-322 journeys live here for the same reason: they change the seeded Admin manager's role.
  const sidebarPayouts = (page: Page) =>
    page.locator('#admin-sidebar').getByRole('link', { name: /Payouts/ });

  test('a Super admin keeps the Payouts entry and the run controls', async ({ adminPage }) => {
    await adminPage.goto('/admin/payouts/runs');

    await expect(sidebarPayouts(adminPage)).toBeVisible();
    await expect(adminPage.getByText('Create payout run', { exact: true }).first()).toBeVisible();
    await adminPage.goto('/admin/payouts/manual');
    await expect(adminPage.getByText('Request manual adjustment', { exact: true })).toBeVisible();
    await expect(adminPage.getByText('Approve manual adjustment', { exact: true })).toBeVisible();
  });

  test('an Admin manager has no Payouts entry and gets a no-access page on a direct address', async ({
    adminManagerPage,
  }) => {
    await adminManagerPage.goto('/admin');
    await expect(
      adminManagerPage.getByRole('heading', { name: 'Operations overview' }).first()
    ).toBeVisible();
    await expect(sidebarPayouts(adminManagerPage)).toHaveCount(0);

    for (const path of ['/admin/payouts/runs', '/admin/payouts/manual']) {
      await adminManagerPage.goto(path);
      await expect(adminManagerPage.getByTestId('payouts-no-access')).toBeVisible();
    }
    await expect(adminManagerPage.getByText('Run queue', { exact: true })).toHaveCount(0);
  });

  test('each payout right adds its own controls, without signing in again', async ({
    adminManagerPage,
  }) => {
    const admin = await createAdminApi();
    const roleName = `PW payouts ${Date.now()}`;
    let roleId: string | undefined;
    try {
      const created = await admin.post('admin/roles', {
        data: { name: roleName, permissions: ['payouts.view'] },
      });
      expect(created.status(), await created.text()).toBe(201);
      roleId = ((await created.json()) as { id: string }).id;
      const assigned = await admin.put(`admin/admins/${MANAGER_USER_ID}/role`, {
        data: { roleId },
      });
      expect(assigned.status(), await assigned.text()).toBe(200);

      const setPermissions = async (permissions: string[]) => {
        const response = await admin.patch(`admin/roles/${roleId}`, { data: { permissions } });
        expect(response.status(), await response.text()).toBe(200);
      };
      const create = adminManagerPage.getByRole('button', { name: 'Create payout run' });
      const request = adminManagerPage.getByText('Request manual adjustment', { exact: true });
      const approveManual = adminManagerPage.getByText('Approve manual adjustment', {
        exact: true,
      });

      // See payouts: the queue is readable, nothing can be created or approved.
      await adminManagerPage.goto('/admin/payouts/runs');
      await expect(adminManagerPage.getByText('Run queue', { exact: true })).toBeVisible();
      await expect(sidebarPayouts(adminManagerPage)).toBeVisible();
      await expect(create).toHaveCount(0);
      await adminManagerPage.goto('/admin/payouts/manual');
      await expect(request).toHaveCount(0);
      await expect(approveManual).toHaveCount(0);

      // Prepare payments: the create form and the request card show, approval does not.
      await setPermissions(['payouts.view', 'payouts.prepare']);
      await adminManagerPage.reload();
      await expect(request).toBeVisible();
      await expect(approveManual).toHaveCount(0);
      await adminManagerPage.goto('/admin/payouts/runs');
      await expect(create).toBeVisible();

      // Approve payments: the approval card shows, the create form does not.
      await setPermissions(['payouts.view', 'payouts.approve']);
      await adminManagerPage.goto('/admin/payouts/manual');
      await expect(approveManual).toBeVisible();
      await expect(request).toHaveCount(0);
      await adminManagerPage.goto('/admin/payouts/runs');
      await expect(create).toHaveCount(0);

      // Without "See payouts" nothing is readable any more.
      await setPermissions(['payouts.approve']);
      await adminManagerPage.reload();
      await expect(adminManagerPage.getByTestId('payouts-no-access')).toBeVisible();
    } finally {
      await admin.put(`admin/admins/${MANAGER_USER_ID}/role`, {
        data: { roleId: ADMIN_MANAGER_ROLE_ID },
      });
      if (roleId) await admin.delete(`admin/roles/${roleId}`);
      await admin.dispose();
    }
  });

  // TTW-323 journeys live here for the same reason: they change the seeded Admin manager's role.
  const PRODUCT_PATH = '/admin/catalog/products/e2e-product-classic-tee';

  test('a Super admin keeps the catalog and pricing controls', async ({ adminPage }) => {
    await adminPage.goto(PRODUCT_PATH);
    await expect(adminPage.getByRole('button', { name: 'Save product' })).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Upsert base price' })).toBeVisible();
    await expect(adminPage.getByTestId('catalog-read-only')).toHaveCount(0);
  });

  test('an Admin manager can read the catalog but gets no editing controls', async ({
    adminManagerPage,
  }) => {
    await adminManagerPage.goto(PRODUCT_PATH);
    await expect(adminManagerPage.getByTestId('catalog-read-only').first()).toBeVisible();
    await expect(adminManagerPage.getByRole('button', { name: 'Save product' })).toHaveCount(0);
    await expect(adminManagerPage.getByRole('button', { name: 'Delete product' })).toHaveCount(0);
    await expect(adminManagerPage.getByRole('button', { name: 'Upsert base price' })).toHaveCount(
      0
    );
    await adminManagerPage.goto('/admin/catalog/products');
    await expect(adminManagerPage.getByRole('button', { name: 'New product' })).toHaveCount(0);
    await adminManagerPage.goto('/admin/pricing/discounts');
    await expect(adminManagerPage.getByTestId('catalog-read-only').first()).toBeVisible();
    await expect(adminManagerPage.getByRole('button', { name: 'Create discount' })).toHaveCount(0);
  });

  test('the pricing right adds price controls only, without signing in again', async ({
    adminManagerPage,
  }) => {
    const admin = await createAdminApi();
    let roleId: string | undefined;
    try {
      const created = await admin.post('admin/roles', {
        data: { name: `PW pricing ${Date.now()}`, permissions: ['pricing.manage'] },
      });
      expect(created.status(), await created.text()).toBe(201);
      roleId = ((await created.json()) as { id: string }).id;
      const assigned = await admin.put(`admin/admins/${MANAGER_USER_ID}/role`, {
        data: { roleId },
      });
      expect(assigned.status(), await assigned.text()).toBe(200);

      await adminManagerPage.goto(PRODUCT_PATH);
      await expect(
        adminManagerPage.getByRole('button', { name: 'Upsert base price' })
      ).toBeVisible();
      await expect(adminManagerPage.getByRole('button', { name: 'Save product' })).toHaveCount(0);
    } finally {
      await admin.put(`admin/admins/${MANAGER_USER_ID}/role`, {
        data: { roleId: ADMIN_MANAGER_ROLE_ID },
      });
      if (roleId) await admin.delete(`admin/roles/${roleId}`);
      await admin.dispose();
    }
  });
});
