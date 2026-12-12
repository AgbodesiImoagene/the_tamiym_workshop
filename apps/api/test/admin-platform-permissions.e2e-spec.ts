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
import {
  ADMIN_MANAGER_ROLE_ID,
  SUPER_ADMIN_ROLE_ID,
} from '../src/auth/admin-permissions';
import {
  AuthSurface,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';
const NONE = 'ttw326-none';

type Route = {
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  body?: Record<string, unknown>;
};

const ANALYTICS_VIEW: Route[] = [
  { method: 'get', path: '/v1/admin/analytics/overview' },
  { method: 'get', path: '/v1/admin/analytics/payouts' },
  { method: 'get', path: '/v1/admin/analytics/money-metrics' },
  {
    method: 'get',
    path: `/v1/admin/analytics/campaigns/${NONE}/snapshot`,
  },
  { method: 'get', path: '/v1/admin/analytics/drilldowns/orders' },
  { method: 'get', path: '/v1/admin/analytics/drilldowns/settlements' },
  { method: 'get', path: '/v1/admin/analytics/drilldowns/refunds' },
  { method: 'get', path: '/v1/admin/analytics/drilldowns/payouts' },
  { method: 'get', path: '/v1/admin/analytics/drilldowns/reconciliation' },
];

const ANALYTICS_EXPORT: Route[] = [
  { method: 'get', path: '/v1/admin/analytics/export' },
];

const NOTIFICATIONS_MANAGE: Route[] = [
  { method: 'get', path: '/v1/admin/notification-routes' },
  { method: 'get', path: '/v1/admin/notification-routes/events' },
  { method: 'get', path: `/v1/admin/notification-routes/${NONE}` },
  // Invalid body: a holder gets 400, nothing is created.
  { method: 'post', path: '/v1/admin/notification-routes', body: {} },
  {
    method: 'patch',
    path: `/v1/admin/notification-routes/${NONE}`,
    body: { enabled: false },
  },
  { method: 'delete', path: `/v1/admin/notification-routes/${NONE}` },
  { method: 'get', path: '/v1/admin/notification-dead-letters' },
  { method: 'get', path: `/v1/admin/notification-dead-letters/${NONE}` },
  {
    method: 'post',
    path: `/v1/admin/notification-dead-letters/${NONE}/acknowledge`,
    body: {},
  },
  {
    method: 'post',
    path: `/v1/admin/notification-dead-letters/${NONE}/replay`,
    body: { reason: 'permission test' },
  },
  {
    method: 'post',
    path: '/v1/admin/notification-dead-letters/replay/bulk',
    body: { ids: [NONE], reason: 'permission test' },
  },
];

const NOTIFICATIONS_BROADCAST: Route[] = [
  {
    method: 'post',
    path: '/v1/admin/notifications/email/broadcast',
    // Dry run: never queues anything, even for a holder.
    body: {
      audience: 'USER_IDS',
      userIds: ['00000000-0000-4000-8000-000000000000'],
      subject: 'permission test',
      htmlBody: '<p>permission test</p>',
      dryRun: true,
    },
  },
];

const SETTINGS_MANAGE: Route[] = [
  { method: 'get', path: '/v1/admin/site-settings' },
  // Empty body: changes nothing for a holder.
  { method: 'patch', path: '/v1/admin/site-settings', body: {} },
];

const USERS_VIEW: Route[] = [
  { method: 'get', path: '/v1/admin/users' },
  { method: 'get', path: '/v1/admin/users/page' },
];

const ADMINS_VIEW: Route[] = [
  { method: 'get', path: '/v1/admin/users/admins' },
];

/** Left open to any admin on purpose: the UI needs them, and they hold no personal data. */
const OPEN_READS: Route[] = [
  { method: 'get', path: '/v1/admin/me/permissions' },
  { method: 'get', path: '/v1/admin/roles' },
  { method: 'get', path: '/v1/admin/roles/permissions' },
];

const GUARDED: ReadonlyArray<readonly [string, Route[]]> = [
  ['analytics.view', ANALYTICS_VIEW],
  ['analytics.export', ANALYTICS_EXPORT],
  ['notifications.manage', NOTIFICATIONS_MANAGE],
  ['notifications.broadcast', NOTIFICATIONS_BROADCAST],
  ['settings.manage', SETTINGS_MANAGE],
  ['users.view', USERS_VIEW],
  ['admins.view', ADMINS_VIEW],
];

/**
 * TTW-326: analytics, notifications, site settings and user lists need their own permission.
 * Production AppModule, real Postgres. A "pass" is any status but 403 (the routes are aimed at ids
 * that do not exist, or at bodies that change nothing).
 */
describe('Admin platform permissions (TTW-326)', () => {
  const suffix = `${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  let counter = 0;

  type Actor = { id: string; auth: string };
  const holders = new Map<string, Actor>();
  let superAdmin: Actor;
  let adminManager: Actor;
  let noRole: Actor;
  let customer: Actor;
  let organiser: Actor;
  let settingsOnly: Actor;
  let settingsAndApprove: Actor;
  let approveOnly: Actor;
  let createdSettingsRow = false;

  async function createRole(permissions: string[]): Promise<string> {
    counter += 1;
    const role = await prisma.adminRole.create({
      data: {
        name: `ttw326 role ${suffix}-${counter}`,
        permissions: {
          create: permissions.map((permission) => ({ permission })),
        },
      },
    });
    roleIds.push(role.id);
    return role.id;
  }

  async function createUser(
    role: UserRole,
    label: string,
    adminRoleId?: string | null,
  ): Promise<Actor> {
    counter += 1;
    const email = `ttw326-${label}-${suffix}-${counter}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role,
        adminRoleId: role === UserRole.ADMIN ? (adminRoleId ?? null) : null,
        status: UserStatus.ACTIVE,
        firstName: 'Platform',
        lastName: label,
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
    if (role === UserRole.ADMIN) {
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
    const login = await authService.login(
      { email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    if (isMfaChallengeResponse(login)) throw new Error('no MFA expected');
    return { id: user.id, auth: `Bearer ${login.access_token}` };
  }

  const call = (route: Route, actor: Actor) => {
    const req = request(app.getHttpServer())[route.method](route.path);
    req.set('Authorization', actor.auth);
    return route.body ? req.send(route.body) : req;
  };

  const notForbidden = async (route: Route, actor: Actor) => {
    const res = await call(route, actor);
    expect(res.status).not.toBe(403);
    expect(res.status).not.toBe(401);
  };

  const readSettings = () =>
    prisma.siteSettings.findUniqueOrThrow({ where: { id: 'default' } });

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    await resetAuthIpRateLimits();

    for (const [code] of GUARDED) {
      holders.set(
        code,
        await createUser(UserRole.ADMIN, code, await createRole([code])),
      );
    }
    superAdmin = await createUser(UserRole.ADMIN, 'super', SUPER_ADMIN_ROLE_ID);
    adminManager = await createUser(
      UserRole.ADMIN,
      'manager',
      ADMIN_MANAGER_ROLE_ID,
    );
    noRole = await createUser(UserRole.ADMIN, 'norole', null);
    settingsOnly = holders.get('settings.manage') as Actor;
    settingsAndApprove = await createUser(
      UserRole.ADMIN,
      'settings-approve',
      await createRole(['settings.manage', 'payouts.approve']),
    );
    approveOnly = await createUser(
      UserRole.ADMIN,
      'approve-only',
      await createRole(['payouts.approve']),
    );
    customer = await createUser(UserRole.CUSTOMER, 'customer');
    organiser = await createUser(UserRole.ORGANIZER, 'organiser');

    // The payout-field tests need a settings row. Create it only if the database has none.
    const existing = await prisma.siteSettings.findUnique({
      where: { id: 'default' },
    });
    if (!existing) {
      await prisma.siteSettings.create({
        data: { id: 'default', vatRate: 0.075 },
      });
      createdSettingsRow = true;
    }
  });

  afterAll(async () => {
    if (prisma) {
      if (createdSettingsRow) {
        await prisma.siteSettings.deleteMany({ where: { id: 'default' } });
      }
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

  it('covers the 27 guarded routes and the 3 open reads', () => {
    const total = GUARDED.reduce((n, [, routes]) => n + routes.length, 0);
    expect(total).toBe(27);
    expect(OPEN_READS).toHaveLength(3);
  });

  describe.each(GUARDED)('%s', (code, routes) => {
    describe.each(routes)('$method $path', (route) => {
      it('refuses an admin holding only another code, an admin without a role, a customer and an organiser', async () => {
        for (const [otherCode, actor] of holders) {
          if (otherCode !== code) await call(route, actor).expect(403);
        }
        await call(route, noRole).expect(403);
        await call(route, customer).expect(403);
        await call(route, organiser).expect(403);
      });

      it('accepts the holder and the Super admin', async () => {
        await notForbidden(route, holders.get(code) as Actor);
        await notForbidden(route, superAdmin);
      });

      it(
        code === 'admins.view'
          ? 'accepts the Admin manager'
          : 'refuses the Admin manager',
        async () => {
          if (code === 'admins.view') {
            await notForbidden(route, adminManager);
          } else {
            await call(route, adminManager).expect(403);
          }
        },
      );
    });
  });

  describe.each(OPEN_READS)('open to any admin: $method $path', (route) => {
    it('answers an admin without a role, and still refuses a customer', async () => {
      await call(route, noRole).expect(200);
      await call(route, adminManager).expect(200);
      await call(route, customer).expect(403);
    });
  });

  it('a refused broadcast and a refused notification route creation leave no trace', async () => {
    const routesBefore = await prisma.adminNotificationRoute.count();
    const outboxBefore = await prisma.notificationOutbox.count();
    await call(
      {
        method: 'post',
        path: '/v1/admin/notification-routes',
        body: { eventKey: 'admin.order.placed', name: 'ttw326 refused' },
      },
      noRole,
    ).expect(403);
    await call(
      {
        method: 'post',
        path: '/v1/admin/notifications/email/broadcast',
        body: {
          audience: 'VERIFIED_CUSTOMERS',
          subject: 'refused',
          htmlBody: '<p>refused</p>',
        },
      },
      holders.get('notifications.manage') as Actor,
    ).expect(403);
    expect(await prisma.adminNotificationRoute.count()).toBe(routesBefore);
    expect(await prisma.notificationOutbox.count()).toBe(outboxBefore);
  });

  it('a refused export writes no export audit row', async () => {
    const before = await prisma.auditLog.count({
      where: { eventName: 'admin.analytics.export' },
    });
    await call(
      { method: 'get', path: '/v1/admin/analytics/export' },
      holders.get('analytics.view') as Actor,
    ).expect(403);
    expect(
      await prisma.auditLog.count({
        where: { eventName: 'admin.analytics.export' },
      }),
    ).toBe(before);
  });

  it('applies a role change to an open session at once', async () => {
    const target = await createUser(
      UserRole.ADMIN,
      'moving',
      await createRole(['users.view']),
    );
    const route: Route = { method: 'get', path: '/v1/admin/users/page' };
    await call(route, target).expect(200);
    const emptyRole = await createRole([]);
    await prisma.user.update({
      where: { id: target.id },
      data: { adminRoleId: emptyRole },
    });
    await call(route, target).expect(403);
  });

  describe('payout fields of the site settings (TTW-322 Q7)', () => {
    const patch = (actor: Actor, body: Record<string, unknown>) =>
      call({ method: 'patch', path: '/v1/admin/site-settings', body }, actor);

    it('refuses to change a payout field without payouts.approve, and writes nothing', async () => {
      const before = await readSettings();
      const storedMin =
        before.minimumPayoutAmount == null
          ? 1000
          : Number(before.minimumPayoutAmount) + 1;
      const changes: Record<string, unknown>[] = [
        {
          payoutMode:
            before.payoutMode === 'MANUAL'
              ? 'AUTO_APPROVAL_REQUIRED'
              : 'MANUAL',
        },
        {
          payoutCadenceDays:
            before.payoutCadenceDays === 90 ? 89 : before.payoutCadenceDays + 1,
        },
        {
          payoutSettlementHoldDays:
            before.payoutSettlementHoldDays === 365
              ? 364
              : before.payoutSettlementHoldDays + 1,
        },
        { minimumPayoutAmount: storedMin },
        { payoutMode: 'AUTO_EXECUTE' },
      ];
      for (const change of changes) {
        await patch(settingsOnly, change).expect(403);
      }
      const after = await readSettings();
      expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime());
      expect(after.payoutMode).toBe(before.payoutMode);
      expect(after.payoutCadenceDays).toBe(before.payoutCadenceDays);
    });

    it('lets settings.manage alone resend the stored payout values and change the rest', async () => {
      const before = await readSettings();
      const res = await patch(settingsOnly, {
        vatRate: Number(before.vatRate),
        payoutMode: before.payoutMode,
        payoutCadenceDays: before.payoutCadenceDays,
        payoutSettlementHoldDays: before.payoutSettlementHoldDays,
        ...(before.minimumPayoutAmount != null
          ? { minimumPayoutAmount: Number(before.minimumPayoutAmount) }
          : {}),
      });
      expect(res.status).toBe(200);
      const after = await readSettings();
      expect(after.payoutMode).toBe(before.payoutMode);
      expect(after.payoutCadenceDays).toBe(before.payoutCadenceDays);
      expect(after.payoutSettlementHoldDays).toBe(
        before.payoutSettlementHoldDays,
      );
    });

    it('lets settings.manage with payouts.approve change a payout field (and restores it)', async () => {
      const before = await readSettings();
      const changed =
        before.payoutCadenceDays === 90 ? 89 : before.payoutCadenceDays + 1;
      try {
        await patch(settingsAndApprove, {
          payoutCadenceDays: changed,
        }).expect(200);
        expect((await readSettings()).payoutCadenceDays).toBe(changed);
      } finally {
        await patch(settingsAndApprove, {
          payoutCadenceDays: before.payoutCadenceDays,
        });
      }
      expect((await readSettings()).payoutCadenceDays).toBe(
        before.payoutCadenceDays,
      );
    });

    it('refuses payouts.approve alone, which does not hold settings.manage', async () => {
      await patch(approveOnly, { payoutCadenceDays: 14 }).expect(403);
      await call(
        { method: 'get', path: '/v1/admin/site-settings' },
        approveOnly,
      ).expect(403);
    });
  });
});
