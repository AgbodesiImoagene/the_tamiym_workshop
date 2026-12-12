import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  AuthSurface,
  CurrencyCode,
  DiscountScope,
  DiscountType,
  InventoryMovementKind,
  OrderItemSnapshotSource,
  OrderStatus,
  PaymentStatus,
  ProductStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-332: reproduces the silent loss of variant data when an admin edits a
 * product's options or values. Runs the production AppModule against real
 * Postgres.
 *
 * Tests marked "expected" describe the behaviour the owner chose (warn before
 * losing data, deterministic survivor, new variants unavailable): they FAIL
 * today and must pass once TTW-332 is implemented. Tests marked "today" pin
 * behaviour that must not change.
 *
 * Until the 409 `VARIANT_DATA_LOSS` contract exists, the expected tests only
 * assert that no data is lost when the request carries no confirmation. They
 * must be extended with the confirmation flow when it is implemented.
 */
describe('Product option edits and variant data (TTW-332, e2e)', () => {
  const suffix = `${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminAuth: string;
  let adminId: string;
  let buyerId: string;
  let categoryId: string;
  let seq = 0;
  const productIds: string[] = [];
  const orderIds: string[] = [];
  const discountIds: string[] = [];

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    const authService = app.get(AuthService);

    const email = `variant-loss-admin-${suffix}@example.com`;
    const admin = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role: UserRole.ADMIN,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        firstName: 'Variant',
        lastName: 'Admin',
      },
    });
    adminId = admin.id;
    const challenge = await authService.login(
      { email, password: PASSWORD },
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
    adminAuth = `Bearer ${session.access_token}`;

    const buyer = await prisma.user.create({
      data: {
        email: `variant-loss-buyer-${suffix}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        firstName: 'Variant',
        lastName: 'Buyer',
      },
    });
    buyerId = buyer.id;

    const category = await prisma.category.create({
      data: {
        name: `Variant Loss Cat ${suffix}`,
        slug: `variant-loss-cat-${suffix}`,
      },
    });
    categoryId = category.id;
  });

  afterAll(async () => {
    await prisma.discount.deleteMany({ where: { id: { in: discountIds } } });
    await prisma.inventoryMovement.deleteMany({
      where: { variant: { productId: { in: productIds } } },
    });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.address.deleteMany({ where: { userId: buyerId } });
    await prisma.auditLog.deleteMany({ where: { actorUserId: adminId } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.authSession.deleteMany({ where: { userId: adminId } });
    await prisma.user.deleteMany({ where: { id: { in: [adminId, buyerId] } } });
    await closeE2eApp(app);
  });

  const http = (
    method: 'post' | 'patch' | 'delete',
    url: string,
    body?: object,
  ) => {
    const req = request(app.getHttpServer())[method](url);
    req.set('Authorization', adminAuth);
    return body ? req.send(body) : req;
  };
  const optionsUrl = (productId: string) =>
    `/v1/admin/products/${productId}/options`;

  /**
   * The admin flow: send the change, and if the API answers 409
   * VARIANT_DATA_LOSS, send it again with the plan hash it gave.
   */
  async function confirmed(
    method: 'post' | 'patch' | 'delete',
    url: string,
    body?: object,
  ) {
    const first = await http(method, url, body);
    const loss = first.body as { code?: string; planHash?: string };
    if (first.status !== 409 || loss.code !== 'VARIANT_DATA_LOSS') {
      return first;
    }
    return http(method, `${url}?confirmPlanHash=${loss.planHash}`, body);
  }

  /**
   * Product with Size (S, M) and Color (R, B): four variants, created through
   * the real admin routes so the variants come from `regenerateVariants`.
   */
  async function makeConfiguredProduct() {
    const label = `${suffix}-${++seq}`;
    const product = await prisma.product.create({
      data: {
        name: `Variant Loss Product ${label}`,
        slug: `variant-loss-product-${label}`,
        status: ProductStatus.ACTIVE,
        categoryId,
        prices: { create: { currency: CurrencyCode.NGN, amount: 5000 } },
      },
    });
    productIds.push(product.id);

    const size = (
      await http('post', optionsUrl(product.id), {
        code: 'size',
        name: 'Size',
        sortOrder: 0,
      }).expect(201)
    ).body as { id: string };
    const color = (
      await http('post', optionsUrl(product.id), {
        code: 'color',
        name: 'Color',
        sortOrder: 1,
      }).expect(201)
    ).body as { id: string };

    const values: Record<string, string> = {};
    const plan: [{ id: string }, string, number][] = [
      [size, 'S', 0],
      [size, 'M', 1],
      [color, 'R', 0],
      [color, 'B', 1],
    ];
    for (const [option, code, order] of plan) {
      const res = await http(
        'post',
        `${optionsUrl(product.id)}/${option.id}/values`,
        { valueCode: code, displayName: code, sortOrder: order },
      ).expect(201);
      values[code] = (res.body as { id: string }).id;
    }
    return { product, size: size.id, color: color.id, values };
  }

  /** Variant of the product that holds exactly these value codes, e.g. ['S', 'R']. */
  async function variantOf(productId: string, codes: string[]) {
    const variants = await prisma.productVariant.findMany({
      where: { productId },
      include: { optionValues: { include: { optionValue: true } } },
      orderBy: { createdAt: 'asc' },
    });
    const found = variants.find((v) => {
      const have = v.optionValues.map((o) => o.optionValue.valueCode).sort();
      return have.join() === [...codes].sort().join();
    });
    if (!found) throw new Error(`no variant ${codes.join('/')}`);
    return found;
  }

  /** A price, stock, bulk tier and discount link on a variant: what the cascade removes. */
  async function giveData(productId: string, variantId: string) {
    await prisma.variantPrice.create({
      data: { variantId, currency: CurrencyCode.NGN, amount: 7000 },
    });
    await prisma.inventoryItem.create({
      data: { variantId, stockOnHand: 10 },
    });
    await prisma.bulkPricing.create({
      data: {
        productId,
        variantId,
        minQuantity: 10,
        currency: CurrencyCode.NGN,
        pricePerUnit: 6000,
      },
    });
    const discount = await prisma.discount.create({
      data: {
        type: DiscountType.FIXED,
        scope: DiscountScope.VARIANT,
        valueAmount: 500,
        currency: CurrencyCode.NGN,
      },
    });
    discountIds.push(discount.id);
    await prisma.discountVariant.create({
      data: { discountId: discount.id, variantId },
    });
  }

  const dataOf = async (variantId: string) => ({
    variant: await prisma.productVariant.count({ where: { id: variantId } }),
    prices: await prisma.variantPrice.count({ where: { variantId } }),
    stock: await prisma.inventoryItem.count({ where: { variantId } }),
    tiers: await prisma.bulkPricing.count({ where: { variantId } }),
    discounts: await prisma.discountVariant.count({ where: { variantId } }),
  });
  const FULL = { variant: 1, prices: 1, stock: 1, tiers: 1, discounts: 1 };

  async function orderVariant(productId: string, variantId: string) {
    const address = await prisma.address.create({
      data: {
        userId: buyerId,
        addressLine1: '1 Test Street',
        city: 'Lagos',
        state: 'Lagos',
        country: 'Nigeria',
      },
    });
    const order = await prisma.order.create({
      data: {
        userId: buyerId,
        shippingAddressId: address.id,
        status: OrderStatus.PAID,
        paymentStatus: PaymentStatus.SUCCEEDED,
        currency: 'NGN',
        subtotalAmount: 5000,
        totalAmount: 5000,
        shipLine1: address.addressLine1,
        shipCity: address.city,
        shipState: address.state,
        shipCountry: 'Nigeria',
        items: {
          create: {
            productId,
            variantId,
            quantity: 1,
            unitBasePrice: 5000,
            unitFinalPrice: 5000,
            productNameSnapshot: 'Variant Loss Product',
            variantDisplaySnapshot: 'ordered variant',
            snapshotSource: OrderItemSnapshotSource.PURCHASE,
          },
        },
      },
    });
    orderIds.push(order.id);
  }

  // ── expected: fail today ──────────────────────────────────────────

  it('expected: adding an option does not delete the prices, stock, tiers and discounts of unordered variants', async () => {
    const { product } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    await giveData(product.id, sr.id);
    expect(await dataOf(sr.id)).toEqual(FULL);

    // No confirmation sent: the change must not destroy the variant's data.
    await http('post', optionsUrl(product.id), {
      code: 'material',
      name: 'Material',
      sortOrder: 2,
    });

    expect(await dataOf(sr.id)).toEqual(FULL);
  });

  it('expected: deleting an option value does not delete the data of the variants that use it', async () => {
    const { product, values, color } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    await giveData(product.id, sr.id);

    await http(
      'delete',
      `${optionsUrl(product.id)}/${color}/values/${values.R}`,
    );

    expect(await dataOf(sr.id)).toEqual(FULL);
  });

  it('expected: deleting an option keeps, among colliding variants, the one that has a price or stock (every time)', async () => {
    // Today the survivor is whichever variant the database returns first, so
    // one run can pass by luck. Repeat on several products: the owner's rule
    // must keep the variant with data in all of them.
    for (let round = 0; round < 6; round++) {
      const { product, color } = await makeConfiguredProduct();
      // S/R and S/B collide on "S" once Color is gone. S/B is created after
      // S/R and is the only one with data: the rule keeps S/B.
      const sb = await variantOf(product.id, ['S', 'B']);
      const sr = await variantOf(product.id, ['S', 'R']);
      await giveData(product.id, sb.id);

      await http('delete', `${optionsUrl(product.id)}/${color}`);

      expect(await dataOf(sb.id)).toEqual(FULL);
      expect(await prisma.productVariant.count({ where: { id: sr.id } })).toBe(
        0,
      );
    }
  });

  it('expected: deleting an option keeps an ordered variant in priority, even if another colliding one has a price', async () => {
    const { product, color } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    const sb = await variantOf(product.id, ['S', 'B']);
    await giveData(product.id, sr.id); // has data, no order
    await orderVariant(product.id, sb.id); // ordered, no data

    await confirmed('delete', `${optionsUrl(product.id)}/${color}`).then(
      (res) => expect(res.status).toBeLessThan(300),
    );

    // The ordered variant is the survivor: it keeps its single remaining option.
    const survivor = await prisma.productVariant.findUniqueOrThrow({
      where: { id: sb.id },
      include: { optionValues: true },
    });
    expect(survivor.optionValues).toHaveLength(1);
    // The other one was not ordered: removed with its data, as confirmed.
    expect(await prisma.productVariant.count({ where: { id: sr.id } })).toBe(0);
  });

  it('expected: a variant with stock history but no order is not deleted with a database error', async () => {
    const { product, values, color } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    await prisma.inventoryMovement.create({
      data: {
        kind: InventoryMovementKind.RESERVE,
        effectKey: `ttw332:${suffix}:${sr.id}`,
        variantId: sr.id,
        quantity: 1,
        reservedDelta: 1,
      },
    });

    const res = await http(
      'delete',
      `${optionsUrl(product.id)}/${color}/values/${values.R}`,
    );

    // Today (to confirm): the value is deleted, then deleteMany hits the
    // Restrict relation and the request ends in a 5xx. Expected: no 5xx and
    // the variant is kept (disabled).
    expect(res.status).toBeLessThan(500);
    const loss = res.body as { code?: string; planHash?: string };
    // The history makes the plan ask for a confirmation (a retire), then it works.
    expect(loss.code).toBe('VARIANT_DATA_LOSS');
    const done = await http(
      'delete',
      `${optionsUrl(product.id)}/${color}/values/${values.R}?confirmPlanHash=${loss.planHash}`,
    );
    expect(done.status).toBeLessThan(300);
    const kept = await prisma.productVariant.findUniqueOrThrow({
      where: { id: sr.id },
    });
    expect(kept.isAvailable).toBe(false);
    // The value was really deleted, in the same transaction.
    expect(
      await prisma.productOptionValue.count({ where: { id: values.R } }),
    ).toBe(0);
  });

  it('expected: variants created by regeneration start unavailable (owner choice N1)', async () => {
    const { product, size } = await makeConfiguredProduct();

    await http('post', `${optionsUrl(product.id)}/${size}/values`, {
      valueCode: 'L',
      displayName: 'L',
      sortOrder: 2,
    }).expect(201);

    const created = await variantOf(product.id, ['L', 'R']);
    expect(created.isAvailable).toBe(false);
  });

  // ── today: behaviour that must not change ─────────────────────────

  it('adding an option retires, and does not delete, an ordered variant', async () => {
    const { product } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    await giveData(product.id, sr.id);
    await orderVariant(product.id, sr.id);

    const res = await confirmed('post', optionsUrl(product.id), {
      code: 'material',
      name: 'Material',
      sortOrder: 2,
    });
    expect(res.status).toBe(201);

    // Retired: kept for order history, disabled, data intact, no option rows.
    const after = await prisma.productVariant.findUniqueOrThrow({
      where: { id: sr.id },
      include: { optionValues: true },
    });
    expect(after.isAvailable).toBe(false);
    expect(after.optionValues).toHaveLength(0);
    expect(await dataOf(sr.id)).toEqual(FULL);
  });

  it('today: renaming or reordering an option and a value deletes nothing', async () => {
    const { product, size, values } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    await giveData(product.id, sr.id);

    await http('patch', `${optionsUrl(product.id)}/${size}`, {
      name: 'Size (renamed)',
      sortOrder: 5,
    }).expect(200);
    await http(
      'patch',
      `${optionsUrl(product.id)}/${size}/values/${values.S}`,
      {
        displayName: 'Small',
        sortOrder: 3,
      },
    ).expect(200);

    expect(await dataOf(sr.id)).toEqual(FULL);
    expect(
      await prisma.productVariant.count({ where: { productId: product.id } }),
    ).toBe(4);
  });

  it('today: adding a value to an option keeps every existing variant and its data', async () => {
    const { product, size } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    await giveData(product.id, sr.id);

    await http('post', `${optionsUrl(product.id)}/${size}/values`, {
      valueCode: 'L',
      displayName: 'L',
      sortOrder: 2,
    }).expect(201);

    expect(await dataOf(sr.id)).toEqual(FULL);
    expect(
      await prisma.productVariant.count({ where: { productId: product.id } }),
    ).toBe(6);
  });

  // ── contract and blockers of the design reviews ───────────────────

  it('answers 409 VARIANT_DATA_LOSS with the plan and writes nothing', async () => {
    const { product, values, color } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    await giveData(product.id, sr.id);

    const res = await http(
      'delete',
      `${optionsUrl(product.id)}/${color}/values/${values.R}`,
    );

    expect(res.status).toBe(409);
    const body = res.body as {
      code: string;
      planHash: string;
      totals: { variantsDeleted: number };
      plan: { variants: { variantId: string; prices: unknown[] }[] };
    };
    expect(body.code).toBe('VARIANT_DATA_LOSS');
    expect(body.planHash).toMatch(/^[0-9a-f]{64}$/);
    expect(body.plan.variants.map((v) => v.variantId)).toContain(sr.id);
    expect(
      await prisma.productOptionValue.count({ where: { id: values.R } }),
    ).toBe(1);
    expect(await dataOf(sr.id)).toEqual(FULL);
  });

  it('applies exactly the confirmed plan, and refuses it once the data changed', async () => {
    const { product, values, color } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    await giveData(product.id, sr.id);
    const url = `${optionsUrl(product.id)}/${color}/values/${values.R}`;
    const first = (await http('delete', url)).body as { planHash: string };

    // Another admin changes a price after the warning was shown.
    await prisma.variantPrice.update({
      where: { variantId_currency: { variantId: sr.id, currency: 'NGN' } },
      data: { amount: 9999 },
    });
    const stale = await http(
      'delete',
      `${url}?confirmPlanHash=${first.planHash}`,
    );
    expect(stale.status).toBe(409);
    expect((stale.body as { planHash: string }).planHash).not.toBe(
      first.planHash,
    );
    expect(
      await prisma.productOptionValue.count({ where: { id: values.R } }),
    ).toBe(1);

    const fresh = (stale.body as { planHash: string }).planHash;
    const done = await http('delete', `${url}?confirmPlanHash=${fresh}`);
    expect(done.status).toBe(204);
    expect(await prisma.productVariant.count({ where: { id: sr.id } })).toBe(0);
  });

  it('lists upcharges of the deleted value as option-level data, and needs a confirmation for them', async () => {
    const { product, values, color } = await makeConfiguredProduct();
    // No variant data at all: only an upcharge on the value.
    await prisma.optionValueUpcharge.create({
      data: { optionValueId: values.R, currency: 'NGN', amount: 250 },
    });

    const res = await http(
      'delete',
      `${optionsUrl(product.id)}/${color}/values/${values.R}`,
    );

    expect(res.status).toBe(409);
    const body = res.body as { totals: { upchargesLost: number } };
    expect(body.totals.upchargesLost).toBe(1);
    expect(
      await prisma.optionValueUpcharge.count({
        where: { optionValueId: values.R },
      }),
    ).toBe(1);
  });

  it('never deletes a variant holding a hand-set reservation, even with no order', async () => {
    const { product, values, color } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    await prisma.inventoryItem.create({
      data: { variantId: sr.id, stockOnHand: 5, reserved: 2 },
    });

    const res = await confirmed(
      'delete',
      `${optionsUrl(product.id)}/${color}/values/${values.R}`,
    );

    expect(res.status).toBeLessThan(300);
    const kept = await prisma.productVariant.findUniqueOrThrow({
      where: { id: sr.id },
    });
    expect(kept.isAvailable).toBe(false);
    expect(
      await prisma.inventoryItem.count({ where: { variantId: sr.id } }),
    ).toBe(1);
  });

  it('an empty variant is removed without any confirmation', async () => {
    const { product, values, color } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);

    const res = await http(
      'delete',
      `${optionsUrl(product.id)}/${color}/values/${values.R}`,
    );

    expect(res.status).toBe(204);
    expect(await prisma.productVariant.count({ where: { id: sr.id } })).toBe(0);
  });

  it('reports the variants it created, unavailable', async () => {
    const { product, size } = await makeConfiguredProduct();

    const res = await http('post', `${optionsUrl(product.id)}/${size}/values`, {
      valueCode: 'L',
      displayName: 'L',
      sortOrder: 2,
    }).expect(201);

    const body = res.body as {
      variantsCreated: { count: number; ids: string[] };
    };
    expect(body.variantsCreated.count).toBe(2);
    const rows = await prisma.productVariant.findMany({
      where: { id: { in: body.variantsCreated.ids } },
    });
    expect(rows.every((v) => v.isAvailable === false)).toBe(true);
  });

  it('a retired variant stays retired: the survivor does not flip when its missing option is deleted later (B1)', async () => {
    const { product, values, size, color } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    const mb = await variantOf(product.id, ['M', 'B']);
    await orderVariant(product.id, sr.id);
    // Live variant with the data, the one that must stay the survivor.
    await giveData(product.id, mb.id);

    // 1. Delete value S: the ordered S/R is orphaned, then retired.
    await confirmed(
      'delete',
      `${optionsUrl(product.id)}/${size}/values/${values.S}`,
    );
    // 2. Delete option Color: with a naive rule S/R could reappear and win.
    const res = await confirmed('delete', `${optionsUrl(product.id)}/${color}`);
    expect(res.status).toBeLessThan(300);

    const retired = await prisma.productVariant.findUniqueOrThrow({
      where: { id: sr.id },
      include: { optionValues: true },
    });
    expect(retired.isAvailable).toBe(false);
    expect(retired.optionValues).toHaveLength(0);
    expect(await dataOf(mb.id)).toEqual(FULL);
    const live = await prisma.productVariant.findUniqueOrThrow({
      where: { id: mb.id },
      include: { optionValues: true },
    });
    expect(live.optionValues).toHaveLength(1);
  });

  it('never deletes a retired variant, however many times the product is regenerated', async () => {
    const { product, size } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    await orderVariant(product.id, sr.id);
    await confirmed('post', optionsUrl(product.id), {
      code: 'material',
      name: 'Material',
    });

    for (const code of ['L', 'XL', 'XXL']) {
      await http('post', `${optionsUrl(product.id)}/${size}/values`, {
        valueCode: code,
        displayName: code,
        sortOrder: 5,
      });
    }

    expect(await prisma.productVariant.count({ where: { id: sr.id } })).toBe(1);
  });

  // ── bulk enable and retired variants (second review) ──────────────

  const enableUrl = (productId: string) =>
    `/v1/admin/products/${productId}/variants/enable`;

  async function readyVariant(productId: string, codes: string[]) {
    const v = await variantOf(productId, codes);
    await prisma.variantPrice.create({
      data: { variantId: v.id, currency: CurrencyCode.NGN, amount: 7000 },
    });
    await prisma.inventoryItem.create({
      data: { variantId: v.id, stockOnHand: 10 },
    });
    return v;
  }

  it('bulk enable: enables priced and stocked variants, and writes an audit entry', async () => {
    const { product } = await makeConfiguredProduct();
    const a = await readyVariant(product.id, ['S', 'R']);
    const b = await readyVariant(product.id, ['S', 'B']);

    const res = await http('post', enableUrl(product.id), {
      variantIds: [a.id, b.id],
    });

    expect(res.status).toBe(200);
    expect((res.body as { enabled: number }).enabled).toBe(2);
    const rows = await prisma.productVariant.findMany({
      where: { id: { in: [a.id, b.id] } },
    });
    expect(rows.every((v) => v.isAvailable)).toBe(true);
    const audit = await prisma.auditLog.findMany({
      where: {
        eventName: 'catalog.variants.bulk-enabled',
        entityId: product.id,
      },
    });
    expect(audit).toHaveLength(1);
  });

  it('bulk enable: refuses variants with no price or no tracked stock, writing nothing', async () => {
    const { product } = await makeConfiguredProduct();
    const ready = await readyVariant(product.id, ['S', 'R']);
    const bare = await variantOf(product.id, ['S', 'B']); // no price, no stock row

    const res = await http('post', enableUrl(product.id), {
      variantIds: [ready.id, bare.id],
    });

    expect(res.status).toBe(409);
    const body = res.body as {
      code: string;
      readyIds: string[];
      notReady: { id: string; hasPrice: boolean; hasTrackedStock: boolean }[];
    };
    expect(body.code).toBe('VARIANTS_NOT_READY');
    expect(body.readyIds).toEqual([ready.id]);
    expect(body.notReady).toEqual([
      expect.objectContaining({
        id: bare.id,
        hasPrice: false,
        hasTrackedStock: false,
      }),
    ]);
    const after = await prisma.productVariant.findMany({
      where: { id: { in: [ready.id, bare.id] } },
    });
    expect(after.every((v) => !v.isAvailable)).toBe(true);
  });

  it('bulk enable: enables only the ready ones when asked for them, or all with an explicit acknowledgement', async () => {
    const { product } = await makeConfiguredProduct();
    const ready = await readyVariant(product.id, ['S', 'R']);
    const bare = await variantOf(product.id, ['S', 'B']);

    await http('post', enableUrl(product.id), {
      variantIds: [ready.id],
    }).expect(200);
    expect(
      (
        await prisma.productVariant.findUniqueOrThrow({
          where: { id: bare.id },
        })
      ).isAvailable,
    ).toBe(false);

    await http('post', enableUrl(product.id), {
      variantIds: [bare.id],
      acknowledgeUnpriced: true,
    }).expect(200);
    expect(
      (
        await prisma.productVariant.findUniqueOrThrow({
          where: { id: bare.id },
        })
      ).isAvailable,
    ).toBe(true);
  });

  it('bulk enable: refuses an unknown id, another product, a retired variant, one with history, one already available', async () => {
    const { product } = await makeConfiguredProduct();
    const other = await makeConfiguredProduct();
    const foreign = await readyVariant(other.product.id, ['S', 'R']);
    const history = await readyVariant(product.id, ['M', 'R']);
    await prisma.inventoryMovement.create({
      data: {
        kind: InventoryMovementKind.RESERVE,
        effectKey: `ttw332:bulk:${suffix}:${history.id}`,
        variantId: history.id,
        quantity: 1,
        reservedDelta: 1,
      },
    });
    const live = await readyVariant(product.id, ['M', 'B']);
    await prisma.productVariant.update({
      where: { id: live.id },
      data: { isAvailable: true },
    });
    // Retire S/R through the real flow.
    const sr = await readyVariant(product.id, ['S', 'R']);
    await orderVariant(product.id, sr.id);
    await confirmed('post', optionsUrl(product.id), {
      code: 'material',
      name: 'Material',
    });

    const res = await http('post', enableUrl(product.id), {
      variantIds: ['nope', foreign.id, history.id, live.id, sr.id],
    });

    expect(res.status).toBe(400);
    const body = res.body as { code: string; variantIds: string[] };
    expect(body.code).toBe('VARIANTS_NOT_ELIGIBLE');
    expect(body.variantIds.sort()).toEqual(
      ['nope', foreign.id, history.id, live.id, sr.id].sort(),
    );
  });

  it('a retired variant cannot be enabled, from the variant route or the inventory route', async () => {
    const { product } = await makeConfiguredProduct();
    const sr = await variantOf(product.id, ['S', 'R']);
    await orderVariant(product.id, sr.id);
    await confirmed('post', optionsUrl(product.id), {
      code: 'material',
      name: 'Material',
    });

    const viaVariant = await http(
      'patch',
      `/v1/admin/products/${product.id}/variants/${sr.id}`,
      { isAvailable: true },
    );
    const viaInventory = await http(
      'patch',
      `/v1/admin/inventory/variant/${sr.id}`,
      { isAvailable: true },
    );

    expect(viaVariant.status).toBe(400);
    expect(viaInventory.status).toBe(400);
    expect(
      (await prisma.productVariant.findUniqueOrThrow({ where: { id: sr.id } }))
        .isAvailable,
    ).toBe(false);
  });
});
