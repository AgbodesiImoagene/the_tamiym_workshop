import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import {
  closeE2eApp,
  createE2eApp,
  resetAuthIpRateLimits,
} from './utils/create-e2e-app';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { InventoryLifecycleService } from '../src/inventory/inventory-lifecycle.service';
import { InventoryService } from '../src/inventory/inventory.service';
import { OrderExpiryService } from '../src/orders/order-expiry.service';
import { PaystackWebhookService } from '../src/orders/paystack-webhook.service';
import { ReconciliationRunsService } from '../src/reconciliation/reconciliation-runs.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  AuthSurface,
  OrderItemSnapshotSource,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  ProductStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-328: an admin stock save must never undo what checkout, cancellation or payment
 * did to the same counters. Real Postgres: the races are forced with a held row lock,
 * then waited on through `pg_stat_activity` (no sleeps).
 */
describe('Admin stock update next to checkout (e2e, TTW-328)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let inventory: InventoryService;
  let lifecycle: InventoryLifecycleService;
  let webhooks: PaystackWebhookService;
  let expiry: OrderExpiryService;
  let reconciliation: ReconciliationRunsService;
  let adminAuth: string;
  let customerId: string;
  let addressId: string;
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const userIds: string[] = [];
  const categoryIds: string[] = [];
  let counter = 0;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    inventory = app.get(InventoryService);
    lifecycle = app.get(InventoryLifecycleService);
    webhooks = app.get(PaystackWebhookService);
    expiry = app.get(OrderExpiryService);
    reconciliation = app.get(ReconciliationRunsService);
    await resetAuthIpRateLimits();

    const customer = await prisma.user.create({
      data: {
        email: `stock328-cust-${stamp}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'Stock',
        lastName: 'Customer',
        emailVerifiedAt: new Date(),
      },
    });
    customerId = customer.id;
    userIds.push(customer.id);
    addressId = (
      await prisma.address.create({
        data: {
          userId: customer.id,
          addressLine1: '1 Stock Street',
          city: 'Lagos',
          state: 'Lagos',
          country: 'Nigeria',
        },
      })
    ).id;

    const email = `stock328-admin-${stamp}@example.com`;
    const admin = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ADMIN,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
        status: UserStatus.ACTIVE,
        firstName: 'Stock',
        lastName: 'Admin',
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(admin.id);
    const authService = app.get(AuthService);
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
    adminAuth = `Bearer ${session.access_token}`;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.authSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: userIds } },
      });
    }
    await closeE2eApp(app);
  });

  /** A product with one variant, optionally with a stock row. */
  async function seedVariant(
    stock: {
      stockOnHand: number;
      reserved?: number;
      trackInventory?: boolean;
    } | null,
  ) {
    counter += 1;
    const key = `${stamp}-${counter}`;
    const category = await prisma.category.create({
      data: { name: `Stock328 ${key}`, slug: `stock328-${key}` },
    });
    categoryIds.push(category.id);
    const product = await prisma.product.create({
      data: {
        name: `Stock328 product ${key}`,
        slug: `stock328-product-${key}`,
        status: ProductStatus.ACTIVE,
        categoryId: category.id,
      },
    });
    const variant = await prisma.productVariant.create({
      data: {
        productId: product.id,
        name: 'Default',
        sku: `SKU-S328-${key}`,
        ...(stock
          ? {
              inventory: {
                create: {
                  stockOnHand: stock.stockOnHand,
                  reserved: stock.reserved ?? 0,
                  trackInventory: stock.trackInventory ?? true,
                  lowStockThreshold: 2,
                },
              },
            }
          : {}),
      },
    });
    return { product, variant };
  }

  const readStock = (variantId: string) =>
    prisma.inventoryItem.findUniqueOrThrow({ where: { variantId } });

  /** A pending order for `quantity` units, reserved through the production lifecycle. */
  async function placeOrder(
    seeded: Awaited<ReturnType<typeof seedVariant>>,
    quantity: number,
  ) {
    const order = await prisma.order.create({
      data: {
        userId: customerId,
        shippingAddressId: addressId,
        status: OrderStatus.PENDING_PAYMENT,
        paymentStatus: PaymentStatus.PENDING,
        currency: 'NGN',
        subtotalAmount: 1000 * quantity,
        totalAmount: 1000 * quantity,
        shipLine1: '1 Stock Street',
        shipCity: 'Lagos',
        shipState: 'Lagos',
        shipCountry: 'Nigeria',
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        items: {
          create: {
            productId: seeded.product.id,
            variantId: seeded.variant.id,
            quantity,
            unitBasePrice: 1000,
            unitFinalPrice: 1000,
            productNameSnapshot: seeded.product.name,
            variantDisplaySnapshot: seeded.variant.name,
            optionPresentationSnapshot: [],
            snapshotSource: OrderItemSnapshotSource.PURCHASE,
            snapshotVersion: 1,
          },
        },
      },
      include: { items: true },
    });
    return order;
  }

  const lines = (order: Awaited<ReturnType<typeof placeOrder>>) =>
    order.items.map((i) => ({
      id: i.id,
      variantId: i.variantId,
      quantity: i.quantity,
    }));

  async function reserve(
    seeded: Awaited<ReturnType<typeof seedVariant>>,
    quantity: number,
  ) {
    const order = await placeOrder(seeded, quantity);
    await prisma.$transaction((tx) =>
      lifecycle.reserveOrderItems(order.id, lines(order), tx),
    );
    return order;
  }

  /** The payment of a reserved order settles (consume), through the real webhook service. */
  async function pay(order: Awaited<ReturnType<typeof placeOrder>>) {
    counter += 1;
    const providerRef = `psk_s328_${stamp}_${counter}`;
    await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: PaymentProvider.PAYSTACK,
        providerRef,
        status: PaymentStatus.INITIATED,
        currency: 'NGN',
        amount: Number(order.totalAmount),
        idempotencyKey: providerRef,
      },
    });
    await webhooks.processChargeSuccess({
      event: 'charge.success',
      data: {
        reference: providerRef,
        status: 'success',
        amount: Number(order.totalAmount) * 100,
        currency: 'NGN',
      },
    });
  }

  /**
   * Resolves true as soon as a statement like `pattern` waits for a database lock, false
   * if `settled` turns true first.
   */
  async function waitsOnLock(pattern: string, settled: () => boolean, min = 1) {
    while (!settled()) {
      const [{ waiting }] = await prisma.$queryRaw<[{ waiting: number }]>`
        SELECT count(*)::int AS waiting FROM pg_stat_activity
        WHERE datname = current_database()
          AND wait_event_type = 'Lock'
          AND query LIKE ${pattern}
          AND pid <> pg_backend_pid()`;
      if (waiting >= min) return true;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return false;
  }

  /** Holds a transaction open until `release()`; resolves `started` once `work` ran. */
  function holdTransaction(
    work: (
      tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    ) => Promise<void>,
  ) {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let started!: () => void;
    const startedPromise = new Promise<void>((resolve) => (started = resolve));
    const done = prisma.$transaction(
      async (tx) => {
        await work(tx);
        started();
        await gate;
      },
      { timeout: 30_000, maxWait: 30_000 },
    );
    return { started: startedPromise, release, done };
  }

  const patch = (variantId: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .patch(`/v1/admin/inventory/variant/${variantId}`)
      .set('Authorization', adminAuth)
      .send(body);

  describe('a reservation committed while the admin save is running', () => {
    it('T1: the save waits for it and is refused, the reservation survives', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      const order = await placeOrder(seeded, 5);

      const held = holdTransaction((tx) =>
        lifecycle.reserveOrderItems(order.id, lines(order), tx),
      );
      await held.started;

      let settled = false;
      const save = inventory
        .updateVariantInventory(seeded.variant.id, {
          stockOnHand: 2,
          expectedStockOnHand: 10,
        })
        .then(
          (value) => ({ value }),
          (error: unknown) => ({ error }),
        )
        .finally(() => {
          settled = true;
        });

      // The save must be waiting on the row lock held by the reservation.
      expect(await waitsOnLock('%inventory_items%', () => settled)).toBe(true);
      held.release();
      await held.done;
      const result = await save;

      expect(result).toHaveProperty('error');
      expect(
        (
          result as { error: { getResponse: () => { code: string } } }
        ).error.getResponse().code,
      ).toBe('STOCK_BELOW_RESERVED');
      const stock = await readStock(seeded.variant.id);
      expect(stock.reserved).toBe(5);
      expect(stock.stockOnHand).toBe(10);
    });
  });

  describe('a page loaded before a sale', () => {
    it('T2: the old stock figure is refused with 409, the sold units stay sold', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      const order = await reserve(seeded, 3);
      await pay(order);
      expect((await readStock(seeded.variant.id)).stockOnHand).toBe(7);

      const res = await patch(seeded.variant.id, {
        stockOnHand: 10,
        expectedStockOnHand: 10,
      });

      expect(res.status).toBe(409);
      expect((await readStock(seeded.variant.id)).stockOnHand).toBe(7);
    });

    it('T3: `reserved` in the body is refused, the reservation is kept', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      await reserve(seeded, 3);

      const res = await patch(seeded.variant.id, {
        stockOnHand: 10,
        expectedStockOnHand: 10,
        reserved: 0,
        lowStockThreshold: 4,
      });

      expect(res.status).toBe(400);
      const stock = await readStock(seeded.variant.id);
      expect(stock.reserved).toBe(3);
      expect(stock.lowStockThreshold).toBe(2);
    });

    it('a stock figure without the figure the admin saw is refused', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });

      const res = await patch(seeded.variant.id, { stockOnHand: 12 });

      expect(res.status).toBe(400);
      expect((await readStock(seeded.variant.id)).stockOnHand).toBe(10);
    });

    it('saving only the threshold needs no stock figure and keeps the counters', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      await reserve(seeded, 3);

      const res = await patch(seeded.variant.id, { lowStockThreshold: 6 });

      expect(res.status).toBe(200);
      const stock = await readStock(seeded.variant.id);
      expect(stock).toMatchObject({
        stockOnHand: 10,
        reserved: 3,
        lowStockThreshold: 6,
      });
    });

    it('refuses a stock below the reserved quantity with 400 and no write', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      await reserve(seeded, 4);

      const res = await patch(seeded.variant.id, {
        stockOnHand: 3,
        expectedStockOnHand: 10,
      });

      expect(res.status).toBe(400);
      expect((await readStock(seeded.variant.id)).stockOnHand).toBe(10);
    });

    it('two saves from the same page: one wins, one gets 409', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });

      const [a, b] = await Promise.all([
        patch(seeded.variant.id, { stockOnHand: 15, expectedStockOnHand: 10 }),
        patch(seeded.variant.id, { stockOnHand: 16, expectedStockOnHand: 10 }),
      ]);

      expect([a.status, b.status].sort()).toEqual([200, 409]);
      const winner = a.status === 200 ? 15 : 16;
      expect((await readStock(seeded.variant.id)).stockOnHand).toBe(winner);
    });
  });

  describe('a save is applied entirely or not at all', () => {
    it('T4: stock and availability become visible together', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      await prisma.productVariant.update({
        where: { id: seeded.variant.id },
        data: { isAvailable: true },
      });

      // Another transaction holds the variant row, so the availability write has to wait.
      const held = holdTransaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM product_variants WHERE id = ${seeded.variant.id} FOR UPDATE`;
      });
      await held.started;

      let settled = false;
      const save = inventory
        .updateVariantInventory(seeded.variant.id, {
          stockOnHand: 12,
          expectedStockOnHand: 10,
          isAvailable: false,
        })
        .finally(() => {
          settled = true;
        });

      expect(await waitsOnLock('%product_variants%', () => settled)).toBe(true);
      // A third connection must not see the new stock while the save is incomplete.
      expect((await readStock(seeded.variant.id)).stockOnHand).toBe(10);

      held.release();
      await held.done;
      await save;
      expect((await readStock(seeded.variant.id)).stockOnHand).toBe(12);
      const variant = await prisma.productVariant.findUniqueOrThrow({
        where: { id: seeded.variant.id },
      });
      expect(variant.isAvailable).toBe(false);
    });
  });

  describe('a variant without a stock row', () => {
    it('T5: a save racing the creation of the row does not fail', async () => {
      const seeded = await seedVariant(null);

      const held = holdTransaction(async (tx) => {
        await tx.$executeRaw`INSERT INTO inventory_items (id, "variantId", "stockOnHand", reserved, "trackInventory", "lowStockThreshold", "updatedAt")
          VALUES (${`s328-${stamp}-${seeded.variant.id}`}, ${seeded.variant.id}, 0, 0, true, 0, now())`;
      });
      await held.started;

      let settled = false;
      const save = inventory
        .updateVariantInventory(seeded.variant.id, {
          stockOnHand: 8,
          expectedStockOnHand: 0,
        })
        .then(
          (value) => ({ value }),
          (error: unknown) => ({ error }),
        )
        .finally(() => {
          settled = true;
        });

      expect(await waitsOnLock('%inventory_items%', () => settled)).toBe(true);
      held.release();
      await held.done;
      const result = await save;

      expect(result).not.toHaveProperty('error');
      expect(
        await prisma.inventoryItem.count({
          where: { variantId: seeded.variant.id },
        }),
      ).toBe(1);
      expect((await readStock(seeded.variant.id)).stockOnHand).toBe(8);
    });

    it('a page loaded before another admin created the row gets 409', async () => {
      const seeded = await seedVariant({ stockOnHand: 3 });

      const res = await patch(seeded.variant.id, {
        stockOnHand: 9,
        expectedStockOnHand: 0,
      });

      expect(res.status).toBe(409);
      expect((await readStock(seeded.variant.id)).stockOnHand).toBe(3);
    });
  });

  describe('switching stock tracking while orders are open', () => {
    const setTracking = (variantId: string, trackInventory: boolean) =>
      prisma.inventoryItem.update({
        where: { variantId },
        data: { trackInventory },
      });

    it('T6: reserve, tracking off, cancel, tracking on: nothing stays reserved', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      const order = await reserve(seeded, 3);
      expect((await readStock(seeded.variant.id)).reserved).toBe(3);

      await setTracking(seeded.variant.id, false);
      await prisma.$transaction((tx) =>
        lifecycle.releaseOrderItems(order.id, lines(order), tx),
      );
      await setTracking(seeded.variant.id, true);

      const stock = await readStock(seeded.variant.id);
      expect(stock.reserved).toBe(0);
      expect(stock.stockOnHand).toBe(10);
    });

    it('T6b: reserve, tracking off, the payment settles: the order is paid and the units are consumed', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      const other = await reserve(seeded, 2);
      const order = await reserve(seeded, 3);
      await setTracking(seeded.variant.id, false);

      await pay(order);

      const paid = await prisma.order.findUniqueOrThrow({
        where: { id: order.id },
      });
      expect(paid.paymentStatus).toBe(PaymentStatus.SUCCEEDED);
      const stock = await readStock(seeded.variant.id);
      // Only this order's 3 units left the reservation; the other order keeps its 2.
      expect(stock.reserved).toBe(2);
      expect(stock.stockOnHand).toBe(7);
      expect(other.id).toBeDefined();
    });

    it('T7: an order created untracked, tracking on, another order reserved: the payment takes nothing from it', async () => {
      const seeded = await seedVariant({
        stockOnHand: 10,
        trackInventory: false,
      });
      const untracked = await reserve(seeded, 3); // no reservation: tracking is off
      expect((await readStock(seeded.variant.id)).reserved).toBe(0);
      await setTracking(seeded.variant.id, true);
      await reserve(seeded, 4);

      await pay(untracked);

      const paid = await prisma.order.findUniqueOrThrow({
        where: { id: untracked.id },
      });
      expect(paid.paymentStatus).toBe(PaymentStatus.SUCCEEDED);
      const stock = await readStock(seeded.variant.id);
      expect(stock.reserved).toBe(4);
      expect(stock.stockOnHand).toBe(10);
    });

    it('T7b: same, with no other reservation: the payment is not refused', async () => {
      const seeded = await seedVariant({
        stockOnHand: 10,
        trackInventory: false,
      });
      const untracked = await reserve(seeded, 3);
      await setTracking(seeded.variant.id, true);

      await pay(untracked);

      const paid = await prisma.order.findUniqueOrThrow({
        where: { id: untracked.id },
      });
      expect(paid.paymentStatus).toBe(PaymentStatus.SUCCEEDED);
      const stock = await readStock(seeded.variant.id);
      expect(stock.reserved).toBe(0);
      expect(stock.stockOnHand).toBe(10);
    });

    it('a reserved line whose stock row was deleted is skipped without error', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      const order = await reserve(seeded, 3);
      await prisma.inventoryItem.delete({
        where: { variantId: seeded.variant.id },
      });

      await expect(
        prisma.$transaction((tx) =>
          lifecycle.releaseOrderItems(order.id, lines(order), tx),
        ),
      ).resolves.toBeUndefined();
    });
  });

  describe('an admin save next to a payment, a cancellation and an expiry', () => {
    /** Reconciliation findings about one variant (inventory counters against movements). */
    async function inventoryFindings(variantId: string) {
      const { findings } = await (
        reconciliation as unknown as {
          checkInventory: () => Promise<{
            findings: { sourceIds?: { variantId?: string } }[];
          }>;
        }
      ).checkInventory();
      return findings.filter((f) => f.sourceIds?.variantId === variantId);
    }

    const track = <T>(promise: Promise<T>) => {
      const state = { settled: false };
      const outcome = promise
        .then(
          (value) => ({ value }) as { value?: T; error?: unknown },
          (error: unknown) => ({ error }) as { value?: T; error?: unknown },
        )
        .finally(() => {
          state.settled = true;
        });
      return { state, outcome };
    };

    it('a payment settling first: the save sees the sold units and gets 409', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      const order = await reserve(seeded, 3);

      const held = holdTransaction((tx) =>
        lifecycle.consumeOrderItems(order.id, lines(order), tx),
      );
      await held.started;
      const save = track(
        inventory.updateVariantInventory(seeded.variant.id, {
          stockOnHand: 10,
          expectedStockOnHand: 10,
        }),
      );
      expect(
        await waitsOnLock('%inventory_items%', () => save.state.settled),
      ).toBe(true);
      held.release();
      await held.done;
      const result = await save.outcome;

      expect(result.error).toBeDefined();
      const stock = await readStock(seeded.variant.id);
      expect(stock.stockOnHand).toBe(7);
      expect(stock.reserved).toBe(0);
      expect(await inventoryFindings(seeded.variant.id)).toEqual([]);
    });

    it('a cancellation first: the save then applies on the released stock', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      const order = await reserve(seeded, 3);

      const held = holdTransaction((tx) =>
        lifecycle.releaseOrderItems(order.id, lines(order), tx),
      );
      await held.started;
      const save = track(
        inventory.updateVariantInventory(seeded.variant.id, {
          stockOnHand: 2,
          expectedStockOnHand: 10,
        }),
      );
      expect(
        await waitsOnLock('%inventory_items%', () => save.state.settled),
      ).toBe(true);
      held.release();
      await held.done;
      const result = await save.outcome;

      // 2 is below the 3 reserved a moment ago, but the release committed first.
      expect(result.error).toBeUndefined();
      const stock = await readStock(seeded.variant.id);
      expect(stock.stockOnHand).toBe(2);
      expect(stock.reserved).toBe(0);
      expect(await inventoryFindings(seeded.variant.id)).toEqual([]);
    });

    it('an expiry and a save waiting on the same row: both finish, counters stay consistent', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      const order = await reserve(seeded, 3);
      await prisma.order.update({
        where: { id: order.id },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      // The expiry sweep is global: orders left expired by earlier runs must not be in it.
      await prisma.order.updateMany({
        where: {
          id: { not: order.id },
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: { lt: new Date() },
        },
        data: { expiresAt: new Date(Date.now() + 60 * 60 * 1000) },
      });

      const blocker = holdTransaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM inventory_items
          WHERE "variantId" = ${seeded.variant.id} FOR UPDATE`;
      });
      await blocker.started;
      const expiring = track(expiry.expirePendingOrders());
      const save = track(
        inventory.updateVariantInventory(seeded.variant.id, {
          stockOnHand: 5,
          expectedStockOnHand: 10,
        }),
      );
      expect(
        await waitsOnLock(
          '%inventory_items%',
          () => save.state.settled || expiring.state.settled,
          2,
        ),
      ).toBe(true);

      blocker.release();
      await blocker.done;
      const [expired, saved] = await Promise.all([
        expiring.outcome,
        save.outcome,
      ]);

      // No deadlock, no error, whichever of the two ran first.
      expect(expired.error).toBeUndefined();
      expect(saved.error).toBeUndefined();
      const stock = await readStock(seeded.variant.id);
      expect(stock.stockOnHand).toBe(5);
      expect(stock.reserved).toBe(0);
      const cancelled = await prisma.order.findUniqueOrThrow({
        where: { id: order.id },
      });
      expect(cancelled.status).toBe(OrderStatus.CANCELLED);
      expect(await inventoryFindings(seeded.variant.id)).toEqual([]);
    });

    it('reconciliation is clean after tracking is switched off and on again', async () => {
      const seeded = await seedVariant({ stockOnHand: 10 });
      const order = await reserve(seeded, 3);
      await prisma.inventoryItem.update({
        where: { variantId: seeded.variant.id },
        data: { trackInventory: false },
      });
      await pay(order);
      await prisma.inventoryItem.update({
        where: { variantId: seeded.variant.id },
        data: { trackInventory: true },
      });

      expect(await inventoryFindings(seeded.variant.id)).toEqual([]);
    });
  });

  describe('the database itself', () => {
    it('refuses reserved above stock on hand, whoever writes it', async () => {
      const seeded = await seedVariant({ stockOnHand: 5, reserved: 2 });

      await expect(
        prisma.$executeRaw`UPDATE inventory_items SET reserved = 6 WHERE "variantId" = ${seeded.variant.id}`,
      ).rejects.toThrow(/inventory_items_counters_valid/);
      await expect(
        prisma.$executeRaw`UPDATE inventory_items SET "stockOnHand" = 1 WHERE "variantId" = ${seeded.variant.id}`,
      ).rejects.toThrow(/inventory_items_counters_valid/);
      expect(await readStock(seeded.variant.id)).toMatchObject({
        stockOnHand: 5,
        reserved: 2,
      });
    });
  });
});
