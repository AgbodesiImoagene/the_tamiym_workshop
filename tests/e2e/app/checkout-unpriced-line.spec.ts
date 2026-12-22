import { expect, test } from '@playwright/test';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { originForSurface } from '../fixtures/api';
import { e2eUsers, urls } from '../fixtures/identities';

/**
 * TTW-361: a product on sale without any price no longer blocks the checkout with an
 * internal message. The customer sees its picture and name, removes it, and gets a quote.
 *
 * The real API and database are used. The unpriced product is a copy of a seeded one,
 * made with SQL because it stands for bad catalogue data.
 */
const SOURCE_PRODUCT = 'e2e-product-campus-hoodie';
const PRODUCT_ID = 'e2e-product-ttw361-unpriced';
const VARIANT_ID = 'e2e-variant-ttw361-unpriced';
const PRODUCT_NAME = 'Unpriced Test Tee';
const PICTURE = '/next.svg';
// Its own category: other specs count the products related to the seeded ones.
const CATEGORY_ID = 'e2e-category-ttw361';

type PgClient = {
  connect(): Promise<void>;
  query(sql: string, values?: unknown[]): Promise<{ rows: Array<Record<string, string>> }>;
  end(): Promise<void>;
};

/** `pg` belongs to the API package, so it is resolved from there. */
async function withDatabase<T>(run: (client: PgClient) => Promise<T>): Promise<T> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required to create the unpriced product');
  const here = path.dirname(fileURLToPath(import.meta.url));
  const requireFromApi = createRequire(path.join(here, '../../../apps/api/package.json'));
  const { Client } = requireFromApi('pg') as {
    Client: new (config: { connectionString: string }) => PgClient;
  };
  const client = new Client({ connectionString: url.replace(/\?schema=.*$/, '') });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

const removeFixtures = () =>
  withDatabase(async (db) => {
    await db.query('DELETE FROM product_variants WHERE id = $1', [VARIANT_ID]);
    await db.query('DELETE FROM products WHERE id = $1', [PRODUCT_ID]);
    await db.query('DELETE FROM categories WHERE id = $1', [CATEGORY_ID]);
  });

test.describe('Checkout with a product that has no price @app @journey', () => {
  test.beforeAll(async () => {
    await removeFixtures();
    await withDatabase(async (db) => {
      await db.query(
        `INSERT INTO categories (id, name, slug, "createdAt", "updatedAt")
         VALUES ($1, $1, $1, now(), now())`,
        [CATEGORY_ID]
      );
      await db.query(
        `INSERT INTO products SELECT (jsonb_populate_record(NULL::products, to_jsonb(p) ||
           jsonb_build_object('id', $1::text, 'slug', $1::text, 'name', $2::text,
             'categoryId', $4::text))).*
         FROM products p WHERE p.id = $3`,
        [PRODUCT_ID, PRODUCT_NAME, SOURCE_PRODUCT, CATEGORY_ID]
      );
      await db.query(
        `INSERT INTO product_variants SELECT (jsonb_populate_record(NULL::product_variants,
           to_jsonb(v) || jsonb_build_object('id', $1::text, 'sku', $1::text, 'productId', $2::text))).*
         FROM product_variants v WHERE v."productId" = $3 ORDER BY v.id LIMIT 1`,
        [VARIANT_ID, PRODUCT_ID, SOURCE_PRODUCT]
      );
    });
  });
  test.afterAll(removeFixtures);

  test('the customer sees which item has no price, removes it and gets a quote', async ({
    browser,
  }) => {
    const context = await browser.newContext({ baseURL: urls.app });
    const headers: Record<string, string> = { Origin: originForSurface('CUSTOMER') };
    const register = await context.request.post(`${urls.api}/v1/auth/register`, {
      headers,
      data: {
        email: `unpriced.line.${Date.now()}@tamiym.test`,
        password: e2eUsers.customer.password,
        firstName: 'Unpriced',
        lastName: 'Line',
      },
    });
    expect(register.ok(), await register.text()).toBeTruthy();
    const accountId = ((await register.json()) as { user: { id: string } }).user.id;
    const csrf = (await context.cookies()).find((c) => c.name === 'ttw_customer_csrf')?.value ?? '';
    headers['x-csrf-token'] = csrf;

    // Lagos is covered by the seeded shipping zones.
    const lgas = (await (
      await context.request.get(`${urls.api}/v1/geo/states/LA/lgas`, { headers })
    ).json()) as Array<{ id: string; name: string }>;
    const ikeja = lgas.find((item) => item.name === 'Ikeja');
    expect(ikeja, 'Ikeja LGA').toBeTruthy();
    const address = await context.request.post(`${urls.api}/v1/users/addresses`, {
      headers,
      data: {
        recipientName: 'Unpriced Line',
        phone: '+2348000000000',
        addressLine1: '1 Allen Avenue',
        city: 'Ikeja',
        state: 'Lagos',
        stateCode: 'LA',
        lgaId: ikeja!.id,
        country: 'Nigeria',
        isDefault: true,
      },
    });
    expect(address.status(), await address.text()).toBe(201);

    const priced = await withDatabase(async (db) => {
      const result = await db.query(
        'SELECT id FROM product_variants WHERE "productId" = $1 ORDER BY id LIMIT 1',
        [SOURCE_PRODUCT]
      );
      return result.rows[0].id;
    });

    // A cart filled while the product still had a price.
    const line = (productId: string, variantId: string, productName: string) => ({
      productId,
      productName,
      variantId,
      variantName: 'Small',
      optionSummary: 'Size: Small',
      quantity: 1,
      unitPrice: 5000,
      currency: 'NGN',
      imageUrl: PICTURE,
    });
    const page = await context.newPage();
    await page.goto('/dashboard/checkout');
    await page.evaluate(
      ({ lines, accountId }) =>
        // TTW-363: the cart is kept under the signed-in account's id.
        localStorage.setItem(
          `ttw.app.customer-cart.v2:${accountId}`,
          JSON.stringify({
            schemaVersion: 2,
            lines,
            idempotencyKey: `ttw361-${Date.now()}`,
            pendingOrderId: null,
            updatedAt: new Date().toISOString(),
          })
        ),
      {
        accountId,
        lines: [
          line(SOURCE_PRODUCT, priced, 'Campus Hoodie'),
          line(PRODUCT_ID, VARIANT_ID, PRODUCT_NAME),
        ],
      }
    );
    await page.reload();

    await page.getByRole('button', { name: 'Review quote' }).click();
    const alert = page.getByRole('alert').filter({ hasText: PRODUCT_NAME });
    await expect(alert).toBeVisible();
    await expect(alert.getByRole('img', { name: PRODUCT_NAME })).toBeVisible();
    await expect(alert).not.toContainText(VARIANT_ID);
    await page.screenshot({ path: test.info().outputPath('refused.png'), fullPage: true });

    await alert.getByRole('button', { name: 'Remove from cart' }).click();
    await expect(page.getByTestId('summary-line')).toHaveCount(1);
    await page.getByRole('button', { name: 'Review quote' }).click();
    await expect(page.getByRole('button', { name: 'Place order and pay' })).toBeEnabled();
    await page.screenshot({ path: test.info().outputPath('quoted.png'), fullPage: true });
    await context.close();
  });
});
