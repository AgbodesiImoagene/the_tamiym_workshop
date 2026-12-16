import path from 'node:path';
import { attachStrictPageGuards, authDir, e2eUsers, expect, test, urls } from '../fixtures/test';

/**
 * TTW-318: the Admin team page as tabs with paged tables, filters kept in the URL, a dialog to
 * invite and a confirm dialog to remove access. None of these journeys sends an invitation (the
 * API allows 10 an hour per admin, shared with other specs: TTW-316's journeys do that) and none
 * confirms a removal (it would sign a seeded admin out).
 */
const SEEDED_ADMINS = '/admin/team?q=e2e%40tamiym.test';

test.describe('Admin team: layout @comprehensive @admin', () => {
  test('inviting opens from a button into a dialog; Escape closes it and focus comes back', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/team');
    // No form on the page until the button is used.
    await expect(adminPage.getByLabel('Reason for inviting this person')).toHaveCount(0);

    const button = adminPage.getByRole('button', { name: 'Invite an admin' });
    await button.click();
    const dialog = adminPage.getByRole('dialog', { name: 'Invite an admin' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Email', { exact: true })).toBeVisible();
    await expect(dialog.getByText(/gives admin access, with the role you choose/)).toBeVisible();

    await adminPage.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();

    // A closed dialog never reopens with what was typed in it.
    await button.click();
    await expect(adminPage.getByLabel('Email', { exact: true })).toHaveValue('');
  });

  test('every field is checked in the dialog before anything is sent', async ({ adminPage }) => {
    await adminPage.goto('/admin/team');
    await adminPage.getByRole('button', { name: 'Invite an admin' }).click();
    const dialog = adminPage.getByRole('dialog', { name: 'Invite an admin' });
    await dialog.getByRole('button', { name: 'Send invitation' }).click();
    await expect(dialog.getByRole('alert').filter({ hasText: 'valid email' })).toBeVisible();
    await dialog.getByLabel('Email', { exact: true }).fill('someone@tamiym.test');
    await dialog.getByRole('button', { name: 'Send invitation' }).click();
    await expect(dialog.getByRole('alert').filter({ hasText: 'first name' })).toBeVisible();
    // Still open: nothing was sent.
    await expect(dialog).toBeVisible();
  });

  test('the admins table is paged and its pager is the last thing on the page', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/team');
    const table = adminPage.getByRole('table');
    const pager = adminPage.getByRole('navigation', { name: 'Admins pagination' });
    await expect(pager).toBeVisible();
    expect(await table.getByRole('row').count()).toBeLessThanOrEqual(11); // header + 10 rows
    await expect(pager.getByText(/of \d+ admins? · Page 1 of \d+/)).toBeVisible();
    await expect(pager.getByRole('button', { name: 'Previous' })).toBeDisabled();

    // Nothing is rendered under the table: the pager closes its frame, and the frame is the last
    // thing of the tab.
    const trailing = await pager.evaluate((el) => ({
      afterPager: el.nextElementSibling?.outerHTML.slice(0, 80) ?? '',
      afterFrame: el.parentElement?.nextElementSibling?.outerHTML.slice(0, 80) ?? '',
    }));
    expect(trailing).toEqual({ afterPager: '', afterFrame: '' });
  });

  test('tabs, search and filters live in the URL and survive a reload', async ({ adminPage }) => {
    await adminPage.goto('/admin/team');
    await adminPage.getByRole('tab', { name: /Invitations/ }).click();
    await expect(adminPage).toHaveURL(/tab=invitations/);
    await expect(
      adminPage
        .getByRole('navigation', { name: 'Invitations pagination' })
        .or(adminPage.getByText(/No pending invitation|No invitation matches/))
    ).toBeVisible();

    await adminPage.getByRole('combobox', { name: 'Show' }).click();
    await adminPage.getByRole('option', { name: 'Expired' }).click();
    await expect(adminPage).toHaveURL(/status=EXPIRED/);

    await adminPage.reload();
    await expect(adminPage.getByRole('tab', { name: /Invitations/ })).toHaveAttribute(
      'data-state',
      'active'
    );
    await expect(adminPage.getByRole('combobox', { name: 'Show' })).toContainText('Expired');

    // Back to the Admins tab: the other tab's filter is not carried over.
    await adminPage.getByRole('tab', { name: /Admins/ }).click();
    await expect(adminPage).not.toHaveURL(/status=EXPIRED/);
  });

  test('Enter keeps focus in the search box, and Back undoes a tab change', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/team');
    const box = adminPage.getByRole('textbox', { name: 'Search admins' });
    await box.fill(e2eUsers.admin.email);
    await box.press('Enter');
    await expect(adminPage).toHaveURL(/q=/);
    await expect(box).toBeFocused();

    await adminPage.getByRole('tab', { name: /Invitations/ }).click();
    await expect(adminPage).toHaveURL(/tab=invitations/);
    await adminPage.goBack();
    await expect(adminPage).not.toHaveURL(/tab=invitations/);
    await expect(adminPage.getByRole('tab', { name: /Admins/ })).toHaveAttribute(
      'data-state',
      'active'
    );
  });

  test('a search with no result says so, and Clear filters brings the list back', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/team?q=nobody-matches-this-at-all');
    await expect(adminPage.getByText('No admin matches these filters.')).toBeVisible();
    await adminPage.getByRole('button', { name: 'Clear filters' }).click();
    await expect(adminPage).not.toHaveURL(/q=/);
    await expect(adminPage.getByRole('navigation', { name: 'Admins pagination' })).toBeVisible();
  });

  test('admins can be filtered by status from the URL, and an unknown value is ignored', async ({
    adminPage,
  }) => {
    await adminPage.goto(`${SEEDED_ADMINS}&status=ACTIVE`);
    await expect(adminPage.getByRole('combobox', { name: 'Status' })).toContainText('Active');
    await expect(adminPage.getByRole('table').getByText(e2eUsers.admin.email)).toBeVisible();

    await adminPage.goto('/admin/team?status=bogus&page=-4');
    await expect(adminPage.getByRole('combobox', { name: 'Status' })).toContainText('All statuses');
    await expect(adminPage.getByRole('navigation', { name: 'Admins pagination' })).toBeVisible();
    await expect(adminPage.getByText(/Page 1 of/)).toBeVisible();
  });

  test('each row shows a status badge, two-factor state and last sign-in', async ({
    adminPage,
  }) => {
    await adminPage.goto(SEEDED_ADMINS);
    const ownRow = adminPage
      .getByRole('table')
      .getByRole('row')
      .filter({ hasText: e2eUsers.admin.email });
    await expect(ownRow.getByText('ACTIVE')).toBeVisible();
    await expect(ownRow.getByText('ENABLED')).toBeVisible();
    await expect(ownRow).not.toContainText('Never');
  });

  test('deleting an admin account asks in a dialog, and Cancel changes nothing', async ({
    adminPage,
  }) => {
    await adminPage.goto(SEEDED_ADMINS);
    // TTW-319: the removal is offered in the details drawer of a row (never for the own row).
    await expect(adminPage.getByText('(you)')).toBeVisible();
    const others = adminPage
      .getByRole('table')
      .getByRole('row')
      .filter({ has: adminPage.getByRole('button', { name: /^View details for / }) })
      .filter({ hasNotText: '(you)' });
    await expect(others.first()).toBeVisible();
    const email = (await others.first().getByRole('cell').first().innerText()).split('\n')[0];

    await others
      .first()
      .getByRole('button', { name: `View details for ${email}` })
      .click();
    await adminPage
      .getByRole('dialog', { name: 'Admin details' })
      .getByRole('button', { name: 'Delete admin account' })
      .click();
    const dialog = adminPage.getByRole('alertdialog');
    await expect(dialog).toContainText(`Delete the admin account of ${email}?`);
    await expect(dialog).toContainText('signed out everywhere');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await adminPage.keyboard.press('Escape');
    await expect(adminPage.getByRole('table').getByText(email)).toBeVisible();
  });
});

test.describe('Admin team: load failure @comprehensive @admin', () => {
  test('a failed load shows an error with Retry, and Retry loads the list', async ({ browser }) => {
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    const page = await context.newPage();
    // The browser logs the 503 we provoke as a console error; allow that request only.
    const assertClean = attachStrictPageGuards(page, {
      allowConsoleError: (msg) => msg.location().url.includes('/admin/users/admins'),
    });
    try {
      // An error-state check, not a journey: only this list request is answered with a 503.
      await page.route('**/admin/users/admins**', (route) =>
        route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"down"}' })
      );
      await page.goto('/admin/team');
      await expect(
        page.getByRole('alert').filter({ hasText: 'Could not load admins.' })
      ).toBeVisible();

      await page.unroute('**/admin/users/admins**');
      await page.getByRole('button', { name: 'Retry' }).click();
      await expect(page.getByRole('navigation', { name: 'Admins pagination' })).toBeVisible();
      assertClean();
    } finally {
      await context.close();
    }
  });
});
