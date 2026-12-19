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
  ProductStatus,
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
describe('Admin catalog pagination (TTW-357)', () => {
  const tag = `ttw357-${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth: string;
  const userIds: string[] = [];
  const tierIds: string[] = [];
  const roleIds: string[] = [];
  const productIds: string[] = [];
  const categoryIds: string[] = [];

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

    const categories = [];
    for (let i = 0; i < 3; i += 1) {
      const c = await prisma.category.create({
        data: { name: `000 ${tag} cat ${i}`, slug: `${tag}-cat-${i}` },
      });
      categories.push(c);
      categoryIds.push(c.id);
    }
    // 5 products with one updatedAt in the first category; one more, ARCHIVED, in the second.
    const updatedAt = new Date('2026-01-01T10:00:00.000Z');
    for (let i = 0; i < 6; i += 1) {
      const p = await prisma.product.create({
        data: {
          categoryId: categories[i === 5 ? 1 : 0].id,
          name: `000 ${tag} product ${i}`,
          slug: `${tag}-product-${i}`,
          status: i === 5 ? ProductStatus.ARCHIVED : ProductStatus.ACTIVE,
        },
      });
      productIds.push(p.id);
    }
    await prisma.product.updateMany({
      where: { id: { in: productIds } },
      data: { updatedAt },
    });
    // 4 tiers of the first product, 2 of the second.
    for (let i = 0; i < 6; i += 1) {
      const t = await prisma.bulkPricing.create({
        data: {
          productId: productIds[i < 4 ? 0 : 1],
          currency: 'NGN',
          minQuantity: 10 * (i + 1),
          maxQuantity: 10 * (i + 1) + 9,
          pricePerUnit: 900 - i,
        },
      });
      tierIds.push(t.id);
    }
    for (let i = 0; i < 4; i += 1) {
      const r = await prisma.adminRole.create({
        data: { name: `${tag} role ${i}`, description: 'paged role' },
      });
      roleIds.push(r.id);
    }
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.bulkPricing.deleteMany({ where: { id: { in: tierIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
      await prisma.adminRole.deleteMany({ where: { id: { in: roleIds } } });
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

  describe('products', () => {
    it('walks every page without a duplicate or a gap, even with one updatedAt', async () => {
      const { ids, total } = await walk(`/admin/products?q=${tag}`, 2);
      expect(total).toBe(6);
      expect([...ids].sort()).toEqual([...productIds].sort());
    });

    it('filters by status, category and search on the server', async () => {
      const q = `q=${tag}`;
      expect(
        (await get(`/admin/products?${q}&status=ARCHIVED`).expect(200)).body
          .total,
      ).toBe(1);
      expect(
        (
          await get(`/admin/products?${q}&categoryId=${categoryIds[0]}`).expect(
            200,
          )
        ).body.total,
      ).toBe(5);
      expect(
        (await get(`/admin/products?q=${tag}-product-3`).expect(200)).body
          .total,
      ).toBe(1);
    });

    // The shared test database holds more than 500 products: names starting with "000" sort first,
    // so the capped options route still returns these rows.
    it('serves light options and refuses bad input', async () => {
      const options = (await get('/admin/products/options').expect(200)).body;
      expect(
        options.find((o: { id: string }) => o.id === productIds[0]),
      ).toEqual({
        id: productIds[0],
        name: `000 ${tag} product 0`,
        slug: `${tag}-product-0`,
        status: 'ACTIVE',
      });
      await get('/admin/products?limit=51').expect(400);
      await get('/admin/products?status=nope').expect(400);
    });
  });

  describe('categories', () => {
    it('pages and searches categories; options list them all', async () => {
      const { ids, total } = await walk(`/admin/categories?q=${tag}`, 2);
      expect(total).toBe(3);
      expect([...ids].sort()).toEqual([...categoryIds].sort());
      const options = (await get('/admin/categories/options').expect(200)).body;
      for (const id of categoryIds) {
        expect(options.map((o: { id: string }) => o.id)).toContain(id);
      }
    });
  });

  describe('bulk pricing', () => {
    it('pages tiers and filters by product, with no duplicate or gap', async () => {
      const all = await walk(
        `/admin/bulk-pricing?productId=${productIds[0]}`,
        3,
      );
      expect(all.total).toBe(4);
      expect(new Set(all.ids).size).toBe(4);
      const other = await walk(
        `/admin/bulk-pricing?productId=${productIds[1]}`,
        3,
      );
      expect(other.total).toBe(2);
      await get('/admin/bulk-pricing?limit=0').expect(400);
    });
  });

  describe('roles', () => {
    it('pages roles by name; options keep every role with permissions', async () => {
      const { ids, total } = await walk(`/admin/roles?q=${tag}`, 2);
      expect(total).toBe(4);
      expect([...ids].sort()).toEqual([...roleIds].sort());
      const options = (await get('/admin/roles/options').expect(200)).body;
      expect(Array.isArray(options)).toBe(true);
      expect(options[0]).toHaveProperty('permissions');
      const mine = options.filter((r: { id: string }) =>
        roleIds.includes(r.id),
      );
      expect(mine).toHaveLength(4);
    });

    it('still serves permissions and my permissions (not shadowed)', async () => {
      await get('/admin/roles/permissions').expect(200);
      await get('/admin/me/permissions').expect(200);
    });
  });

  it('still needs a signed-in admin', async () => {
    await request(app.getHttpServer()).get('/v1/admin/products').expect(401);
    await request(app.getHttpServer())
      .get('/v1/admin/roles/options')
      .expect(401);
  });
});
