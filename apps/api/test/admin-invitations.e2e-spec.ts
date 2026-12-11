import { INestApplication, Logger } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import request from 'supertest';
import type { Response } from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import {
  closeE2eApp,
  createE2eApp,
  resetAuthIpRateLimits,
} from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { AuthTokenCleanupService } from '../src/auth/auth-token-cleanup.service';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import {
  ADMIN_MANAGER_ROLE_ID,
  SUPER_ADMIN_ROLE_ID,
} from '../src/auth/admin-permissions';
import { UserRole, UserStatus } from '../src/generated/prisma/client';
import { AuthSurface } from '../src/generated/prisma/enums';
import {
  ADMIN_INVITATION_MAX_PENDING,
  ADMIN_INVITATION_THROTTLE_LIMIT,
  AUTH_RATE_LIMIT_BUCKETS,
  JOB_ADMIN_INVITATION_ACCEPTED_EMAIL,
  JOB_ADMIN_INVITATION_EMAIL,
  MAIL_QUEUE_NAME,
} from '../src/constants';

const ADMIN_ORIGIN = 'http://localhost:3003';
const ADMIN_ACCESS_COOKIE = 'ttw_admin_access';
const ADMIN_REFRESH_COOKIE = 'ttw_admin_refresh';
const ADMIN_CSRF_COOKIE = 'ttw_admin_csrf';
const PASSWORD = 'Str0ng!Passw0rd';
const GENERIC_CODE = 'INVALID_ADMIN_INVITATION';

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * TTW-315: invite a new admin by email. Real Postgres and Redis, the production module graph,
 * real HTTP. The mail queue's `add` is spied on (the worker does not run under NODE_ENV=test), so
 * the emailed link is read from the queued job exactly as Playwright does.
 */
describe('Admin invitations (TTW-315)', () => {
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

  // The accept route has a small per-IP budget and every test here uses the same address.
  beforeEach(async () => {
    await resetAuthIpRateLimits();
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.adminInvitation.deleteMany({
        where: { email: { in: createdEmails } },
      });
      await prisma.adminInvitation.deleteMany({
        where: { email: { startsWith: 'ttw315-filler-' } },
      });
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

  function freshEmail(label = 'invitee'): string {
    counter += 1;
    const email = `ttw315-${label}-${Date.now()}-${counter}@example.com`;
    createdEmails.push(email);
    return email;
  }

  /** An ADMIN with a live session (password, TOTP enrolment, session), as the admin console does. */
  async function createAdmin(
    adminRoleId: string = SUPER_ADMIN_ROLE_ID,
  ): Promise<{
    id: string;
    email: string;
    accessToken: string;
    refreshToken: string;
  }> {
    const email = freshEmail('admin');
    const passwordHash = await bcrypt.hash(PASSWORD, 4);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        role: UserRole.ADMIN,
        adminRoleId,
        status: UserStatus.ACTIVE,
        firstName: 'Inviter',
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
      refreshToken: session.refresh_token,
    };
  }

  const body = (email: string) => ({
    email,
    firstName: 'Nia',
    lastName: 'Okoro',
    reason: 'Joins the support rota',
    adminRoleId: ADMIN_MANAGER_ROLE_ID,
  });

  function invite(admin: { accessToken: string }, email: string) {
    return request(app.getHttpServer())
      .post('/v1/admin/admin-invitations')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send(body(email));
  }

  function accept(token: string, password = PASSWORD) {
    return request(app.getHttpServer())
      .post('/v1/auth/admin/accept-invitation')
      .send({ token, password });
  }

  /** Raw token from the last invitation mail queued for `email` (read from the URL fragment). */
  function emailedToken(email: string): string {
    const calls = mailAdd.mock.calls as Array<
      [string, { to: string; inviteUrl?: string }]
    >;
    const call = [...calls]
      .reverse()
      .find(
        ([name, data]) =>
          name === JOB_ADMIN_INVITATION_EMAIL && data.to === email,
      );
    if (!call) throw new Error(`no invitation mail queued for ${email}`);
    const url = new URL(call[1].inviteUrl as string);
    expect(url.search).toBe('');
    const token = new URLSearchParams(url.hash.slice(1)).get('token');
    if (!token) throw new Error('no token in the link fragment');
    return token;
  }

  async function inviteAndGetToken(
    admin: { accessToken: string },
    email: string,
  ): Promise<string> {
    await invite(admin, email).expect(201);
    return emailedToken(email);
  }

  /** Make the pending invitation old enough to be resent (past the cooldown). */
  async function ageInvitation(email: string) {
    await prisma.adminInvitation.update({
      where: { email },
      data: { createdAt: new Date(Date.now() - 10 * 60_000) },
    });
  }

  const usersWithEmail = (email: string) =>
    prisma.user.findMany({ where: { email } });

  function expectGeneric(res: Response) {
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(GENERIC_CODE);
  }

  describe('creating, listing and revoking', () => {
    it('answers 401 without a session and 403 to a non-admin', async () => {
      await request(app.getHttpServer())
        .post('/v1/admin/admin-invitations')
        .send(body(freshEmail()))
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
        .post('/v1/admin/admin-invitations')
        .set('Authorization', `Bearer ${session.access_token}`)
        .send(body(freshEmail()))
        .expect(403);
    });

    it('creates an invitation that is stored as a digest, listed without any secret, and revocable', async () => {
      const admin = await createAdmin();
      const email = freshEmail();

      const created = await invite(admin, email).expect(201);
      const token = emailedToken(email);
      expect(JSON.stringify(created.body)).not.toContain(token);
      expect(JSON.stringify(created.body)).not.toContain(sha256(token));

      const rows = await prisma.$queryRaw<Record<string, unknown>[]>`
        SELECT * FROM "admin_invitations" WHERE "email" = ${email}`;
      expect(rows).toHaveLength(1);
      const values = Object.values(rows[0]);
      expect(values).not.toContain(token);
      expect(values).toContain(sha256(token));
      const ttl = (rows[0].expiresAt as Date).getTime() - Date.now();
      expect(ttl).toBeGreaterThan(3 * 24 * 3600_000 - 60_000);
      expect(ttl).toBeLessThanOrEqual(3 * 24 * 3600_000);

      const list = await request(app.getHttpServer())
        .get('/v1/admin/admin-invitations')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      const listed = (list.body as Array<{ id: string; email: string }>).find(
        (i) => i.email === email,
      );
      expect(listed).toBeDefined();
      expect(JSON.stringify(list.body)).not.toContain(sha256(token));
      expect(JSON.stringify(list.body)).not.toContain('tokenHash');

      await request(app.getHttpServer())
        .delete(`/v1/admin/admin-invitations/${listed!.id}`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(204);
      expectGeneric(await accept(token));
      await request(app.getHttpServer())
        .delete(`/v1/admin/admin-invitations/${listed!.id}`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(404);

      const events = await prisma.auditLog.findMany({
        where: {
          actorUserId: admin.id,
          eventName: { startsWith: 'admin.invitation.' },
        },
      });
      expect(events.map((e) => e.eventName).sort()).toEqual([
        'admin.invitation.created',
        'admin.invitation.revoked',
      ]);
    });

    it('does not list an expired invitation', async () => {
      const admin = await createAdmin();
      const email = freshEmail();
      await invite(admin, email).expect(201);
      await prisma.adminInvitation.update({
        where: { email },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
      const list = await request(app.getHttpServer())
        .get('/v1/admin/admin-invitations')
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(200);
      expect(
        (list.body as Array<{ email: string }>).some((i) => i.email === email),
      ).toBe(false);
    });

    it('refuses with 409 an email that already has an account, whatever its status, and never touches that account', async () => {
      const admin = await createAdmin();
      for (const status of [
        UserStatus.ACTIVE,
        UserStatus.SUSPENDED,
        UserStatus.DELETED,
      ]) {
        const existing = await prisma.user.create({
          data: {
            email: freshEmail(`taken-${status.toLowerCase()}`),
            passwordHash: await bcrypt.hash('Original1!pw', 4),
            role: UserRole.CUSTOMER,
            status,
            firstName: 'Keep',
            lastName: 'Me',
          },
        });
        createdUserIds.push(existing.id);

        // Different case and padding must not get around the check.
        await invite(admin, `  ${existing.email.toUpperCase()} `).expect(409);

        const after = await prisma.user.findUniqueOrThrow({
          where: { id: existing.id },
        });
        expect(after.role).toBe(UserRole.CUSTOMER);
        expect(after.status).toBe(status);
        expect(after.passwordHash).toBe(existing.passwordHash);
        expect(
          await prisma.adminInvitation.count({
            where: { email: existing.email },
          }),
        ).toBe(0);
      }
    });

    it('enforces the resend cooldown, and a resend kills the older link at once', async () => {
      const admin = await createAdmin();
      const email = freshEmail();
      const first = await inviteAndGetToken(admin, email);

      await invite(admin, email).expect(429);
      expect(emailedToken(email)).toBe(first);

      await ageInvitation(email);
      const second = await inviteAndGetToken(admin, email);
      expect(second).not.toBe(first);
      expect(await prisma.adminInvitation.count({ where: { email } })).toBe(1);

      expectGeneric(await accept(first));
      await accept(second).expect(200);
      expect(await usersWithEmail(email)).toHaveLength(1);
    });

    it('throttles one admin to the hourly limit, per admin and not per address', async () => {
      const admin = await createAdmin();
      const other = await createAdmin();
      for (let i = 0; i < ADMIN_INVITATION_THROTTLE_LIMIT; i += 1) {
        await invite(admin, freshEmail()).expect(201);
      }
      await invite(admin, freshEmail()).expect(429);
      // Another admin, same IP, still has their own budget.
      await invite(other, freshEmail()).expect(201);
    });

    it('refuses a new email once the pending cap is reached, and still allows a resend', async () => {
      const admin = await createAdmin();
      const existingEmail = freshEmail();
      await invite(admin, existingEmail).expect(201);

      const pending = await prisma.adminInvitation.count({
        where: { expiresAt: { gt: new Date() } },
      });
      const missing = Math.max(0, ADMIN_INVITATION_MAX_PENDING - pending);
      await prisma.adminInvitation.createMany({
        data: Array.from({ length: missing }, (_, i) => ({
          email: `ttw315-filler-${Date.now()}-${i}@example.com`,
          firstName: 'F',
          lastName: 'F',
          reason: 'filler for the cap test',
          tokenHash: sha256(`filler-${Date.now()}-${i}-${Math.random()}`),
          expiresAt: new Date(Date.now() + 3600_000),
          invitedById: admin.id,
        })),
      });
      try {
        await invite(admin, freshEmail()).expect(429);
        // A resend replaces a pending row, so it does not need a free slot.
        await ageInvitation(existingEmail);
        await invite(admin, existingEmail).expect(201);
      } finally {
        await prisma.adminInvitation.deleteMany({
          where: { email: { startsWith: 'ttw315-filler-' } },
        });
      }
    });
  });

  describe('accepting', () => {
    it('creates one verified ACTIVE ADMIN who reaches TOTP enrolment, once, with a clean audit trail and no token in logs', async () => {
      const admin = await createAdmin();
      const email = freshEmail();
      const token = await inviteAndGetToken(admin, email);

      const captured: string[] = [];
      const spies = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map(
        (level) =>
          jest
            .spyOn(Logger.prototype, level)
            .mockImplementation((...args: unknown[]) => {
              captured.push(JSON.stringify(args));
            }),
      );
      const stdout = jest
        .spyOn(process.stdout, 'write')
        .mockImplementation((chunk: unknown) => {
          captured.push(String(chunk));
          return true;
        });

      let res: Response;
      try {
        res = await accept(token);
      } finally {
        stdout.mockRestore();
        spies.forEach((spy) => spy.mockRestore());
      }
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain(token);
      expect(captured.join('\n')).not.toContain(token);

      const [user] = await usersWithEmail(email);
      expect(user.role).toBe(UserRole.ADMIN);
      expect(user.status).toBe(UserStatus.ACTIVE);
      expect(user.emailVerifiedAt).not.toBeNull();
      expect(user.firstName).toBe('Nia');
      expect(user.lastName).toBe('Okoro');
      expect(await bcrypt.compare(PASSWORD, user.passwordHash as string)).toBe(
        true,
      );
      createdUserIds.push(user.id);
      expect(await prisma.adminInvitation.count({ where: { email } })).toBe(0);
      // Nothing but the user row exists before a first sign-in.
      expect(
        await prisma.authSession.count({ where: { userId: user.id } }),
      ).toBe(0);
      expect(
        await prisma.adminMfaCredential.count({ where: { userId: user.id } }),
      ).toBe(0);

      // The sign-in path: admin login reaches TOTP enrolment.
      const login = await request(app.getHttpServer())
        .post('/v1/auth/admin/login')
        .set('Origin', ADMIN_ORIGIN)
        .send({ email, password: PASSWORD })
        .expect(200);
      expect(login.body.mfa.status).toBe('ENROLLMENT_REQUIRED');
      // ...and the customer app still refuses an ADMIN.
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ email, password: PASSWORD })
        .expect(401);

      // Single use.
      expectGeneric(await accept(token, 'Other1!Passw0rd'));

      // Audit rows never hold the token, its digest or the password.
      const rows = await prisma.auditLog.findMany({
        where: { eventName: { startsWith: 'admin.invitation.' } },
      });
      const accepted = rows.filter(
        (r) =>
          r.eventName === 'admin.invitation.accepted' &&
          r.actorUserId === user.id,
      );
      expect(accepted).toHaveLength(1);
      const dump = JSON.stringify(rows);
      expect(dump).not.toContain(token);
      expect(dump).not.toContain(sha256(token));
      expect(dump).not.toContain(PASSWORD);

      // The inviter is told.
      const notice = (
        mailAdd.mock.calls as Array<[string, Record<string, string>]>
      ).find(
        ([name, data]) =>
          name === JOB_ADMIN_INVITATION_ACCEPTED_EMAIL &&
          data.inviteeEmail === email,
      );
      expect(notice?.[1].to).toBe(admin.email);
      expect(JSON.stringify(notice)).not.toContain(token);
    });

    it('refuses a weak password without consuming the link, and a wrong token generically', async () => {
      const admin = await createAdmin();
      const email = freshEmail();
      const token = await inviteAndGetToken(admin, email);
      await accept(token, 'weak').expect(400);
      expect(await prisma.adminInvitation.count({ where: { email } })).toBe(1);
      expectGeneric(await accept('f'.repeat(64)));
      // The stored digest is not a credential.
      expectGeneric(await accept(sha256(token)));
      await accept(token).expect(200);
    });

    it('gives one identical generic error for unknown, expired, revoked, replaced and used links', async () => {
      const admin = await createAdmin();
      const unknown = await accept('0'.repeat(64));
      expectGeneric(unknown);

      const expiredEmail = freshEmail();
      const expiredToken = await inviteAndGetToken(admin, expiredEmail);
      await prisma.adminInvitation.update({
        where: { email: expiredEmail },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
      const expired = await accept(expiredToken);

      const revokedEmail = freshEmail();
      const revokedToken = await inviteAndGetToken(admin, revokedEmail);
      const row = await prisma.adminInvitation.findUniqueOrThrow({
        where: { email: revokedEmail },
      });
      await request(app.getHttpServer())
        .delete(`/v1/admin/admin-invitations/${row.id}`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .expect(204);
      const revoked = await accept(revokedToken);

      const replacedEmail = freshEmail();
      const oldToken = await inviteAndGetToken(admin, replacedEmail);
      await ageInvitation(replacedEmail);
      await invite(admin, replacedEmail).expect(201);
      const replaced = await accept(oldToken);

      const usedEmail = freshEmail();
      const usedToken = await inviteAndGetToken(admin, usedEmail);
      await accept(usedToken).expect(200);
      const used = await accept(usedToken);

      for (const res of [expired, revoked, replaced, used]) {
        expectGeneric(res);
        expect(res.body).toEqual(unknown.body);
      }
      expect(await usersWithEmail(expiredEmail)).toHaveLength(0);
      expect(await usersWithEmail(revokedEmail)).toHaveLength(0);
      expect(await usersWithEmail(replacedEmail)).toHaveLength(0);
    });

    it('refuses the link, generically, when its inviter is no longer an active admin', async () => {
      const inviter = await createAdmin();
      const email = freshEmail();
      const token = await inviteAndGetToken(inviter, email);
      await prisma.user.update({
        where: { id: inviter.id },
        data: { role: UserRole.CUSTOMER },
      });
      expectGeneric(await accept(token));
      expect(await usersWithEmail(email)).toHaveLength(0);
      expect(await prisma.adminInvitation.count({ where: { email } })).toBe(0);
    });

    it('also refuses it when the inviter was suspended', async () => {
      const inviter = await createAdmin();
      const email = freshEmail();
      const token = await inviteAndGetToken(inviter, email);
      await prisma.user.update({
        where: { id: inviter.id },
        data: { status: UserStatus.SUSPENDED },
      });
      expectGeneric(await accept(token));
      expect(await usersWithEmail(email)).toHaveLength(0);
    });

    it('refuses a link just after its expiry, and the daily cleanup removes the dead row', async () => {
      const admin = await createAdmin();
      const email = freshEmail();
      const token = await inviteAndGetToken(admin, email);
      await prisma.adminInvitation.update({
        where: { email },
        data: { expiresAt: new Date(Date.now() + 400) },
      });
      await new Promise((resolve) => setTimeout(resolve, 700));
      expectGeneric(await accept(token));
      expect(await usersWithEmail(email)).toHaveLength(0);

      // The daily cleanup removes the dead row.
      await app.get(AuthTokenCleanupService).handleExpiredTokensCleanup();
      expect(await prisma.adminInvitation.count({ where: { email } })).toBe(0);
    });

    it('works while an admin cookie is present, without a CSRF token (the route is exempt)', async () => {
      const inviter = await createAdmin();
      const email = freshEmail();
      const token = await inviteAndGetToken(inviter, email);
      const cookie = [
        `${ADMIN_ACCESS_COOKIE}=${inviter.accessToken}`,
        `${ADMIN_REFRESH_COOKIE}=${inviter.refreshToken}`,
        `${ADMIN_CSRF_COOKIE}=some-csrf-cookie`,
      ].join('; ');
      await request(app.getHttpServer())
        .post('/v1/auth/admin/accept-invitation')
        .set('Origin', ADMIN_ORIGIN)
        .set('Cookie', cookie)
        .send({ token, password: PASSWORD })
        .expect(200);
      const [user] = await usersWithEmail(email);
      createdUserIds.push(user.id);
      // The signed-in admin's own session is untouched.
      const me = await prisma.authSession.findMany({
        where: { userId: inviter.id, revokedAt: null },
      });
      expect(me.length).toBeGreaterThan(0);
    });

    it('rate-limits the route in its own bucket, per IP', async () => {
      const limit = AUTH_RATE_LIMIT_BUCKETS.admin_invitation_accept.ipLimit;
      const statuses: number[] = [];
      for (let i = 0; i <= limit; i += 1) {
        const res = await accept(`${i}`.padStart(64, 'e'));
        statuses.push(res.status);
      }
      expect(statuses.slice(0, limit).every((s) => s === 400)).toBe(true);
      expect(statuses[limit]).toBe(429);
    });
  });

  describe('concurrency (real Postgres)', () => {
    it('two simultaneous uses of one link create exactly one account', async () => {
      const admin = await createAdmin();
      for (let round = 0; round < 3; round += 1) {
        const email = freshEmail();
        const token = await inviteAndGetToken(admin, email);
        const results = await Promise.all([
          accept(token, 'First1!Passw0rd'),
          accept(token, 'Second1!Passw0rd'),
        ]);
        expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
        const loser = results.find((r) => r.status === 400) as Response;
        expect(loser.body.code).toBe(GENERIC_CODE);
        const users = await usersWithEmail(email);
        expect(users).toHaveLength(1);
        createdUserIds.push(users[0].id);
        const winnerPassword =
          results[0].status === 200 ? 'First1!Passw0rd' : 'Second1!Passw0rd';
        expect(
          await bcrypt.compare(winnerPassword, users[0].passwordHash as string),
        ).toBe(true);
        expect(await prisma.adminInvitation.count({ where: { email } })).toBe(
          0,
        );
      }
    });

    it('accept versus revoke: exactly one wins and the account exists only if the accept won', async () => {
      const admin = await createAdmin();
      for (let round = 0; round < 4; round += 1) {
        const email = freshEmail();
        const token = await inviteAndGetToken(admin, email);
        const row = await prisma.adminInvitation.findUniqueOrThrow({
          where: { email },
        });
        const [accepted, revoked] = await Promise.all([
          accept(token),
          request(app.getHttpServer())
            .delete(`/v1/admin/admin-invitations/${row.id}`)
            .set('Authorization', `Bearer ${admin.accessToken}`),
        ]);
        const users = await usersWithEmail(email);
        if (accepted.status === 200) {
          expect(revoked.status).toBe(404);
          expect(users).toHaveLength(1);
          createdUserIds.push(users[0].id);
        } else {
          expectGeneric(accepted);
          expect(revoked.status).toBe(204);
          expect(users).toHaveLength(0);
        }
        expect(await prisma.adminInvitation.count({ where: { email } })).toBe(
          0,
        );
      }
    });

    it('accept versus resend: the old link never works after the resend, and never both links work', async () => {
      const admin = await createAdmin();
      for (let round = 0; round < 4; round += 1) {
        const email = freshEmail();
        const oldToken = await inviteAndGetToken(admin, email);
        await ageInvitation(email);
        const [accepted, resent] = await Promise.all([
          accept(oldToken),
          invite(admin, email),
        ]);
        const users = await usersWithEmail(email);
        if (accepted.status === 200) {
          // The accept won: the address now has an account, so the resend is refused.
          expect(users).toHaveLength(1);
          createdUserIds.push(users[0].id);
          expect([409]).toContain(resent.status);
          expect(await prisma.adminInvitation.count({ where: { email } })).toBe(
            0,
          );
        } else {
          expectGeneric(accepted);
          expect(resent.status).toBe(201);
          expect(users).toHaveLength(0);
          const newToken = emailedToken(email);
          expect(newToken).not.toBe(oldToken);
          expectGeneric(await accept(oldToken));
          await accept(newToken).expect(200);
          const [created] = await usersWithEmail(email);
          createdUserIds.push(created.id);
        }
      }
    });

    it('accept versus a customer registering the same address: one account, never an ADMIN overwriting a customer', async () => {
      const admin = await createAdmin();
      for (let round = 0; round < 4; round += 1) {
        const email = freshEmail();
        const token = await inviteAndGetToken(admin, email);
        const customerPasswordHash = await bcrypt.hash('Customer1!pw', 4);
        const [accepted, customer] = await Promise.all([
          accept(token),
          prisma.user
            .create({
              data: {
                email,
                passwordHash: customerPasswordHash,
                role: UserRole.CUSTOMER,
                firstName: 'Cus',
                lastName: 'Tomer',
              },
            })
            .then((u) => ({ ok: true as const, user: u }))
            .catch(() => ({ ok: false as const })),
        ]);
        const users = await usersWithEmail(email);
        expect(users).toHaveLength(1);
        createdUserIds.push(users[0].id);
        if (accepted.status === 200) {
          expect(customer.ok).toBe(false);
          expect(users[0].role).toBe(UserRole.ADMIN);
        } else {
          // Same generic error: nothing tells the caller that the address has an account.
          expectGeneric(accepted);
          expect(customer.ok).toBe(true);
          expect(users[0].role).toBe(UserRole.CUSTOMER);
          expect(users[0].passwordHash).toBe(customerPasswordHash);
        }
        // Either way the invitation is gone, so the link cannot be retried.
        expect(await prisma.adminInvitation.count({ where: { email } })).toBe(
          0,
        );
      }
    });

    it('when the customer registered first, accept is refused generically and the invitation is removed', async () => {
      const admin = await createAdmin();
      const email = freshEmail();
      const token = await inviteAndGetToken(admin, email);
      const customer = await prisma.user.create({
        data: {
          email,
          passwordHash: await bcrypt.hash('Customer1!pw', 4),
          role: UserRole.CUSTOMER,
          firstName: 'Cus',
          lastName: 'Tomer',
        },
      });
      createdUserIds.push(customer.id);
      expectGeneric(await accept(token));
      expect(await prisma.adminInvitation.count({ where: { email } })).toBe(0);
      const after = await prisma.user.findUniqueOrThrow({
        where: { id: customer.id },
      });
      expect(after.role).toBe(UserRole.CUSTOMER);
      expect(after.passwordHash).toBe(customer.passwordHash);
    });

    it('two simultaneous invitations for one address leave exactly one valid link', async () => {
      const admin = await createAdmin();
      const email = freshEmail();
      const results = await Promise.all([
        invite(admin, email),
        invite(admin, email),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 429]);
      expect(await prisma.adminInvitation.count({ where: { email } })).toBe(1);
      const token = emailedToken(email);
      await accept(token).expect(200);
      const [user] = await usersWithEmail(email);
      createdUserIds.push(user.id);
    });

    it('two invitations from two admins for one address also leave exactly one row', async () => {
      const a = await createAdmin();
      const b = await createAdmin();
      const email = freshEmail();
      const results = await Promise.all([invite(a, email), invite(b, email)]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 429]);
      expect(await prisma.adminInvitation.count({ where: { email } })).toBe(1);
    });
  });
});
