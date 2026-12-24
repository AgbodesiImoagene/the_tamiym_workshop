import { attachStrictPageGuards, authDir, expect, e2eUsers, test, urls } from '../fixtures/test';
import type { Page } from '@playwright/test';
import path from 'node:path';

/**
 * TTW-313: the Users page lists customers and organisers, never admins.
 * It never confirms a promotion: a role change revokes the target's sessions, which would break
 * specs sharing the seeded accounts.
 */
/** TTW-349: the row actions live in a menu opened by one icon button per account. */
const actionsButton = (page: Page, email: string) =>
  page.getByRole('button', { name: `Actions for ${email}` });
async function pickAction(page: Page, email: string, item: string) {
  await actionsButton(page, email).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

async function search(page: Page, text: string) {
  await page.getByLabel('Search', { exact: true }).fill(text);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
}

test.describe('Admin users @comprehensive @admin', () => {
  test('finds a customer and an organiser by email, but never an admin', async ({ adminPage }) => {
    await adminPage.goto('/admin/users');
    await expect(adminPage.getByRole('heading', { name: 'Users', level: 1 })).toBeVisible();

    await search(adminPage, e2eUsers.customer.email);
    const customerRow = adminPage.getByRole('row').filter({ hasText: e2eUsers.customer.email });
    await expect(customerRow).toBeVisible();
    await expect(customerRow.getByText('Customer', { exact: true })).toBeVisible();

    await search(adminPage, e2eUsers.organiser.email);
    const organiserRow = adminPage.getByRole('row').filter({ hasText: e2eUsers.organiser.email });
    await expect(organiserRow.getByText('Organizer', { exact: true })).toBeVisible();
    await actionsButton(adminPage, e2eUsers.organiser.email).click();
    await expect(adminPage.getByRole('menuitem', { name: 'View details' })).toBeVisible();
    await expect(adminPage.getByRole('menuitem', { name: 'Make organizer' })).toHaveCount(0);
    await adminPage.keyboard.press('Escape');

    await search(adminPage, e2eUsers.admin.email);
    await expect(adminPage.getByText('No account matches these filters.')).toBeVisible();
  });

  test('the role filter narrows the list', async ({ adminPage }) => {
    await adminPage.goto('/admin/users');
    await search(adminPage, e2eUsers.organiser.email);
    await expect(
      adminPage.getByRole('row').filter({ hasText: e2eUsers.organiser.email })
    ).toBeVisible();

    await adminPage.getByRole('combobox', { name: 'Role' }).click();
    await adminPage.getByRole('option', { name: 'Customers' }).click();
    await expect(adminPage.getByText('No account matches these filters.')).toBeVisible();

    await adminPage.getByRole('combobox', { name: 'Role' }).click();
    await adminPage.getByRole('option', { name: 'Organizers' }).click();
    await expect(
      adminPage.getByRole('row').filter({ hasText: e2eUsers.organiser.email })
    ).toBeVisible();
  });

  test('the list is paged with Previous and Next', async ({ adminPage }) => {
    await adminPage.goto('/admin/users');
    const pager = adminPage.getByRole('navigation', { name: 'Users pagination' });
    await expect(pager).toContainText(/Page 1 of \d+/);
    await expect(pager.getByRole('button', { name: 'Previous' })).toBeDisabled();
  });

  test('making an organiser needs a reason of at least 10 characters; Cancel changes nothing', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/users');
    await search(adminPage, e2eUsers.customer.email);
    const row = adminPage.getByRole('row').filter({ hasText: e2eUsers.customer.email });
    await pickAction(adminPage, e2eUsers.customer.email, 'Make organizer');

    const confirm = row.getByRole('button', { name: 'Confirm' });
    const reason = row.getByLabel(`Reason for making ${e2eUsers.customer.email} an organizer`);
    await expect(confirm).toBeDisabled();
    await reason.fill('too short');
    await expect(confirm).toBeDisabled();
    await reason.fill('Verified by phone, runs a local club.');
    await expect(confirm).toBeEnabled();

    await row.getByRole('button', { name: 'Cancel' }).click();
    await expect(reason).toHaveCount(0);
    await expect(row.getByText('Customer', { exact: true })).toBeVisible();
    await expect(actionsButton(adminPage, e2eUsers.customer.email)).toBeVisible();
  });
});

/** TTW-339: the account drawer and the Actions column. Never confirms a promotion either. */
test.describe('Admin user details @comprehensive @admin', () => {
  const rowOf = (page: Page, email: string) => page.getByRole('row').filter({ hasText: email });
  /** The menu button: the drawer gives the focus back to it. */
  const viewButton = (page: Page, email: string) => actionsButton(page, email);
  const drawerOf = (page: Page) => page.getByRole('dialog');

  async function openCustomer(page: Page) {
    await page.goto('/admin/users');
    await search(page, e2eUsers.customer.email);
    await expect(rowOf(page, e2eUsers.customer.email)).toBeVisible();
  }

  test('clicking a row opens the drawer with the account; closing returns the focus', async ({
    adminPage,
  }) => {
    await openCustomer(adminPage);
    await rowOf(adminPage, e2eUsers.customer.email).getByText('Customer', { exact: true }).click();

    const drawer = drawerOf(adminPage);
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText(e2eUsers.customer.email);
    for (const label of [
      'First name',
      'Last name',
      'Phone',
      'Email confirmed',
      'Last sign-in',
      'Orders',
      'Campaigns',
      'Designs',
      'Payouts',
      'Organizer application',
      'Addresses',
    ]) {
      await expect(drawer.getByText(label, { exact: true })).toBeVisible();
    }
    await expect(drawer.getByRole('button', { name: 'Delete account' })).toBeVisible();

    await adminPage.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(viewButton(adminPage, e2eUsers.customer.email)).toBeFocused();
  });

  test('the Actions column has one menu button with View, Make organizer, Suspend and Delete', async ({
    adminPage,
  }) => {
    await openCustomer(adminPage);
    await expect(adminPage.getByRole('columnheader', { name: 'Actions' })).toBeVisible();
    const row = rowOf(adminPage, e2eUsers.customer.email);
    await expect(row.getByRole('button')).toHaveCount(1);
    await actionsButton(adminPage, e2eUsers.customer.email).click();
    for (const item of ['View details', 'Make organizer', 'Suspend', 'Delete']) {
      await expect(adminPage.getByRole('menuitem', { name: item, exact: true })).toBeVisible();
    }
    await adminPage.keyboard.press('Escape');
    await expect(adminPage.getByRole('menu')).toHaveCount(0);

    await pickAction(adminPage, e2eUsers.customer.email, 'View details');
    await expect(drawerOf(adminPage)).toContainText(e2eUsers.customer.email);
  });

  test('the row promotion controls do not open the drawer', async ({ adminPage }) => {
    await openCustomer(adminPage);
    const row = rowOf(adminPage, e2eUsers.customer.email);
    await pickAction(adminPage, e2eUsers.customer.email, 'Make organizer');
    const reason = row.getByLabel(`Reason for making ${e2eUsers.customer.email} an organizer`);
    await reason.click();
    await reason.fill('Verified by phone, runs a local club.');
    await row.getByText(/It is kept with the approved organizer application/).click();
    await row.getByRole('button', { name: 'Cancel' }).click();
    await expect(drawerOf(adminPage)).toHaveCount(0);
  });

  test('the drawer offers Make organizer with a reason, to customers only', async ({
    adminPage,
  }) => {
    await openCustomer(adminPage);
    await pickAction(adminPage, e2eUsers.customer.email, 'View details');
    const drawer = drawerOf(adminPage);
    await drawer.getByRole('button', { name: 'Make organizer' }).click();
    const confirm = drawer.getByRole('button', { name: 'Confirm' });
    const reason = drawer.getByLabel(`Reason for making ${e2eUsers.customer.email} an organizer`);
    await expect(confirm).toBeDisabled();
    await reason.fill('too short');
    await expect(confirm).toBeDisabled();
    await reason.fill('Verified by phone, runs a local club.');
    await expect(confirm).toBeEnabled();
    await drawer.getByRole('button', { name: 'Cancel' }).click();
    await expect(reason).toHaveCount(0);

    await adminPage.keyboard.press('Escape');
    await search(adminPage, e2eUsers.organiser.email);
    await pickAction(adminPage, e2eUsers.organiser.email, 'View details');
    await expect(drawer).toContainText('Organizer');
    await expect(drawer.getByRole('button', { name: 'Make organizer' })).toHaveCount(0);
  });

  test('a failed load shows an error and Retry loads the account', async ({ browser }) => {
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    const page = await context.newPage();
    const detailsUrl = /\/v1\/admin\/users\/(?!page|admins)[^/?]+$/;
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (msg) => detailsUrl.test(msg.location().url),
    });
    await page.route(detailsUrl, (route) => route.fulfill({ status: 500, body: '{}' }));
    await openCustomer(page);
    await pickAction(page, e2eUsers.customer.email, 'View details');
    const drawer = drawerOf(page);
    await expect(drawer.getByRole('alert')).toContainText('We could not load this account.');

    await page.unroute(detailsUrl);
    await drawer.getByRole('button', { name: 'Retry' }).click();
    await expect(drawer.getByText('Addresses', { exact: true })).toBeVisible();
    assertClean();
    await context.close();
  });

  const detailsUrl = /\/v1\/admin\/users\/(?!page|admins)[^/?]+$/;
  const roleUrl = /\/v1\/admin\/users\/[^/?]+\/role$/;
  /** The promotion is answered by the test, so no seeded account ever changes. */
  const promoted = { status: 200, contentType: 'application/json' };

  test('a click on a greyed-out row button does not open the drawer', async ({ adminPage }) => {
    await openCustomer(adminPage);
    const row = rowOf(adminPage, e2eUsers.customer.email);
    await pickAction(adminPage, e2eUsers.customer.email, 'Make organizer');
    const box = await row.getByRole('button', { name: 'Confirm' }).boundingBox();
    await adminPage.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await expect(row.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await expect(drawerOf(adminPage)).toHaveCount(0);
  });

  test('opening a drawer does not re-enable a promotion still in progress', async ({
    adminPage,
  }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await adminPage.route(roleUrl, async (route) => {
      await held;
      await route.fulfill({
        ...promoted,
        body: JSON.stringify({ email: e2eUsers.customer.email }),
      });
    });
    await openCustomer(adminPage);
    const row = rowOf(adminPage, e2eUsers.customer.email);
    await pickAction(adminPage, e2eUsers.customer.email, 'Make organizer');
    await row.getByRole('textbox').fill('Verified by phone, runs a local club.');
    await row.getByRole('button', { name: 'Confirm' }).click();
    // While the promotion runs, the row shows Confirm and Cancel in place of the actions menu:
    // the drawer opens from a click on the row.
    await row.getByText('Customer', { exact: true }).click();
    await expect(drawerOf(adminPage)).toBeVisible();
    await adminPage.keyboard.press('Escape');
    await expect(drawerOf(adminPage)).toHaveCount(0);
    await expect(row.getByRole('button', { name: 'Confirm' })).toBeDisabled();
    release();
    await expect(row.getByRole('button', { name: 'Confirm' })).toHaveCount(0);
  });

  test('a promotion from the drawer reports success, removes the form and keeps another draft', async ({
    adminPage,
  }) => {
    await adminPage.route(roleUrl, (route) =>
      route.fulfill({ ...promoted, body: JSON.stringify({ email: 'x@tamiym.test' }) })
    );
    await adminPage.goto('/admin/users');
    await search(adminPage, 'e2e');
    await expect(rowOf(adminPage, 'e2e')).not.toHaveCount(0);
    // Two customers of the page: one keeps a draft, the other is promoted from its drawer.
    const customers = adminPage
      .getByRole('row')
      .filter({ has: adminPage.getByText('Customer', { exact: true }) })
      .filter({ has: adminPage.getByText('ACTIVE', { exact: true }) });
    const emailOf = async (index: number) =>
      (await customers
        .nth(index)
        .getByRole('button', { name: /^Actions for/ })
        .getAttribute('aria-label'))!.replace('Actions for ', '');
    await expect(customers.nth(1)).toBeVisible();
    const [draftEmail, target] = [await emailOf(0), await emailOf(1)];
    const draftRow = rowOf(adminPage, draftEmail);
    await pickAction(adminPage, draftEmail, 'Make organizer');
    await draftRow.getByRole('textbox').fill('A draft that must survive.');

    await pickAction(adminPage, target, 'View details');
    const drawer = drawerOf(adminPage);
    await drawer.getByRole('button', { name: 'Make organizer' }).click();
    await expect(drawer.getByRole('textbox')).toBeFocused();
    await drawer.getByRole('textbox').fill('Verified by phone, runs a local club.');
    await drawer.getByRole('button', { name: 'Confirm' }).click();
    await expect(drawer.getByRole('status')).toContainText('is now an organizer');
    await expect(drawer.getByRole('button', { name: /Confirm|Make organizer/ })).toHaveCount(0);

    await adminPage.keyboard.press('Escape');
    await expect(draftRow.getByRole('textbox')).toHaveValue('A draft that must survive.');
  });

  test('an account that can no longer be read shows the error, not the old details', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    const page = await context.newPage();
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (msg) => detailsUrl.test(msg.location().url),
    });
    await openCustomer(page);
    await pickAction(page, e2eUsers.customer.email, 'View details');
    const drawer = drawerOf(page);
    await expect(drawer.getByText('Addresses', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);

    await page.route(detailsUrl, (route) => route.fulfill({ status: 404, body: '{}' }));
    await pickAction(page, e2eUsers.customer.email, 'View details');
    await expect(drawer.getByRole('alert')).toContainText('We could not load this account.');
    await expect(drawer.getByText('Addresses', { exact: true })).toHaveCount(0);
    assertClean();
    await context.close();
  });
});

/**
 * TTW-111: suspend and reinstate. Only the real journey changes an account, on a customer that no
 * other spec signs in as.
 */
test.describe('Admin account suspension @comprehensive @admin', () => {
  const target = 'suspendable.e2e@tamiym.test';
  const reason = 'Checked by the suspension journey.';

  test('an admin suspends an account from its row, then reinstates it', async ({ adminPage }) => {
    await adminPage.goto('/admin/users');
    await search(adminPage, target);
    const row = adminPage.getByRole('row').filter({ hasText: target });
    const drawer = adminPage.getByRole('dialog');
    const menuItem = (name: 'Suspend' | 'Reinstate') =>
      adminPage.getByRole('menuitem', { name, exact: true });
    const suspendRow = menuItem('Suspend');
    const reinstateRow = menuItem('Reinstate');

    await actionsButton(adminPage, target).click();
    await expect(suspendRow.or(reinstateRow)).toBeVisible();
    // A retry may find the account left suspended by the attempt before.
    if (await reinstateRow.isVisible()) {
      await reinstateRow.click();
      await drawer.getByLabel('Reason for reinstating this account').fill(reason);
      await drawer.getByRole('button', { name: 'Confirm reinstatement' }).click();
      await expect(drawer.getByText('The suspension is lifted.')).toBeVisible();
      await adminPage.keyboard.press('Escape');
    }

    // The first menu is still open unless a reinstatement just closed it.
    if (!(await suspendRow.isVisible())) await actionsButton(adminPage, target).click();
    await suspendRow.click();
    const confirm = drawer.getByRole('button', { name: 'Confirm suspension' });
    await expect(confirm).toBeDisabled();
    await drawer.getByLabel('Reason for suspending this account').fill(reason);
    await expect(confirm).toBeDisabled();
    await drawer.getByLabel('Freeze them: no preparation, no shipping').check();
    await confirm.click();
    await expect(drawer.getByText('The account is suspended.')).toBeVisible();
    await expect(drawer).toContainText(`Reason: ${reason}`);
    await adminPage.keyboard.press('Escape');
    await expect(row.getByText('SUSPENDED', { exact: true })).toBeVisible();

    await actionsButton(adminPage, target).click();
    await reinstateRow.click();
    await drawer.getByLabel('Reason for reinstating this account').fill(reason);
    await drawer.getByRole('button', { name: 'Confirm reinstatement' }).click();
    await expect(drawer.getByText('The suspension is lifted.')).toBeVisible();
    await adminPage.keyboard.press('Escape');
    await expect(row.getByText('ACTIVE', { exact: true })).toBeVisible();
  });

  test('an organizer with open business cannot become a customer; Cancel changes nothing', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/users');
    await search(adminPage, e2eUsers.organiser.email);
    await pickAction(adminPage, e2eUsers.organiser.email, 'View details');
    const drawer = adminPage.getByRole('dialog');
    await drawer.getByRole('button', { name: 'Make customer' }).click();
    await expect(drawer.getByText('This organizer cannot become a customer yet:')).toBeVisible();
    await drawer.getByRole('button', { name: 'Cancel' }).click();
    await expect(drawer.getByRole('button', { name: 'Make customer' })).toBeVisible();

    await drawer.getByRole('button', { name: 'Suspend account' }).click();
    await expect(drawer.getByText(/active campaigns? will be paused/)).toBeVisible();
    await drawer.getByRole('button', { name: 'Cancel' }).click();
    await expect(drawer.getByRole('button', { name: 'Suspend account' })).toBeVisible();
  });
});

/**
 * TTW-342: delete and restore. Only the real journey changes an account, on a customer that no
 * other spec signs in as.
 */
test.describe('Admin account deletion @comprehensive @admin', () => {
  const target = 'deletable.e2e@tamiym.test';
  const reason = 'Checked by the deletion journey.';

  async function filterByStatus(page: Page, name: string) {
    await page.getByRole('combobox', { name: 'Status' }).click();
    await page.getByRole('option', { name }).click();
  }

  test('an admin deletes an account, finds it under Deleted and restores it', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/users');
    await search(adminPage, target);
    const row = adminPage.getByRole('row').filter({ hasText: target });
    const drawer = adminPage.getByRole('dialog');
    const restore = adminPage.getByRole('button', { name: `Restore ${target}` });

    // A retry may find the account left deleted by the attempt before.
    await expect(row.or(adminPage.getByText('No account matches these filters.'))).toBeVisible();
    if ((await row.count()) === 0) {
      await filterByStatus(adminPage, 'Deleted');
      await restore.click();
      await adminPage.getByRole('button', { name: 'Restore account' }).click();
      await expect(adminPage.getByText(`${target} is restored.`)).toBeVisible();
      await filterByStatus(adminPage, 'All statuses');
    }

    await pickAction(adminPage, target, 'Delete');
    const confirm = drawer.getByRole('button', { name: 'Delete account' });
    await expect(confirm).toBeDisabled();
    await drawer.getByLabel('Reason for deleting').fill('too short');
    await expect(confirm).toBeDisabled();
    await drawer.getByLabel('Reason for deleting').fill(reason);
    await confirm.click();
    await expect(drawer).toHaveCount(0);
    await expect(adminPage.getByRole('status')).toContainText(`${target} is deleted.`);
    await expect(adminPage.getByText('No account matches these filters.')).toBeVisible();

    await filterByStatus(adminPage, 'Deleted');
    await expect(adminPage.getByRole('columnheader', { name: 'Erasure date' })).toBeVisible();
    await restore.click();
    await adminPage.getByRole('button', { name: 'Restore account' }).click();
    await expect(adminPage.getByText(`${target} is restored.`)).toBeVisible();
    await expect(adminPage.getByText('No deleted account matches.')).toBeVisible();

    await filterByStatus(adminPage, 'All statuses');
    await expect(row.getByText('ACTIVE', { exact: true })).toBeVisible();
  });

  test('deleting an account with open business is refused with the reason', async ({ browser }) => {
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    const page = await context.newPage();
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (msg) => /\/v1\/admin\/users\/[^/?]+\/delete$/.test(msg.location().url),
    });
    await page.goto('/admin/users');
    await search(page, e2eUsers.organiser.email);
    await pickAction(page, e2eUsers.organiser.email, 'Delete');
    const drawer = page.getByRole('dialog');
    await drawer.getByLabel('Reason for deleting').fill(reason);
    await drawer.getByRole('button', { name: 'Delete account' }).click();
    await expect(drawer.getByRole('alert')).toContainText('This account still has open business.');
    await drawer.getByRole('button', { name: 'Cancel' }).click();
    await expect(drawer.getByRole('button', { name: 'Delete account' })).toBeVisible();
    assertClean();
    await context.close();
  });
});
