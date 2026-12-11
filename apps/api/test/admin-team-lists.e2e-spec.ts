import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { createHash } from 'node:crypto';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import {
  closeE2eApp,
  createE2eApp,
  resetAuthIpRateLimits,
} from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { UserRole, UserStatus } from '../src/generated/prisma/client';
import { AuthSurface } from '../src/generated/prisma/enums';
import {
  ADMIN_INVITATION_MAX_PENDING,
  MAIL_QUEUE_NAME,
} from '../src/constants';

const PASSWORD = 'Str0ng!Passw0rd';
const SUPER_ADMIN_ROLE_ID = 'admin_role_super_admin';
const RUN = `ttw318${Date.now()}`;

interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
interface AdminItem {
  id: string;
  email: string;
  status: string;
  role: string;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
}
interface InvitationItem {
  id: string;
  email: string;
  status: 'PENDING' | 'EXPIRED';
  invitedBy: { id: string } | null;
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * TTW-318: the paged, filterable lists behind the Admin team page, against real PostgreSQL,
 * Redis and HTTP. Every row this suite creates carries a unique prefix so the other accounts in
 * the shared test database never leak into an assertion.
 */
describe('Admin team lists (TTW-318)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const createdUserIds: string[] = [];
  let counter = 0;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    // The worker does not run under NODE_ENV=test; keep the queue from needing it.
    jest
      .spyOn(
        app.get<Queue>(getQueueToken(MAIL_QUEUE_NAME), { strict: false }),
        'add',
      )
      .mockResolvedValue({} as never);
  });

  beforeEach(async () => {
    await resetAuthIpRateLimits();
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.adminInvitation.deleteMany({
        where: { email: { startsWith: RUN } },
      });
      await prisma.adminInvitation.deleteMany({
        where: { email: { startsWith: `filler-${RUN}` } },
      });
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: {
          OR: [{ id: { in: createdUserIds } }, { email: { startsWith: RUN } }],
        },
      });
    }
    await closeE2eApp(app);
  });

  function email(label: string): string {
    counter += 1;
    return `${RUN}-${label}-${counter}@example.com`;
  }

  async function makeUser(
    label: string,
    data: {
      role?: UserRole;
      status?: UserStatus;
      createdAt?: Date;
      firstName?: string;
    } = {},
  ) {
    const user = await prisma.user.create({
      data: {
        email: email(label),
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: data.role ?? UserRole.ADMIN,
        // TTW-317: an admin without a role may do nothing.
        ...((data.role ?? UserRole.ADMIN) === UserRole.ADMIN
          ? { adminRoleId: SUPER_ADMIN_ROLE_ID }
          : {}),
        status: data.status ?? UserStatus.ACTIVE,
        firstName: data.firstName ?? 'Team',
        lastName: 'Member',
        emailVerifiedAt: new Date(),
        ...(data.createdAt ? { createdAt: data.createdAt } : {}),
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  /** An ADMIN with a live session and TOTP enrolled, as the admin console does. */
  async function signedInAdmin() {
    const user = await makeUser('signed-in', { firstName: 'Caller' });
    const challenge = await authService.login(
      { email: user.email, password: PASSWORD },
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
    return { ...user, accessToken: session.access_token };
  }

  const get = (token: string, path: string) =>
    request(app.getHttpServer())
      .get(`/v1${path}`)
      .set('Authorization', `Bearer ${token}`);

  describe('GET /admin/users/admins', () => {
    it('lists only admins, hides deleted accounts, and reports 2FA and last sign-in', async () => {
      const caller = await signedInAdmin();
      const suspended = await makeUser('suspended', {
        status: UserStatus.SUSPENDED,
      });
      await makeUser('deleted', { status: UserStatus.DELETED });
      await makeUser('customer', { role: UserRole.CUSTOMER });
      await makeUser('organiser', { role: UserRole.ORGANIZER });

      const res = await get(
        caller.accessToken,
        `/admin/users/admins?q=${RUN}&limit=50`,
      ).expect(200);
      const body = res.body as Page<AdminItem>;
      const emails = body.items.map((i) => i.email).sort();
      expect(emails).toEqual([caller.email, suspended.email].sort());
      expect(body.total).toBe(2);
      expect(body.page).toBe(1);
      expect(body.limit).toBe(50);
      expect(body.totalPages).toBe(1);
      expect(body.items.every((i) => i.role === 'ADMIN')).toBe(true);

      const me = body.items.find((i) => i.id === caller.id)!;
      expect(me.mfaEnabled).toBe(true);
      expect(me.lastLoginAt).not.toBeNull();
      const other = body.items.find((i) => i.id === suspended.id)!;
      expect(other.mfaEnabled).toBe(false);
      expect(other.lastLoginAt).toBeNull();

      const raw = JSON.stringify(res.body);
      expect(raw).not.toMatch(
        /passwordHash|avatarKey|secretCiphertext|secretNonce/,
      );
    });

    it('filters by status and searches by name or email', async () => {
      const caller = await signedInAdmin();
      const suspended = await makeUser('susp-filter', {
        status: UserStatus.SUSPENDED,
        firstName: 'Zuri',
      });
      const bySuspended = await get(
        caller.accessToken,
        `/admin/users/admins?q=${RUN}-susp-filter&status=SUSPENDED`,
      ).expect(200);
      expect(
        (bySuspended.body as Page<AdminItem>).items.map((i) => i.id),
      ).toEqual([suspended.id]);

      const byActive = await get(
        caller.accessToken,
        `/admin/users/admins?q=${RUN}-susp-filter&status=ACTIVE`,
      ).expect(200);
      expect(
        (byActive.body as Page<AdminItem>).items.map((i) => i.id),
      ).not.toContain(suspended.id);

      const byName = await get(
        caller.accessToken,
        `/admin/users/admins?q=zuri`,
      ).expect(200);
      expect((byName.body as Page<AdminItem>).items.map((i) => i.id)).toContain(
        suspended.id,
      );

      const none = await get(
        caller.accessToken,
        `/admin/users/admins?q=${RUN}-nobody-matches`,
      ).expect(200);
      expect((none.body as Page<AdminItem>).total).toBe(0);
      expect((none.body as Page<AdminItem>).totalPages).toBe(1);
    });

    it('pages in a stable newest-first order with no overlap and no gap', async () => {
      const caller = await signedInAdmin();
      const sameInstant = new Date('2030-01-01T00:00:00.000Z');
      const a = await makeUser('page-a', { createdAt: sameInstant });
      const b = await makeUser('page-b', { createdAt: sameInstant });
      const c = await makeUser('page-c', { createdAt: sameInstant });
      const ids = new Set([a.id, b.id, c.id]);

      const seen: string[] = [];
      for (let page = 1; page <= 3; page += 1) {
        const res = await get(
          caller.accessToken,
          `/admin/users/admins?q=${RUN}-page&limit=1&page=${page}`,
        ).expect(200);
        const body = res.body as Page<AdminItem>;
        expect(body.total).toBe(3);
        expect(body.totalPages).toBe(3);
        seen.push(...body.items.map((i) => i.id));
      }
      expect(new Set(seen)).toEqual(ids);
      expect(seen).toHaveLength(3);
      // Same createdAt: the tie-break is the id, ascending, so the order never shuffles.
      expect(seen).toEqual([a.id, b.id, c.id].sort());

      const past = await get(
        caller.accessToken,
        `/admin/users/admins?q=${RUN}-page&limit=1&page=9`,
      ).expect(200);
      expect((past.body as Page<AdminItem>).items).toEqual([]);
      expect((past.body as Page<AdminItem>).total).toBe(3);
    });

    it('rejects a bad status, page and limit with 400', async () => {
      const caller = await signedInAdmin();
      await get(
        caller.accessToken,
        '/admin/users/admins?status=DELETED',
      ).expect(400);
      await get(caller.accessToken, '/admin/users/admins?page=0').expect(400);
      await get(caller.accessToken, '/admin/users/admins?limit=51').expect(400);
    });

    it('answers 401 without a session and 403 to a non-admin', async () => {
      await request(app.getHttpServer())
        .get('/v1/admin/users/admins')
        .expect(401);
      const customer = await makeUser('plain-customer', {
        role: UserRole.CUSTOMER,
      });
      const login = await authService.login(
        { email: customer.email, password: PASSWORD },
        AuthSurface.CUSTOMER,
      );
      const token = (login as { access_token: string }).access_token;
      await get(token, '/admin/users/admins').expect(403);
    });
  });

  describe('GET /admin/admin-invitations/page', () => {
    async function makeInvitation(
      label: string,
      invitedById: string,
      expiresInMs: number,
      createdAt = new Date(),
    ) {
      const e = email(label);
      return prisma.adminInvitation.create({
        data: {
          email: e,
          firstName: 'Nia',
          lastName: label,
          reason: 'Joins the support rota',
          tokenHash: sha256(`${e}-${Math.random()}`),
          expiresAt: new Date(Date.now() + expiresInMs),
          invitedById,
          createdAt,
        },
      });
    }

    it('lists pending and expired invitations, filters them, never exposes a token', async () => {
      const caller = await signedInAdmin();
      const pending = await makeInvitation('inv-pending', caller.id, 3_600_000);
      const expired = await makeInvitation(
        'inv-expired',
        caller.id,
        -3_600_000,
      );

      const all = await get(
        caller.accessToken,
        `/admin/admin-invitations/page?q=${RUN}-inv&limit=50`,
      ).expect(200);
      const body = all.body as Page<InvitationItem>;
      expect(body.total).toBe(2);
      const byId = new Map(body.items.map((i) => [i.id, i]));
      expect(byId.get(pending.id)?.status).toBe('PENDING');
      expect(byId.get(expired.id)?.status).toBe('EXPIRED');
      expect(byId.get(pending.id)?.invitedBy?.id).toBe(caller.id);
      expect(JSON.stringify(all.body)).not.toMatch(/tokenHash/);

      const onlyPending = await get(
        caller.accessToken,
        `/admin/admin-invitations/page?q=${RUN}-inv&status=PENDING`,
      ).expect(200);
      expect(
        (onlyPending.body as Page<InvitationItem>).items.map((i) => i.id),
      ).toEqual([pending.id]);

      const onlyExpired = await get(
        caller.accessToken,
        `/admin/admin-invitations/page?q=${RUN}-inv&status=EXPIRED`,
      ).expect(200);
      expect(
        (onlyExpired.body as Page<InvitationItem>).items.map((i) => i.id),
      ).toEqual([expired.id]);
    });

    it('pages newest first and searches by name', async () => {
      const caller = await signedInAdmin();
      const older = await makeInvitation(
        'pg-old',
        caller.id,
        3_600_000,
        new Date(Date.now() - 20_000),
      );
      const newer = await makeInvitation('pg-new', caller.id, 3_600_000);
      const first = await get(
        caller.accessToken,
        `/admin/admin-invitations/page?q=${RUN}-pg&limit=1&page=1`,
      ).expect(200);
      const second = await get(
        caller.accessToken,
        `/admin/admin-invitations/page?q=${RUN}-pg&limit=1&page=2`,
      ).expect(200);
      expect((first.body as Page<InvitationItem>).items[0].id).toBe(newer.id);
      expect((second.body as Page<InvitationItem>).items[0].id).toBe(older.id);
      expect((first.body as Page<InvitationItem>).totalPages).toBe(2);

      const byName = await get(
        caller.accessToken,
        `/admin/admin-invitations/page?q=pg-new`,
      ).expect(200);
      expect(
        (byName.body as Page<InvitationItem>).items.map((i) => i.id),
      ).toContain(newer.id);
    });

    it('keeps the array route working for existing consumers (pending only)', async () => {
      const caller = await signedInAdmin();
      const pending = await makeInvitation('arr-pending', caller.id, 3_600_000);
      const expired = await makeInvitation(
        'arr-expired',
        caller.id,
        -3_600_000,
      );
      const res = await get(
        caller.accessToken,
        '/admin/admin-invitations',
      ).expect(200);
      const ids = (res.body as Array<{ id: string }>).map((i) => i.id);
      expect(ids).toContain(pending.id);
      expect(ids).not.toContain(expired.id);
    });

    it('rejects a bad status with 400, answers 401 and 403', async () => {
      const caller = await signedInAdmin();
      await get(
        caller.accessToken,
        '/admin/admin-invitations/page?status=ACTIVE',
      ).expect(400);
      await request(app.getHttpServer())
        .get('/v1/admin/admin-invitations/page')
        .expect(401);
      const customer = await makeUser('inv-customer', {
        role: UserRole.CUSTOMER,
      });
      const login = await authService.login(
        { email: customer.email, password: PASSWORD },
        AuthSurface.CUSTOMER,
      );
      await get(
        (login as { access_token: string }).access_token,
        '/admin/admin-invitations/page',
      ).expect(403);
    });

    it('re-inviting an expired address replaces it and respects the pending cap', async () => {
      const caller = await signedInAdmin();
      const expired = await makeInvitation(
        'reinvite',
        caller.id,
        -3_600_000,
        new Date(Date.now() - 4 * 24 * 3_600_000),
      );
      const body = {
        email: expired.email,
        firstName: expired.firstName,
        lastName: expired.lastName,
        reason: expired.reason,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
      };

      // Shared test database: for the length of this test the pending cap is full, so another
      // session or run that sends an invitation meanwhile would get a 429. Fillers are removed
      // in `finally`.
      const pendingNow = await prisma.adminInvitation.count({
        where: { expiresAt: { gt: new Date() } },
      });
      const missing = Math.max(0, ADMIN_INVITATION_MAX_PENDING - pendingNow);
      await prisma.adminInvitation.createMany({
        data: Array.from({ length: missing }, (_, i) => ({
          email: `filler-${RUN}-${i}@example.com`,
          firstName: 'F',
          lastName: 'F',
          reason: 'filler for the cap test',
          tokenHash: sha256(`filler-${RUN}-${i}-${Math.random()}`),
          expiresAt: new Date(Date.now() + 3_600_000),
          invitedById: caller.id,
        })),
      });
      try {
        // Full: an expired row is not a free pass.
        await request(app.getHttpServer())
          .post('/v1/admin/admin-invitations')
          .set('Authorization', `Bearer ${caller.accessToken}`)
          .send(body)
          .expect(429);
        expect(
          await prisma.adminInvitation.findUnique({
            where: { id: expired.id },
          }),
        ).not.toBeNull();
      } finally {
        await prisma.adminInvitation.deleteMany({
          where: { email: { startsWith: `filler-${RUN}` } },
        });
      }

      // A slot is free again: the expired row is replaced by a pending one.
      const res = await request(app.getHttpServer())
        .post('/v1/admin/admin-invitations')
        .set('Authorization', `Bearer ${caller.accessToken}`)
        .send(body)
        .expect(201);
      const id = (res.body as { id: string }).id;
      expect(id).not.toBe(expired.id);
      expect(
        await prisma.adminInvitation.findUnique({ where: { id: expired.id } }),
      ).toBeNull();
      const fresh = await prisma.adminInvitation.findUniqueOrThrow({
        where: { id },
      });
      expect(fresh.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });
  });
});
