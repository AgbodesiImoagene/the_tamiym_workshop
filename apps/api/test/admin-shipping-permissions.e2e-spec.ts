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
  CurrencyCode,
  ShippingRateProvider,
  ShippingRuleMatchType,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';
const NONE = 'ttw324-none';

type Route = {
  method: 'post' | 'patch' | 'delete';
  path: string;
  body?: Record<string, unknown>;
};

/**
 * The 11 write routes of TTW-324, aimed at ids that do not exist: past the guard the answer is
 * 400 or 404, never 403.
 */
const WRITES: Route[] = [
  { method: 'post', path: '/v1/admin/shipping-zones', body: {} },
  { method: 'patch', path: `/v1/admin/shipping-zones/${NONE}`, body: {} },
  { method: 'delete', path: `/v1/admin/shipping-zones/${NONE}` },
  {
    method: 'post',
    path: `/v1/admin/shipping-zones/${NONE}/areas`,
    body: {},
  },
  {
    method: 'delete',
    path: `/v1/admin/shipping-zones/${NONE}/areas/${NONE}`,
  },
  {
    method: 'post',
    path: `/v1/admin/shipping-zones/${NONE}/rules`,
    body: {},
  },
  { method: 'patch', path: `/v1/admin/shipping-rules/${NONE}`, body: {} },
  { method: 'delete', path: `/v1/admin/shipping-rules/${NONE}` },
  {
    method: 'post',
    path: `/v1/admin/shipping-zones/${NONE}/rates`,
    body: {},
  },
  { method: 'patch', path: `/v1/admin/shipping-rates/${NONE}`, body: {} },
  { method: 'delete', path: `/v1/admin/shipping-rates/${NONE}` },
];

/** The 8 reads of TTW-324 stay open to any admin (written reasons in the ticket). */
const READS: string[] = [
  '/v1/admin/shipping-zones',
  '/v1/admin/shipping-zones/page',
  `/v1/admin/shipping-zones/${NONE}`,
  `/v1/admin/shipping-zones/${NONE}/areas`,
  `/v1/admin/shipping-zones/${NONE}/rules`,
  `/v1/admin/shipping-zones/${NONE}/rates`,
  '/v1/admin/geo/states',
  '/v1/admin/geo/states/LA/lgas',
];

/**
 * TTW-324: `shipping.manage` guards every shipping write; reads stay open to any admin. Production
 * AppModule, real Postgres and real HTTP.
 */
describe('Admin shipping permissions (TTW-324)', () => {
  const suffix = `${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const zoneIds: string[] = [];
  const stateCodes: string[] = [];
  let counter = 0;

  type Actor = { id: string; auth: string };
  let holder: Actor;
  let otherHolder: Actor;
  let superAdmin: Actor;
  let adminManager: Actor;
  let noRole: Actor;
  let customer: Actor;

  async function createRole(permissions: string[]): Promise<string> {
    counter += 1;
    const role = await prisma.adminRole.create({
      data: {
        name: `ttw324 role ${suffix}-${counter}`,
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
    const email = `ttw324-${label}-${suffix}-${counter}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role,
        adminRoleId: role === UserRole.ADMIN ? (adminRoleId ?? null) : null,
        status: UserStatus.ACTIVE,
        firstName: 'Shipping',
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

  /** A fresh state and a zone covering it with one rule and one active rate. */
  async function seedCoveredZone() {
    counter += 1;
    const code = `W${suffix}-${counter}`;
    await prisma.geoState.create({
      data: { code, name: `Perm State ${code}`, isActive: true },
    });
    stateCodes.push(code);
    const zone = await prisma.shippingZone.create({
      data: { name: `Perm Zone ${code}`, isActive: true },
    });
    zoneIds.push(zone.id);
    const area = await prisma.shippingZoneArea.create({
      data: { zoneId: zone.id, stateCode: code },
    });
    const rule = await prisma.shippingZoneRule.create({
      data: {
        zoneId: zone.id,
        countryCode: 'NG',
        matchType: ShippingRuleMatchType.ADMIN1,
        matchValue: code,
        priority: 200,
        isActive: true,
      },
    });
    const rate = await prisma.shippingRate.create({
      data: {
        zoneId: zone.id,
        provider: ShippingRateProvider.INTERNAL,
        serviceLevel: 'STANDARD',
        currency: CurrencyCode.NGN,
        flatFee: 1500,
        priority: 100,
        isActive: true,
      },
    });
    return { zone, area, rule, rate, code };
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    await resetAuthIpRateLimits();

    holder = await createUser(
      UserRole.ADMIN,
      'holder',
      await createRole(['shipping.manage']),
    );
    otherHolder = await createUser(
      UserRole.ADMIN,
      'other',
      await createRole(['catalog.manage', 'pricing.manage']),
    );
    superAdmin = await createUser(UserRole.ADMIN, 'super', SUPER_ADMIN_ROLE_ID);
    adminManager = await createUser(
      UserRole.ADMIN,
      'manager',
      ADMIN_MANAGER_ROLE_ID,
    );
    noRole = await createUser(UserRole.ADMIN, 'norole', null);
    customer = await createUser(UserRole.CUSTOMER, 'customer');
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ actorUserId: { in: userIds } }, { entityId: { in: zoneIds } }],
        },
      });
      await prisma.shippingZone.deleteMany({ where: { id: { in: zoneIds } } });
      await prisma.geoState.deleteMany({ where: { code: { in: stateCodes } } });
      await prisma.authSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma.adminRole.deleteMany({ where: { id: { in: roleIds } } });
    }
    await closeE2eApp(app);
  });

  it('covers the 11 write routes and the 8 reads of the ticket', () => {
    expect(WRITES).toHaveLength(11);
    expect(READS).toHaveLength(8);
  });

  describe.each(WRITES)('$method $path', (route) => {
    it('refuses an admin holding other rights, the Admin manager, an admin without a role and a customer', async () => {
      await call(route, otherHolder).expect(403);
      await call(route, adminManager).expect(403);
      await call(route, noRole).expect(403);
      await call(route, customer).expect(403);
    });

    it('is passed by an admin holding only shipping.manage', async () => {
      const response = await call(route, holder);
      expect(response.status).not.toBe(403);
      expect(response.status).not.toBe(401);
    });

    it('is still open to a Super admin', async () => {
      const response = await call(route, superAdmin);
      expect(response.status).not.toBe(403);
      expect(response.status).not.toBe(401);
    });

    it('refuses an unauthenticated request with 401', async () => {
      const req = request(app.getHttpServer())[route.method](route.path);
      await (route.body ? req.send(route.body) : req).expect(401);
    });
  });

  describe.each(READS)('GET %s', (path) => {
    it('stays open to an admin without any role and to the Admin manager', async () => {
      for (const actor of [noRole, adminManager]) {
        const response = await request(app.getHttpServer())
          .get(path)
          .set('Authorization', actor.auth);
        expect(response.status).not.toBe(403);
        expect(response.status).not.toBe(401);
      }
    });

    it('still refuses a customer', async () => {
      await request(app.getHttpServer())
        .get(path)
        .set('Authorization', customer.auth)
        .expect(403);
    });
  });

  describe('the guard runs before validation and before the lookup', () => {
    it('answers 403, not 400 or 404, to an invalid body or an unknown id from a refused admin', async () => {
      await request(app.getHttpServer())
        .post('/v1/admin/shipping-zones')
        .set('Authorization', noRole.auth)
        .send({ unknown: 'field' })
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/v1/admin/shipping-zones/${NONE}`)
        .set('Authorization', adminManager.auth)
        .send({ name: 'x' })
        .expect(403);
    });
  });

  describe('a refused request changes nothing', () => {
    it('leaves zone, area, rule and rate unchanged, even with the acknowledge flags', async () => {
      const { zone, area, rule, rate } = await seedCoveredZone();
      const refused = adminManager.auth;
      const flags = '?acknowledgeCoverageLoss=true&acknowledgePriceChange=true';

      await request(app.getHttpServer())
        .patch(`/v1/admin/shipping-rates/${rate.id}${flags}`)
        .set('Authorization', refused)
        .send({ flatFee: 1 })
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/v1/admin/shipping-rules/${rule.id}${flags}`)
        .set('Authorization', refused)
        .send({ isActive: false })
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/v1/admin/shipping-zones/${zone.id}${flags}`)
        .set('Authorization', refused)
        .send({ name: 'renamed', isActive: false })
        .expect(403);
      await request(app.getHttpServer())
        .post(`/v1/admin/shipping-zones/${zone.id}/rates`)
        .set('Authorization', refused)
        .send({ serviceLevel: 'EXPRESS', flatFee: 1, currency: 'NGN' })
        .expect(403);
      await request(app.getHttpServer())
        .delete(`/v1/admin/shipping-zones/${zone.id}/areas/${area.id}${flags}`)
        .set('Authorization', refused)
        .expect(403);
      await request(app.getHttpServer())
        .delete(`/v1/admin/shipping-rates/${rate.id}${flags}`)
        .set('Authorization', refused)
        .expect(403);
      await request(app.getHttpServer())
        .delete(`/v1/admin/shipping-rules/${rule.id}${flags}`)
        .set('Authorization', refused)
        .expect(403);
      await request(app.getHttpServer())
        .delete(`/v1/admin/shipping-zones/${zone.id}${flags}`)
        .set('Authorization', refused)
        .expect(403);

      const zoneAfter = await prisma.shippingZone.findUniqueOrThrow({
        where: { id: zone.id },
      });
      expect(zoneAfter.name).toBe(zone.name);
      expect(zoneAfter.isActive).toBe(true);
      expect(
        await prisma.shippingZoneArea.count({ where: { id: area.id } }),
      ).toBe(1);
      const ruleAfter = await prisma.shippingZoneRule.findUniqueOrThrow({
        where: { id: rule.id },
      });
      expect(ruleAfter.isActive).toBe(true);
      expect(
        await prisma.shippingRate.count({ where: { zoneId: zone.id } }),
      ).toBe(1);
      const rateAfter = await prisma.shippingRate.findUniqueOrThrow({
        where: { id: rate.id },
      });
      expect(rateAfter.flatFee.toString()).toBe('1500');
    });

    it('lets the holder through: the fee changes', async () => {
      const { rate } = await seedCoveredZone();
      await request(app.getHttpServer())
        .patch(`/v1/admin/shipping-rates/${rate.id}`)
        .set('Authorization', holder.auth)
        .send({ flatFee: 2500 })
        .expect(200);
      const after = await prisma.shippingRate.findUniqueOrThrow({
        where: { id: rate.id },
      });
      expect(after.flatFee.toString()).toBe('2500');
    });
  });

  describe('no change to business behaviour', () => {
    it('a holder deleting the only rate of a covered state still gets the coverage 409 without the flag', async () => {
      const { rate } = await seedCoveredZone();
      const response = await request(app.getHttpServer())
        .delete(`/v1/admin/shipping-rates/${rate.id}`)
        .set('Authorization', holder.auth);
      expect(response.status).toBe(409);
      expect(JSON.stringify(response.body)).toContain(
        'SHIPPING_COVERAGE_WOULD_BE_LOST',
      );
      expect(await prisma.shippingRate.count({ where: { id: rate.id } })).toBe(
        1,
      );
    });
  });

  describe('a right removed from a role', () => {
    it('applies to an open session at once', async () => {
      const roleId = await createRole(['shipping.manage']);
      const actor = await createUser(UserRole.ADMIN, 'revoked', roleId);
      const route: Route = {
        method: 'patch',
        path: `/v1/admin/shipping-zones/${NONE}`,
        body: {},
      };
      const before = await call(route, actor);
      expect(before.status).not.toBe(403);

      await prisma.adminRolePermission.deleteMany({
        where: { roleId, permission: 'shipping.manage' },
      });

      await call(route, actor).expect(403);
    });
  });
});
