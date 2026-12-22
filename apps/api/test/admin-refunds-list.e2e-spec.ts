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
  RefundReasonCode,
  RefundStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-367: `GET /admin/refunds` lists the refunds of every order so an admin can follow them.
 * Real Postgres and HTTP. The refunds of the test share one `createdAt`, the case that makes an
 * unstable order repeat or skip rows between pages. The customer email carries a unique tag,
 * searched with `q`, so rows of other tests never leak in.
 */
describe('Admin refunds list (TTW-367)', () => {
  const tag = `ttw367-${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth: string;
  let customerAuth: string;
  const userIds: string[] = [];
  const orderIds: string[] = [];
  const refundIdsByStatus = new Map<RefundStatus, string>();
  let settledOrderId = '';

  const roleIds: string[] = [];

  /** An admin whose role holds exactly `permissions`, signed in through MFA. */
  async function adminWith(permissions: string[], label: string) {
    const role = await prisma.adminRole.create({
      data: {
        name: `${tag} ${label}`,
        permissions: {
          create: permissions.map((permission) => ({ permission })),
        },
      },
    });
    roleIds.push(role.id);
    const email = `${tag}-${label}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ADMIN,
        adminRoleId: role.id,
        firstName: 'Limited',
        lastName: label,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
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
    return `Bearer ${session.access_token}`;
  }

  const list = (query: string) =>
    request(app.getHttpServer())
      .get(`/v1/admin/refunds?q=${tag}&${query}`)
      .set('Authorization', auth);

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    const authService = app.get(AuthService);
    await resetAuthIpRateLimits();

    const admin = await prisma.user.create({
      data: {
        email: `${tag}-admin@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ADMIN,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
        firstName: 'Refund',
        lastName: 'Admin',
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(admin.id);
    const challenge = await authService.login(
      { email: admin.email, password: PASSWORD },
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

    const buyer = await prisma.user.create({
      data: {
        email: `${tag}-buyer@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'Refund',
        lastName: 'Buyer',
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(buyer.id);
    const customerSession = await authService.login(
      { email: buyer.email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    if (isMfaChallengeResponse(customerSession)) {
      throw new Error('unexpected MFA for a customer');
    }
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
    const createdAt = new Date('2026-01-01T10:00:00.000Z');
    // The code is in its own column (TTW-369); the text carries none, so only the column can tell it.
    const specs: [RefundStatus, string | null, RefundReasonCode | null][] = [
      [RefundStatus.INITIATED, null, null],
      [
        RefundStatus.PROCESSING,
        'Customer changed their mind',
        RefundReasonCode.CHANGE_OF_MIND,
      ],
      [RefundStatus.NEEDS_ATTENTION, 'Bank details needed', null],
      [
        RefundStatus.SUCCEEDED,
        'Damaged in transit',
        RefundReasonCode.DEFECT_OR_NOT_AS_DESCRIBED,
      ],
      [RefundStatus.FAILED, 'Provider rejected it', null],
    ];
    for (const [status, reason, reasonCode] of specs) {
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
      const refund = await prisma.refund.create({
        data: {
          orderId: order.id,
          status,
          amount: 250.5,
          currency: 'NGN',
          reason,
          reasonCode,
          providerRef: `${tag}-ref-${status}`,
          transactionReference: `${tag}-secret-txn-${status}`,
          idempotencyKey: `${tag}-secret-key-${status}`,
          createdAt,
        },
      });
      refundIdsByStatus.set(status, refund.id);
      if (status === RefundStatus.SUCCEEDED) {
        settledOrderId = order.id;
        await prisma.refundSettlementClaim.create({
          data: {
            refundId: refund.id,
            orderId: order.id,
            businessKey: `refund.processed:${tag}`,
          },
        });
      }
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

  it('returns the shared page shape', async () => {
    const res = await list('limit=2').expect(200);
    expect(res.body).toMatchObject({
      total: 5,
      page: 1,
      limit: 2,
      totalPages: 3,
    });
    expect(res.body.items).toHaveLength(2);
  });

  it('walks every page without a duplicate or a gap, even with one createdAt', async () => {
    const seen: string[] = [];
    for (const page of [1, 2, 3]) {
      const res = await list(`limit=2&page=${page}`).expect(200);
      seen.push(...res.body.items.map((r: { id: string }) => r.id));
    }
    expect(new Set(seen).size).toBe(5);
    expect([...seen].sort()).toEqual([...refundIdsByStatus.values()].sort());
  });

  it('returns no items but the right total past the last page', async () => {
    const res = await list('limit=2&page=9').expect(200);
    expect(res.body.items).toEqual([]);
    expect(res.body).toMatchObject({ total: 5, page: 9, totalPages: 3 });
  });

  it('shows refunds that are not settled, with their note, not only the succeeded ones', async () => {
    const res = await list('limit=50').expect(200);
    const byStatus = new Map(
      res.body.items.map((r: { status: string }) => [r.status, r]),
    );
    expect([...byStatus.keys()].sort()).toEqual(
      [
        'FAILED',
        'INITIATED',
        'NEEDS_ATTENTION',
        'PROCESSING',
        'SUCCEEDED',
      ].sort(),
    );
    expect(byStatus.get('PROCESSING')).toMatchObject({
      reason: 'Customer changed their mind',
    });
    expect(byStatus.get('INITIATED')).toMatchObject({ reason: null });
  });

  it('filters by status on the server', async () => {
    const failed = await list('status=FAILED').expect(200);
    expect(failed.body.total).toBe(1);
    expect(failed.body.items[0].status).toBe('FAILED');
  });

  it('"open" returns only the refunds still in flight', async () => {
    const res = await list('status=open').expect(200);
    expect(res.body.total).toBe(3);
    expect(
      res.body.items.map((r: { status: string }) => r.status).sort(),
    ).toEqual(['INITIATED', 'NEEDS_ATTENTION', 'PROCESSING']);
  });

  it('searches by order id, provider reference and customer email', async () => {
    const byOrder = await request(app.getHttpServer())
      .get(`/v1/admin/refunds?q=${settledOrderId}`)
      .set('Authorization', auth)
      .expect(200);
    expect(byOrder.body.total).toBe(1);
    expect(byOrder.body.items[0].orderId).toBe(settledOrderId);

    const byRef = await request(app.getHttpServer())
      .get(`/v1/admin/refunds?q=${tag}-ref-FAILED`)
      .set('Authorization', auth)
      .expect(200);
    expect(byRef.body.total).toBe(1);

    const byEmail = await request(app.getHttpServer())
      .get(`/v1/admin/refunds?q=${tag}-buyer@`)
      .set('Authorization', auth)
      .expect(200);
    expect(byEmail.body.total).toBe(5);

    // TTW-372: a full name finds the customer, in either order, and a wrong half finds nothing.
    for (const name of ['Refund Buyer', 'refund   buyer', 'Buyer Refund']) {
      const byName = await request(app.getHttpServer())
        .get(`/v1/admin/refunds`)
        .query({ q: name, limit: 50 })
        .set('Authorization', auth)
        .expect(200);
      expect(
        byName.body.items.filter(
          (r: { customer: { email: string } }) =>
            r.customer.email === `${tag}-buyer@example.com`,
        ),
      ).toHaveLength(5);
    }
    const wrongHalf = await request(app.getHttpServer())
      .get(`/v1/admin/refunds`)
      .query({ q: `Refund ${tag}-nobody` })
      .set('Authorization', auth)
      .expect(200);
    expect(wrongHalf.body.total).toBe(0);

    const none = await request(app.getHttpServer())
      .get(`/v1/admin/refunds?q=${tag}-nobody@`)
      .set('Authorization', auth)
      .expect(200);
    expect(none.body).toMatchObject({ total: 0, items: [] });
  });

  it('returns an explicit row: decimal amount, customer, settled date, nothing secret', async () => {
    const res = await list('status=SUCCEEDED').expect(200);
    const row = res.body.items[0];
    expect(row).toMatchObject({
      id: refundIdsByStatus.get(RefundStatus.SUCCEEDED),
      orderId: settledOrderId,
      status: 'SUCCEEDED',
      amount: '250.5',
      currency: 'NGN',
      reason: 'Damaged in transit',
      providerRef: `${tag}-ref-SUCCEEDED`,
      customer: {
        email: `${tag}-buyer@example.com`,
        firstName: 'Refund',
        lastName: 'Buyer',
      },
    });
    expect(typeof row.settledAt).toBe('string');
    expect(typeof row.createdAt).toBe('string');
    expect(typeof row.updatedAt).toBe('string');
    const notSettled = await list('status=PROCESSING').expect(200);
    expect(notSettled.body.items[0].settledAt).toBeNull();

    const text = JSON.stringify(res.body);
    expect(text).not.toContain('secret-txn');
    expect(text).not.toContain('secret-key');
    expect(row).not.toHaveProperty('transactionReference');
    expect(row).not.toHaveProperty('idempotencyKey');
    expect(row).not.toHaveProperty('paymentId');
  });

  it('shows the code of the column, and filters on it on the server (TTW-369)', async () => {
    const all = await list('').expect(200);
    const byStatus = new Map(
      (all.body.items as { status: string; reasonCode: string | null }[]).map(
        (r) => [r.status, r.reasonCode],
      ),
    );
    expect(byStatus.get('PROCESSING')).toBe('CHANGE_OF_MIND');
    expect(byStatus.get('SUCCEEDED')).toBe('DEFECT_OR_NOT_AS_DESCRIBED');
    expect(byStatus.get('FAILED')).toBeNull();

    const one = await list('reasonCode=CHANGE_OF_MIND').expect(200);
    expect(one.body.total).toBe(1);
    expect(one.body.items[0].id).toBe(
      refundIdsByStatus.get(RefundStatus.PROCESSING),
    );
    const none = await list('reasonCode=ADMIN_GOODWILL').expect(200);
    expect(none.body.total).toBe(0);
    const both = await list(
      'reasonCode=DEFECT_OR_NOT_AS_DESCRIBED&status=FAILED',
    ).expect(200);
    expect(both.body.total).toBe(0);
  });

  it('flags the refunds that are stuck, and filters on them (TTW-370)', async () => {
    // The seeded refunds are from January: a refund in flight is old enough, one needing attention is stuck anyway.
    const all = await list('').expect(200);
    const stuckByStatus = new Map(
      (all.body.items as { status: string; stuck: boolean }[]).map((r) => [
        r.status,
        r.stuck,
      ]),
    );
    expect(stuckByStatus.get('INITIATED')).toBe(true);
    expect(stuckByStatus.get('PROCESSING')).toBe(true);
    expect(stuckByStatus.get('NEEDS_ATTENTION')).toBe(true);
    expect(stuckByStatus.get('SUCCEEDED')).toBe(false);
    expect(stuckByStatus.get('FAILED')).toBe(false);

    const stuck = await list('status=stuck').expect(200);
    expect(stuck.body.total).toBe(3);
    expect(
      (stuck.body.items as { stuck: boolean }[]).every((r) => r.stuck),
    ).toBe(true);
    expect(
      stuck.body.items.map((r: { status: string }) => r.status).sort(),
    ).toEqual(['INITIATED', 'NEEDS_ATTENTION', 'PROCESSING']);
  });

  it('refuses an unknown reason code with 400', async () => {
    await list('reasonCode=MADE_UP').expect(400);
  });

  it('refuses a bad page, limit or status with 400', async () => {
    await list('limit=51').expect(400);
    await list('limit=0').expect(400);
    await list('page=0').expect(400);
    await list('status=nope').expect(400);
  });

  it('does not write anything', async () => {
    const before = await prisma.refund.count({
      where: { orderId: { in: orderIds } },
    });
    await list('limit=50').expect(200);
    const after = await prisma.refund.count({
      where: { orderId: { in: orderIds } },
    });
    expect(after).toBe(before);
  });

  it('needs the "See orders" right: an admin without it gets 403, one with only it gets 200', async () => {
    const withoutRight = await adminWith(['catalog.manage'], 'no-orders');
    await request(app.getHttpServer())
      .get('/v1/admin/refunds')
      .set('Authorization', withoutRight)
      .expect(403);

    // `orders.refund` alone does not open the list either: it needs "See orders" to use the screens.
    const refundOnly = await adminWith(['orders.refund'], 'refund-only');
    await request(app.getHttpServer())
      .get('/v1/admin/refunds')
      .set('Authorization', refundOnly)
      .expect(403);

    const viewOnly = await adminWith(['orders.view'], 'view-only');
    const res = await request(app.getHttpServer())
      .get(`/v1/admin/refunds?q=${tag}`)
      .set('Authorization', viewOnly)
      .expect(200);
    expect(res.body.total).toBe(5);
  });

  it('needs a signed-in admin: 401 without a session, 403 for a customer', async () => {
    await request(app.getHttpServer()).get('/v1/admin/refunds').expect(401);
    await request(app.getHttpServer())
      .get('/v1/admin/refunds')
      .set('Authorization', customerAuth)
      .expect(403);
  });
});
