import { expect, e2eUsers, test } from '../fixtures/test';

/**
 * TTW-312: the Admin team page lists admins only. These checks never change a role:
 * a role change revokes the target's sessions, which would break specs sharing seeded accounts.
 */
/**
 * TTW-318: the list is paged, newest first, and the shared test database holds hundreds of admins
 * created by other suites. These checks therefore open the seeded e2e admins through the search
 * instead of relying on where they fall in the list.
 */
const SEEDED_ADMINS = '/admin/team?q=e2e%40tamiym.test';

test.describe('Admin team @comprehensive @admin', () => {
  test('lists admins only and protects the signed-in admin row', async ({ adminPage }) => {
    await adminPage.goto(SEEDED_ADMINS);
    await expect(adminPage.getByRole('heading', { name: 'Admin team', level: 1 })).toBeVisible();

    const adminsTable = adminPage.getByRole('table');
    await expect(adminsTable.getByText(e2eUsers.admin.email)).toBeVisible();
    await expect(adminsTable.getByText(e2eUsers.customer.email)).toHaveCount(0);
    await expect(adminsTable.getByText(e2eUsers.organiser.email)).toHaveCount(0);

    const ownRow = adminsTable.getByRole('row').filter({ hasText: e2eUsers.admin.email });
    await expect(ownRow.getByText('(you)')).toBeVisible();
    await expect(ownRow.getByRole('button', { name: 'Remove admin access' })).toHaveCount(0);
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
    await adminPage.goto(SEEDED_ADMINS);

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

test.describe('Admin team: search @comprehensive @admin', () => {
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
    await expect(adminPage.getByText('No admin matches these filters.')).toBeVisible();
  });
});
