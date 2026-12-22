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
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

/**
 * TTW-373: a NUL byte in a path, a query value or a body answers 400 on every route, never 500.
 * Real routes of the real application, on real Postgres.
 */
describe('NUL bytes in a request (TTW-373)', () => {
  const tag = `ttw373-${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth = '';
  let userId = '';

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    await resetAuthIpRateLimits();
    const email = `${tag}-admin@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash('TestPassword1!', 4),
        role: UserRole.ADMIN,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
        firstName: 'Nul',
        lastName: 'Admin',
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });
    userId = user.id;
    const authService = app.get(AuthService);
    const challenge = await authService.login(
      { email, password: 'TestPassword1!' },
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
    if (prisma && userId) {
      await prisma.auditLog.deleteMany({ where: { actorUserId: userId } });
      await prisma.authSession.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    await closeE2eApp(app);
  });

  const get = (path: string) =>
    request(app.getHttpServer()).get(path).set('Authorization', auth);

  it.each([
    '/v1/admin/orders/%00',
    '/v1/admin/orders/%00/invoice',
    '/v1/admin/shipments/%00',
    '/v1/admin/refunds/%00',
    '/v1/admin/refunds?q=%00',
    '/v1/admin/orders?q=a%00b',
  ])('GET %s answers 400, not 500', async (path) => {
    const res = await get(path).expect(400);
    expect(JSON.stringify(res.body)).not.toContain('\u0000');
    expect(res.body.message).toMatch(/not allowed/);
  });

  it('refuses a NUL byte in a JSON body, in a value and in a key, on a public route', async () => {
    await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ email: 'a\u0000@b.c', password: 'x' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":"a@b.c","pass\\u0000word":"x"}')
      .expect(400);
  });

  it('leaves valid requests as they were', async () => {
    await get('/v1/admin/orders/nope').expect(404);
    await get('/v1/admin/refunds/a%20b').expect(404);
    await get('/v1/admin/refunds?q=hello').expect(200);
    await get('/v1/admin/orders?limit=2').expect(200);
  });
});
