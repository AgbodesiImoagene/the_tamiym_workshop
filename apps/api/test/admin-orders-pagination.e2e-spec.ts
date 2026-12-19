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
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-354: `GET /admin/orders` is paginated with the shared contract. Real Postgres and HTTP.
 * Every order of the test shares one `createdAt`, the case that makes an unstable order repeat or
 * skip rows between pages. The customer email carries a unique tag, searched with `q`, so rows
 * of other tests never leak in.
 */
describe('Admin orders pagination (TTW-354)', () => {
  const tag = `ttw354-${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth: string;
  const userIds: string[] = [];
  const orderIds: string[] = [];

  const list = (query: string) =>
    request(app.getHttpServer())
      .get(`/v1/admin/orders?q=${tag}&${query}`)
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
        firstName: 'Paged',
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
        firstName: 'Paged',
        lastName: 'Buyer',
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(buyer.id);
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
    const specs: [OrderStatus, PaymentStatus][] = [
      [OrderStatus.PAID, PaymentStatus.SUCCEEDED],
      [OrderStatus.PAID, PaymentStatus.SUCCEEDED],
      [OrderStatus.PENDING_PAYMENT, PaymentStatus.PENDING],
      [OrderStatus.CANCELLED, PaymentStatus.SUCCEEDED],
      [OrderStatus.PROCESSING, PaymentStatus.FAILED],
    ];
    for (const [status, paymentStatus] of specs) {
      const order = await prisma.order.create({
        data: {
          user: { connect: { id: buyer.id } },
          shippingAddress: { connect: { id: address.id } },
          status,
          paymentStatus,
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
      seen.push(...res.body.items.map((o: { id: string }) => o.id));
    }
    expect(new Set(seen).size).toBe(5);
    expect([...seen].sort()).toEqual([...orderIds].sort());
  });

  it('returns no items but the right total past the last page', async () => {
    const res = await list('limit=2&page=9').expect(200);
    expect(res.body.items).toEqual([]);
    expect(res.body).toMatchObject({ total: 5, page: 9, totalPages: 3 });
  });

  it('filters by status and by payment on the server', async () => {
    const paid = await list('status=PAID').expect(200);
    expect(paid.body.total).toBe(2);
    const attention = await list('payment=attention').expect(200);
    expect(attention.body.total).toBe(2);
    const failed = await list('payment=FAILED').expect(200);
    expect(failed.body.total).toBe(1);
  });

  it('keeps the overview predicate: payment not succeeded, awaiting payment or cancelled', async () => {
    const res = await list('intervention=true').expect(200);
    expect(res.body.total).toBe(3);
  });

  it('refuses a bad page, limit or filter with 400', async () => {
    await list('limit=51').expect(400);
    await list('limit=0').expect(400);
    await list('page=0').expect(400);
    await list('payment=nope').expect(400);
    await list('status=nope').expect(400);
  });

  it('still needs a signed-in admin', async () => {
    await request(app.getHttpServer()).get('/v1/admin/orders').expect(401);
  });
});
