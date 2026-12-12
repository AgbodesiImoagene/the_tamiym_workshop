import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { InventoryService } from '../src/inventory/inventory.service';
import { ProductStatus } from '../src/generated/prisma/enums';

/**
 * TTW-279: the public variant inventory read answers only for published products.
 */
describe('Variant inventory visibility (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let inventory: InventoryService;
  const run = Date.now();
  let seeded = 0;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    inventory = app.get(InventoryService);
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  async function seedVariant(status: ProductStatus) {
    const suffix = `${status.toLowerCase()}-${run}-${++seeded}`;
    const category = await prisma.category.create({
      data: { name: `Vis Cat ${suffix}`, slug: `vis-cat-${suffix}` },
    });
    const product = await prisma.product.create({
      data: {
        name: `Vis Product ${suffix}`,
        slug: `vis-product-${suffix}`,
        status,
        categoryId: category.id,
      },
    });
    return prisma.productVariant.create({
      data: {
        productId: product.id,
        name: 'Default',
        sku: `SKU-VIS-${suffix}`,
      },
    });
  }

  const read = (variantId: string) =>
    request(app.getHttpServer()).get(`/v1/inventory/variant/${variantId}`);

  it('answers an anonymous read for a published product, without its status', async () => {
    const variant = await seedVariant(ProductStatus.ACTIVE);

    const res = await read(variant.id).expect(200);

    const body = res.body as { product: Record<string, unknown> };
    expect(Object.keys(body.product).sort()).toEqual(['id', 'name', 'slug']);
  });

  it.each([ProductStatus.DRAFT, ProductStatus.ARCHIVED])(
    'hides a %s product like an unknown variant',
    async (status) => {
      const variant = await seedVariant(status);

      const hidden = await read(variant.id).expect(404);
      const unknown = await read('no-such-variant').expect(404);

      expect((hidden.body as { message: string }).message).toBe(
        (unknown.body as { message: string }).message,
      );
      expect(JSON.stringify(hidden.body)).not.toContain('Vis Product');
    },
  );

  it('still returns the stock to the admin update of an unpublished product', async () => {
    const variant = await seedVariant(ProductStatus.DRAFT);

    const updated = await inventory.updateVariantInventory(variant.id, {
      stockOnHand: 7,
      expectedStockOnHand: 0,
    });

    expect(updated.inventory.stockOnHand).toBe(7);
    expect(Object.keys(updated.product).sort()).toEqual(['id', 'name', 'slug']);
  });
});
