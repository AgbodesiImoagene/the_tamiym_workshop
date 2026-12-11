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
  PayoutMode,
  PayoutRunStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

type Code =
  | 'payouts.view'
  | 'payouts.prepare'
  | 'payouts.approve'
  | 'reconciliation.view'
  | 'reconciliation.manage'
  | 'reconciliation.approve';

type Route = {
  method: 'get' | 'post' | 'patch';
  path: string;
  body?: Record<string, unknown>;
  permission: Code;
};

const NONE = 'ttw322-none';

/** The 21 guarded routes of TTW-322, aimed at ids that do not exist: past the guard the answer is not 403. */
const ROUTES: Route[] = [
  { method: 'get', path: '/v1/admin/payout-runs', permission: 'payouts.view' },
  {
    method: 'get',
    path: '/v1/admin/payout-runs/preview',
    permission: 'payouts.view',
  },
  {
    method: 'post',
    path: '/v1/admin/payout-runs',
    body: {},
    permission: 'payouts.prepare',
  },
  {
    method: 'post',
    path: `/v1/admin/payout-runs/${NONE}/approve`,
    permission: 'payouts.approve',
  },
  {
    method: 'post',
    path: `/v1/admin/payout-runs/${NONE}/execute`,
    permission: 'payouts.approve',
  },
  {
    method: 'post',
    path: `/v1/admin/payout-runs/payouts/${NONE}/retry`,
    permission: 'payouts.approve',
  },
  {
    method: 'post',
    path: `/v1/admin/payouts/${NONE}/approve-manual`,
    permission: 'payouts.approve',
  },
  {
    method: 'patch',
    path: `/v1/admin/payout-profiles/${NONE}/status`,
    body: { status: 'VERIFIED' },
    permission: 'payouts.approve',
  },
  {
    method: 'post',
    path: `/v1/admin/campaigns/${NONE}/payouts`,
    body: {},
    permission: 'payouts.approve',
  },
  {
    method: 'post',
    path: `/v1/admin/campaigns/${NONE}/payouts/manual-adjustment`,
    body: {},
    permission: 'payouts.prepare',
  },
  {
    method: 'patch',
    path: `/v1/admin/campaigns/${NONE}/payout-policy`,
    body: { payoutMode: 'MANUAL' },
    permission: 'payouts.approve',
  },
  {
    method: 'get',
    path: '/v1/admin/reconciliation/runs',
    permission: 'reconciliation.view',
  },
  {
    method: 'get',
    path: `/v1/admin/reconciliation/runs/${NONE}`,
    permission: 'reconciliation.view',
  },
  {
    method: 'get',
    path: '/v1/admin/reconciliation/findings',
    permission: 'reconciliation.view',
  },
  {
    method: 'get',
    path: `/v1/admin/reconciliation/findings/${NONE}`,
    permission: 'reconciliation.view',
  },
  {
    method: 'get',
    path: '/v1/admin/reconciliation/findings/export',
    permission: 'reconciliation.view',
  },
  {
    method: 'post',
    path: '/v1/admin/reconciliation/runs/internal',
    permission: 'reconciliation.manage',
  },
  {
    method: 'post',
    path: '/v1/admin/reconciliation/runs/provider',
    body: {},
    permission: 'reconciliation.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/reconciliation/findings/${NONE}/acknowledge`,
    body: {},
    permission: 'reconciliation.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/reconciliation/findings/${NONE}/repair-request`,
    body: {},
    permission: 'reconciliation.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/reconciliation/repairs/${NONE}/approve`,
    permission: 'reconciliation.approve',
  },
];

const CODES: Code[] = [
  'payouts.view',
  'payouts.prepare',
  'payouts.approve',
  'reconciliation.view',
  'reconciliation.manage',
  'reconciliation.approve',
];

/**
 * TTW-322: the 21 payout and reconciliation routes need one of six permissions; the creator of a
 * payout run cannot approve it. Real Postgres and HTTP, production module wiring. Nothing here
 * calls Paystack: every call is refused, or aimed at an id that does not exist.
 */
describe('Admin payout and reconciliation permissions (TTW-322)', () => {
  const suffix = `${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const runIds: string[] = [];
  let counter = 0;

  type Actor = { id: string; auth: string };
  const holders = {} as Record<Code, Actor>;
  let superAdmin: Actor;
  let adminManager: Actor;
  let noRole: Actor;
  let customer: Actor;
  let organiser: Actor;
  let both: Actor;
  let otherApprover: Actor;

  async function createRole(permissions: string[]): Promise<string> {
    counter += 1;
    const role = await prisma.adminRole.create({
      data: {
        name: `ttw322 role ${suffix}-${counter}`,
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
    const email = `ttw322-${label}-${suffix}-${counter}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role,
        adminRoleId: role === UserRole.ADMIN ? (adminRoleId ?? null) : null,
        status: UserStatus.ACTIVE,
        firstName: 'Money',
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

  async function makeRun(requestedByUserId: string | null) {
    const run = await prisma.payoutRun.create({
      data: {
        scheduledFor: new Date(),
        cutoffAt: new Date(),
        mode: PayoutMode.AUTO_APPROVAL_REQUIRED,
        status: PayoutRunStatus.DRAFT,
        requestedByUserId,
        policyVersion: 'ttw322-test',
      },
    });
    runIds.push(run.id);
    return run;
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    await resetAuthIpRateLimits();

    for (const code of CODES) {
      holders[code] = await createUser(
        UserRole.ADMIN,
        code.replace('.', '-'),
        await createRole([code]),
      );
    }
    both = await createUser(
      UserRole.ADMIN,
      'both',
      await createRole(['payouts.prepare', 'payouts.approve']),
    );
    otherApprover = await createUser(
      UserRole.ADMIN,
      'other',
      await createRole(['payouts.approve']),
    );
    superAdmin = await createUser(UserRole.ADMIN, 'super', SUPER_ADMIN_ROLE_ID);
    adminManager = await createUser(
      UserRole.ADMIN,
      'manager',
      ADMIN_MANAGER_ROLE_ID,
    );
    noRole = await createUser(UserRole.ADMIN, 'norole', null);
    customer = await createUser(UserRole.CUSTOMER, 'customer');
    organiser = await createUser(UserRole.ORGANIZER, 'organiser');
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.payoutRun.deleteMany({ where: { id: { in: runIds } } });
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

  describe.each(ROUTES)('$method $path', (route) => {
    it(`needs ${route.permission}: an admin holding only another money right gets 403`, async () => {
      for (const code of CODES.filter((c) => c !== route.permission)) {
        await call(route, holders[code]).expect(403);
      }
    });

    it(`is passed by an admin holding only ${route.permission}`, async () => {
      const response = await call(route, holders[route.permission]);
      expect(response.status).not.toBe(403);
      expect(response.status).not.toBe(401);
    });

    it('refuses the Admin manager, an admin without a role, an organiser and a customer', async () => {
      await call(route, adminManager).expect(403);
      await call(route, noRole).expect(403);
      await call(route, organiser).expect(403);
      await call(route, customer).expect(403);
    });

    it('is still open to a Super admin', async () => {
      const response = await call(route, superAdmin);
      expect(response.status).not.toBe(403);
      expect(response.status).not.toBe(401);
    });
  });

  describe('a refused request changes nothing', () => {
    it('a view-only admin cannot create a run, approve, execute or request an adjustment', async () => {
      const run = await makeRun(null);
      const runsBefore = await prisma.payoutRun.count();
      const auditBefore = await prisma.auditLog.count({
        where: { entityType: 'PayoutRun' },
      });
      const viewer = holders['payouts.view'];

      await request(app.getHttpServer())
        .post('/v1/admin/payout-runs')
        .set('Authorization', viewer.auth)
        .send({
          scheduledFor: new Date().toISOString(),
          cutoffAt: new Date().toISOString(),
          mode: 'AUTO_APPROVAL_REQUIRED',
        })
        .expect(403);
      await request(app.getHttpServer())
        .post(`/v1/admin/payout-runs/${run.id}/approve`)
        .set('Authorization', viewer.auth)
        .expect(403);
      await request(app.getHttpServer())
        .post(`/v1/admin/payout-runs/${run.id}/execute`)
        .set('Authorization', viewer.auth)
        .expect(403);

      expect(await prisma.payoutRun.count()).toBe(runsBefore);
      expect(
        await prisma.auditLog.count({ where: { entityType: 'PayoutRun' } }),
      ).toBe(auditBefore);
      const after = await prisma.payoutRun.findUniqueOrThrow({
        where: { id: run.id },
      });
      expect(after.status).toBe(PayoutRunStatus.DRAFT);
      expect(after.approvedByUserId).toBeNull();
    });
  });

  describe('the creator of a payout run cannot approve it (Q1)', () => {
    it('refuses the creator even holding both codes, and the run stays unapproved', async () => {
      const run = await makeRun(both.id);

      const refused = await request(app.getHttpServer())
        .post(`/v1/admin/payout-runs/${run.id}/approve`)
        .set('Authorization', both.auth)
        .expect(403);
      expect((refused.body as { code?: string }).code).toBe(
        'PAYOUT_RUN_SELF_APPROVAL',
      );

      const after = await prisma.payoutRun.findUniqueOrThrow({
        where: { id: run.id },
      });
      expect(after.status).toBe(PayoutRunStatus.DRAFT);
      expect(after.approvedByUserId).toBeNull();
    });

    it('lets another admin holding payouts.approve approve it', async () => {
      const run = await makeRun(both.id);
      await request(app.getHttpServer())
        .post(`/v1/admin/payout-runs/${run.id}/approve`)
        .set('Authorization', otherApprover.auth)
        .expect(201);
      const after = await prisma.payoutRun.findUniqueOrThrow({
        where: { id: run.id },
      });
      expect(after.status).toBe(PayoutRunStatus.APPROVED);
      expect(after.approvedByUserId).toBe(otherApprover.id);
      expect(after.requestedByUserId).toBe(both.id);
    });

    it('lets one approver approve a run that has no requester (scheduled, or requester deleted)', async () => {
      const run = await makeRun(null);
      await request(app.getHttpServer())
        .post(`/v1/admin/payout-runs/${run.id}/approve`)
        .set('Authorization', both.auth)
        .expect(201);
      const after = await prisma.payoutRun.findUniqueOrThrow({
        where: { id: run.id },
      });
      expect(after.status).toBe(PayoutRunStatus.APPROVED);
    });
  });

  describe('organisers keep their own payout routes', () => {
    it('lists their own payout profiles and the bank list', async () => {
      const profiles = await request(app.getHttpServer())
        .get('/v1/payout-profiles')
        .set('Authorization', organiser.auth);
      expect(profiles.status).toBe(200);
      const banks = await request(app.getHttpServer())
        .get('/v1/banks')
        .set('Authorization', organiser.auth);
      expect(banks.status).not.toBe(403);
      expect(banks.status).not.toBe(401);
    });
  });

  describe('a right removed from a role', () => {
    it('applies to an open session at once', async () => {
      const roleId = await createRole(['payouts.view']);
      const actor = await createUser(UserRole.ADMIN, 'revoked', roleId);
      await request(app.getHttpServer())
        .get('/v1/admin/payout-runs')
        .set('Authorization', actor.auth)
        .expect(200);

      await prisma.adminRolePermission.deleteMany({
        where: { roleId, permission: 'payouts.view' },
      });

      await request(app.getHttpServer())
        .get('/v1/admin/payout-runs')
        .set('Authorization', actor.auth)
        .expect(403);
    });
  });
});
