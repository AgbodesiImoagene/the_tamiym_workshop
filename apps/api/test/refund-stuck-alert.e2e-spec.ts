import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { RefundStuckAlertService } from '../src/orders/refund-stuck-alert.service';
import { AdminNotifyService } from '../src/admin-notifications/admin-notify.service';
import { ADMIN_NOTIF_REFUND_STUCK } from '../src/admin-notifications/admin-notification-events';
import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  RefundStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const HOUR = 60 * 60 * 1000;

/**
 * TTW-370: a stuck refund is alerted once, by a unique row, and the job writes no refund.
 * Real Postgres. The alert goes to a route of its own, so only its own outbox rows are counted.
 */
describe('Stuck refund alert (e2e, TTW-370)', () => {
  const tag = `ttw370-${Date.now()}`;
  const recipient = `${tag}@example.com`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let job: RefundStuckAlertService;
  let orderId = '';
  let userId = '';
  let routeId = '';
  let n = 0;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    job = app.get(RefundStuckAlertService);
    const user = await prisma.user.create({
      data: {
        email: `${tag}-buyer@example.com`,
        passwordHash: await bcrypt.hash('TestPassword1!', 4),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'Stuck',
        lastName: 'Buyer',
      },
    });
    userId = user.id;
    const address = await prisma.address.create({
      data: {
        userId,
        addressLine1: '1 Test Street',
        city: 'Lagos',
        state: 'Lagos',
        country: 'Nigeria',
      },
    });
    const order = await prisma.order.create({
      data: {
        userId,
        shippingAddressId: address.id,
        status: OrderStatus.PAID,
        paymentStatus: PaymentStatus.SUCCEEDED,
        currency: 'NGN',
        subtotalAmount: 10_000,
        totalAmount: 10_000,
        shipLine1: address.addressLine1,
        shipCity: address.city,
        shipState: address.state,
        shipCountry: 'Nigeria',
      },
    });
    orderId = order.id;
    const route = await prisma.adminNotificationRoute.create({
      data: {
        eventKey: ADMIN_NOTIF_REFUND_STUCK,
        name: tag,
        enabled: true,
        notifyEmail: true,
        emailRecipients: [recipient],
      },
    });
    routeId = route.id;
    // The shared test database holds refunds of other tests: take them off the queue first.
    await drain();
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.notificationOutbox.deleteMany({ where: { recipient } });
      await prisma.adminNotificationRoute.deleteMany({
        where: { id: routeId },
      });
      await prisma.order.deleteMany({ where: { id: orderId } });
      await prisma.address.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    await closeE2eApp(app);
  });

  /** Runs the job until nothing is left to alert (it takes 100 refunds at most per run). */
  async function drain() {
    for (let i = 0; i < 50; i += 1) {
      const r = await job.alertStuckRefunds();
      if (r.alerted + r.skipped + r.failed === 0) return;
    }
    throw new Error('the stuck refund queue did not drain');
  }

  async function refundAged(status: RefundStatus, hoursOld: number) {
    n += 1;
    return prisma.refund.create({
      data: {
        orderId,
        provider: PaymentProvider.PAYSTACK,
        status,
        amount: 100,
        currency: 'NGN',
        providerRef: `${tag}-${n}`,
        createdAt: new Date(Date.now() - hoursOld * HOUR),
      },
    });
  }

  const alertsFor = (refundId: string) =>
    prisma.notificationOutbox.count({
      where: {
        recipient,
        payload: { path: ['html'], string_contains: refundId },
      },
    });
  const markerFor = (refundId: string) =>
    prisma.refundStuckAlert.findUnique({ where: { refundId } });

  it('alerts a stuck refund once across two runs, and never a refund that is not stuck', async () => {
    const processing = await refundAged(RefundStatus.PROCESSING, 30);
    const attention = await refundAged(RefundStatus.NEEDS_ATTENTION, 0);
    const young = await refundAged(RefundStatus.PROCESSING, 2);
    const initiatedYoung = await refundAged(RefundStatus.INITIATED, 1);
    const settled = await refundAged(RefundStatus.SUCCEEDED, 100);
    const failed = await refundAged(RefundStatus.FAILED, 100);

    await drain();
    await drain();

    expect(await alertsFor(processing.id)).toBe(1);
    expect(await alertsFor(attention.id)).toBe(1);
    for (const r of [young, initiatedYoung, settled, failed]) {
      expect(await alertsFor(r.id)).toBe(0);
      expect(await markerFor(r.id)).toBeNull();
    }
  });

  it('the alert carries the order and refund ids, the status and the age, and nothing about the customer', async () => {
    const r = await refundAged(RefundStatus.INITIATED, 50);
    await drain();
    const row = await prisma.notificationOutbox.findFirstOrThrow({
      where: { recipient, payload: { path: ['html'], string_contains: r.id } },
    });
    const text = JSON.stringify(row.payload);
    expect(text).toContain(orderId);
    expect(text).toContain('INITIATED');
    expect(text).not.toContain(`${tag}-buyer`);
    expect(text).not.toMatch(/Stuck Buyer|Buyer/);
  });

  it('two runs at the same time alert once', async () => {
    const r = await refundAged(RefundStatus.PROCESSING, 40);
    await Promise.all([
      job.alertStuckRefunds(),
      job.alertStuckRefunds(),
      job.alertStuckRefunds(),
    ]);
    await drain();
    expect(await alertsFor(r.id)).toBe(1);
    expect(
      await prisma.refundStuckAlert.count({ where: { refundId: r.id } }),
    ).toBe(1);
  });

  it('a refund that settled before the job ran is not alerted', async () => {
    const r = await refundAged(RefundStatus.PROCESSING, 40);
    await prisma.refund.update({
      where: { id: r.id },
      data: { status: RefundStatus.SUCCEEDED },
    });
    await drain();
    expect(await alertsFor(r.id)).toBe(0);
    expect(await markerFor(r.id)).toBeNull();
  });

  it('retries a refund whose alert could not be sent, and alerts it once in the end', async () => {
    const r = await refundAged(RefundStatus.NEEDS_ATTENTION, 0);
    const notify = app.get(AdminNotifyService);
    const real = notify.emit.bind(notify);
    let failed = false;
    const spy = jest
      .spyOn(notify, 'emit')
      .mockImplementation(async (key, ctx) => {
        if (ctx.refundId === r.id && !failed) {
          failed = true;
          throw new Error('mail down');
        }
        return real(key, ctx);
      });
    try {
      const first = await job.alertStuckRefunds();
      expect(first.failed).toBeGreaterThanOrEqual(1);
      expect(await markerFor(r.id)).toBeNull();
      expect(await alertsFor(r.id)).toBe(0);
    } finally {
      spy.mockRestore();
    }
    await drain();
    expect(await alertsFor(r.id)).toBe(1);
    expect(await markerFor(r.id)).not.toBeNull();
  });

  it('keeps the refunds for later while no route listens, then alerts them once one does', async () => {
    const r = await refundAged(RefundStatus.NEEDS_ATTENTION, 0);
    await prisma.adminNotificationRoute.update({
      where: { id: routeId },
      data: { enabled: false },
    });
    try {
      const silent = await job.alertStuckRefunds();
      expect(silent).toEqual({ alerted: 0, skipped: 0, failed: 0 });
      expect(await markerFor(r.id)).toBeNull();
    } finally {
      await prisma.adminNotificationRoute.update({
        where: { id: routeId },
        data: { enabled: true },
      });
    }
    await drain();
    expect(await alertsFor(r.id)).toBe(1);
  });

  it('alerts the addresses of REFUND_STUCK_ALERT_EMAILS even when no route is enabled', async () => {
    const envRecipient = `${tag}-env@example.com`;
    const r = await refundAged(RefundStatus.NEEDS_ATTENTION, 0);
    await prisma.adminNotificationRoute.update({
      where: { id: routeId },
      data: { enabled: false },
    });
    const previous = process.env.REFUND_STUCK_ALERT_EMAILS;
    process.env.REFUND_STUCK_ALERT_EMAILS = ` ${envRecipient.toUpperCase()}, not-an-email `;
    try {
      await drain();
      const rows = await prisma.notificationOutbox.findMany({
        where: {
          recipient: envRecipient,
          payload: { path: ['html'], string_contains: r.id },
        },
      });
      expect(rows).toHaveLength(1);
      expect(JSON.stringify(rows[0].payload)).toContain(orderId);
      expect(await markerFor(r.id)).not.toBeNull();
      // Never twice: a second run finds nothing more to alert.
      await drain();
      expect(
        await prisma.notificationOutbox.count({
          where: {
            recipient: envRecipient,
            payload: { path: ['html'], string_contains: r.id },
          },
        }),
      ).toBe(1);
    } finally {
      if (previous === undefined) delete process.env.REFUND_STUCK_ALERT_EMAILS;
      else process.env.REFUND_STUCK_ALERT_EMAILS = previous;
      await prisma.notificationOutbox.deleteMany({
        where: { recipient: envRecipient },
      });
      await prisma.adminNotificationRoute.update({
        where: { id: routeId },
        data: { enabled: true },
      });
    }
  });

  it('never changes a refund', async () => {
    const r = await refundAged(RefundStatus.PROCESSING, 60);
    const before = await prisma.refund.findUniqueOrThrow({
      where: { id: r.id },
    });
    await drain();
    const after = await prisma.refund.findUniqueOrThrow({
      where: { id: r.id },
    });
    expect(after).toEqual(before);
    expect(await markerFor(r.id)).not.toBeNull();
  });

  it('the marker goes with its refund', async () => {
    const r = await refundAged(RefundStatus.PROCESSING, 60);
    await drain();
    expect(await markerFor(r.id)).not.toBeNull();
    await prisma.refund.delete({ where: { id: r.id } });
    expect(await markerFor(r.id)).toBeNull();
  });
});
