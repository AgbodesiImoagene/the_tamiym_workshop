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
 * TTW-371: `GET /admin/refunds?from=&to=` limits the list to Lagos calendar days (UTC+1, no DST),
 * `to` included. Real Postgres. The refunds sit exactly on the day boundaries.
 */
describe('Admin refunds date filter (TTW-371)', () => {
  const tag = `ttw371-${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth = '';
  const userIds: string[] = [];
  const orderIds: string[] = [];
  const idByLabel = new Map<string, string>();

  // Lagos clock -> UTC instant (Lagos = UTC+1).
  const at: Record<string, string> = {
    'mar09 23:59:59.999': '2026-03-09T22:59:59.999Z',
    'mar10 00:00:00.000': '2026-03-09T23:00:00.000Z',
    'mar10 23:30': '2026-03-10T22:30:00.000Z',
    'mar10 23:59:59.999': '2026-03-10T22:59:59.999Z',
    'mar11 00:00:00.000': '2026-03-10T23:00:00.000Z',
  };

  const list = (query: string) =>
    request(app.getHttpServer())
      .get(`/v1/admin/refunds?q=${tag}&limit=50&${query}`)
      .set('Authorization', auth);
  const labels = (body: { items: { id: string }[] }) => {
    const byId = new Map([...idByLabel].map(([l, id]) => [id, l]));
    return body.items.map((i) => byId.get(i.id)).sort();
  };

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
        firstName: 'Date',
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
        firstName: 'Date',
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
    for (const [label, instant] of Object.entries(at)) {
      const order = await prisma.order.create({
        data: {
          user: { connect: { id: buyer.id } },
          shippingAddress: { connect: { id: address.id } },
          status: OrderStatus.PAID,
          paymentStatus: PaymentStatus.SUCCEEDED,
          currency: 'NGN',
          subtotalAmount: 1000,
          totalAmount: 1000,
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
          status: RefundStatus.SUCCEEDED,
          amount: 100,
          currency: 'NGN',
          providerRef: `${tag}-${label}`,
          idempotencyKey: `${tag}-key-${label}`,
          createdAt: new Date(instant),
        },
      });
      idByLabel.set(label, refund.id);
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

  it('no date means no change', async () => {
    const res = await list('').expect(200);
    expect(res.body.total).toBe(5);
  });

  it('one Lagos day: starts at 00:00 Lagos, ends at 23:59:59.999 Lagos', async () => {
    const res = await list('from=2026-03-10&to=2026-03-10').expect(200);
    expect(labels(res.body)).toEqual(
      ['mar10 00:00:00.000', 'mar10 23:30', 'mar10 23:59:59.999'].sort(),
    );
    expect(res.body.total).toBe(3);
  });

  it('a refund at 23:30 Lagos time on the last day is included, one at 00:00 the next day is not', async () => {
    const res = await list('to=2026-03-10').expect(200);
    expect(labels(res.body)).not.toContain('mar11 00:00:00.000');
    expect(labels(res.body)).toContain('mar10 23:30');
  });

  it('from alone and to alone', async () => {
    const from = await list('from=2026-03-11').expect(200);
    expect(labels(from.body)).toEqual(['mar11 00:00:00.000']);
    const to = await list('to=2026-03-09').expect(200);
    expect(labels(to.body)).toEqual(['mar09 23:59:59.999']);
  });

  it('keeps the total and the pages in step with the range', async () => {
    const res = await request(app.getHttpServer())
      .get(
        `/v1/admin/refunds?q=${tag}&from=2026-03-10&to=2026-03-10&limit=2&page=2`,
      )
      .set('Authorization', auth)
      .expect(200);
    expect(res.body.total).toBe(3);
    expect(res.body.items).toHaveLength(1);
  });

  it('combines with the status filter', async () => {
    const res = await list('from=2026-03-10&status=FAILED').expect(200);
    expect(res.body.total).toBe(0);
  });

  it.each([
    ['the year 9999', 'to=9999-12-31'],
    ['the year 0001', 'from=0001-01-01'],
    ['the year 0050', 'from=0050-01-01'],
    ['the year 0000', 'to=0000-01-01'],
  ])('never answers 500 for %s: a clear 400', async (_n, query) => {
    const res = await list(query);
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.message)).toMatch(/between 2000 and 2100/);
  });

  it('accepts the edges of the allowed years', async () => {
    await list('from=2000-01-01&to=2100-12-31').expect(200);
  });

  it.each([
    ['from after to', 'from=2026-03-11&to=2026-03-10', /on or before/],
    ['a day that does not exist', 'from=2026-02-30', /real days/],
    ['text', 'from=yesterday', /YYYY-MM-DD/],
    ['a date with a time', 'to=2026-03-10T10:00:00Z', /YYYY-MM-DD/],
  ])('refuses %s with 400 and a clear message', async (_n, query, message) => {
    const res = await list(query).expect(400);
    expect(JSON.stringify(res.body.message)).toMatch(message);
  });
});
