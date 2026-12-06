import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';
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
import {
  ADMIN_MANAGER_ROLE_ID,
  SUPER_ADMIN_ROLE_ID,
  SYSTEM_ADMIN_ROLES,
} from '../src/auth/admin-permissions';
import { assertAnotherRoleManagerRemains } from '../src/admin/admin-roles.service';

const PASSWORD = 'Str0ng!Passw0rd';

/**
 * TTW-317: admin roles and permissions against real Postgres and Redis, the production module
 * graph and real HTTP.
 */
describe('Admin roles and permissions (TTW-317)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const emails: string[] = [];
  let counter = 0;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
  });

  // The accept route has a small per-IP budget shared with the other suites.
  beforeEach(async () => {
    await resetAuthIpRateLimits();
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.adminInvitation.deleteMany({
        where: { email: { in: emails } },
      });
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorUserId: { in: userIds } },
            { entityId: { in: [...roleIds, ...userIds] } },
          ],
        },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma.adminRole.deleteMany({ where: { id: { in: roleIds } } });
    }
    await closeE2eApp(app);
  });

  function freshEmail(label: string): string {
    counter += 1;
    const email = `ttw317-${label}-${Date.now()}-${counter}@example.com`;
    emails.push(email);
    return email;
  }

  async function createRole(
    permissions: string[],
    isSystem = false,
  ): Promise<string> {
    counter += 1;
    const role = await prisma.adminRole.create({
      data: {
        name: `ttw317 role ${Date.now()}-${counter}`,
        isSystem,
        permissions: {
          create: permissions.map((permission) => ({ permission })),
        },
      },
    });
    roleIds.push(role.id);
    return role.id;
  }

  /** An ADMIN with a live session; `adminRoleId` null = no role (data error, deny by default). */
  async function createAdmin(adminRoleId: string | null) {
    const email = freshEmail('admin');
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ADMIN,
        adminRoleId,
        status: UserStatus.ACTIVE,
        firstName: 'Role',
        lastName: 'Tester',
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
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
    return { id: user.id, token: session.access_token };
  }

  const as = (a: { token: string }) => ({ Authorization: `Bearer ${a.token}` });
  const http = () => request(app.getHttpServer());

  describe('the migration', () => {
    it('created the system roles exactly as the code defines them', async () => {
      for (const def of SYSTEM_ADMIN_ROLES) {
        const row = await prisma.adminRole.findUnique({
          where: { id: def.id },
          include: { permissions: true },
        });
        expect(row?.isSystem).toBe(true);
        expect(row?.name).toBe(def.name);
        expect(row?.permissions.map((p) => p.permission).sort()).toEqual(
          [...def.permissions].sort(),
        );
      }
    });

    it('gave every admin that existed before it the Super admin role', async () => {
      const seeded = await prisma.user.findMany({
        where: {
          role: UserRole.ADMIN,
          email: { endsWith: '.e2e@tamiym.test' },
        },
        select: { email: true, adminRoleId: true },
      });
      for (const admin of seeded) {
        expect(admin.adminRoleId).toBe(SUPER_ADMIN_ROLE_ID);
      }
    });
  });

  describe('enforcement on the routes', () => {
    it('lets a Super admin do everything the admin-management routes offer', async () => {
      const superAdmin = await createAdmin(SUPER_ADMIN_ROLE_ID);
      const me = await http()
        .get('/v1/admin/me/permissions')
        .set(as(superAdmin));
      expect(me.status).toBe(200);
      expect(me.body.permissions).toEqual(
        expect.arrayContaining(['admins.invite', 'roles.manage']),
      );
      await http().get('/v1/admin/roles').set(as(superAdmin)).expect(200);
    });

    it('answers 403 on the role routes to an Admin manager, but lets them list roles', async () => {
      const manager = await createAdmin(ADMIN_MANAGER_ROLE_ID);
      await http().get('/v1/admin/roles').set(as(manager)).expect(200);
      await http()
        .post('/v1/admin/roles')
        .set(as(manager))
        .send({ name: 'Sneaky role', permissions: ['admins.invite'] })
        .expect(403);
      await http()
        .patch('/v1/admin/users/some-user/role')
        .set(as(manager))
        .send({ role: 'CUSTOMER' })
        .expect(403);
    });

    it('denies by default an admin without a role, on a permission route only', async () => {
      const roleless = await createAdmin(null);
      await http()
        .get('/v1/admin/admin-invitations')
        .set(as(roleless))
        .expect(403);
      await http()
        .post('/v1/admin/admin-invitations')
        .set(as(roleless))
        .send({
          email: freshEmail('nobody'),
          firstName: 'No',
          lastName: 'Body',
          reason: 'should never be created',
          adminRoleId: ADMIN_MANAGER_ROLE_ID,
        })
        .expect(403);
      // Routes still on @Roles(ADMIN) alone behave as before.
      await http().get('/v1/admin/users').set(as(roleless)).expect(200);
    });

    it('takes effect without a new sign-in when the role changes', async () => {
      const superAdmin = await createAdmin(SUPER_ADMIN_ROLE_ID);
      const target = await createAdmin(ADMIN_MANAGER_ROLE_ID);
      await http()
        .get('/v1/admin/admin-invitations')
        .set(as(target))
        .expect(200);
      const readOnly = await createRole(['admins.reset_mfa']);
      await http()
        .put(`/v1/admin/admins/${target.id}/role`)
        .set(as(superAdmin))
        .send({ roleId: readOnly })
        .expect(200);
      // Same token, now refused.
      await http()
        .get('/v1/admin/admin-invitations')
        .set(as(target))
        .expect(403);
    });
  });

  describe('anti-escalation', () => {
    it('refuses to invite with a role holding permissions the inviter lacks', async () => {
      const manager = await createAdmin(ADMIN_MANAGER_ROLE_ID);
      await http()
        .post('/v1/admin/admin-invitations')
        .set(as(manager))
        .send({
          email: freshEmail('escalate'),
          firstName: 'Es',
          lastName: 'Calate',
          reason: 'trying to hand out Super admin',
          adminRoleId: SUPER_ADMIN_ROLE_ID,
        })
        .expect(403);
    });

    it('invites with a role the inviter fully holds, and the invitee receives it', async () => {
      const manager = await createAdmin(ADMIN_MANAGER_ROLE_ID);
      const email = freshEmail('invitee');
      const res = await http()
        .post('/v1/admin/admin-invitations')
        .set(as(manager))
        .send({
          email,
          firstName: 'Ok',
          lastName: 'Invitee',
          reason: 'legit invitation with a role',
          adminRoleId: ADMIN_MANAGER_ROLE_ID,
        })
        .expect(201);
      expect(res.body.adminRole).toEqual({
        id: ADMIN_MANAGER_ROLE_ID,
        name: 'Admin manager',
      });
      const stored = await prisma.adminInvitation.findUnique({
        where: { email },
      });
      expect(stored?.adminRoleId).toBe(ADMIN_MANAGER_ROLE_ID);
    });

    it("refuses to assign a role the actor does not fully hold, or to touch a more powerful admin's role", async () => {
      const manager = await createAdmin(ADMIN_MANAGER_ROLE_ID);
      const colleague = await createAdmin(ADMIN_MANAGER_ROLE_ID);
      const boss = await createAdmin(SUPER_ADMIN_ROLE_ID);
      await http()
        .put(`/v1/admin/admins/${colleague.id}/role`)
        .set(as(manager))
        .send({ roleId: SUPER_ADMIN_ROLE_ID })
        .expect(403);
      await http()
        .put(`/v1/admin/admins/${boss.id}/role`)
        .set(as(manager))
        .send({ roleId: ADMIN_MANAGER_ROLE_ID })
        .expect(403);
      const after = await prisma.user.findMany({
        where: { id: { in: [colleague.id, boss.id] } },
        select: { id: true, adminRoleId: true },
      });
      expect(after.find((u) => u.id === boss.id)?.adminRoleId).toBe(
        SUPER_ADMIN_ROLE_ID,
      );
      expect(after.find((u) => u.id === colleague.id)?.adminRoleId).toBe(
        ADMIN_MANAGER_ROLE_ID,
      );
    });

    it('refuses to create a role with a permission the creator does not hold', async () => {
      const limited = await createRole(['roles.manage']);
      const admin = await createAdmin(limited);
      await http()
        .post('/v1/admin/roles')
        .set(as(admin))
        .send({
          name: `ttw317 escalate ${Date.now()}`,
          permissions: ['admins.invite'],
        })
        .expect(403);
    });
  });

  describe('review findings (TTW-317)', () => {
    it('refuses to edit a role that carries permissions the editor does not hold, even to rename it', async () => {
      const strong = await createRole(['roles.manage', 'admins.manage']);
      const editor = await createAdmin(await createRole(['roles.manage']));
      await http()
        .patch(`/v1/admin/roles/${strong}`)
        .set(as(editor))
        .send({ name: `ttw317 hijack ${Date.now()}` })
        .expect(403);
      await http()
        .patch(`/v1/admin/roles/${strong}`)
        .set(as(editor))
        .send({ permissions: ['roles.manage'] })
        .expect(403);
      const kept = await prisma.adminRolePermission.findMany({
        where: { roleId: strong },
      });
      expect(kept.map((p) => p.permission).sort()).toEqual([
        'admins.manage',
        'roles.manage',
      ]);
    });

    it('refuses to reset the MFA of an admin more powerful than the caller', async () => {
      const manager = await createAdmin(ADMIN_MANAGER_ROLE_ID);
      const boss = await createAdmin(SUPER_ADMIN_ROLE_ID);
      await http()
        .post(`/v1/admin/users/${boss.id}/mfa/reset`)
        .set(as(manager))
        .expect(403);
      const peer = await createAdmin(ADMIN_MANAGER_ROLE_ID);
      await http()
        .post(`/v1/admin/users/${peer.id}/mfa/reset`)
        .set(as(manager))
        .expect(200);
    });

    it('does not turn an invitation without a role into an admin', async () => {
      const email = freshEmail('norole');
      const token = randomBytes(32).toString('hex');
      const inviter = await createAdmin(SUPER_ADMIN_ROLE_ID);
      await prisma.adminInvitation.create({
        data: {
          email,
          firstName: 'No',
          lastName: 'Role',
          reason: 'sent before roles existed',
          tokenHash: createHash('sha256').update(token, 'utf8').digest('hex'),
          expiresAt: new Date(Date.now() + 60_000),
          invitedById: inviter.id,
          adminRoleId: null,
        },
      });
      const res = await http()
        .post('/v1/auth/admin/accept-invitation')
        .send({ token, password: PASSWORD });
      expect(res.status).toBe(400);
      expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
    });
  });

  describe('managing roles', () => {
    it('creates, edits and deletes a custom role, audited, and keeps system roles read-only', async () => {
      const superAdmin = await createAdmin(SUPER_ADMIN_ROLE_ID);
      const name = `ttw317 custom ${Date.now()}`;
      const created = await http()
        .post('/v1/admin/roles')
        .set(as(superAdmin))
        .send({ name, description: 'Test', permissions: ['admins.invite'] })
        .expect(201);
      roleIds.push(created.body.id);
      expect(created.body).toMatchObject({
        name,
        isSystem: false,
        permissions: ['admins.invite'],
        adminCount: 0,
      });

      await http()
        .post('/v1/admin/roles')
        .set(as(superAdmin))
        .send({ name, permissions: ['admins.invite'] })
        .expect(409);
      await http()
        .post('/v1/admin/roles')
        .set(as(superAdmin))
        .send({ name: `${name} x`, permissions: ['payouts.approve'] })
        .expect(400);

      const updated = await http()
        .patch(`/v1/admin/roles/${created.body.id}`)
        .set(as(superAdmin))
        .send({ permissions: ['admins.invite', 'admins.manage'] })
        .expect(200);
      expect(updated.body.permissions).toEqual([
        'admins.invite',
        'admins.manage',
      ]);

      await http()
        .patch(`/v1/admin/roles/${SUPER_ADMIN_ROLE_ID}`)
        .set(as(superAdmin))
        .send({ name: 'Renamed' })
        .expect(403);
      await http()
        .delete(`/v1/admin/roles/${ADMIN_MANAGER_ROLE_ID}`)
        .set(as(superAdmin))
        .expect(403);

      const holder = await createAdmin(created.body.id);
      await http()
        .delete(`/v1/admin/roles/${created.body.id}`)
        .set(as(superAdmin))
        .expect(409);
      await prisma.user.update({
        where: { id: holder.id },
        data: { adminRoleId: ADMIN_MANAGER_ROLE_ID },
      });
      await http()
        .delete(`/v1/admin/roles/${created.body.id}`)
        .set(as(superAdmin))
        .expect(204);

      const events = await prisma.auditLog.findMany({
        where: { entityId: created.body.id },
        select: { eventName: true, before: true, after: true },
      });
      expect(events.map((e) => e.eventName).sort()).toEqual([
        'admin.role.created',
        'admin.role.deleted',
        'admin.role.updated',
      ]);
      const upd = events.find((e) => e.eventName === 'admin.role.updated');
      expect(upd?.before).toMatchObject({ permissions: ['admins.invite'] });
      expect(upd?.after).toMatchObject({
        permissions: ['admins.invite', 'admins.manage'],
      });
    });

    it('audits an assignment with before and after', async () => {
      const superAdmin = await createAdmin(SUPER_ADMIN_ROLE_ID);
      const target = await createAdmin(ADMIN_MANAGER_ROLE_ID);
      const role = await createRole(['admins.reset_mfa']);
      await http()
        .put(`/v1/admin/admins/${target.id}/role`)
        .set(as(superAdmin))
        .send({ roleId: role })
        .expect(200);
      const entry = await prisma.auditLog.findFirst({
        where: {
          eventName: 'admin.user.admin_role_assigned',
          entityId: target.id,
        },
      });
      expect(entry?.actorUserId).toBe(superAdmin.id);
      expect(entry?.before).toEqual({ adminRole: 'Admin manager' });
      expect(entry?.after).toMatchObject({ adminRole: expect.any(String) });
    });

    it('survives two admins editing the same role at once', async () => {
      const a = await createAdmin(SUPER_ADMIN_ROLE_ID);
      const b = await createAdmin(SUPER_ADMIN_ROLE_ID);
      const roleId = await createRole(['admins.invite']);
      const results = await Promise.all([
        http()
          .patch(`/v1/admin/roles/${roleId}`)
          .set(as(a))
          .send({ permissions: ['admins.invite', 'admins.manage'] }),
        http()
          .patch(`/v1/admin/roles/${roleId}`)
          .set(as(b))
          .send({ permissions: ['admins.reset_mfa'] }),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      const rows = await prisma.adminRolePermission.findMany({
        where: { roleId },
      });
      const codes = rows.map((r) => r.permission).sort();
      // One writer won completely: never a mix, never a duplicate.
      expect([
        ['admins.invite', 'admins.manage'],
        ['admins.reset_mfa'],
      ]).toContainEqual(codes);
    });
  });

  describe('the last holder of roles.manage', () => {
    it('cannot be removed: the rule throws when nobody else holds roles.manage', async () => {
      const me = await createAdmin(SUPER_ADMIN_ROLE_ID);
      class Rollback extends Error {}
      await expect(
        prisma.$transaction(async (tx) => {
          // Inside this rolled-back transaction, nobody but `me` holds roles.manage.
          await tx.user.updateMany({
            where: { id: { not: me.id }, role: UserRole.ADMIN },
            data: { adminRoleId: null },
          });
          await expect(
            assertAnotherRoleManagerRemains(tx, { exceptUserId: me.id }),
          ).rejects.toMatchObject({ status: 409 });
          await expect(
            assertAnotherRoleManagerRemains(tx, {
              exceptRoleId: SUPER_ADMIN_ROLE_ID,
            }),
          ).rejects.toMatchObject({ status: 409 });
          throw new Rollback();
        }),
      ).rejects.toBeInstanceOf(Rollback);
    });

    it('is satisfied while another active admin holds it', async () => {
      const a = await createAdmin(SUPER_ADMIN_ROLE_ID);
      await createAdmin(SUPER_ADMIN_ROLE_ID);
      await prisma.$transaction(async (tx) => {
        await expect(
          assertAnotherRoleManagerRemains(tx, { exceptUserId: a.id }),
        ).resolves.toBeUndefined();
      });
    });
  });
});
