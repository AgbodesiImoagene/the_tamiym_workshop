import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import {
  closeE2eApp,
  createE2eApp,
  resetAuthIpRateLimits,
} from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { UserRole, UserStatus } from '../src/generated/prisma/client';
import { TokenType } from '../src/generated/prisma/enums';
import { hashAuthToken, mintAuthToken } from '../src/auth/auth-token.crypto';
import { AuthSurface } from '../src/generated/prisma/enums';

const PASSWORD = 'Str0ng!Passw0rd';
const RUN = `ttw379-${Date.now()}`;

/** Every key of a JSON value, at any depth. */
function allKeys(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v) => allKeys(v, out));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      allKeys(v, out);
    }
  }
  return out;
}

/**
 * TTW-379: no route returns a user's password or its hash. Real Postgres/Redis, production
 * module graph, real HTTP. Each response is checked for forbidden keys and for any bcrypt hash
 * or the clear password anywhere in the body.
 */
describe('No password or hash in API responses (TTW-379)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const userIds: string[] = [];
  const emails: string[] = [];
  let customer: { id: string; email: string; token: string; refresh: string };
  let admin: { id: string; token: string };

  /** Fields that say a password exists without being one. Everything else with "password" fails. */
  const SAFE_KEYS = new Set(['hasPassword']);
  /** bcrypt, argon2 and scrypt hash shapes. */
  const HASH_SHAPE = /\$2[aby]\$\d\d\$|\$argon2(id|i|d)\$|\$scrypt\$/;

  async function expectClean(
    label: string,
    res: request.Response,
    status = 200,
  ) {
    // A refused call proves nothing: each route must really answer.
    expect([label, res.status]).toEqual([label, status]);
    const text = JSON.stringify(res.body ?? {}) + (res.text ?? '');
    const bad = allKeys(res.body).filter(
      (k) => /password/i.test(k) && !SAFE_KEYS.has(k),
    );
    expect([label, bad]).toEqual([label, []]);
    expect([label, HASH_SHAPE.test(text)]).toEqual([label, false]);
    expect([label, text.includes(PASSWORD)]).toEqual([label, false]);
    // Whatever the format, the stored hash of any test user must not appear.
    const stored = await prisma.user.findMany({
      where: { OR: [{ id: { in: userIds } }, { email: { in: emails } }] },
      select: { passwordHash: true },
    });
    for (const { passwordHash } of stored) {
      if (passwordHash) {
        expect([label, text.includes(passwordHash)]).toEqual([label, false]);
      }
    }
  }

  async function makeUser(label: string, role: UserRole) {
    const email = `${RUN}-${label}@example.com`;
    emails.push(email);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role,
        ...(role === UserRole.ADMIN
          ? { adminRoleId: SUPER_ADMIN_ROLE_ID }
          : {}),
        status: UserStatus.ACTIVE,
        firstName: 'Test',
        lastName: label,
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
    return { id: user.id, email };
  }

  const get = (path: string, token: string) =>
    request(app.getHttpServer())
      .get(path)
      .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    await resetAuthIpRateLimits();

    const c = await makeUser('customer', UserRole.CUSTOMER);
    // The HTTP login of a customer answers with cookies; the service call gives the tokens.
    const login = await authService.login(
      { email: c.email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    if (isMfaChallengeResponse(login)) throw new Error('unexpected MFA');
    customer = {
      ...c,
      token: login.access_token,
      refresh: login.refresh_token,
    };
    await expectClean(
      'POST /auth/login',
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ email: c.email, password: PASSWORD }),
    );

    const a = await makeUser('admin', UserRole.ADMIN);
    const challenge = await authService.login(
      { email: a.email, password: PASSWORD },
      AuthSurface.ADMIN,
    );
    if (!isMfaChallengeResponse(challenge)) throw new Error('expected MFA');
    const enrol = await authService.adminMfaEnrollStart(challenge.mfa_token);
    const session = await authService.adminMfaEnrollConfirm(
      challenge.mfa_token,
      generateTotpCode(enrol.secret),
    );
    admin = { id: a.id, token: session.access_token };
  });

  beforeEach(async () => {
    await resetAuthIpRateLimits();
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.privacyRequest
        .deleteMany({ where: { userId: { in: userIds } } })
        .catch(() => undefined);
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: userIds } },
      });
      await prisma.user.deleteMany({
        where: { OR: [{ id: { in: userIds } }, { email: { in: emails } }] },
      });
    }
    await closeE2eApp(app);
  });

  it('customer routes that return a user are clean', async () => {
    await expectClean('GET /auth/me', await get('/v1/auth/me', customer.token));
    await expectClean(
      'GET /users/profile',
      await get('/v1/users/profile', customer.token),
    );
    await expectClean(
      'GET /auth/sessions',
      await get('/v1/auth/sessions', customer.token),
    );
    await expectClean(
      'PUT /users/profile',
      await request(app.getHttpServer())
        .put('/v1/users/profile')
        .set('Authorization', `Bearer ${customer.token}`)
        .send({ firstName: 'Renamed' }),
    );
    await expectClean(
      'POST /auth/refresh',
      await request(app.getHttpServer())
        .post('/v1/auth/refresh')
        .send({ refresh_token: customer.refresh }),
    );
  });

  it('registration and password flows do not echo credentials', async () => {
    const email = `${RUN}-new@example.com`;
    emails.push(email);
    await expectClean(
      'POST /auth/register',
      await request(app.getHttpServer()).post('/v1/auth/register').send({
        email,
        password: PASSWORD,
        firstName: 'New',
        lastName: 'User',
      }),
      201,
    );
    await expectClean(
      'POST /auth/forgot-password',
      await request(app.getHttpServer())
        .post('/v1/auth/forgot-password')
        .send({ email: customer.email }),
    );
  });

  it('the personal data export is clean', async () => {
    const created = await request(app.getHttpServer())
      .post('/v1/privacy/export')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ password: PASSWORD });
    // The export body carries the password only in the request, never in the answer.
    await expectClean('POST /privacy/export', created, 201);
    const id = created.body.id ?? created.body.requestId;
    if (id) {
      await expectClean(
        'POST /privacy/requests/:id/export',
        await request(app.getHttpServer())
          .post(`/v1/privacy/requests/${id}/export`)
          .set('Authorization', `Bearer ${customer.token}`)
          .send({ password: PASSWORD }),
      );
    }
    expect(id).toBeDefined();
  });

  it('admin routes that return users are clean', async () => {
    for (const path of [
      '/v1/auth/me',
      '/v1/users/profile',
      '/v1/admin/users',
      '/v1/admin/users/page',
      '/v1/admin/users/admins',
      `/v1/admin/users/${customer.id}`,
      '/v1/auth/sessions',
      '/v1/auth/admin/change-email',
    ]) {
      await expectClean(`GET ${path}`, await get(path, admin.token));
    }
  });

  it('the admin login challenge is clean', async () => {
    const a = await prisma.user.findUniqueOrThrow({ where: { id: admin.id } });
    await expectClean(
      'POST /auth/admin/login',
      await request(app.getHttpServer())
        .post('/v1/auth/admin/login')
        .send({ email: a.email, password: PASSWORD }),
    );
  });

  it('password, verification and reset flows answer without credentials', async () => {
    const changer = await makeUser('changer', UserRole.CUSTOMER);
    const login = await authService.login(
      { email: changer.email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    if (isMfaChallengeResponse(login)) throw new Error('unexpected MFA');
    await expectClean(
      'POST /auth/change-password',
      await request(app.getHttpServer())
        .post('/v1/auth/change-password')
        .set('Authorization', `Bearer ${login.access_token}`)
        .send({ currentPassword: PASSWORD, newPassword: 'N3w!Passw0rd#x' }),
    );

    const mintToken = async (userId: string, tokenType: TokenType) => {
      const raw = mintAuthToken();
      await prisma.authToken.create({
        data: {
          userId,
          tokenType,
          tokenHash: hashAuthToken(raw),
          expiresAt: new Date(Date.now() + 3_600_000),
        },
      });
      return raw;
    };
    await expectClean(
      'POST /auth/verify-email',
      await request(app.getHttpServer())
        .post('/v1/auth/verify-email')
        .send({
          token: await mintToken(customer.id, TokenType.EMAIL_VERIFICATION),
        }),
    );
    const resetter = await makeUser('resetter', UserRole.CUSTOMER);
    await expectClean(
      'POST /auth/reset-password',
      await request(app.getHttpServer())
        .post('/v1/auth/reset-password')
        .send({
          token: await mintToken(resetter.id, TokenType.PASSWORD_RESET),
          newPassword: 'R3set!Passw0rd#x',
        }),
    );
  });

  it('the admin MFA steps answer without credentials', async () => {
    const mfa = await makeUser('mfa', UserRole.ADMIN);
    const post = (path: string, body: Record<string, unknown>) =>
      request(app.getHttpServer()).post(path).send(body);

    const first = await post('/v1/auth/admin/login', {
      email: mfa.email,
      password: PASSWORD,
    });
    await expectClean('POST /auth/admin/login (first)', first);
    const enrolled = await post('/v1/auth/admin/mfa/enroll/start', {
      mfa_token: first.body.mfa_token,
    });
    await expectClean('POST /auth/admin/mfa/enroll/start', enrolled, 200);
    const secret: string = enrolled.body.secret;
    await expectClean(
      'POST /auth/admin/mfa/enroll/confirm',
      await post('/v1/auth/admin/mfa/enroll/confirm', {
        mfa_token: first.body.mfa_token,
        totp: generateTotpCode(secret),
      }),
      200,
    );

    // A fresh challenge for the same admin, answered with a current code.
    const again = await post('/v1/auth/admin/login', {
      email: mfa.email,
      password: PASSWORD,
    });
    await expectClean('POST /auth/admin/login (enrolled)', again);
    const code = generateTotpCode(secret);
    await expectClean(
      'POST /auth/admin/mfa/challenge',
      await post('/v1/auth/admin/mfa/challenge', {
        mfa_token: again.body.mfa_token,
        totp: code,
      }),
    );
  });

  it('the checker itself catches a leak', async () => {
    const leak = (body: unknown, text = '') =>
      ({ body, text, status: 200 }) as request.Response;
    await expect(
      expectClean('key', leak({ user: { passwordHash: '$2b$10$abc' } })),
    ).rejects.toThrow();
    await expect(
      expectClean('argon', leak({ x: 'v' }, '$argon2id$v=19$m=65536')),
    ).rejects.toThrow();
    await expect(expectClean('clear', leak({ x: PASSWORD }))).rejects.toThrow();
    const stored = await prisma.user.findUniqueOrThrow({
      where: { id: customer.id },
      select: { passwordHash: true },
    });
    await expect(
      expectClean('stored', leak({ x: stored.passwordHash })),
    ).rejects.toThrow();
    // A flag that only says a password exists is not a leak.
    await expectClean('flag', leak({ hasPassword: true }));
  });
});
