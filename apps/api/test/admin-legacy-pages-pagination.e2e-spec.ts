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
  AuthSurface,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-354: `GET /admin/orders` is paginated with the shared contract. Real Postgres and HTTP.
 * Every order of the test shares one `createdAt`, the case that makes an unstable order repeat or
 * skip rows between pages. The customer email carries a unique tag, searched with `q`, so rows
 * of other tests never leak in.
 */
describe('Existing admin /page endpoints on the shared contract (TTW-358)', () => {
  const tag = `ttw358-${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth: string;
  const userIds: string[] = [];
  const customerIds: string[] = [];

  const get = (path: string) =>
    request(app.getHttpServer()).get(`/v1${path}`).set('Authorization', auth);

  /** Walks every page of a list and returns all ids, checking the page shape on the way. */
  async function walk(path: string, limit = 5) {
    const ids: string[] = [];
    let total = -1;
    for (let page = 1; page <= 200; page += 1) {
      const sep = path.includes('?') ? '&' : '?';
      const res = await get(`${path}${sep}limit=${limit}&page=${page}`).expect(
        200,
      );
      total = res.body.total;
      ids.push(...res.body.items.map((i: { id: string }) => i.id));
      if (page >= res.body.totalPages) break;
    }
    return { ids, total };
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    const authService = app.get(AuthService);
    await resetAuthIpRateLimits();

    const admin = await prisma.user.create({
      data: {
        email: `${tag}-admin@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ADMIN,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
        firstName: 'Paged',
        lastName: 'Admin',
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(admin.id);
    const challenge = await authService.login(
      { email: admin.email, password: PASSWORD },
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
    auth = `Bearer ${session.access_token}`;

    for (let i = 0; i < 7; i += 1) {
      const c = await prisma.user.create({
        data: {
          email: `${tag}-c${i}@example.com`,
          passwordHash: 'x',
          role: UserRole.CUSTOMER,
          firstName: 'Paged',
          lastName: `Customer${i}`,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
      });
      customerIds.push(c.id);
      userIds.push(c.id);
    }
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: userIds } },
      });
      await prisma.authSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await closeE2eApp(app);
  });

  it('users/page walks every page without a duplicate or a gap', async () => {
    const { ids, total } = await walk(`/admin/users/page?q=${tag}`, 3);
    expect(total).toBe(7);
    expect([...ids].sort()).toEqual([...customerIds].sort());
  });

  it('users/admins lists the team with the page shape', async () => {
    const res = await get(`/admin/users/admins?q=${tag}&limit=5`).expect(200);
    expect(res.body).toMatchObject({
      page: 1,
      limit: 5,
      total: 1,
      totalPages: 1,
    });
  });

  it('discounts/page and shipping-zones/page walk without a duplicate', async () => {
    for (const path of [
      '/admin/discounts/page',
      '/admin/shipping-zones/page',
    ]) {
      const { ids, total } = await walk(path, 50);
      expect(ids).toHaveLength(total);
      expect(new Set(ids).size).toBe(total);
    }
  });

  it('admin-invitations/page gives the page shape', async () => {
    const res = await get('/admin/admin-invitations/page?limit=5').expect(200);
    expect(res.body).toMatchObject({ page: 1, limit: 5 });
    expect(Array.isArray(res.body.items)).toBe(true);
  });

  it('the five routes refuse a limit above 50, a page below 1, and keep the default page size of 10', async () => {
    for (const path of [
      '/admin/users/page',
      '/admin/users/admins',
      '/admin/discounts/page',
      '/admin/shipping-zones/page',
      '/admin/admin-invitations/page',
    ]) {
      await get(`${path}?limit=51`).expect(400);
      await get(`${path}?page=0`).expect(400);
      expect((await get(path).expect(200)).body.limit).toBe(10);
    }
  });
});
