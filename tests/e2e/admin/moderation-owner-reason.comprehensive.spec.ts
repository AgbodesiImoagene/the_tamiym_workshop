import { expect, type APIRequestContext } from '@playwright/test';
import path from 'node:path';
import { attachStrictPageGuards, authDir, test as base, urls } from '../fixtures/test';
import { apiLogin, createApiContext } from '../fixtures/api';
import { createAdminApi } from '../fixtures/admin-api';
import { e2eUsers } from '../fixtures/identities';

/**
 * TTW-394: the reason an admin writes for the owner of a rejected design, played against the
 * real API and database. A customer creates a design, the admin rejects it on the detail page
 * with an internal note and a reason for the owner, and the database holds the reason in the
 * decision and in the e-mail queued for the owner, and never the internal note.
 */

const INTERNAL = 'INTERNAL-NOTE: repeat offender, check the account';

const test = base.extend<{
  admin: APIRequestContext;
  customer: { api: APIRequestContext; csrf: string };
  productId: string;
}>({
  admin: async ({}, use) => {
    const admin = await createAdminApi();
    await use(admin);
    await admin.dispose();
  },
  customer: async ({}, use) => {
    const api = await createApiContext('CUSTOMER');
    const { csrfToken } = await apiLogin(
      api,
      e2eUsers.customer.email,
      e2eUsers.customer.password,
      'CUSTOMER'
    );
    await use({ api, csrf: csrfToken });
    await api.dispose();
  },
  productId: async ({ admin }, use) => {
    const response = await admin.get('admin/products?limit=1');
    expect(response.ok()).toBeTruthy();
    const { items } = (await response.json()) as { items: Array<{ id: string }> };
    expect(items.length).toBeGreaterThan(0);
    await use(items[0].id);
  },
});

type PgClient = {
  connect(): Promise<void>;
  query(sql: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
  end(): Promise<void>;
};

async function queryDb(sql: string, values: unknown[]) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required to read the moderation data');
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
    return (await client.query(sql, values)).rows;
  } finally {
    await client.end();
  }
}

async function createDesign(
  customer: { api: APIRequestContext; csrf: string },
  productId: string,
  name: string
) {
  const res = await customer.api.post('designs', {
    headers: { 'X-CSRF-Token': customer.csrf },
    data: { name, productId, designData: { version: 1, productId, views: {} } },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  return ((await res.json()) as { id: string }).id;
}

test.describe('Admin rejection reason for the owner @comprehensive @admin', () => {
  test('rejects a design with a reason for the owner, kept apart from the internal notes (TTW-394)', async ({
    browser,
    customer,
    productId,
  }) => {
    const designId = await createDesign(customer, productId, `Reason journey ${Date.now()}`);
    const reason = 'The logo on the front belongs to another brand.';

    // The API refuses unsafe wording on purpose: the browser logs that one 400, and only it.
    const context = await browser.newContext({
      baseURL: urls.admin,
      storageState: path.join(authDir, 'admin.json'),
    });
    try {
      const page = await context.newPage();
      const assertClean = attachStrictPageGuards(page, {
        allowConsoleError: (message) => message.text().includes('status of 400'),
      });

      await page.goto(`/admin/moderation/designs/${designId}`);
      await page.getByLabel(/^Internal notes/i).fill(INTERNAL);
      await page.getByRole('button', { name: 'Reject' }).click();

      // The owner reason is required: nothing can be confirmed without it.
      const confirm = page.getByRole('button', { name: /confirm rejection/i });
      await expect(confirm).toBeDisabled();
      await expect(page.getByText(/the owner will read this in an e-mail/i)).toBeVisible();

      // Wording the API refuses (a model-style score) is explained, and nothing is recorded.
      await page.getByLabel(/reason sent to the owner/i).fill('hate score 0.91');
      await confirm.click();
      await expect(page.getByRole('alert').filter({ hasText: /reasonForOwner/ })).toBeVisible();
      expect(
        await queryDb(
          `SELECT 1 FROM moderation_decisions WHERE "subjectType" = 'DESIGN' AND "subjectId" = $1 AND "actorKind" = 'ADMIN'`,
          [designId]
        )
      ).toHaveLength(0);

      // Plain wording goes through.
      await page.getByLabel(/reason sent to the owner/i).fill(reason);
      await confirm.click();
      await expect(page.getByText(/design rejected/i)).toBeVisible();

      assertClean();
    } finally {
      await context.close();
    }

    const [decision] = await queryDb(
      `SELECT "customerExplanation", "internalEvidence"::text AS evidence
       FROM moderation_decisions
       WHERE "subjectType" = 'DESIGN' AND "subjectId" = $1 AND "actorKind" = 'ADMIN'`,
      [designId]
    );
    expect(decision.customerExplanation).toBe(reason);
    expect(String(decision.evidence)).toContain('INTERNAL-NOTE');

    const mails = await queryDb(
      `SELECT payload::text AS payload, recipient
       FROM notification_outbox
       WHERE "eventName" = 'DesignModerationRejected' AND payload->>'designId' = $1`,
      [designId]
    );
    expect(mails).toHaveLength(1);
    expect(mails[0].recipient).toBe(e2eUsers.customer.email);
    expect(JSON.parse(String(mails[0].payload))).toMatchObject({ reason, canAppeal: true });
    expect(String(mails[0].payload)).not.toContain('INTERNAL-NOTE');
  });
});
