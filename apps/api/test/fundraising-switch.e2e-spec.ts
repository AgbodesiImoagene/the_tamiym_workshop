import { INestApplication } from '@nestjs/common';
import {
  AuthSurface,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';

/**
 * TTW-360: with FUNDRAISING_ENABLED=false the campaign, fundraiser and payout routes answer 404
 * (real AppModule wiring), and the rest of the API keeps working. The switch is read at each
 * request, so one app serves both states.
 */
describe('Fundraising switch (e2e, TTW-360)', () => {
  let app: INestApplication<App>;
  const original = process.env.FUNDRAISING_ENABLED;

  let auth: string;
  let userId: string;
  let adminAuth: string;
  let adminId: string;
  const password = 'Switch-Test-1!';

  beforeAll(async () => {
    app = await createE2eApp();
    const prisma = app.get(PrismaService);
    const user = await prisma.user.create({
      data: {
        email: `t360-${Date.now()}@example.com`,
        passwordHash: await bcrypt.hash(password, 4),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'T360',
        lastName: 'Switch',
        emailVerifiedAt: new Date(),
      },
    });
    userId = user.id;
    const session = await app
      .get(AuthService)
      .login({ email: user.email, password }, AuthSurface.CUSTOMER);
    auth = `Bearer ${(session as { access_token: string }).access_token}`;

    const admin = await prisma.user.create({
      data: {
        email: `t360-admin-${Date.now()}@example.com`,
        passwordHash: await bcrypt.hash(password, 4),
        role: UserRole.ADMIN,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
        status: UserStatus.ACTIVE,
        firstName: 'T360',
        lastName: 'Admin',
        emailVerifiedAt: new Date(),
      },
    });
    adminId = admin.id;
    const authService = app.get(AuthService);
    const challenge = await authService.login(
      { email: admin.email, password },
      AuthSurface.ADMIN,
    );
    if (!isMfaChallengeResponse(challenge)) throw new Error('expected MFA');
    const enrollment = await authService.adminMfaEnrollStart(
      challenge.mfa_token,
    );
    const adminSession = await authService.adminMfaEnrollConfirm(
      challenge.mfa_token,
      generateTotpCode(enrollment.secret),
    );
    adminAuth = `Bearer ${adminSession.access_token}`;
  });

  afterAll(async () => {
    if (original === undefined) delete process.env.FUNDRAISING_ENABLED;
    else process.env.FUNDRAISING_ENABLED = original;
    if (app) {
      const users = app.get(PrismaService).user;
      await users.deleteMany({ where: { id: userId } });
      // The export leaves an audit row that keeps its author, so the admin cannot be deleted:
      // take the super-admin role back instead, for the shared test database.
      await users.update({
        where: { id: adminId },
        data: { adminRoleId: null, status: UserStatus.SUSPENDED },
      });
    }
    await closeE2eApp(app);
  });

  const off = ['GET /v1/public/fundraisers'];

  it.each(off)('%s answers 404 when the switch is off', async (route) => {
    process.env.FUNDRAISING_ENABLED = 'false';
    const [, path] = route.split(' ');
    await request(app.getHttpServer()).get(path).expect(404);
  });

  it.each(['/v1/banks', '/v1/campaigns', '/v1/payout-profiles'])(
    'answers 404 to a signed-in customer on %s when the switch is off',
    async (path) => {
      process.env.FUNDRAISING_ENABLED = 'false';
      const res = await request(app.getHttpServer())
        .get(path)
        .set('Authorization', auth)
        .expect(404);
      expect((res.body as { message: string }).message).toBe('Not Found');
    },
  );

  it.each([
    '/v1/admin/campaigns',
    '/v1/admin/campaigns/options',
    '/v1/admin/payout-runs',
    '/v1/admin/organiser/applications',
    '/v1/admin/analytics/payouts',
    '/v1/admin/analytics/money-metrics',
    '/v1/admin/analytics/campaigns/any-id/snapshot',
    '/v1/admin/analytics/drilldowns/payouts',
    '/v1/admin/analytics/export?entity=campaigns',
  ])(
    'answers 404 to a super admin on %s when the switch is off',
    async (path) => {
      process.env.FUNDRAISING_ENABLED = 'false';
      const res = await request(app.getHttpServer())
        .get(path)
        .set('Authorization', adminAuth)
        .expect(404);
      expect((res.body as { message: string }).message).toBe('Not Found');
    },
  );

  // The routes that move money. The message tells the guard apart from a service's own 404.
  it.each([
    '/v1/admin/campaigns/any-id/payouts',
    '/v1/admin/campaigns/any-id/payouts/manual-adjustment',
    '/v1/admin/payouts/any-id/approve-manual',
  ])(
    'answers 404 to a super admin on POST %s when the switch is off',
    async (path) => {
      process.env.FUNDRAISING_ENABLED = 'false';
      const res = await request(app.getHttpServer())
        .post(path)
        .set('Authorization', adminAuth)
        .send({})
        .expect(404);
      expect((res.body as { message: string }).message).toBe('Not Found');
    },
  );

  it('answers 404 to a super admin on the payout profile status when the switch is off', async () => {
    process.env.FUNDRAISING_ENABLED = 'false';
    const res = await request(app.getHttpServer())
      .patch('/v1/admin/payout-profiles/any-id/status')
      .set('Authorization', adminAuth)
      .send({})
      .expect(404);
    expect((res.body as { message: string }).message).toBe('Not Found');
  });

  it.each([
    '/v1/admin/analytics/overview',
    '/v1/admin/analytics/export?entity=orders',
  ])(
    'still serves %s to a super admin when the switch is off',
    async (path) => {
      process.env.FUNDRAISING_ENABLED = 'false';
      await request(app.getHttpServer())
        .get(path)
        .set('Authorization', adminAuth)
        .expect(200);
    },
  );

  it('answers 404 on the organiser application to a signed-in customer', async () => {
    process.env.FUNDRAISING_ENABLED = 'false';
    await request(app.getHttpServer())
      .get('/v1/organiser/applications/status')
      .set('Authorization', auth)
      .expect(404);
  });

  it('keeps the public catalogue working when the switch is off', async () => {
    process.env.FUNDRAISING_ENABLED = 'false';
    await request(app.getHttpServer()).get('/v1/products').expect(200);
  });

  it('serves the public fundraiser list again when the switch is on', async () => {
    process.env.FUNDRAISING_ENABLED = 'true';
    await request(app.getHttpServer())
      .get('/v1/public/fundraisers')
      .expect(200);
  });
});
