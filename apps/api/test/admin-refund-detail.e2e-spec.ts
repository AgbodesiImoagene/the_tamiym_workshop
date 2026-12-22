import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import {
  closeE2eApp,
  createE2eApp,
  resetAuthIpRateLimits,
} from './utils/create-e2e-app';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import {
  AuthSurface,
  OrderStatus,
  PaymentStatus,
  RefundStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-368: `GET /admin/refunds/:id` gives the details of one refund. Real Postgres and HTTP.
 * Order A carries two refunds (one settled with a code and a note, one failed); order B carries one
 * refund that Paystack has not answered yet (placeholder reference, no payment, no note).
 */
describe('Admin refund detail (TTW-368)', () => {
  const tag = `ttw368-${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth: string;
  let customerAuth: string;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const orderIds: string[] = [];
  let settledId = '';
  let failedId = '';
  let pendingId = '';
  let orderAId = '';
  let paymentId = '';
  let orderCId = '';
  let crowdedId = '';
  let crowdedNewestSiblingId = '';

  const get = (id: string, header = auth) =>
    request(app.getHttpServer())
      .get(`/v1/admin/refunds/${id}`)
      .set('Authorization', header);

  async function signInAdmin(roleId: string, email: string) {
    const authService = app.get(AuthService);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ADMIN,
        adminRoleId: roleId,
        firstName: 'Detail',
        lastName: 'Admin',
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });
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
    return `Bearer ${session.access_token}`;
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    const authService = app.get(AuthService);
    await resetAuthIpRateLimits();

    auth = await signInAdmin(SUPER_ADMIN_ROLE_ID, `${tag}-admin@example.com`);

    const buyer = await prisma.user.create({
      data: {
        email: `${tag}-buyer@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'Detail',
        lastName: 'Buyer',
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(buyer.id);
    const customerSession = await authService.login(
      { email: buyer.email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    if (isMfaChallengeResponse(customerSession)) throw new Error('no MFA');
    customerAuth = `Bearer ${customerSession.access_token}`;

    const address = await prisma.address.create({
      data: {
        userId: buyer.id,
        addressLine1: '1 Test Street',
        city: 'Lagos',
        state: 'Lagos',
        country: 'Nigeria',
      },
    });
    const makeOrder = async (createdAt: Date) => {
      const order = await prisma.order.create({
        data: {
          user: { connect: { id: buyer.id } },
          shippingAddress: { connect: { id: address.id } },
          status: OrderStatus.PAID,
          paymentStatus: PaymentStatus.SUCCEEDED,
          currency: 'NGN',
          subtotalAmount: 1000,
          totalAmount: 1000,
          createdAt,
          shipLine1: '1 Test Street',
          shipCity: 'Lagos',
          shipState: 'Lagos',
          shipCountry: 'Nigeria',
        },
      });
      orderIds.push(order.id);
      return order;
    };

    const orderA = await makeOrder(new Date('2026-01-01T10:00:00.000Z'));
    orderAId = orderA.id;
    const payment = await prisma.payment.create({
      data: {
        orderId: orderA.id,
        providerRef: `${tag}-txn`,
        status: PaymentStatus.SUCCEEDED,
        currency: 'NGN',
        amount: 1000,
        idempotencyKey: `${tag}-secret-payment-key`,
        authorizationUrl: `https://checkout.example/${tag}-secret-url`,
        accessCode: `${tag}-secret-access`,
        rawEvent: { secret: `${tag}-secret-raw` },
      },
    });
    paymentId = payment.id;
    const settled = await prisma.refund.create({
      data: {
        orderId: orderA.id,
        paymentId: payment.id,
        status: RefundStatus.SUCCEEDED,
        amount: 250.5,
        currency: 'NGN',
        reason: 'DEFECT_OR_NOT_AS_DESCRIBED: Torn seam: left sleeve',
        providerRef: `${tag}-ref-ok`,
        transactionReference: `${tag}-secret-txn`,
        idempotencyKey: `${tag}-secret-refund-key`,
        createdAt: new Date('2026-01-02T10:00:00.000Z'),
      },
    });
    settledId = settled.id;
    await prisma.refundSettlementClaim.create({
      data: {
        refundId: settled.id,
        orderId: orderA.id,
        businessKey: `refund.processed:${tag}-secret-claim`,
      },
    });
    const failed = await prisma.refund.create({
      data: {
        orderId: orderA.id,
        paymentId: payment.id,
        status: RefundStatus.FAILED,
        amount: 100,
        currency: 'NGN',
        reason: 'Customer asked by phone',
        providerRef: `${tag}-ref-failed`,
        createdAt: new Date('2026-01-03T10:00:00.000Z'),
      },
    });
    failedId = failed.id;

    const orderB = await makeOrder(new Date('2026-01-04T10:00:00.000Z'));
    const pending = await prisma.refund.create({
      data: {
        orderId: orderB.id,
        status: RefundStatus.INITIATED,
        amount: 40,
        currency: 'NGN',
        reason: null,
        providerRef: 'driving:placeholder-id',
        createdAt: new Date('2026-01-04T11:00:00.000Z'),
      },
    });
    pendingId = pending.id;

    // Order C: 22 refunds (the one under test and 21 others), to check the limit of 20.
    const orderC = await makeOrder(new Date('2026-01-05T10:00:00.000Z'));
    orderCId = orderC.id;
    for (let i = 0; i < 22; i += 1) {
      const row = await prisma.refund.create({
        data: {
          orderId: orderC.id,
          status: RefundStatus.FAILED,
          amount: 10 + i,
          currency: 'NGN',
          providerRef: `${tag}-crowd-${i}`,
          createdAt: new Date(Date.UTC(2026, 0, 5, 12, i)),
        },
      });
      if (i === 0) crowdedId = row.id;
      if (i === 21) crowdedNewestSiblingId = row.id;
    }
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: userIds } },
      });
      await prisma.authSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.address.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma.adminRole.deleteMany({ where: { id: { in: roleIds } } });
    }
    await closeE2eApp(app);
  });

  it('gives a settled refund with its code, note, order, payment and the other refunds', async () => {
    const res = await get(settledId).expect(200);
    expect(res.body).toMatchObject({
      id: settledId,
      orderId: orderAId,
      status: 'SUCCEEDED',
      amount: '250.5',
      currency: 'NGN',
      reason: 'DEFECT_OR_NOT_AS_DESCRIBED: Torn seam: left sleeve',
      reasonCode: 'DEFECT_OR_NOT_AS_DESCRIBED',
      note: 'Torn seam: left sleeve',
      providerRef: `${tag}-ref-ok`,
      sentToProvider: true,
      // Settled: never stuck, however old (TTW-370).
      stuck: false,
      customer: {
        email: `${tag}-buyer@example.com`,
        firstName: 'Detail',
        lastName: 'Buyer',
      },
      order: {
        id: orderAId,
        status: 'PAID',
        paymentStatus: 'SUCCEEDED',
        totalAmount: '1000',
        currency: 'NGN',
      },
      payment: {
        id: paymentId,
        providerRef: `${tag}-txn`,
        status: 'SUCCEEDED',
        amount: '1000',
        currency: 'NGN',
      },
    });
    expect(typeof res.body.settledAt).toBe('string');
    expect(typeof res.body.createdAt).toBe('string');
    expect(res.body.otherRefunds).toHaveLength(1);
    expect(res.body.otherRefunds[0]).toMatchObject({
      id: failedId,
      status: 'FAILED',
      amount: '100',
    });
  });

  it('shows the siblings from the other side, with a note that has no code', async () => {
    const res = await get(failedId).expect(200);
    expect(res.body).toMatchObject({
      status: 'FAILED',
      reasonCode: null,
      note: 'Customer asked by phone',
      settledAt: null,
    });
    expect(res.body.otherRefunds.map((r: { id: string }) => r.id)).toEqual([
      settledId,
    ]);
  });

  it('handles a refund Paystack has not answered: no payment, no note, no placeholder', async () => {
    const res = await get(pendingId).expect(200);
    expect(res.body).toMatchObject({
      status: 'INITIATED',
      reason: null,
      reasonCode: null,
      note: null,
      providerRef: null,
      sentToProvider: false,
      payment: null,
      otherRefunds: [],
    });
    expect(JSON.stringify(res.body)).not.toContain('driving:');
  });

  it('lists at most 20 other refunds, newest first, and never the refund itself', async () => {
    const order = await prisma.order.findUniqueOrThrow({
      where: { id: orderCId },
    });
    const res = await get(crowdedId).expect(200);
    expect(order.id).toBe(orderCId);
    expect(res.body.otherRefunds).toHaveLength(20);
    const ids = res.body.otherRefunds.map((r: { id: string }) => r.id);
    expect(ids).not.toContain(crowdedId);
    expect(ids[0]).toBe(crowdedNewestSiblingId);
    const dates = res.body.otherRefunds.map((r: { createdAt: string }) =>
      Date.parse(r.createdAt),
    );
    expect([...dates].sort((x, y) => y - x)).toEqual(dates);
  });

  it('does not find a refund by its internal placeholder', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/admin/refunds?q=driving')
      .set('Authorization', auth)
      .expect(200);
    const ids = res.body.items.map((r: { id: string }) => r.id);
    expect(ids).not.toContain(pendingId);
  });

  it('returns nothing secret', async () => {
    const res = await get(settledId).expect(200);
    const text = JSON.stringify(res.body);
    for (const secret of [
      'secret-txn',
      'secret-refund-key',
      'secret-claim',
      'secret-payment-key',
      'secret-url',
      'secret-access',
      'secret-raw',
    ]) {
      expect(text).not.toContain(secret);
    }
    for (const key of [
      'transactionReference',
      'idempotencyKey',
      'settlementClaim',
      'rawEvent',
      'authorizationUrl',
      'accessCode',
      'paymentId',
    ]) {
      expect(res.body).not.toHaveProperty(key);
    }
    expect(res.body.payment).not.toHaveProperty('rawEvent');
    expect(res.body.payment).not.toHaveProperty('idempotencyKey');
  });

  it('answers 404 for an unknown id, with no detail of what exists', async () => {
    const res = await get('does-not-exist').expect(404);
    expect(res.body.message).toBe('Refund not found');
    expect(JSON.stringify(res.body)).not.toContain(tag);
    // A NUL byte is refused by the global pipe (TTW-373); other impossible ids stay 404 here.
    await get('%00').expect(400);
    await get('a%20b').expect(404);
  });

  it('writes nothing', async () => {
    const before = await prisma.refund.findMany({
      where: { orderId: { in: orderIds } },
      orderBy: { id: 'asc' },
    });
    await get(settledId).expect(200);
    await get(pendingId).expect(200);
    const after = await prisma.refund.findMany({
      where: { orderId: { in: orderIds } },
      orderBy: { id: 'asc' },
    });
    expect(after).toEqual(before);
  });

  it('needs the "See orders" right, a signed-in admin, and not a customer', async () => {
    await request(app.getHttpServer())
      .get(`/v1/admin/refunds/${settledId}`)
      .expect(401);
    await get(settledId, customerAuth).expect(403);

    const role = await prisma.adminRole.create({
      data: {
        name: `${tag} no-orders`,
        permissions: { create: [{ permission: 'catalog.manage' }] },
      },
    });
    roleIds.push(role.id);
    const withoutRight = await signInAdmin(
      role.id,
      `${tag}-no-orders@example.com`,
    );
    await get(settledId, withoutRight).expect(403);
  });
});
