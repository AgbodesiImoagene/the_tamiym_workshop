import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  AuthSurface,
  ProductStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

/** TTW-362: a product cannot be on sale with a variant that has no price. */
describe('Sellable products (e2e)', () => {
  const suffix = `${Date.now()}`;
  const email = `sellable-admin-${suffix}@example.com`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth: string;
  let adminId: string;
  let categoryId: string;
  let seq = 0;

  const admin = (method: 'post' | 'patch' | 'delete', url: string) =>
    request(app.getHttpServer())
      [method](`/v1/admin/products${url}`)
      .set('Authorization', auth);

  async function seed(status: ProductStatus) {
    const label = `${suffix}-${++seq}`;
    const product = await prisma.product.create({
      data: {
        categoryId,
        name: `Sellable ${label}`,
        slug: `sellable-${label}`,
        status,
        variants: {
          create: [{ name: 'Small', sku: `SELL-${label}` }],
        },
      },
      include: { variants: true },
    });
    return { id: product.id, variantId: product.variants[0].id };
  }

  const statusOf = async (id: string) =>
    (await prisma.product.findUniqueOrThrow({ where: { id } })).status;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    const authService = app.get(AuthService);
    categoryId = (
      await prisma.category.create({
        data: {
          name: `Sellable ${suffix}`,
          slug: `sellable-cat-${suffix}`,
        },
      })
    ).id;
    adminId = (
      await prisma.user.create({
        data: {
          email,
          passwordHash: await bcrypt.hash('TestPassword1!', 10),
          role: UserRole.ADMIN,
          adminRoleId: SUPER_ADMIN_ROLE_ID,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
          firstName: 'Sellable',
          lastName: 'Admin',
        },
      })
    ).id;
    const challenge = await authService.login(
      { email, password: 'TestPassword1!' },
      AuthSurface.ADMIN,
    );
    if (!isMfaChallengeResponse(challenge)) {
      throw new Error('expected MFA enrollment challenge');
    }
    const enrollment = await authService.adminMfaEnrollStart(
      challenge.mfa_token,
    );
    const session = await authService.adminMfaEnrollConfirm(
      challenge.mfa_token,
      generateTotpCode(enrollment.secret),
    );
    auth = `Bearer ${session.access_token}`;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { actorUserId: adminId } });
    await prisma.product.deleteMany({ where: { categoryId } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.authSession.deleteMany({ where: { userId: adminId } });
    await prisma.user.deleteMany({ where: { id: adminId } });
    await closeE2eApp(app);
  });

  it('refuses to activate until the variant has a price', async () => {
    const product = await seed(ProductStatus.DRAFT);
    const refused = await admin('patch', `/${product.id}`)
      .send({ status: 'ACTIVE' })
      .expect(400);
    expect(refused.body).toMatchObject({ code: 'PRODUCT_NOT_PRICED' });
    expect(refused.body.message).toContain('Small');
    expect(await statusOf(product.id)).toBe('DRAFT');

    await admin('post', `/${product.id}/prices`)
      .send({ currency: 'NGN', amount: 5000 })
      .expect(201);
    await admin('patch', `/${product.id}`)
      .send({ status: 'ACTIVE' })
      .expect(200);
    expect(await statusOf(product.id)).toBe('ACTIVE');
  });

  it('refuses to remove or zero the last price of a product on sale', async () => {
    const product = await seed(ProductStatus.ACTIVE);
    const price = await prisma.productPrice.create({
      data: { productId: product.id, currency: 'NGN', amount: 5000 },
    });
    await admin('delete', `/${product.id}/prices/${price.id}`).expect(400);
    await admin('patch', `/${product.id}/prices/${price.id}`)
      .send({ amount: 0 })
      .expect(400);
    await admin('post', `/${product.id}/prices`)
      .send({ currency: 'NGN', amount: 0 })
      .expect(400);
    const stored = await prisma.productPrice.findUniqueOrThrow({
      where: { id: price.id },
    });
    expect(Number(stored.amount)).toBe(5000);
    // The refused writes left no journal entry.
    expect(await prisma.auditLog.count({ where: { entityId: price.id } })).toBe(
      0,
    );

    // A draft product may lose its price.
    await prisma.product.update({
      where: { id: product.id },
      data: { status: ProductStatus.DRAFT },
    });
    await admin('delete', `/${product.id}/prices/${price.id}`).expect(204);
  });

  it('refuses to enable a variant without a price, one by one or in bulk', async () => {
    const product = await seed(ProductStatus.ACTIVE);
    await prisma.variantPrice.create({
      data: { variantId: product.variantId, currency: 'NGN', amount: 5000 },
    });
    const option = await prisma.productOption.create({
      data: {
        productId: product.id,
        name: 'Size',
        code: 'size',
        values: { create: [{ valueCode: 'L', displayName: 'Large' }] },
      },
      include: { values: true },
    });
    const large = await prisma.productVariant.create({
      data: {
        productId: product.id,
        name: 'Large',
        sku: `SELL-L-${product.id}`,
        isAvailable: false,
        optionValues: {
          create: [{ optionId: option.id, optionValueId: option.values[0].id }],
        },
      },
    });

    const single = await admin('patch', `/${product.id}/variants/${large.id}`)
      .send({ isAvailable: true })
      .expect(400);
    expect(single.body.message).toContain('Large');
    const bulk = await admin('post', `/${product.id}/variants/enable`)
      .send({ variantIds: [large.id], acknowledgeUnpriced: true })
      .expect(400);
    expect(bulk.body).toMatchObject({ code: 'PRODUCT_NOT_PRICED' });
    // The stock form can enable a variant too.
    const stock = await request(app.getHttpServer())
      .patch(`/v1/admin/inventory/variant/${large.id}`)
      .set('Authorization', auth)
      .send({ isAvailable: true, trackInventory: true })
      .expect(400);
    expect(stock.body).toMatchObject({ code: 'PRODUCT_NOT_PRICED' });
    expect(
      await prisma.inventoryItem.count({ where: { variantId: large.id } }),
    ).toBe(0);
    const stored = await prisma.productVariant.findUniqueOrThrow({
      where: { id: large.id },
    });
    expect(stored.isAvailable).toBe(false);
  });

  it('lets a product already on sale without a price be fixed', async () => {
    const product = await seed(ProductStatus.ACTIVE);
    await prisma.productVariant.create({
      data: {
        productId: product.id,
        name: 'Medium',
        sku: `SELL-M-${product.id}`,
      },
    });
    // Both sizes have no price: pricing one of them must not be refused.
    await admin('post', `/${product.id}/variants/${product.variantId}/prices`)
      .send({ currency: 'NGN', amount: 5000 })
      .expect(201);
  });

  it('never ends on sale without a price when activated as the price goes', async () => {
    for (let round = 0; round < 5; round++) {
      const product = await seed(ProductStatus.DRAFT);
      const price = await prisma.productPrice.create({
        data: { productId: product.id, currency: 'NGN', amount: 5000 },
      });
      await Promise.all([
        admin('patch', `/${product.id}`).send({ status: 'ACTIVE' }),
        admin('delete', `/${product.id}/prices/${price.id}`),
      ]);
      const priced = await prisma.productPrice.count({
        where: { id: price.id },
      });
      expect((await statusOf(product.id)) === 'ACTIVE' && priced === 0).toBe(
        false,
      );
    }
  });

  it('keeps one of two prices removed at the same time', async () => {
    for (let round = 0; round < 5; round++) {
      const product = await seed(ProductStatus.ACTIVE);
      const base = await prisma.productPrice.create({
        data: { productId: product.id, currency: 'NGN', amount: 5000 },
      });
      const own = await prisma.variantPrice.create({
        data: { variantId: product.variantId, currency: 'NGN', amount: 6000 },
      });
      const statuses = (
        await Promise.all([
          admin('delete', `/${product.id}/prices/${base.id}`),
          admin(
            'delete',
            `/${product.id}/variants/${product.variantId}/prices/${own.id}`,
          ),
        ])
      ).map((response) => response.status);

      expect(statuses.filter((status) => status === 400)).toHaveLength(1);
      const left =
        (await prisma.productPrice.count({ where: { id: base.id } })) +
        (await prisma.variantPrice.count({ where: { id: own.id } }));
      expect(left).toBe(1);
    }
  });
});
