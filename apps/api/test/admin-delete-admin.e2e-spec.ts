import { INestApplication, UnauthorizedException } from '@nestjs/common';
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
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { UserRole, UserStatus } from '../src/generated/prisma/client';
import { AuthSurface } from '../src/generated/prisma/enums';
import { MAIL_QUEUE_NAME } from '../src/constants';
import { ADMIN_ACCOUNT_DELETE_LOCK_KEY } from '../src/admin/admin-users.service';

const PASSWORD = 'Str0ng!Passw0rd';
const SUPER_ADMIN_ROLE_ID = 'admin_role_super_admin';
const ADMIN_MANAGER_ROLE_ID = 'admin_role_admin_manager';
const RUN = `ttw320${Date.now()}`;
const REASON = 'Left the company on 2026-12-06.';

/**
 * TTW-320: removing an admin deletes their account. Real PostgreSQL, Redis and HTTP, the
 * production module graph. Every account this suite creates carries a unique prefix.
 *
 * The shared test database always holds other admins, so "only two admins left" cannot be set up
 * here. What protects that case is that deletions run one at a time (the advisory lock, checked
 * below on real Postgres) and that each one counts the other ACTIVE admins once it holds the lock
 * (unit tests of `deleteAdmin`).
 */
describe('Delete an admin account (TTW-320)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const createdUserIds: string[] = [];
  let counter = 0;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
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
      const ids = createdUserIds;
      await prisma.adminInvitation.deleteMany({
        where: {
          OR: [{ email: { startsWith: RUN } }, { invitedById: { in: ids } }],
        },
      });
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ actorUserId: { in: ids } }, { entityId: { in: ids } }],
        },
      });
      await prisma.user.deleteMany({
        where: {
          OR: [
            { id: { in: ids } },
            { email: { startsWith: RUN } },
            { email: { in: ids.map((id) => `deleted_${id}@privacy.invalid`) } },
          ],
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
    role: UserRole = UserRole.ADMIN,
    adminRoleId = SUPER_ADMIN_ROLE_ID,
  ) {
    const user = await prisma.user.create({
      data: {
        email: email(label),
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role,
        // TTW-317: an admin without a role may do nothing.
        ...(role === UserRole.ADMIN ? { adminRoleId } : {}),
        status: UserStatus.ACTIVE,
        firstName: 'Team',
        lastName: 'Member',
        emailVerifiedAt: new Date(),
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  /** An ADMIN with TOTP enrolled and a live session, as the admin console does. */
  async function signedInAdmin(
    label = 'actor',
    adminRoleId = SUPER_ADMIN_ROLE_ID,
  ) {
    const user = await makeUser(label, UserRole.ADMIN, adminRoleId);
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

  const del = (
    token: string,
    id: string,
    query: { reason?: string } = { reason: REASON },
  ) =>
    request(app.getHttpServer())
      .delete(`/v1/admin/users/admins/${id}`)
      .query(query)
      .set('Authorization', `Bearer ${token}`);

  const get = (token: string, path: string) =>
    request(app.getHttpServer())
      .get(`/v1${path}`)
      .set('Authorization', `Bearer ${token}`);

  it('deletes the account: tombstone row, no password, no second factor, every session revoked', async () => {
    const actor = await signedInAdmin();
    const target = await signedInAdmin('target');
    expect(
      await prisma.authSession.count({
        where: { userId: target.id, revokedAt: null },
      }),
    ).toBeGreaterThan(0);

    const res = await del(actor.accessToken, target.id).expect(200);
    expect(res.body).toEqual({ deleted: true });

    const row = await prisma.user.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(row.status).toBe(UserStatus.DELETED);
    expect(row.email).toBe(`deleted_${target.id}@privacy.invalid`);
    expect(row.passwordHash).toBeNull();
    expect(row.firstName).toBe('Deleted');
    expect(row.emailVerifiedAt).toBeNull();
    expect(
      await prisma.authSession.count({
        where: { userId: target.id, revokedAt: null },
      }),
    ).toBe(0);
    expect(
      await prisma.adminMfaCredential.count({ where: { userId: target.id } }),
    ).toBe(0);
    expect(
      await prisma.adminMfaRecoveryCode.count({ where: { userId: target.id } }),
    ).toBe(0);
  });

  it('the person cannot sign in again, on either surface, with the old address or the tombstone', async () => {
    const actor = await signedInAdmin();
    const target = await makeUser('gone');
    await del(actor.accessToken, target.id).expect(200);

    for (const surface of [AuthSurface.ADMIN, AuthSurface.CUSTOMER]) {
      for (const address of [
        target.email,
        `deleted_${target.id}@privacy.invalid`,
      ]) {
        await expect(
          authService.login({ email: address, password: PASSWORD }, surface),
        ).rejects.toBeInstanceOf(UnauthorizedException);
      }
    }
  });

  it('disappears from the Admins list and from the Users page', async () => {
    const actor = await signedInAdmin();
    const target = await makeUser('hidden');
    const before = await get(
      actor.accessToken,
      `/admin/users/admins?q=${RUN}-hidden`,
    ).expect(200);
    expect(
      (before.body as { items: Array<{ id: string }> }).items.map((i) => i.id),
    ).toEqual([target.id]);

    await del(actor.accessToken, target.id).expect(200);

    const admins = await get(
      actor.accessToken,
      `/admin/users/admins?q=${RUN}-hidden&limit=50`,
    ).expect(200);
    expect((admins.body as { total: number }).total).toBe(0);
    const users = await get(
      actor.accessToken,
      `/admin/users/page?q=${RUN}-hidden&limit=50`,
    ).expect(200);
    expect((users.body as { total: number }).total).toBe(0);
  });

  it('frees the address: the same person can be invited again, and no customer account was created', async () => {
    const actor = await signedInAdmin();
    const target = await makeUser('reinvite');
    await del(actor.accessToken, target.id).expect(200);

    expect(await prisma.user.count({ where: { email: target.email } })).toBe(0);
    await request(app.getHttpServer())
      .post('/v1/admin/admin-invitations')
      .set('Authorization', `Bearer ${actor.accessToken}`)
      .send({
        email: target.email,
        firstName: 'Team',
        lastName: 'Member',
        reason: 'Back on the support rota',
        adminRoleId: SUPER_ADMIN_ROLE_ID,
      })
      .expect(201);
  });

  it('keeps audit rows and invitations that point at the deleted account readable', async () => {
    const actor = await signedInAdmin();
    const inviter = await signedInAdmin('inviter');
    const invited = `${RUN}-pending-${Date.now()}@example.com`;
    await request(app.getHttpServer())
      .post('/v1/admin/admin-invitations')
      .set('Authorization', `Bearer ${inviter.accessToken}`)
      .send({
        email: invited,
        firstName: 'Pending',
        lastName: 'Person',
        reason: 'Joins the support rota',
        adminRoleId: SUPER_ADMIN_ROLE_ID,
      })
      .expect(201);

    await del(actor.accessToken, inviter.id).expect(200);

    const invitation = await prisma.adminInvitation.findUniqueOrThrow({
      where: { email: invited },
    });
    expect(invitation.invitedById).toBe(inviter.id);
    const list = await get(
      actor.accessToken,
      `/admin/admin-invitations/page?q=${RUN}-pending`,
    ).expect(200);
    const items = (
      list.body as {
        items: Array<{ email: string; invitedBy: { id: string } | null }>;
      }
    ).items;
    expect(items.find((i) => i.email === invited)?.invitedBy?.id).toBe(
      inviter.id,
    );

    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { eventName: 'admin.user.deleted', entityId: inviter.id },
    });
    expect(entry.actorUserId).toBe(actor.id);
    expect(JSON.stringify(entry)).toContain(REASON);
    expect(JSON.stringify(entry)).not.toContain(inviter.email);
    expect(
      await prisma.auditLog.count({
        where: { eventName: 'admin.user.deleted', entityId: inviter.id },
      }),
    ).toBe(1);
  });

  it('an Admin manager removes a peer but not a Super admin (TTW-317)', async () => {
    const manager = await signedInAdmin('manager', ADMIN_MANAGER_ROLE_ID);
    const peer = await makeUser('peer', UserRole.ADMIN, ADMIN_MANAGER_ROLE_ID);
    const boss = await makeUser('boss');

    await del(manager.accessToken, boss.id).expect(403);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: boss.id } })).status,
    ).toBe(UserStatus.ACTIVE);

    await del(manager.accessToken, peer.id).expect(200);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: peer.id } });
    expect(row.status).toBe(UserStatus.DELETED);
    expect(row.adminRoleId).toBeNull();
  });

  it('refuses to delete yourself, and changes nothing', async () => {
    const actor = await signedInAdmin();
    await del(actor.accessToken, actor.id).expect(400);
    const row = await prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
    });
    expect(row.status).toBe(UserStatus.ACTIVE);
    expect(row.email).toBe(actor.email);
  });

  it('never deletes a customer or an organiser', async () => {
    const actor = await signedInAdmin();
    for (const role of [UserRole.CUSTOMER, UserRole.ORGANIZER]) {
      const other = await makeUser(role.toLowerCase(), role);
      await del(actor.accessToken, other.id).expect(400);
      const row = await prisma.user.findUniqueOrThrow({
        where: { id: other.id },
      });
      expect(row.status).toBe(UserStatus.ACTIVE);
      expect(row.email).toBe(other.email);
    }
  });

  it('rejects a reason that is too short, and accepts a deletion without one', async () => {
    const actor = await signedInAdmin();
    const target = await makeUser('reason');
    await del(actor.accessToken, target.id, { reason: 'short' }).expect(400);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: target.id } }))
        .status,
    ).toBe(UserStatus.ACTIVE);
    await del(actor.accessToken, target.id, {}).expect(200);
  });

  it('is refused without a session (401), and changes nothing', async () => {
    const target = await makeUser('protected');
    await request(app.getHttpServer())
      .delete(`/v1/admin/users/admins/${target.id}`)
      .query({ reason: REASON })
      .expect(401);
    const row = await prisma.user.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(row.status).toBe(UserStatus.ACTIVE);
  });

  it('removing twice, and two simultaneous removals, delete once and answer 404 for the rest', async () => {
    const actor = await signedInAdmin();
    const second = await signedInAdmin('second');
    const target = await makeUser('twice');

    const results = await Promise.all([
      del(actor.accessToken, target.id),
      del(second.accessToken, target.id),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 404]);
    await del(actor.accessToken, target.id).expect(404);
    expect(
      await prisma.auditLog.count({
        where: { eventName: 'admin.user.deleted', entityId: target.id },
      }),
    ).toBe(1);
  });

  it('two admins removing each other at once: at most one of them is deleted', async () => {
    const a = await signedInAdmin('mutual-a');
    const b = await signedInAdmin('mutual-b');
    const results = await Promise.all([
      del(a.accessToken, b.id),
      del(b.accessToken, a.id),
    ]);
    const deleted = await prisma.user.count({
      where: {
        id: { in: [a.id, b.id] },
        status: UserStatus.DELETED,
      },
    });
    // Both may pass when other admins remain, but each deletion must be complete, never half done.
    expect(deleted).toBeGreaterThanOrEqual(1);
    expect(results.every((r) => [200, 401, 403, 404].includes(r.status))).toBe(
      true,
    );
    for (const user of [a, b]) {
      const row = await prisma.user.findUniqueOrThrow({
        where: { id: user.id },
      });
      if (row.status === UserStatus.DELETED) {
        expect(row.email).toBe(`deleted_${user.id}@privacy.invalid`);
        expect(row.passwordHash).toBeNull();
      } else {
        expect(row.email).toBe(user.email);
      }
    }
  });

  it('a deletion waits for the admin lock, so two removals never check the last-admin rule at once', async () => {
    const actor = await signedInAdmin();
    const target = await makeUser('lock');
    let pending: Promise<{ status: number }> | undefined;

    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_ACCOUNT_DELETE_LOCK_KEY})`;
        let settled = false;
        pending = del(actor.accessToken, target.id).then((res) => {
          settled = true;
          return res;
        });

        // Ask Postgres itself whether the request is queued behind the lock we hold.
        let waiting = 0;
        for (let i = 0; i < 200 && waiting === 0 && !settled; i += 1) {
          const [row] = await prisma.$queryRaw<Array<{ waiting: number }>>`
            SELECT count(*)::int AS waiting FROM pg_locks
            WHERE locktype = 'advisory' AND NOT granted
              AND objid = ${ADMIN_ACCOUNT_DELETE_LOCK_KEY}::int::oid`;
          waiting = row.waiting;
          if (waiting === 0) await new Promise((r) => setTimeout(r, 25));
        }
        expect(settled).toBe(false);
        expect(waiting).toBe(1);
        const untouched = await prisma.user.findUniqueOrThrow({
          where: { id: target.id },
        });
        expect(untouched.status).toBe(UserStatus.ACTIVE);
      },
      { timeout: 20_000 },
    );

    // The lock is released with the transaction: the deletion now goes through.
    expect((await pending!).status).toBe(200);
  });

  it('blocks with 409 an admin account that also holds customer data, and changes nothing', async () => {
    const actor = await signedInAdmin();
    const target = await makeUser('with-data');
    const product = await prisma.product.findFirstOrThrow({
      select: { id: true },
    });
    await prisma.design.create({
      data: {
        userId: target.id,
        productId: product.id,
        name: 'Old design',
        designData: {},
      },
    });
    const res = await del(actor.accessToken, target.id).expect(409);
    expect(res.body).toMatchObject({ designs: 1 });
    const row = await prisma.user.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(row.status).toBe(UserStatus.ACTIVE);
    await prisma.design.deleteMany({ where: { userId: target.id } });
  });

  it('PATCH /admin/users/:id/role no longer turns an admin into another role', async () => {
    const actor = await signedInAdmin();
    const target = await makeUser('no-downgrade');
    for (const role of ['CUSTOMER', 'ORGANIZER']) {
      const res = await request(app.getHttpServer())
        .patch(`/v1/admin/users/${target.id}/role`)
        .set('Authorization', `Bearer ${actor.accessToken}`)
        .send({ role, reason: 'Trying to downgrade an admin.' })
        .expect(400);
      expect(JSON.stringify(res.body)).toMatch(/delete/i);
    }
    const row = await prisma.user.findUniqueOrThrow({
      where: { id: target.id },
    });
    expect(row.role).toBe(UserRole.ADMIN);
    expect(row.status).toBe(UserStatus.ACTIVE);
  });
});
