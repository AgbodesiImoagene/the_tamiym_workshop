import { expect, type APIRequestContext } from '@playwright/test';
import { test as base } from '../fixtures/test';
import { apiLogin, createApiContext } from '../fixtures/api';
import { createAdminApi } from '../fixtures/admin-api';
import { e2eUsers } from '../fixtures/identities';

/**
 * TTW-393: the owner of a rejected design reads the reason, appeals, follows and withdraws, in the
 * customer app, against the real API and database (no first-party mock). Rejection and resolution
 * are done by admins through the real admin API; the API enforces reviewer independence, so the
 * rejection is made by the seeded approver and the resolution by the primary admin. Appeals left
 * pending are withdrawn so they never pile up in the admin queue.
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

const test = base.extend<{
  admin: APIRequestContext;
  approver: Session;
  customer: Session;
  stranger: Session;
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
  stranger: async ({}, use) => {
    const s = await sessionFor('CUSTOMER', e2eUsers.customerUndeliverable);
    await use(s);
    await s.api.dispose();
  },
  productId: async ({ admin }, use) => {
    const response = await admin.get('admin/products?limit=1');
    expect(response.ok()).toBeTruthy();
    const { items } = (await response.json()) as { items: Array<{ id: string }> };
    await use(items[0].id);
  },
});

async function createDesign(customer: Session, productId: string, name: string) {
  const res = await customer.api.post('designs', {
    headers: { 'X-CSRF-Token': customer.csrf },
    data: { name, productId, designData: { version: 1, productId, views: {} } },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return ((await res.json()) as { id: string }).id;
}

const OWNER_REASON = 'Please use a different picture.';

async function rejectDesign(approver: Session, designId: string) {
  const res = await approver.api.patch(`admin/designs/${designId}/moderation`, {
    headers: { 'X-CSRF-Token': approver.csrf },
    data: {
      status: 'REJECTED',
      notes: 'internal: printed text breaks the content policy',
      // TTW-394: a rejection must carry the reason the owner will read.
      reasonForOwner: OWNER_REASON,
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
}

async function ownDesign(customer: Session, designId: string) {
  const res = await customer.api.get(`designs/${designId}`);
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as {
    moderationStatus: string;
    moderation: { decisionId: string; appeal: { id: string; status: string } | null } | null;
  };
}

test.describe('Moderation appeals, customer side @comprehensive @app', () => {
  test('reject in admin, appeal as the owner, resolve in admin, the owner sees the result (TTW-393)', async ({
    customerPage: page,
    admin,
    approver,
    customer,
    productId,
  }) => {
    const name = `Appeal client ${Date.now()}`;
    const designId = await createDesign(customer, productId, name);
    await rejectDesign(approver, designId);

    await page.goto('/dashboard/design');
    const card = page.getByRole('article').filter({ hasText: name });
    await expect(card.getByText('Rejected', { exact: true })).toBeVisible();
    // TTW-394: the owner reads the reason the admin wrote for them.
    await expect(card.getByText(OWNER_REASON)).toBeVisible();
    // Internal notes never reach the owner.
    await expect(card.getByText(/internal|breaks the content policy/i)).toHaveCount(0);
    await expect(card.getByText(/You can appeal until/)).toBeVisible();

    // A message is required, nothing is sent without one.
    await card.getByRole('button', { name: 'Appeal', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Send appeal' }).click();
    await expect(dialog.getByText('Write a message to explain your appeal.')).toBeVisible();

    await dialog.getByLabel('Your message').fill('This artwork is school-safe, please look again.');
    await dialog.getByRole('button', { name: 'Send appeal' }).click();
    await expect(dialog).toBeHidden();
    await expect(card.getByText(/waiting for review/i)).toBeVisible();
    await expect(card.getByRole('button', { name: 'Appeal', exact: true })).toHaveCount(0);

    // An admin other than the one who rejected resolves it.
    const appealId = (await ownDesign(customer, designId)).moderation?.appeal?.id;
    expect(appealId).toBeTruthy();
    const resolved = await admin.post(`admin/moderation/appeals/${appealId}/resolve`, {
      data: {
        resolution: 'OVERTURNED',
        notes: 'The artwork does not break the policy.',
        customerExplanation: 'We looked again and approved your design.',
      },
    });
    expect(resolved.ok(), await resolved.text()).toBeTruthy();

    await page.reload();
    await expect(card.getByText('Approved', { exact: true })).toBeVisible();
    await expect(card.getByText(/Your appeal was accepted/)).toBeVisible();
    await expect(card.getByText('We looked again and approved your design.')).toBeVisible();
    await expect(card.getByRole('button', { name: /Appeal|Withdraw/ })).toHaveCount(0);
  });

  test('the owner withdraws a pending appeal and may appeal again (TTW-393)', async ({
    customerPage: page,
    approver,
    customer,
    productId,
  }) => {
    const name = `Appeal withdraw ${Date.now()}`;
    const designId = await createDesign(customer, productId, name);
    await rejectDesign(approver, designId);

    await page.goto('/dashboard/design');
    const card = page.getByRole('article').filter({ hasText: name });
    await card.getByRole('button', { name: 'Appeal', exact: true }).click();
    await page.getByLabel('Your message').fill('Please reconsider.');
    await page.getByRole('button', { name: 'Send appeal' }).click();
    await expect(card.getByText(/waiting for review/i)).toBeVisible();

    // Asked first; "Keep appeal" changes nothing.
    await card.getByRole('button', { name: 'Withdraw appeal' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Keep appeal' }).click();
    await expect(card.getByText(/waiting for review/i)).toBeVisible();

    await card.getByRole('button', { name: 'Withdraw appeal' }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Withdraw', exact: true })
      .click();
    await expect(card.getByText('You withdrew your appeal.')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Appeal', exact: true })).toBeVisible();
    expect((await ownDesign(customer, designId)).moderation?.appeal?.status).toBe('WITHDRAWN');
  });

  test('another customer can neither read, appeal nor withdraw it (TTW-393)', async ({
    approver,
    customer,
    stranger,
    productId,
  }) => {
    const designId = await createDesign(customer, productId, `Appeal private ${Date.now()}`);
    await rejectDesign(approver, designId);
    const { moderation } = await ownDesign(customer, designId);
    const decisionId = moderation!.decisionId;
    const headers = { 'X-CSRF-Token': stranger.csrf };

    expect((await stranger.api.get(`designs/${designId}`)).status()).toBe(403);
    const appeal = await stranger.api.post('moderation/appeals', {
      headers,
      data: { decisionId, statement: 'Not mine.' },
    });
    expect(appeal.status()).toBe(403);

    const mine = await customer.api.post('moderation/appeals', {
      headers: { 'X-CSRF-Token': customer.csrf },
      data: { decisionId, statement: 'Mine.' },
    });
    expect(mine.status()).toBe(201);
    const { id } = (await mine.json()) as { id: string };
    const withdraw = await stranger.api.post(`moderation/appeals/${id}/withdraw`, { headers });
    expect(withdraw.status()).toBe(403);
    // Cleanup: keep the admin queue empty of this appeal.
    await customer.api.post(`moderation/appeals/${id}/withdraw`, {
      headers: { 'X-CSRF-Token': customer.csrf },
    });
  });
});
