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
  AuditAction,
  AuthSurface,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';
const ENTITY = 'Ttw334Thing';

type Actor = { id: string; auth: string };

/**
 * TTW-334: the admin activity journal (read side) against real Postgres, the production module
 * graph and real HTTP.
 */
describe('Admin activity journal (TTW-334)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  let counter = 0;
  let superAdmin: Actor;
  let reader: Actor;
  let otherRole: Actor;
  let noRole: Actor;
  let writer: Actor;
  const suffix = Date.now();

  async function createRole(permissions: string[]) {
    counter += 1;
    const role = await prisma.adminRole.create({
      data: {
        name: `ttw334 role ${suffix}-${counter}`,
        permissions: {
          create: permissions.map((permission) => ({ permission })),
        },
      },
    });
    roleIds.push(role.id);
    return role.id;
  }

  async function createAdmin(
    label: string,
    adminRoleId: string | null,
  ): Promise<Actor> {
    counter += 1;
    const email = `ttw334-${label}-${suffix}-${counter}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ADMIN,
        adminRoleId,
        status: UserStatus.ACTIVE,
        firstName: `Ttw334${label}`,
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
    return { id: user.id, auth: `Bearer ${session.access_token}` };
  }

  async function seed(
    entries: Array<{
      eventName: string;
      entityId?: string;
      occurredAt?: Date;
      actorUserId?: string | null;
      targetType?: string | null;
      targetId?: string | null;
      before?: unknown;
      after?: unknown;
      note?: string | null;
      ipAddress?: string | null;
      userAgent?: string | null;
    }>,
  ) {
    counter += 1;
    for (const e of entries) {
      await prisma.auditLog.create({
        data: {
          eventName: e.eventName,
          action: AuditAction.UPDATE,
          entityType: ENTITY,
          entityId: e.entityId ?? `ttw334-${suffix}`,
          occurredAt: e.occurredAt ?? new Date(),
          actorUserId: e.actorUserId ?? null,
          targetType: e.targetType ?? null,
          targetId: e.targetId ?? null,
          before: (e.before ?? undefined) as never,
          after: (e.after ?? undefined) as never,
          note: e.note ?? null,
          ipAddress: e.ipAddress ?? null,
          userAgent: e.userAgent ?? null,
        },
      });
    }
  }

  const list = (actor: Actor, query = '') =>
    request(app.getHttpServer())
      .get(`/v1/admin/audit-logs?entityType=${ENTITY}${query}`)
      .set('Authorization', actor.auth);

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    await resetAuthIpRateLimits();
    superAdmin = await createAdmin('super', SUPER_ADMIN_ROLE_ID);
    reader = await createAdmin('reader', await createRole(['audit.view']));
    otherRole = await createAdmin('other', await createRole(['orders.view']));
    noRole = await createAdmin('norole', null);
    writer = await createAdmin('writer', null);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.auditLog.deleteMany({ where: { entityType: ENTITY } });
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: userIds } },
      });
      await prisma.authSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma.adminRole.deleteMany({ where: { id: { in: roleIds } } });
    }
    await closeE2eApp(app);
  });

  beforeEach(async () => {
    await prisma.auditLog.deleteMany({ where: { entityType: ENTITY } });
  });

  describe('permission', () => {
    it('R-T1: needs audit.view; the Super admin has it; others and anonymous callers do not', async () => {
      await list(superAdmin).expect(200);
      await list(reader).expect(200);
      await list(otherRole).expect(403);
      await list(noRole).expect(403);
      await request(app.getHttpServer())
        .get('/v1/admin/audit-logs')
        .expect(401);
    });

    it('lists audit.view among the codes of the Super admin', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/admin/me/permissions')
        .set('Authorization', superAdmin.auth)
        .expect(200);
      expect(response.body.permissions).toContain('audit.view');
    });
  });

  describe('what is readable', () => {
    it('R-T2: returns allowed families only, and refuses to filter on an excluded one', async () => {
      await seed([
        { eventName: 'catalog.ttw334.set' },
        { eventName: 'admin.ttw334.updated' },
        { eventName: 'auth.login.succeeded' },
        { eventName: 'privacy.export.requested' },
        { eventName: 'webhook.payment.charge_success' },
        { eventName: 'system.campaign.ended' },
        { eventName: 'customer.order.cancelled' },
      ]);
      const response = await list(reader, '&limit=100').expect(200);
      const names = (response.body.items as Array<{ eventName: string }>)
        .map((i) => i.eventName)
        .sort();
      expect(names).toEqual(['admin.ttw334.updated', 'catalog.ttw334.set']);
      await list(reader, '&eventName=auth.login.succeeded').expect(400);
      await list(reader, '&family=auth').expect(400);
      await list(reader, '&family=privacy').expect(400);
      await list(
        reader,
        '&family=catalog&eventName=admin.ttw334.updated',
      ).expect(400);
    });

    it('does not return the IP address or the device', async () => {
      await seed([
        {
          eventName: 'catalog.ttw334.set',
          ipAddress: '203.0.113.9',
          userAgent: 'ttw334-agent',
        },
      ]);
      const response = await list(reader).expect(200);
      expect(JSON.stringify(response.body)).not.toContain('203.0.113.9');
      expect(JSON.stringify(response.body)).not.toContain('ttw334-agent');
    });

    it('R-T3: masks secrets even when they were stored unredacted', async () => {
      await seed([
        {
          eventName: 'catalog.ttw334.set',
          before: { amount: '1000.00', password: 'hunter2' },
          after: {
            amount: '900.00',
            nested: { accessToken: 'abc', accountNumber: '0123456789' },
          },
        },
      ]);
      const response = await list(reader).expect(200);
      const text = JSON.stringify(response.body);
      expect(text).not.toContain('hunter2');
      expect(text).not.toContain('abc"');
      expect(text).not.toContain('0123456789');
      expect(response.body.items[0].before.amount).toBe('1000.00');
      expect(response.body.items[0].before.password).toBe('[REDACTED]');
    });

    it('masks secrets written inside a note or a text value, and caps the note length', async () => {
      await seed([
        {
          eventName: 'catalog.ttw334.set',
          note: `done with Bearer abc.def.ghi and token=zzz ${'x'.repeat(600)}`,
          after: { info: 'sk_live_abcdef123456' },
        },
      ]);
      const item = (await list(reader).expect(200)).body.items[0];
      expect(item.note).not.toContain('abc.def.ghi');
      expect(item.note).not.toContain('zzz');
      expect(item.note.length).toBeLessThanOrEqual(500);
      expect(JSON.stringify(item.after)).not.toContain('sk_live_abcdef123456');
    });

    it('replaces a field that is too large and says so, without hiding that it changed', async () => {
      await seed([
        {
          eventName: 'catalog.ttw334.set',
          before: { blob: 'q'.repeat(25_000) },
          after: { blob: 'r'.repeat(25_000) },
        },
      ]);
      const item = (await list(reader).expect(200)).body.items[0];
      expect(item.truncated).toBe(true);
      expect(item.before).toBe('[Too large to show]');
      expect(item.changedFields).toEqual(['blob']);
    });

    it('marks what changed between before and after', async () => {
      await seed([
        {
          eventName: 'catalog.ttw334.set',
          before: { amount: '1000.00', currency: 'NGN' },
          after: { amount: '900.00', currency: 'NGN' },
        },
      ]);
      const response = await list(reader).expect(200);
      expect(response.body.items[0].changedFields).toEqual(['amount']);
    });
  });

  describe('paging and filters', () => {
    it('R-T4: pages through entries with the same timestamp, once each, while new ones arrive', async () => {
      const at = new Date('2026-12-01T10:00:00.000Z');
      await seed(
        Array.from({ length: 60 }, (_, i) => ({
          eventName: 'catalog.ttw334.set',
          entityId: `ttw334-${suffix}-${i}`,
          occurredAt: at,
        })),
      );
      const seen: string[] = [];
      let cursor: string | null = null;
      let inserted = false;
      for (let page = 0; page < 10; page += 1) {
        const query: string = `&limit=25${cursor ? `&cursor=${cursor}` : ''}`;
        const response = await list(reader, query).expect(200);
        seen.push(...response.body.items.map((i: { id: string }) => i.id));
        if (!inserted) {
          inserted = true;
          await seed([
            { eventName: 'catalog.ttw334.set', occurredAt: new Date() },
          ]);
        }
        cursor = response.body.nextCursor;
        if (!cursor) break;
      }
      expect(seen).toHaveLength(60);
      expect(new Set(seen).size).toBe(60);
    });

    it('R-T5: filters by object, parent, actor, family, event and period', async () => {
      await seed([
        {
          eventName: 'catalog.ttw334.set',
          entityId: 'a',
          targetType: 'Product',
          targetId: 'p1',
          actorUserId: writer.id,
          occurredAt: new Date('2026-11-01T00:00:00.000Z'),
        },
        {
          eventName: 'discount.ttw334.update',
          entityId: 'b',
          targetType: 'Product',
          targetId: 'p2',
          occurredAt: new Date('2026-12-01T00:00:00.000Z'),
        },
      ]);
      const ids = async (query: string) =>
        (
          (await list(reader, query).expect(200)).body.items as Array<{
            entityId: string;
          }>
        ).map((i) => i.entityId);
      expect(await ids('&entityId=a')).toEqual(['a']);
      expect(await ids('&targetType=Product&targetId=p2')).toEqual(['b']);
      expect(await ids(`&actorUserId=${writer.id}`)).toEqual(['a']);
      expect(await ids('&family=discount')).toEqual(['b']);
      expect(await ids('&eventName=catalog.ttw334.set')).toEqual(['a']);
      expect(await ids('&from=2026-11-15&to=2026-12-15')).toEqual(['b']);
      expect(await ids('&from=2026-10-01&to=2026-11-15')).toEqual(['a']);
    });

    it('answers 400 for a bad limit, date, range or cursor', async () => {
      await list(reader, '&limit=0').expect(400);
      await list(reader, '&limit=101').expect(400);
      await list(reader, '&from=not-a-date').expect(400);
      await list(reader, '&from=2026-12-02&to=2026-12-01').expect(400);
      await list(reader, '&cursor=garbage').expect(400);
    });
  });

  describe('who did it', () => {
    it('R-T6: shows the actor, and null for a deleted account, without failing', async () => {
      const gone = await createAdmin('gone', null);
      await seed([
        {
          eventName: 'catalog.ttw334.set',
          entityId: 'x',
          actorUserId: gone.id,
        },
        {
          eventName: 'catalog.ttw334.set',
          entityId: 'y',
          actorUserId: writer.id,
        },
      ]);
      await prisma.authSession.deleteMany({ where: { userId: gone.id } });
      await prisma.user.delete({ where: { id: gone.id } });
      const response = await list(reader, '&limit=100').expect(200);
      const byId = new Map(
        (
          response.body.items as Array<{
            entityId: string;
            actor: { id: string; displayName: string } | null;
          }>
        ).map((i) => [i.entityId, i.actor]),
      );
      expect(byId.get('x')).toBeNull();
      expect(byId.get('y')?.id).toBe(writer.id);
      expect(byId.get('y')?.displayName).toContain('Ttw334');
    });
  });
});
