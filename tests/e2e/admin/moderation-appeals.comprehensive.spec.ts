import { expect, type APIRequestContext } from '@playwright/test';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { attachStrictPageGuards, authDir, test as base } from '../fixtures/test';
import { apiLogin, createApiContext } from '../fixtures/api';
import { createAdminApi } from '../fixtures/admin-api';
import { e2eUsers, urls } from '../fixtures/identities';

/**
 * TTW-392: the admin moderation appeals queue, played against the real API and database.
 *
 * Journey: an admin rejects a customer's design, the customer appeals (real customer API: the
 * customer screens are TTW-150), and a different admin resolves the appeal in the admin app. The
 * API enforces reviewer independence, so the rejection is made by the seeded approver and the
 * resolution by the seeded primary admin. Appeals left pending are withdrawn so they never pile
 * up in the queue between runs.
 */

type Session = { api: APIRequestContext; csrf: string };

async function sessionFor(
  surface: 'ADMIN' | 'CUSTOMER',
  user: { email: string; password: string }
): Promise<Session> {
  const api = await createApiContext(surface);
  const { csrfToken } = await apiLogin(api, user.email, user.password, surface);
  return { api, csrf: csrfToken };
}

const headers = (s: Session) => ({ 'X-CSRF-Token': s.csrf });

const test = base.extend<{
  admin: APIRequestContext;
  approver: Session;
  customer: Session;
  productId: string;
}>({
  admin: async ({}, use) => {
    const admin = await createAdminApi();
    await use(admin);
    await admin.dispose();
  },
  approver: async ({}, use) => {
    const s = await sessionFor('ADMIN', e2eUsers.adminApprover);
    await use(s);
    await s.api.dispose();
  },
  customer: async ({}, use) => {
    const s = await sessionFor('CUSTOMER', e2eUsers.customer);
    await use(s);
    await s.api.dispose();
  },
  productId: async ({ admin }, use) => {
    const response = await admin.get('admin/products?limit=1');
    expect(response.ok()).toBeTruthy();
    const { items } = (await response.json()) as { items: Array<{ id: string }> };
    expect(items.length).toBeGreaterThan(0);
    await use(items[0].id);
  },
});

async function createDesign(customer: Session, productId: string, name: string) {
  const res = await customer.api.post('designs', {
    headers: headers(customer),
    data: { name, productId, designData: { version: 1, productId, views: {} } },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return ((await res.json()) as { id: string }).id;
}

/** Rejects a design as an admin and returns the id of the decision that recorded it. */
async function rejectDesign(admin: APIRequestContext, csrf: string | null, designId: string) {
  const res = await admin.patch(`admin/designs/${designId}/moderation`, {
    headers: csrf ? { 'X-CSRF-Token': csrf } : undefined,
    data: {
      status: 'REJECTED',
      notes: 'Printed text breaks the content policy.',
      reasonForOwner: 'The printed text breaks our content policy.',
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return latestDecisionId(designId);
}

type PgClient = {
  connect(): Promise<void>;
  query(sql: string, values?: unknown[]): Promise<{ rows: Array<{ id: string }> }>;
  end(): Promise<void>;
};

/** Customers cannot list decision ids yet (TTW-150), so the id is read from the database. */
async function latestDecisionId(designId: string): Promise<string> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required to find the moderation decision');
  const { createRequire } = await import('node:module');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const here = path.dirname(fileURLToPath(import.meta.url));
  const requireFromApi = createRequire(path.join(here, '../../../apps/api/package.json'));
  const { Client } = requireFromApi('pg') as {
    Client: new (config: { connectionString: string }) => PgClient;
  };
  const client = new Client({ connectionString: url.replace(/\?schema=.*$/, '') });
  await client.connect();
  try {
    const { rows } = await client.query(
      `SELECT id FROM moderation_decisions
       WHERE "subjectType" = 'DESIGN' AND "subjectId" = $1
       ORDER BY "createdAt" DESC, id DESC LIMIT 1`,
      [designId]
    );
    return rows[0].id;
  } finally {
    await client.end();
  }
}

async function appeal(customer: Session, decisionId: string, statement: string) {
  const res = await customer.api.post('moderation/appeals', {
    headers: headers(customer),
    data: { decisionId, statement },
  });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

/**
 * The queue is oldest first and the test database holds appeals from other suites, so the
 * wanted row may sit on a later page: follow "Next" until its link shows.
 */
async function openAppealFromQueue(page: Page, name: string) {
  const link = page.getByRole('link', { name, exact: true });
  const next = page.getByRole('button', { name: 'Next' });
  // The page counter and the rows come from the same response: once it names a page, the rows are that page's.
  let current = 1;
  await expect(page.getByText(/Page 1 of/)).toBeVisible();
  while (!(await link.isVisible())) {
    if (await next.isDisabled()) throw new Error(`"${name}" is not in the queue`);
    await next.click();
    current += 1;
    await expect(page.getByText(new RegExp(`Page ${current} of`))).toBeVisible();
  }
  await link.click();
}

test.describe('Admin moderation appeals @comprehensive @admin', () => {
  test('reject a design, then resolve the appeal in admin (TTW-392)', async ({
    adminPage,
    approver,
    customer,
    productId,
  }) => {
    const name = `Appeal journey ${Date.now()}`;
    const statement = `Please look again at ${name}: it is school-safe artwork.`;
    const designId = await createDesign(customer, productId, name);
    const decisionId = await rejectDesign(approver.api, approver.csrf, designId);
    const appealId = await appeal(customer, decisionId, statement);

    // Reach the queue from the moderation tabs.
    await adminPage.goto('/admin/moderation/designs');
    await adminPage.getByRole('link', { name: 'Appeals', exact: true }).click();
    await expect(adminPage.getByRole('heading', { name: /Moderation appeals/i })).toBeVisible();
    await expect(adminPage.getByRole('tab', { name: /^Pending\b/i })).toBeVisible();

    // The appeal is in the pending queue, with the item and its owner.
    await openAppealFromQueue(adminPage, name);
    await expect(adminPage).toHaveURL(new RegExp(`/admin/moderation/appeals/${appealId}$`));
    await expect(adminPage.getByRole('heading', { name: /Appeal review/i })).toBeVisible();
    await expect(adminPage.getByText(statement)).toBeVisible();
    await expect(adminPage.getByText(e2eUsers.customer.email)).toBeVisible();
    await expect(adminPage.getByRole('link', { name: /Open design/i })).toHaveAttribute(
      'href',
      `/admin/moderation/designs/${designId}`
    );
    await expect(adminPage.getByText('Admin reject').first()).toBeVisible();

    // A reason is required.
    await adminPage.getByRole('radio', { name: /Overturn/i }).check();
    await adminPage.getByRole('button', { name: 'Resolve appeal' }).click();
    await expect(adminPage.getByText('Enter the reason for your decision.')).toBeVisible();

    // Resolve with a reason, after a confirmation.
    await adminPage.getByLabel(/^Reason/).fill('The artwork does not break the policy.');
    await adminPage.getByRole('button', { name: 'Resolve appeal' }).click();
    const dialog = adminPage.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await expect(adminPage.getByText('Appeal resolved')).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Resolve appeal' })).toHaveCount(0);

    // The real data changed: the appeal left the pending queue and the design is approved.
    await adminPage.goto('/admin/moderation/appeals');
    await adminPage.getByRole('tab', { name: /^Overturned\b/i }).click();
    // The previous tab's rows stay on screen while the new ones load: wait for them.
    await adminPage.waitForLoadState('networkidle');
    await openAppealFromQueue(adminPage, name);
    await expect(adminPage.getByRole('heading', { name: /Appeal review/i })).toBeVisible();
    await expect(adminPage.getByText('Overturned').first()).toBeVisible();
    const design = await approver.api.get(`admin/designs/${designId}`);
    expect(((await design.json()) as { moderationStatus: string }).moderationStatus).toBe(
      'APPROVED'
    );

    // Reopened, the appeal shows its outcome and offers nothing to resolve.
    await adminPage.goto(`/admin/moderation/appeals/${appealId}`);
    await expect(adminPage.getByText('Overturned').first()).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Resolve appeal' })).toHaveCount(0);
  });

  test('an admin cannot resolve the appeal of their own decision (TTW-392)', async ({
    browser,
    admin,
    customer,
    productId,
  }) => {
    // The API answers 403 on purpose here, which the shared page guard would count as an error.
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    const adminPage = await context.newPage();
    const assertClean = attachStrictPageGuards(adminPage, {
      allowConsoleError: (message) => message.text().includes('status of 403'),
    });
    const name = `Appeal independence ${Date.now()}`;
    const designId = await createDesign(customer, productId, name);
    // Primary admin rejects, and the same admin tries to resolve in the UI.
    const decisionId = await rejectDesign(admin, null, designId);
    const appealId = await appeal(customer, decisionId, 'Reconsider, please.');
    try {
      await adminPage.goto(`/admin/moderation/appeals/${appealId}`);
      await adminPage.getByRole('radio', { name: /Uphold/i }).check();
      await adminPage.getByLabel(/^Reason/).fill('Policy applies.');
      await adminPage.getByRole('button', { name: 'Resolve appeal' }).click();
      await adminPage.getByRole('alertdialog').getByRole('button', { name: 'Confirm' }).click();
      await expect(adminPage.locator('p[role="alert"]')).toContainText(/another reviewer/i);
      await expect(adminPage.getByRole('button', { name: 'Resolve appeal' })).toBeVisible();
      assertClean();
    } finally {
      await customer.api.post(`moderation/appeals/${appealId}/withdraw`, {
        headers: headers(customer),
      });
      await context.close();
    }
  });

  test('an Admin manager sees no Appeals tab and no access by URL (TTW-392)', async ({
    adminManagerPage,
  }) => {
    await adminManagerPage.goto('/admin/moderation/campaigns');
    await expect(
      adminManagerPage.getByRole('link', { name: 'Campaigns', exact: true })
    ).toBeVisible();
    await expect(adminManagerPage.getByRole('link', { name: 'Appeals', exact: true })).toHaveCount(
      0
    );
    for (const path of ['/admin/moderation/appeals', '/admin/moderation/appeals/any-id']) {
      await adminManagerPage.goto(path);
      await expect(
        adminManagerPage.getByText("You don't have access to moderate designs and images.")
      ).toBeVisible();
      await expect(adminManagerPage.getByRole('heading', { name: /Appeal review/i })).toHaveCount(
        0
      );
    }
  });
});
