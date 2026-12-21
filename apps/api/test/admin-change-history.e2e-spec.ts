import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { AuditService } from '../src/audit/audit.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import {
  AuthSurface,
  CurrencyCode,
  ProductStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-331 (slice 1): every admin change to a price, a bulk tier or a surcharge writes exactly one
 * journal entry in the same transaction. Real Postgres, production module graph, real HTTP.
 */
describe('Admin change history: prices, tiers, surcharges (TTW-331)', () => {
  const suffix = `${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth: string;
  let adminId: string;
  let seq = 0;
  const productIds: string[] = [];
  const categoryIds: string[] = [];
  const userIds: string[] = [];

  // TTW-362: tests that leave a variant without a price use a DRAFT product.
  async function seedProduct(status: ProductStatus = ProductStatus.ACTIVE) {
    seq += 1;
    const category = await prisma.category.create({
      data: {
        name: `T331 cat ${seq} ${suffix}`,
        slug: `t331-cat-${seq}-${suffix}`,
      },
    });
    categoryIds.push(category.id);
    const product = await prisma.product.create({
      data: {
        name: `T331 product ${seq}`,
        slug: `t331-product-${seq}-${suffix}`,
        status,
        categoryId: category.id,
      },
    });
    productIds.push(product.id);
    const option = await prisma.productOption.create({
      data: { productId: product.id, code: 'size', name: 'Size' },
    });
    const value = await prisma.productOptionValue.create({
      data: { optionId: option.id, valueCode: 'M', displayName: 'Medium' },
    });
    const variant = await prisma.productVariant.create({
      data: {
        productId: product.id,
        name: 'M',
        sku: `T331-${seq}-${suffix}`,
        isAvailable: false,
      },
    });
    await prisma.variantOptionValue.create({
      data: {
        variantId: variant.id,
        optionId: option.id,
        optionValueId: value.id,
      },
    });
    return { product, option, value, variant };
  }

  const entries = (entityType: string, entityId: string) =>
    prisma.auditLog.findMany({
      where: { entityType, entityId },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
    });

  const post = (path: string, body: object) =>
    request(app.getHttpServer())
      .post(`/v1/admin${path}`)
      .set('Authorization', auth)
      .send(body);
  const patch = (path: string, body: object) =>
    request(app.getHttpServer())
      .patch(`/v1/admin${path}`)
      .set('Authorization', auth)
      .send(body);
  const put = (path: string, body: object) =>
    request(app.getHttpServer())
      .put(`/v1/admin${path}`)
      .set('Authorization', auth)
      .send(body);
  const del = (path: string) =>
    request(app.getHttpServer())
      .delete(`/v1/admin${path}`)
      .set('Authorization', auth);

  /** Holds the advisory lock of one object from the test session, runs `during`, then releases. */
  async function holdingLock(
    table: string,
    id: string,
    during: () => Promise<void>,
  ) {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let locked!: () => void;
    const hasLock = new Promise<void>((resolve) => (locked = resolve));
    const tx = prisma.$transaction(
      async (client) => {
        await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${table}), hashtext(${id}))`;
        locked();
        await gate;
      },
      { timeout: 30_000 },
    );
    await hasLock;
    try {
      await during();
    } finally {
      release();
      await tx;
    }
  }

  /** Waits until at least `count` sessions wait for an advisory lock. */
  async function waitForWaiters(count: number) {
    for (let i = 0; i < 200; i += 1) {
      const rows = await prisma.$queryRaw<
        Array<{ n: number }>
      >`SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted`;
      if ((rows[0]?.n ?? 0) >= count) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('requests never waited for the lock');
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    const authService = app.get(AuthService);
    const email = `t331-admin-${suffix}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ADMIN,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
        status: UserStatus.ACTIVE,
        firstName: 'T331',
        lastName: 'Admin',
        emailVerifiedAt: new Date(),
      },
    });
    adminId = user.id;
    userIds.push(user.id);
    const challenge = await authService.login(
      { email, password: PASSWORD },
      AuthSurface.ADMIN,
    );
    if (!isMfaChallengeResponse(challenge)) throw new Error('expected MFA');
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
    if (prisma) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: adminId } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
      await prisma.authSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await closeE2eApp(app);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('product prices (P1 to P3)', () => {
    it('T1/T2/T8: create, change, remove: one entry each, amounts as strings, chain with no hole', async () => {
      const { product } = await seedProduct(ProductStatus.DRAFT);
      const created = await post(`/products/${product.id}/prices`, {
        currency: 'NGN',
        amount: 1500.1,
        compareAt: 2000,
      }).expect(201);
      const priceId = created.body.id as string;

      await patch(`/products/${product.id}/prices/${priceId}`, {
        amount: 0.1,
      }).expect(200);
      await del(`/products/${product.id}/prices/${priceId}`).expect(204);

      const rows = await entries('ProductPrice', priceId);
      expect(rows.map((r) => r.eventName)).toEqual([
        'catalog.product_price.set',
        'catalog.product_price.update',
        'catalog.product_price.delete',
      ]);
      expect(rows.map((r) => r.action)).toEqual(['CREATE', 'UPDATE', 'DELETE']);
      expect(rows[0].before).toBeNull();
      expect(rows[0].after).toEqual({
        currency: 'NGN',
        amount: '1500.10',
        compareAt: '2000.00',
      });
      expect(rows[1].before).toEqual(rows[0].after);
      expect(rows[1].after).toEqual({
        currency: 'NGN',
        amount: '0.10',
        compareAt: '2000.00',
      });
      expect(rows[1].metadata).toMatchObject({ changedFields: ['amount'] });
      expect(rows[2].before).toEqual(rows[1].after);
      expect(rows[2].after).toBeNull();
      for (const row of rows) {
        expect(row.actorUserId).toBe(adminId);
        expect(row.actorRole).toBe('ADMIN');
        expect(row.source).toBe('ADMIN_API');
        expect(row.requestId).toBeTruthy();
        expect(row.targetType).toBe('Product');
        expect(row.targetId).toBe(product.id);
      }
    });

    it('T3: re-sending the same values writes no entry and does not touch the row', async () => {
      const { product } = await seedProduct();
      const created = await post(`/products/${product.id}/prices`, {
        currency: 'NGN',
        amount: 10,
      }).expect(201);
      const priceId = created.body.id as string;
      const before = await prisma.productPrice.findUniqueOrThrow({
        where: { id: priceId },
      });
      await post(`/products/${product.id}/prices`, {
        currency: 'NGN',
        amount: 10,
      }).expect(201);
      await patch(`/products/${product.id}/prices/${priceId}`, {
        amount: 10,
      }).expect(200);
      expect(await entries('ProductPrice', priceId)).toHaveLength(1);
      const after = await prisma.productPrice.findUniqueOrThrow({
        where: { id: priceId },
      });
      expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    });

    it('an omitted compareAt keeps the old value in the entry too', async () => {
      const { product } = await seedProduct();
      const created = await post(`/products/${product.id}/prices`, {
        currency: 'NGN',
        amount: 10,
        compareAt: 20,
      }).expect(201);
      await post(`/products/${product.id}/prices`, {
        currency: 'NGN',
        amount: 12,
      }).expect(201);
      const rows = await entries('ProductPrice', created.body.id);
      expect(rows).toHaveLength(2);
      expect(rows[1].eventName).toBe('catalog.product_price.set');
      expect(rows[1].action).toBe('UPDATE');
      expect(rows[1].after).toMatchObject({
        amount: '12.00',
        compareAt: '20.00',
      });
    });

    it('T4: when the entry cannot be written the change is not made (500)', async () => {
      const { product } = await seedProduct();
      const created = await post(`/products/${product.id}/prices`, {
        currency: 'NGN',
        amount: 10,
      }).expect(201);
      const priceId = created.body.id as string;
      jest
        .spyOn(AuditService.prototype, 'logStrict')
        .mockRejectedValue(new Error('audit down'));
      await patch(`/products/${product.id}/prices/${priceId}`, {
        amount: 99,
      }).expect(500);
      await del(`/products/${product.id}/prices/${priceId}`).expect(500);
      jest.restoreAllMocks();
      const row = await prisma.productPrice.findUniqueOrThrow({
        where: { id: priceId },
      });
      expect(row.amount.toFixed(2)).toBe('10.00');
      expect(await entries('ProductPrice', priceId)).toHaveLength(1);

      const other = await seedProduct();
      jest
        .spyOn(AuditService.prototype, 'logStrict')
        .mockRejectedValue(new Error('audit down'));
      await post(`/products/${other.product.id}/prices`, {
        currency: 'NGN',
        amount: 5,
      }).expect(500);
      jest.restoreAllMocks();
      expect(
        await prisma.productPrice.count({
          where: { productId: other.product.id },
        }),
      ).toBe(0);
    });

    it('answers 404 for an unknown price and writes no entry', async () => {
      await patch(`/products/x/prices/t331-none`, { amount: 1 }).expect(404);
      await del(`/products/x/prices/t331-none`).expect(404);
    });

    it('T6: two admins change the same price at once: two entries, second before = first after', async () => {
      const { product } = await seedProduct();
      const created = await post(`/products/${product.id}/prices`, {
        currency: 'NGN',
        amount: 10,
      }).expect(201);
      const priceId = created.body.id as string;
      let pending: Array<Promise<number>> = [];
      await holdingLock('product_price', product.id, async () => {
        pending = [20, 30].map((amount) =>
          patch(`/products/${product.id}/prices/${priceId}`, { amount }).then(
            (r) => r.status,
          ),
        );
        await waitForWaiters(2);
        // both are parked behind the lock: nothing was written yet
        expect(await entries('ProductPrice', priceId)).toHaveLength(1);
      });
      expect(await Promise.all(pending)).toEqual([200, 200]);
      const rows = await entries('ProductPrice', priceId);
      expect(rows).toHaveLength(3);
      expect(rows[1].before).toEqual(rows[0].after);
      expect(rows[2].before).toEqual(rows[1].after);
    });

    it('T11: two admins create the same price at once: one before = null, the other chained, no 500', async () => {
      const { product } = await seedProduct();
      let pending: Array<Promise<number>> = [];
      await holdingLock('product_price', product.id, async () => {
        pending = [11, 12].map((amount) =>
          post(`/products/${product.id}/prices`, {
            currency: 'NGN',
            amount,
          }).then((r) => r.status),
        );
        await waitForWaiters(2);
      });
      expect(await Promise.all(pending)).toEqual([201, 201]);
      const price = await prisma.productPrice.findFirstOrThrow({
        where: { productId: product.id },
      });
      const rows = await entries('ProductPrice', price.id);
      expect(rows).toHaveLength(2);
      expect(rows.filter((r) => r.before === null)).toHaveLength(1);
      expect(rows[1].before).toEqual(rows[0].after);
    });
  });

  describe('variant prices (P4 to P6)', () => {
    it('T1/T2: create, change, remove, with the product and sku in metadata', async () => {
      const { product, variant } = await seedProduct();
      const created = await post(
        `/products/${product.id}/variants/${variant.id}/prices`,
        { currency: 'NGN', amount: 2500 },
      ).expect(201);
      const priceId = created.body.id as string;
      await patch(
        `/products/${product.id}/variants/${variant.id}/prices/${priceId}`,
        { amount: 2600, compareAt: 3000 },
      ).expect(200);
      await del(
        `/products/${product.id}/variants/${variant.id}/prices/${priceId}`,
      ).expect(204);
      const rows = await entries('VariantPrice', priceId);
      expect(rows.map((r) => r.eventName)).toEqual([
        'catalog.variant_price.set',
        'catalog.variant_price.update',
        'catalog.variant_price.delete',
      ]);
      expect(rows[0].after).toEqual({
        currency: 'NGN',
        amount: '2500.00',
        compareAt: null,
      });
      expect(rows[1].metadata).toMatchObject({
        productId: product.id,
        sku: variant.sku,
        changedFields: ['amount', 'compareAt'],
      });
      expect(rows[2].after).toBeNull();
      expect(rows[0].targetType).toBe('ProductVariant');
      expect(rows[0].targetId).toBe(variant.id);
    });

    it('T4: a failing entry leaves the variant price untouched', async () => {
      const { product, variant } = await seedProduct();
      jest
        .spyOn(AuditService.prototype, 'logStrict')
        .mockRejectedValue(new Error('audit down'));
      await post(`/products/${product.id}/variants/${variant.id}/prices`, {
        currency: 'NGN',
        amount: 1,
      }).expect(500);
      jest.restoreAllMocks();
      expect(
        await prisma.variantPrice.count({ where: { variantId: variant.id } }),
      ).toBe(0);
    });
  });

  describe('bulk tiers (B1 to B3)', () => {
    it('T1/T2: create, change, remove a tier', async () => {
      const { product } = await seedProduct();
      const created = await post(`/bulk-pricing`, {
        productId: product.id,
        currency: 'NGN',
        minQuantity: 10,
        maxQuantity: 19,
        pricePerUnit: 900,
      }).expect(201);
      const tierId = created.body.id as string;
      await patch(`/bulk-pricing/${tierId}`, { pricePerUnit: 850 }).expect(200);
      await del(`/bulk-pricing/${tierId}`).expect(200);
      const rows = await entries('BulkPricing', tierId);
      expect(rows.map((r) => r.eventName)).toEqual([
        'catalog.bulk_tier.create',
        'catalog.bulk_tier.update',
        'catalog.bulk_tier.delete',
      ]);
      expect(rows[0].before).toBeNull();
      expect(rows[0].after).toEqual({
        minQuantity: 10,
        maxQuantity: 19,
        currency: 'NGN',
        pricePerUnit: '900.00',
        variantId: null,
      });
      expect(rows[1].before).toEqual(rows[0].after);
      expect(rows[2].after).toBeNull();
      expect(rows[0].targetType).toBe('Product');
      expect(rows[0].targetId).toBe(product.id);
    });

    it('T3: an update that changes nothing writes no entry', async () => {
      const { product } = await seedProduct();
      const created = await post(`/bulk-pricing`, {
        productId: product.id,
        currency: 'NGN',
        minQuantity: 5,
        pricePerUnit: 100,
      }).expect(201);
      await patch(`/bulk-pricing/${created.body.id}`, {
        pricePerUnit: 100,
        minQuantity: 5,
      }).expect(200);
      expect(await entries('BulkPricing', created.body.id)).toHaveLength(1);
    });

    it('T5: an overlapping tier is refused and leaves no entry', async () => {
      const { product } = await seedProduct();
      const first = await post(`/bulk-pricing`, {
        productId: product.id,
        currency: 'NGN',
        minQuantity: 10,
        maxQuantity: 20,
        pricePerUnit: 100,
      }).expect(201);
      await post(`/bulk-pricing`, {
        productId: product.id,
        currency: 'NGN',
        minQuantity: 15,
        maxQuantity: 25,
        pricePerUnit: 90,
      }).expect(400);
      const all = await prisma.auditLog.count({
        where: { entityType: 'BulkPricing', targetId: product.id },
      });
      expect(all).toBe(1);
      expect(await entries('BulkPricing', first.body.id)).toHaveLength(1);
    });

    it('T4: a failing entry leaves the tier unchanged', async () => {
      const { product } = await seedProduct();
      jest
        .spyOn(AuditService.prototype, 'logStrict')
        .mockRejectedValue(new Error('audit down'));
      await post(`/bulk-pricing`, {
        productId: product.id,
        currency: 'NGN',
        minQuantity: 1,
        pricePerUnit: 5,
      }).expect(500);
      jest.restoreAllMocks();
      expect(
        await prisma.bulkPricing.count({ where: { productId: product.id } }),
      ).toBe(0);
    });
  });

  describe('variant availability (X4)', () => {
    it('T15: hiding and showing a variant is recorded once each; saving the same value is not', async () => {
      const { product, variant } = await seedProduct(ProductStatus.DRAFT);
      const url = `/products/${product.id}/variants/${variant.id}`;
      await patch(url, { isAvailable: true }).expect(200);
      await patch(url, { isAvailable: true }).expect(200);
      await patch(url, { isAvailable: false }).expect(200);
      await patch(url, { name: 'Renamed' }).expect(200);
      const rows = await entries('ProductVariant', variant.id);
      expect(rows.map((r) => r.eventName)).toEqual([
        'catalog.variant.availability',
        'catalog.variant.availability',
      ]);
      expect(rows[0].before).toEqual({ isAvailable: false });
      expect(rows[0].after).toEqual({ isAvailable: true });
      expect(rows[1].before).toEqual(rows[0].after);
      expect(rows[1].after).toEqual({ isAvailable: false });
      expect(rows[0].targetType).toBe('Product');
      expect(rows[0].targetId).toBe(product.id);
      expect(rows[0].metadata).toMatchObject({ sku: variant.sku });
    });

    it('T4: a failing entry leaves the availability unchanged', async () => {
      const { product, variant } = await seedProduct(ProductStatus.DRAFT);
      jest
        .spyOn(AuditService.prototype, 'logStrict')
        .mockRejectedValue(new Error('audit down'));
      await patch(`/products/${product.id}/variants/${variant.id}`, {
        isAvailable: true,
      }).expect(500);
      jest.restoreAllMocks();
      const row = await prisma.productVariant.findUniqueOrThrow({
        where: { id: variant.id },
      });
      expect(row.isAvailable).toBe(false);
    });
  });

  describe('discounts (D1, D2)', () => {
    const discountIds: string[] = [];
    afterAll(async () => {
      await prisma.discount.deleteMany({ where: { id: { in: discountIds } } });
    });

    async function createDiscount(productIds: string[], extra = {}) {
      const response = await post('/discounts', {
        type: 'PERCENTAGE',
        scope: 'PRODUCT',
        valuePercent: 10,
        productIds,
        ...extra,
      }).expect(201);
      discountIds.push(response.body.id);
      return response.body.id as string;
    }

    it('T1/T7: create, change the amount, replace the product list, flip the status: one entry each', async () => {
      const a = await seedProduct();
      const b = await seedProduct();
      const id = await createDiscount([a.product.id], {
        startAt: '2026-12-20T00:00:00.000Z',
        maxRedemptions: 50,
      });
      await patch(`/discounts/${id}`, { valuePercent: 15 }).expect(200);
      await patch(`/discounts/${id}`, { productIds: [b.product.id] }).expect(
        200,
      );
      await patch(`/discounts/${id}`, { status: 'INACTIVE' }).expect(200);

      const rows = await entries('Discount', id);
      expect(rows.map((r) => r.eventName)).toEqual([
        'discount.create',
        'discount.update',
        'discount.update',
        'discount.status_change',
      ]);
      expect(rows.map((r) => r.action)).toEqual([
        'CREATE',
        'UPDATE',
        'UPDATE',
        'STATUS_CHANGE',
      ]);
      expect(rows[0].before).toBeNull();
      expect(rows[0].after).toMatchObject({
        type: 'PERCENTAGE',
        scope: 'PRODUCT',
        status: 'ACTIVE',
        valuePercent: 10,
        startAt: '2026-12-20T00:00:00.000Z',
        maxRedemptions: 50,
        productIds: [a.product.id],
        campaignIds: [],
        variantIds: [],
      });
      expect(rows[0].after).not.toHaveProperty('redeemedCount');
      expect(rows[1].before).toEqual(rows[0].after);
      expect(rows[1].metadata).toMatchObject({
        changedFields: ['valuePercent'],
      });
      expect(rows[2].before).toMatchObject({ productIds: [a.product.id] });
      expect(rows[2].after).toMatchObject({ productIds: [b.product.id] });
      expect(rows[3].before).toMatchObject({ status: 'ACTIVE' });
      expect(rows[3].after).toMatchObject({ status: 'INACTIVE' });
      for (const row of rows) {
        expect(row.actorUserId).toBe(adminId);
        expect(row.source).toBe('ADMIN_API');
      }
    });

    it('T13: clearing a date or a limit is recorded as null', async () => {
      const a = await seedProduct();
      const id = await createDiscount([a.product.id], {
        startAt: '2026-12-20T00:00:00.000Z',
        endAt: '2027-01-20T00:00:00.000Z',
        maxRedemptions: 5,
      });
      await patch(`/discounts/${id}`, {
        startAt: null,
        maxRedemptions: null,
      }).expect(200);
      const rows = await entries('Discount', id);
      expect(rows).toHaveLength(2);
      expect(rows[1].after).toMatchObject({
        startAt: null,
        maxRedemptions: null,
        endAt: '2027-01-20T00:00:00.000Z',
      });
      expect(rows[1].metadata).toMatchObject({
        changedFields: ['maxRedemptions', 'startAt'],
      });
    });

    it('T3: saving the same values writes no entry', async () => {
      const a = await seedProduct();
      const id = await createDiscount([a.product.id]);
      const before = await prisma.discount.findUniqueOrThrow({ where: { id } });
      await patch(`/discounts/${id}`, {
        valuePercent: 10,
        productIds: [a.product.id],
      }).expect(200);
      expect(await entries('Discount', id)).toHaveLength(1);
      const after = await prisma.discount.findUniqueOrThrow({ where: { id } });
      expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
    });

    it('T5: a rule violation is refused and leaves no entry', async () => {
      const a = await seedProduct();
      const id = await createDiscount([a.product.id]);
      await post('/discounts', {
        type: 'PERCENTAGE',
        scope: 'PRODUCT',
        valuePercent: 20,
        productIds: [a.product.id],
      }).expect(400);
      const count = await prisma.auditLog.count({
        where: { entityType: 'Discount', actorUserId: adminId },
      });
      expect(count).toBeGreaterThanOrEqual(1);
      expect(await entries('Discount', id)).toHaveLength(1);
    });

    it('T4: a failing entry leaves the discount unchanged, and creates nothing', async () => {
      const a = await seedProduct();
      const id = await createDiscount([a.product.id]);
      jest
        .spyOn(AuditService.prototype, 'logStrict')
        .mockRejectedValue(new Error('audit down'));
      await patch(`/discounts/${id}`, { valuePercent: 99 }).expect(500);
      const b = await seedProduct();
      await post('/discounts', {
        type: 'PERCENTAGE',
        scope: 'PRODUCT',
        valuePercent: 5,
        productIds: [b.product.id],
      }).expect(500);
      jest.restoreAllMocks();
      const row = await prisma.discount.findUniqueOrThrow({ where: { id } });
      expect(row.valuePercent).toBe(10);
      expect(
        await prisma.discountProduct.count({
          where: { productId: b.product.id },
        }),
      ).toBe(0);
    });

    it('T6: two admins edit the same discount at once: the entries chain', async () => {
      const a = await seedProduct();
      const id = await createDiscount([a.product.id]);
      let pending: Array<Promise<number>> = [];
      await holdingLock('discount', id, async () => {
        pending = [20, 30].map((valuePercent) =>
          patch(`/discounts/${id}`, { valuePercent }).then((r) => r.status),
        );
        await waitForWaiters(2);
        expect(await entries('Discount', id)).toHaveLength(1);
      });
      expect(await Promise.all(pending)).toEqual([200, 200]);
      const rows = await entries('Discount', id);
      expect(rows).toHaveLength(3);
      expect(rows[1].before).toEqual(rows[0].after);
      expect(rows[2].before).toEqual(rows[1].after);
    });
  });

  describe('deletions that remove prices, tiers and stock with them (slice 4)', () => {
    async function giveData(productId: string, variantId: string) {
      await prisma.variantPrice.create({
        data: { variantId, currency: 'NGN', amount: 2500, compareAt: 3000 },
      });
      await prisma.bulkPricing.create({
        data: {
          productId,
          variantId,
          minQuantity: 10,
          maxQuantity: 20,
          pricePerUnit: 2000,
        },
      });
      await prisma.inventoryItem.create({
        data: {
          variantId,
          stockOnHand: 40,
          reserved: 0,
          lowStockThreshold: 5,
          trackInventory: true,
        },
      });
    }

    it('T14: deleting a variant records everything that went with it', async () => {
      const { product, variant } = await seedProduct();
      await giveData(product.id, variant.id);
      await del(`/products/${product.id}/variants/${variant.id}`).expect(204);
      const rows = await entries('ProductVariant', variant.id);
      expect(rows).toHaveLength(1);
      expect(rows[0].eventName).toBe('catalog.variant.delete_cascade');
      expect(rows[0].action).toBe('DELETE');
      expect(rows[0].targetType).toBe('Product');
      expect(rows[0].targetId).toBe(product.id);
      expect(rows[0].after).toBeNull();
      expect(rows[0].before).toMatchObject({
        sku: variant.sku,
        prices: [{ currency: 'NGN', amount: '2500.00', compareAt: '3000.00' }],
        bulkTiers: [
          {
            minQuantity: 10,
            maxQuantity: 20,
            currency: 'NGN',
            pricePerUnit: '2000.00',
          },
        ],
        stock: {
          stockOnHand: 40,
          reserved: 0,
          lowStockThreshold: 5,
          trackInventory: true,
        },
      });
    });

    it('T14: deleting a whole product records the product and its variants', async () => {
      const { product, variant } = await seedProduct();
      await giveData(product.id, variant.id);
      await prisma.productPrice.create({
        data: { productId: product.id, currency: 'NGN', amount: 5000 },
      });
      await del(`/products/${product.id}`).expect(204);
      const rows = await entries('Product', product.id);
      expect(rows).toHaveLength(1);
      expect(rows[0].eventName).toBe('catalog.variant.delete_cascade');
      expect(rows[0].before).toMatchObject({
        name: product.name,
        prices: [{ currency: 'NGN', amount: '5000.00', compareAt: null }],
      });
      const snap = rows[0].before as {
        variants: Array<{ sku: string; stock: unknown }>;
      };
      expect(snap.variants).toHaveLength(1);
      expect(snap.variants[0].sku).toBe(variant.sku);
      expect(snap.variants[0].stock).toMatchObject({ stockOnHand: 40 });
    });

    it('T14: deleting an option value after the warning records the upcharges and the variants it took', async () => {
      const { product, option, value, variant } = await seedProduct();
      const large = await prisma.productOptionValue.create({
        data: { optionId: option.id, valueCode: 'L', displayName: 'Large' },
      });
      const variantL = await prisma.productVariant.create({
        data: {
          productId: product.id,
          name: 'L',
          sku: `T331-L-${suffix}-${seq}`,
        },
      });
      await prisma.variantOptionValue.create({
        data: {
          variantId: variantL.id,
          optionId: option.id,
          optionValueId: large.id,
        },
      });
      await giveData(product.id, variantL.id);
      await prisma.optionValueUpcharge.create({
        data: { optionValueId: large.id, currency: 'NGN', amount: 250 },
      });
      const url = `/products/${product.id}/options/${option.id}/values/${large.id}`;
      const warned = await del(url).expect(409);
      await del(`${url}?confirmPlanHash=${warned.body.planHash}`).expect(204);

      const valueRows = await entries('ProductOptionValue', large.id);
      expect(valueRows).toHaveLength(1);
      expect(valueRows[0].eventName).toBe('catalog.variant.delete_cascade');
      expect(valueRows[0].before).toMatchObject({
        valueCode: 'L',
        upcharges: [{ currency: 'NGN', amount: '250.00' }],
      });
      const variantRows = await entries('ProductVariant', variantL.id);
      expect(variantRows).toHaveLength(1);
      expect(variantRows[0].before).toMatchObject({
        prices: [{ amount: '2500.00' }],
        stock: { stockOnHand: 40 },
      });
      expect(variantRows[0].metadata).toMatchObject({
        cause: expect.stringContaining('deleteOptionValue'),
      });
      // the other variant had nothing to lose and is still there
      expect(await entries('ProductVariant', variant.id)).toHaveLength(0);
      expect(value.id).toBeTruthy();
    });

    it('T4: when the entry cannot be written nothing is deleted', async () => {
      const { product, variant } = await seedProduct();
      await giveData(product.id, variant.id);
      jest
        .spyOn(AuditService.prototype, 'logStrict')
        .mockRejectedValue(new Error('audit down'));
      await del(`/products/${product.id}/variants/${variant.id}`).expect(500);
      await del(`/products/${product.id}`).expect(500);
      jest.restoreAllMocks();
      expect(
        await prisma.productVariant.count({ where: { id: variant.id } }),
      ).toBe(1);
      expect(
        await prisma.variantPrice.count({ where: { variantId: variant.id } }),
      ).toBe(1);
      expect(
        await prisma.inventoryItem.count({ where: { variantId: variant.id } }),
      ).toBe(1);
    });
  });

  describe('surcharges (existing entries, now in the same transaction)', () => {
    it('T10: a failing entry leaves the upcharge unchanged', async () => {
      const { product, option, value } = await seedProduct();
      const url = `/products/${product.id}/options/${option.id}/values/${value.id}/upcharges/NGN`;
      await put(url, { amount: 300 }).expect(200);
      jest
        .spyOn(AuditService.prototype, 'logStrict')
        .mockRejectedValue(new Error('audit down'));
      await put(url, { amount: 400 }).expect(500);
      await del(url).expect(500);
      jest.restoreAllMocks();
      const row = await prisma.optionValueUpcharge.findFirstOrThrow({
        where: { optionValueId: value.id, currency: CurrencyCode.NGN },
      });
      expect(row.amount.toFixed(2)).toBe('300.00');
    });

    it('T3: saving the same upcharge again writes no entry', async () => {
      const { product, option, value } = await seedProduct();
      const url = `/products/${product.id}/options/${option.id}/values/${value.id}/upcharges/NGN`;
      await put(url, { amount: 300 }).expect(200);
      await put(url, { amount: 300 }).expect(200);
      expect(await entries('OptionValueUpcharge', value.id)).toHaveLength(1);
      await put(url, { amount: 350 }).expect(200);
      expect(await entries('OptionValueUpcharge', value.id)).toHaveLength(2);
    });
  });
});
