import { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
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
import { AuthTokenCleanupService } from '../src/auth/auth-token-cleanup.service';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AdminMfaService } from '../src/auth/admin-mfa.service';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { UserRole, UserStatus } from '../src/generated/prisma/client';
import { AuthSurface } from '../src/generated/prisma/enums';
import {
  JOB_ADMIN_EMAIL_CHANGE_EMAIL,
  JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL,
  MAIL_QUEUE_NAME,
} from '../src/constants';

const PASSWORD = 'Str0ng!Passw0rd';
const GENERIC_CODE = 'INVALID_EMAIL_CHANGE_LINK';

interface TestAdmin {
  id: string;
  email: string;
  accessToken: string;
  totpSecret: string;
}

/**
 * TTW-351: an admin changes their own sign-in email. Real Postgres and Redis, the production
 * module graph, real HTTP. The mail queue's `add` is spied on (the worker does not run under
 * NODE_ENV=test), so the emailed link is read from the queued job.
 */
describe('Admin email change (TTW-351)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  let mailAdd: jest.SpyInstance;
  const createdEmails: string[] = [];
  const createdUserIds: string[] = [];
  let counter = 0;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    const mailQueue = app.get<Queue>(getQueueToken(MAIL_QUEUE_NAME), {
      strict: false,
    });
    mailAdd = jest.spyOn(mailQueue, 'add');
  });

  beforeEach(async () => {
    await resetAuthIpRateLimits();
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: {
          OR: [
            { id: { in: createdUserIds } },
            { email: { in: createdEmails } },
          ],
        },
      });
    }
    await closeE2eApp(app);
  });

  function freshEmail(label = 'admin'): string {
    counter += 1;
    const email = `ttw351-${label}-${Date.now()}-${counter}@example.com`;
    createdEmails.push(email);
    return email;
  }

  async function createAdmin(): Promise<TestAdmin> {
    const email = freshEmail();
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ADMIN,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
        status: UserStatus.ACTIVE,
        firstName: 'Ada',
        lastName: 'Admin',
        emailVerifiedAt: new Date(),
      },
    });
    createdUserIds.push(user.id);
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
    return {
      id: user.id,
      email,
      accessToken: session.access_token,
      totpSecret: enrollment.secret,
    };
  }

  function requestChange(
    admin: TestAdmin,
    newEmail: string,
    overrides: Partial<{ currentPassword: string; totp: string }> = {},
  ) {
    return request(app.getHttpServer())
      .post('/v1/auth/admin/change-email')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        newEmail,
        currentPassword: PASSWORD,
        totp: generateTotpCode(admin.totpSecret),
        ...overrides,
      });
  }

  function confirm(token: string) {
    return request(app.getHttpServer())
      .post('/v1/auth/admin/change-email/confirm')
      .send({ token });
  }

  type MailCall = [string, Record<string, string>];
  const mailCalls = () => mailAdd.mock.calls as MailCall[];

  /** Raw token from the last confirmation mail queued for `to` (URL fragment only). */
  function emailedToken(to: string): string {
    const call = [...mailCalls()]
      .reverse()
      .find(
        ([name, data]) =>
          name === JOB_ADMIN_EMAIL_CHANGE_EMAIL && data.to === to,
      );
    if (!call) throw new Error(`no confirmation mail queued for ${to}`);
    const url = new URL(call[1].confirmUrl);
    expect(url.search).toBe('');
    const token = new URLSearchParams(url.hash.slice(1)).get('token');
    if (!token) throw new Error('no token in the link fragment');
    return token;
  }

  const noticesTo = (to: string) =>
    mailCalls().filter(
      ([name, data]) =>
        name === JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL && data.to === to,
    );

  async function ageRequest(userId: string) {
    await prisma.emailChangeRequest.update({
      where: { userId },
      data: { createdAt: new Date(Date.now() - 10 * 60_000) },
    });
  }

  describe('asking for a change', () => {
    it('answers 401 without a session and 403 to a non-admin', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/admin/change-email')
        .send({ newEmail: freshEmail(), currentPassword: PASSWORD, totp: '1' })
        .expect(401);
      const customer = await prisma.user.create({
        data: {
          email: freshEmail('customer'),
          passwordHash: await bcrypt.hash(PASSWORD, 4),
          role: UserRole.CUSTOMER,
          firstName: 'C',
          lastName: 'C',
        },
      });
      createdUserIds.push(customer.id);
      const session = await authService.login(
        { email: customer.email, password: PASSWORD },
        AuthSurface.CUSTOMER,
      );
      if (isMfaChallengeResponse(session)) throw new Error('unexpected MFA');
      await request(app.getHttpServer())
        .post('/v1/auth/admin/change-email')
        .set('Authorization', `Bearer ${session.access_token}`)
        .send({ newEmail: freshEmail(), currentPassword: PASSWORD, totp: '1' })
        .expect(403);
    });

    it('refuses a wrong password and a wrong authenticator code, and stores and sends nothing', async () => {
      const admin = await createAdmin();
      const target = freshEmail('target');
      const before = mailCalls().length;

      const badPassword = await requestChange(admin, target, {
        currentPassword: 'Wr0ng!Passw0rd',
      }).expect(400);
      expect(badPassword.body.message).toBe('Current password is incorrect');
      const badTotp = await requestChange(admin, target, {
        totp: '000000',
      }).expect(400);
      expect(badTotp.body.message).toBe('The authenticator code is incorrect');

      expect(
        await prisma.emailChangeRequest.count({ where: { userId: admin.id } }),
      ).toBe(0);
      expect(mailCalls().length).toBe(before);
    });

    it('refuses an invalid address and the current address', async () => {
      const admin = await createAdmin();
      await requestChange(admin, 'not-an-email').expect(400);
      await requestChange(admin, admin.email.toUpperCase()).expect(400);
      expect(
        await prisma.emailChangeRequest.count({ where: { userId: admin.id } }),
      ).toBe(0);
    });

    it('stores a pending change, mails the link to the NEW address and a notice to the OLD one, and leaves the account untouched', async () => {
      const admin = await createAdmin();
      const target = freshEmail('target').toUpperCase();
      const res = await requestChange(admin, ` ${target} `).expect(200);
      expect(res.body.message).toEqual(expect.any(String));

      const normalised = target.toLowerCase();
      const row = await prisma.emailChangeRequest.findUniqueOrThrow({
        where: { userId: admin.id },
      });
      expect(row.newEmail).toBe(normalised);
      expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + 50 * 60_000);
      expect(row.expiresAt.getTime()).toBeLessThanOrEqual(
        Date.now() + 61 * 60_000,
      );

      const token = emailedToken(normalised);
      expect(row.tokenHash).not.toBe(token);
      expect(noticesTo(admin.email)).toHaveLength(1);
      expect(noticesTo(admin.email)[0][1].kind).toBe('REQUESTED');
      expect(noticesTo(admin.email)[0][1].newEmailMasked).not.toContain(
        normalised.split('@')[0],
      );

      const user = await prisma.user.findUniqueOrThrow({
        where: { id: admin.id },
      });
      expect(user.email).toBe(admin.email);

      const pending = await request(app.getHttpServer())
        .get('/v1/auth/admin/change-email')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(pending.body.pending.newEmail).toBe(normalised);
      expect(JSON.stringify(pending.body)).not.toContain(token);
    });

    it('treats an address that already has an account exactly like a free one, except that no link is mailed to it', async () => {
      const admin = await createAdmin();
      const adminB = await createAdmin();
      const other = await createAdmin();
      const free = freshEmail('free');
      const before = mailCalls().length;

      const takenRes = await requestChange(admin, other.email).expect(200);
      const freeRes = await requestChange(adminB, free).expect(200);

      // Same body shape, same pending line, same notice to the old address, same cooldown.
      expect(Object.keys(takenRes.body).sort()).toEqual(
        Object.keys(freeRes.body).sort(),
      );
      expect(takenRes.body.message).toBe(freeRes.body.message);
      expect(Date.parse(takenRes.body.expiresAt)).not.toBeNaN();
      for (const who of [admin, adminB]) {
        const pending = await request(app.getHttpServer())
          .get('/v1/auth/admin/change-email')
          .set('Authorization', `Bearer ${who.accessToken}`)
          .expect(200);
        expect(pending.body.pending).not.toBeNull();
        expect(noticesTo(who.email)).toHaveLength(1);
      }
      await requestChange(admin, other.email).expect(429);
      await requestChange(adminB, free).expect(429);

      // The only difference: nothing is mailed to the taken address.
      const linkMails = mailCalls()
        .slice(before)
        .filter(([name]) => name === JOB_ADMIN_EMAIL_CHANGE_EMAIL);
      expect(linkMails.map(([, data]) => data.to)).toEqual([free]);
    });

    it('refuses a second request within a minute, then lets a new one replace the first link', async () => {
      const admin = await createAdmin();
      const first = freshEmail('first');
      const second = freshEmail('second');
      await requestChange(admin, first).expect(200);
      await requestChange(admin, second).expect(429);

      const firstToken = emailedToken(first);
      await ageRequest(admin.id);
      await requestChange(admin, second).expect(200);

      const dead = await confirm(firstToken).expect(400);
      expect(dead.body.code).toBe(GENERIC_CODE);
      await confirm(emailedToken(second)).expect(200);
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: admin.id },
      });
      expect(user.email).toBe(second);
    });

    it('can be cancelled, and the link then does nothing', async () => {
      const admin = await createAdmin();
      const target = freshEmail('target');
      await requestChange(admin, target).expect(200);
      const token = emailedToken(target);
      await request(app.getHttpServer())
        .delete('/v1/auth/admin/change-email')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(
        await prisma.emailChangeRequest.count({ where: { userId: admin.id } }),
      ).toBe(0);
      const res = await confirm(token).expect(400);
      expect(res.body.code).toBe(GENERIC_CODE);
    });
  });

  describe('a pending change does not survive a credential event (TTW-351 review)', () => {
    it('is dead after the admin changes their password', async () => {
      const admin = await createAdmin();
      const target = freshEmail('target');
      await requestChange(admin, target).expect(200);
      const token = emailedToken(target);
      await authService.changePassword(admin.id, PASSWORD, 'Other!Passw0rd1');
      expect(
        await prisma.emailChangeRequest.count({ where: { userId: admin.id } }),
      ).toBe(0);
      const res = await confirm(token).expect(400);
      expect(res.body.code).toBe(GENERIC_CODE);
    });

    it('is dead after another admin resets their two-factor', async () => {
      const admin = await createAdmin();
      const resetter = await createAdmin();
      const target = freshEmail('target');
      await requestChange(admin, target).expect(200);
      const token = emailedToken(target);
      await app
        .get(AdminMfaService)
        .resetMfaForUser(resetter.id, UserRole.ADMIN, admin.id);
      const res = await confirm(token).expect(400);
      expect(res.body.code).toBe(GENERIC_CODE);
    });

    it('is refused for an admin who was suspended meanwhile', async () => {
      const admin = await createAdmin();
      const target = freshEmail('target');
      await requestChange(admin, target).expect(200);
      const token = emailedToken(target);
      await prisma.user.update({
        where: { id: admin.id },
        data: { status: UserStatus.SUSPENDED },
      });
      const res = await confirm(token).expect(400);
      expect(res.body.code).toBe(GENERIC_CODE);
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: admin.id },
      });
      expect(user.email).toBe(admin.email);
    });

    it('answers 200 or 429, never 500, when the same admin asks twice at once', async () => {
      const admin = await createAdmin();
      const results = await Promise.all([
        requestChange(admin, freshEmail('a')),
        requestChange(admin, freshEmail('b')),
      ]);
      const statuses = results.map((r) => r.status).sort();
      expect(statuses.every((s) => s === 200 || s === 429)).toBe(true);
      expect(statuses).toContain(200);
      expect(
        await prisma.emailChangeRequest.count({ where: { userId: admin.id } }),
      ).toBe(1);
    });
  });

  describe('confirming', () => {
    it('changes the email once, ends every session, warns the old address and lets the admin sign in with the new one', async () => {
      const admin = await createAdmin();
      const target = freshEmail('target');
      await requestChange(admin, target).expect(200);
      const token = emailedToken(target);

      await confirm(token).expect(200);

      const user = await prisma.user.findUniqueOrThrow({
        where: { id: admin.id },
      });
      expect(user.email).toBe(target);
      expect(user.emailVerifiedAt).not.toBeNull();
      expect(
        await prisma.emailChangeRequest.count({ where: { userId: admin.id } }),
      ).toBe(0);
      expect(
        await prisma.authSession.count({
          where: { userId: admin.id, revokedAt: null },
        }),
      ).toBe(0);
      const changed = noticesTo(admin.email).filter(
        ([, data]) => data.kind === 'CHANGED',
      );
      expect(changed).toHaveLength(1);

      const replay = await confirm(token).expect(400);
      expect(replay.body.code).toBe(GENERIC_CODE);

      const oldLogin = await request(app.getHttpServer())
        .post('/v1/auth/admin/login')
        .send({ email: admin.email, password: PASSWORD });
      expect(oldLogin.status).toBe(401);
      const newLogin = await request(app.getHttpServer())
        .post('/v1/auth/admin/login')
        .send({ email: target, password: PASSWORD })
        .expect(200);
      expect(newLogin.body.mfa).toBeDefined();

      const audit = await prisma.auditLog.findFirst({
        where: { actorUserId: admin.id, eventName: 'admin.email.changed' },
      });
      expect(audit).not.toBeNull();
      expect(JSON.stringify(audit)).not.toContain(target);
    });

    it('refuses an unknown token and an expired one', async () => {
      const unknown = await confirm('not-a-real-token').expect(400);
      expect(unknown.body.code).toBe(GENERIC_CODE);

      const admin = await createAdmin();
      const target = freshEmail('target');
      await requestChange(admin, target).expect(200);
      const token = emailedToken(target);
      await prisma.emailChangeRequest.update({
        where: { userId: admin.id },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const res = await confirm(token).expect(400);
      expect(res.body.code).toBe(GENERIC_CODE);
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: admin.id },
      });
      expect(user.email).toBe(admin.email);
    });

    it('lets only one of two concurrent confirmations of the same link win', async () => {
      const admin = await createAdmin();
      const target = freshEmail('target');
      await requestChange(admin, target).expect(200);
      const token = emailedToken(target);
      const results = await Promise.all([confirm(token), confirm(token)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
      expect(await prisma.user.count({ where: { email: target } })).toBe(1);
      expect(
        noticesTo(admin.email).filter(([, d]) => d.kind === 'CHANGED'),
      ).toHaveLength(1);
    });

    it('lets only one of two admins who asked for the same address take it', async () => {
      const first = await createAdmin();
      const second = await createAdmin();
      const target = freshEmail('contested');
      await requestChange(first, target).expect(200);
      await requestChange(second, target).expect(200);
      const tokens = mailCalls()
        .filter(
          ([name, data]) =>
            name === JOB_ADMIN_EMAIL_CHANGE_EMAIL && data.to === target,
        )
        .map(([, data]) =>
          new URLSearchParams(new URL(data.confirmUrl).hash.slice(1)).get(
            'token',
          ),
        );
      expect(tokens).toHaveLength(2);
      const results = await Promise.all(
        tokens.map((token) => confirm(token as string)),
      );
      expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
      expect(await prisma.user.count({ where: { email: target } })).toBe(1);
    });

    it('refuses when the address was taken between the request and the click', async () => {
      const admin = await createAdmin();
      const target = freshEmail('target');
      await requestChange(admin, target).expect(200);
      const token = emailedToken(target);
      const taker = await prisma.user.create({
        data: {
          email: target,
          role: UserRole.CUSTOMER,
          firstName: 'T',
          lastName: 'T',
        },
      });
      createdUserIds.push(taker.id);
      const res = await confirm(token).expect(400);
      expect(res.body.code).toBe(GENERIC_CODE);
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: admin.id },
      });
      expect(user.email).toBe(admin.email);
    });
  });

  it('the daily clean-up deletes expired requests and keeps live ones', async () => {
    const expired = await createAdmin();
    const live = await createAdmin();
    await requestChange(expired, freshEmail('a')).expect(200);
    await requestChange(live, freshEmail('b')).expect(200);
    await prisma.emailChangeRequest.update({
      where: { userId: expired.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await app.get(AuthTokenCleanupService).handleExpiredTokensCleanup();
    expect(
      await prisma.emailChangeRequest.count({ where: { userId: expired.id } }),
    ).toBe(0);
    expect(
      await prisma.emailChangeRequest.count({ where: { userId: live.id } }),
    ).toBe(1);
  });
});
