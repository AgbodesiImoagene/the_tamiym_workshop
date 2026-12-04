import { expect, e2eUsers, test, urls } from '../fixtures/test';
import { originForSurface } from '../fixtures/api';

/**
 * TTW-312: the Admin team page lists admins only. These checks never change a role:
 * a role change revokes the target's sessions, which would break specs sharing seeded accounts.
 */
test.describe('Admin team @comprehensive @admin', () => {
  test('lists admins only and protects the signed-in admin row', async ({ adminPage }) => {
    await adminPage.goto('/admin/team');
    await expect(adminPage.getByRole('heading', { name: 'Admin team', level: 1 })).toBeVisible();

    const adminsTable = adminPage.getByRole('table');
    await expect(adminsTable.getByText(e2eUsers.admin.email)).toBeVisible();
    await expect(adminsTable.getByText(e2eUsers.customer.email)).toHaveCount(0);
    await expect(adminsTable.getByText(e2eUsers.organiser.email)).toHaveCount(0);

    const ownRow = adminsTable.getByRole('row').filter({ hasText: e2eUsers.admin.email });
    await expect(ownRow.getByText('(you)')).toBeVisible();
    await expect(ownRow.getByRole('button', { name: 'Remove admin access' })).toHaveCount(0);
  });

  test('add an admin asks for confirmation and Cancel changes nothing', async ({ adminPage }) => {
    await adminPage.goto('/admin/team');
    await adminPage.getByLabel('Search accounts').fill(e2eUsers.customer.email);
    await adminPage.getByRole('button', { name: 'Search', exact: true }).click();

    const candidate = adminPage.getByRole('listitem').filter({ hasText: e2eUsers.customer.email });
    await expect(candidate).toBeVisible();
    await candidate.getByRole('button', { name: 'Make admin' }).click();
    await expect(candidate.getByRole('button', { name: 'Confirm' })).toBeVisible();
    await candidate.getByRole('button', { name: 'Cancel' }).click();
    await expect(candidate.getByRole('button', { name: 'Make admin' })).toBeVisible();

    await expect(adminPage.getByRole('table').getByText(e2eUsers.customer.email)).toHaveCount(0);
  });

  test('searching for an admin does not offer them as a candidate', async ({ adminPage }) => {
    await adminPage.goto('/admin/team');
    await adminPage.getByLabel('Search accounts').fill(e2eUsers.admin.email);
    await adminPage.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(adminPage.getByText('No non-admin account matches this search.')).toBeVisible();
  });
});

test.describe('Admin team own-row protection @comprehensive @admin', () => {
  test('no remove action is shown while the signed-in admin is still unknown', async ({
    adminPage,
  }) => {
    // Delay (not replace) the real /auth/me response so the loading window is wide enough to sample.
    await adminPage.route('**/auth/me', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      await route.continue();
    });
    await adminPage.goto('/admin/team');

    const removeButtons = adminPage.getByRole('button', { name: 'Remove admin access' });
    let violations = 0;
    await expect
      .poll(
        async () => {
          // One synchronous DOM read: two separate count() calls could straddle a React commit.
          const snapshot = await adminPage.evaluate(() => ({
            known: document.body.innerText.includes('(you)'),
            removes: Array.from(document.querySelectorAll('button')).filter((b) =>
              (b.textContent ?? '').includes('Remove admin access')
            ).length,
          }));
          if (snapshot.known) return 'known';
          if (snapshot.removes > 0) violations += 1;
          return 'unknown';
        },
        { timeout: 15_000, intervals: [50] }
      )
      .toBe('known');
    expect(violations).toBe(0);

    const adminsTable = adminPage.getByRole('table');
    const ownRow = adminsTable.getByRole('row').filter({ hasText: e2eUsers.admin.email });
    await expect(ownRow.getByRole('button', { name: 'Remove admin access' })).toHaveCount(0);
    // Other admins become removable once we know who "you" are.
    await expect(removeButtons.first()).toBeVisible();
  });
});

test.describe('Admin team: granting admin access @comprehensive @admin', () => {
  test('the admins list can be searched by email', async ({ adminPage }) => {
    await adminPage.goto('/admin/team');
    const box = adminPage.getByRole('textbox', { name: 'Search admins' });
    await box.fill(e2eUsers.admin.email);
    await adminPage.getByRole('button', { name: 'Search admins' }).click();
    const adminsTable = adminPage.getByRole('table');
    await expect(adminsTable.getByText(e2eUsers.admin.email)).toBeVisible();
    await expect(adminsTable.getByRole('row')).toHaveCount(2); // header + the match

    await box.fill('nobody-matches-this@tamiym.test');
    await adminPage.getByRole('button', { name: 'Search admins' }).click();
    await expect(adminPage.getByText('No admin matches this search.')).toBeVisible();
  });

  test('Make admin warns, needs a reason of at least 10 characters, and Cancel changes nothing', async ({
    adminPage,
  }) => {
    await adminPage.goto('/admin/team');
    await adminPage.getByLabel('Search accounts').fill(e2eUsers.customer.email);
    await adminPage.getByRole('button', { name: 'Search', exact: true }).click();

    const candidate = adminPage.getByRole('listitem').filter({ hasText: e2eUsers.customer.email });
    await candidate.getByRole('button', { name: 'Make admin' }).click();

    await expect(candidate.getByRole('note')).toContainText(
      'will no longer be able to sign in to the customer app'
    );
    const confirm = candidate.getByRole('button', { name: 'Confirm' });
    const reason = candidate.getByLabel(`Reason for making ${e2eUsers.customer.email} an admin`);
    await expect(confirm).toBeDisabled();
    await reason.fill('too short');
    await expect(confirm).toBeDisabled();
    await reason.fill('Joins the support team on Monday.');
    await expect(confirm).toBeEnabled();

    await candidate.getByRole('button', { name: 'Cancel' }).click();
    await expect(reason).toHaveCount(0);
    await expect(candidate.getByRole('button', { name: 'Make admin' })).toBeVisible();
    await expect(adminPage.getByRole('table').getByText(e2eUsers.customer.email)).toHaveCount(0);
  });

  test('an account with an unverified email is listed but cannot be made admin', async ({
    adminPage,
    browser,
  }) => {
    const email = `unverified.admin.candidate.${Date.now()}@tamiym.test`;
    const customerContext = await browser.newContext({ baseURL: urls.app });
    try {
      const register = await customerContext.request.post(`${urls.api}/v1/auth/register`, {
        headers: { Origin: originForSurface('CUSTOMER') },
        data: {
          email,
          password: e2eUsers.customer.password,
          firstName: 'Una',
          lastName: 'Verified',
        },
      });
      expect(register.ok(), await register.text()).toBeTruthy();
    } finally {
      await customerContext.close();
    }

    await adminPage.goto('/admin/team');
    await adminPage.getByLabel('Search accounts').fill(email);
    await adminPage.getByRole('button', { name: 'Search', exact: true }).click();
    const candidate = adminPage.getByRole('listitem').filter({ hasText: email });
    await expect(candidate).toContainText('Email not verified');
    await expect(candidate.getByRole('button', { name: 'Make admin' })).toBeDisabled();
  });
});
