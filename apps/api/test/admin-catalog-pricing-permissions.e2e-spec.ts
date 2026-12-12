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

type Code = 'catalog.manage' | 'pricing.manage' | 'inventory.manage';
const CODES: Code[] = ['catalog.manage', 'pricing.manage', 'inventory.manage'];

type Route = {
  method: 'post' | 'patch' | 'put' | 'delete';
  path: string;
  body?: Record<string, unknown>;
  permission: Code;
};

/**
 * The 48 write routes of TTW-323, aimed at ids that do not exist: past the guard the answer is
 * 400 or 404, never 403.
 */
const ROUTES: Route[] = [
  {
    method: 'post',
    path: `/v1/admin/categories`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/categories/ttw323-none`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/categories/ttw323-none`,
    permission: 'catalog.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none`,
    permission: 'catalog.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products/ttw323-none/options`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none/options/ttw323-none`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/options/ttw323-none`,
    permission: 'catalog.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products/ttw323-none/options/ttw323-none/values`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none/options/ttw323-none/values/ttw323-none`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/options/ttw323-none/values/ttw323-none`,
    permission: 'catalog.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none/variants/ttw323-none`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/variants/ttw323-none`,
    permission: 'catalog.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products/ttw323-none/images`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products/ttw323-none/images/upload`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none/images/ttw323-none`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/images/ttw323-none`,
    permission: 'catalog.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products/ttw323-none/images/ttw323-none/roles`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none/image-roles/ttw323-none`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/image-roles/ttw323-none`,
    permission: 'catalog.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products/ttw323-none/views`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none`,
    permission: 'catalog.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none/print-area`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none/print-area`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none/layers`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none/layers/ttw323-none`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none/layers/ttw323-none`,
    permission: 'catalog.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none/effects`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none/effects/ttw323-none`,
    body: {},
    permission: 'catalog.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none/effects/ttw323-none`,
    permission: 'catalog.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products/ttw323-none/prices`,
    body: {},
    permission: 'pricing.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none/prices/ttw323-none`,
    body: {},
    permission: 'pricing.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/prices/ttw323-none`,
    permission: 'pricing.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/products/ttw323-none/variants/ttw323-none/prices`,
    body: {},
    permission: 'pricing.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/products/ttw323-none/variants/ttw323-none/prices/ttw323-none`,
    body: {},
    permission: 'pricing.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/variants/ttw323-none/prices/ttw323-none`,
    permission: 'pricing.manage',
  },
  {
    method: 'put',
    path: `/v1/admin/products/ttw323-none/options/ttw323-none/values/ttw323-none/upcharges/NGN`,
    body: { amount: 1 },
    permission: 'pricing.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/options/ttw323-none/values/ttw323-none/upcharges/NGN`,
    permission: 'pricing.manage',
  },
  {
    method: 'put',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none/surcharges/NGN`,
    body: { amount: 1 },
    permission: 'pricing.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/products/ttw323-none/views/ttw323-none/surcharges/NGN`,
    permission: 'pricing.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/bulk-pricing`,
    body: {},
    permission: 'pricing.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/bulk-pricing/ttw323-none`,
    body: {},
    permission: 'pricing.manage',
  },
  {
    method: 'delete',
    path: `/v1/admin/bulk-pricing/ttw323-none`,
    permission: 'pricing.manage',
  },
  {
    method: 'post',
    path: `/v1/admin/discounts`,
    body: {},
    permission: 'pricing.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/discounts/ttw323-none`,
    body: {},
    permission: 'pricing.manage',
  },
  {
    method: 'patch',
    path: `/v1/admin/inventory/variant/ttw323-none`,
    body: {},
    permission: 'inventory.manage',
  },
];

/** The 9 reads stay open to every admin (owner decision 3). */
const READS: string[] = [
  '/v1/admin/categories',
  '/v1/admin/products',
  '/v1/admin/products/ttw323-none',
  '/v1/admin/products/ttw323-none/options',
  '/v1/admin/products/ttw323-none/variants',
  '/v1/admin/products/ttw323-none/surcharges',
  '/v1/admin/bulk-pricing',
  '/v1/admin/discounts',
  '/v1/admin/discounts/ttw323-none',
];

/**
 * TTW-323: the 48 catalog, pricing and stock write routes need one of three permissions; the 9
 * reads stay open to any admin. Real Postgres and HTTP, production module wiring. Authorization
 * only: every call is refused, or aimed at an id that does not exist, except the explicit
 * real-row cases below.
 */
describe('Admin catalog, pricing and stock permissions (TTW-323)', () => {
  const suffix = `${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const categoryIds: string[] = [];
  const productIds: string[] = [];
  const discountIds: string[] = [];
  let counter = 0;

  type Actor = { id: string; auth: string };
  const holders = {} as Record<Code, Actor>;
  let superAdmin: Actor;
  let adminManager: Actor;
  let noRole: Actor;
  let customer: Actor;
  let organiser: Actor;

  async function createRole(permissions: string[]): Promise<string> {
    counter += 1;
    const role = await prisma.adminRole.create({
      data: {
        name: `ttw323 role ${suffix}-${counter}`,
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
    const email = `ttw323-${label}-${suffix}-${counter}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role,
        adminRoleId: role === UserRole.ADMIN ? (adminRoleId ?? null) : null,
        status: UserStatus.ACTIVE,
        firstName: 'Catalog',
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

  async function makeProduct() {
    counter += 1;
    const category = await prisma.category.create({
      data: {
        name: `ttw323 cat ${suffix}-${counter}`,
        slug: `ttw323-cat-${suffix}-${counter}`,
      },
    });
    categoryIds.push(category.id);
    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        name: `ttw323 product ${counter}`,
        slug: `ttw323-product-${suffix}-${counter}`,
        prices: { create: { currency: 'NGN', amount: '1000.00' } },
        variants: {
          create: {
            name: 'Base',
            sku: `TTW323-${suffix}-${counter}`,
            inventory: { create: { stockOnHand: 10, reserved: 2 } },
            prices: { create: { currency: 'NGN', amount: '1200.00' } },
          },
        },
      },
      include: { variants: { include: { prices: true } }, prices: true },
    });
    productIds.push(product.id);
    return product;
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
      await prisma.discount.deleteMany({ where: { id: { in: discountIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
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

  it('covers the 48 write routes and the 9 reads of the ticket', () => {
    expect(ROUTES).toHaveLength(48);
    expect(READS).toHaveLength(9);
  });

  describe.each(ROUTES)('$method $path', (route) => {
    it(`needs ${route.permission}: an admin holding only another catalog right gets 403`, async () => {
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

    it('refuses an unauthenticated request with 401', async () => {
      const req = request(app.getHttpServer())[route.method](route.path);
      await (route.body ? req.send(route.body) : req).expect(401);
    });
  });

  describe.each(READS)('GET %s', (path) => {
    it('stays open to an admin without any role (reads are ANY_ADMIN)', async () => {
      const response = await request(app.getHttpServer())
        .get(path)
        .set('Authorization', noRole.auth);
      expect(response.status).not.toBe(403);
      expect(response.status).not.toBe(401);
    });

    it('still refuses a customer', async () => {
      await request(app.getHttpServer())
        .get(path)
        .set('Authorization', customer.auth)
        .expect(403);
    });
  });

  describe('the guard runs before validation', () => {
    it('answers 403, not 400, to an invalid body from an admin without the right', async () => {
      await request(app.getHttpServer())
        .post('/v1/admin/products')
        .set('Authorization', noRole.auth)
        .send({ unknown: 'field' })
        .expect(403);
      await request(app.getHttpServer())
        .post('/v1/admin/products/ttw323-none/images/upload')
        .set('Authorization', noRole.auth)
        .expect(403);
    });
  });

  describe('a refused request changes nothing', () => {
    it('refuses price, discount, bulk tier and stock writes from the wrong holder and leaves the rows unchanged', async () => {
      const product = await makeProduct();
      const variant = product.variants[0];
      const stockOnlyAdmin = holders['inventory.manage'];
      const catalogOnlyAdmin = holders['catalog.manage'];

      await request(app.getHttpServer())
        .post(`/v1/admin/products/${product.id}/prices`)
        .set('Authorization', stockOnlyAdmin.auth)
        .send({ currency: 'NGN', amount: 1 })
        .expect(403);
      await request(app.getHttpServer())
        .patch(
          `/v1/admin/products/${product.id}/variants/${variant.id}/prices/${variant.prices[0].id}`,
        )
        .set('Authorization', catalogOnlyAdmin.auth)
        .send({ amount: 1 })
        .expect(403);
      await request(app.getHttpServer())
        .post('/v1/admin/bulk-pricing')
        .set('Authorization', catalogOnlyAdmin.auth)
        .send({
          productId: product.id,
          currency: 'NGN',
          minQuantity: 10,
          pricePerUnit: 1,
        })
        .expect(403);
      await request(app.getHttpServer())
        .post('/v1/admin/discounts')
        .set('Authorization', stockOnlyAdmin.auth)
        .send({
          code: `TTW323${suffix}`,
          type: 'PERCENTAGE',
          scope: 'ORDER',
          valuePercent: 10,
        })
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/v1/admin/inventory/variant/${variant.id}`)
        .set('Authorization', catalogOnlyAdmin.auth)
        .send({ stockOnHand: 999, reserved: 0 })
        .expect(403);

      const price = await prisma.productPrice.findUniqueOrThrow({
        where: { id: product.prices[0].id },
      });
      expect(price.amount.toString()).toBe('1000');
      const variantPrice = await prisma.variantPrice.findUniqueOrThrow({
        where: { id: variant.prices[0].id },
      });
      expect(variantPrice.amount.toString()).toBe('1200');
      expect(
        await prisma.bulkPricing.count({ where: { productId: product.id } }),
      ).toBe(0);
      expect(
        await prisma.discount.count({
          where: { code: `TTW323${suffix}` },
        }),
      ).toBe(0);
      const stock = await prisma.inventoryItem.findUniqueOrThrow({
        where: { variantId: variant.id },
      });
      expect(stock.stockOnHand).toBe(10);
      expect(stock.reserved).toBe(2);
    });

    it('lets the right holders through and the rows change', async () => {
      const product = await makeProduct();
      const variant = product.variants[0];

      await request(app.getHttpServer())
        .post(`/v1/admin/products/${product.id}/prices`)
        .set('Authorization', holders['pricing.manage'].auth)
        .send({ currency: 'NGN', amount: 1500 })
        .expect((res) => expect(res.status).toBeLessThan(300));
      await request(app.getHttpServer())
        .patch(`/v1/admin/inventory/variant/${variant.id}`)
        .set('Authorization', holders['inventory.manage'].auth)
        .send({ stockOnHand: 20, expectedStockOnHand: 10 })
        .expect(200);
      await request(app.getHttpServer())
        .patch(`/v1/admin/products/${product.id}`)
        .set('Authorization', holders['catalog.manage'].auth)
        .send({ name: 'ttw323 renamed' })
        .expect(200);

      const price = await prisma.productPrice.findUniqueOrThrow({
        where: { id: product.prices[0].id },
      });
      expect(price.amount.toString()).toBe('1500');
      const stock = await prisma.inventoryItem.findUniqueOrThrow({
        where: { variantId: variant.id },
      });
      expect(stock.stockOnHand).toBe(20);
    });
  });

  describe('characterization of today (flipped by TTW-332: new variants start unavailable)', () => {
    it('an admin holding only catalog.manage adds an option value and the new variant starts unavailable with no stock row', async () => {
      counter += 1;
      const category = await prisma.category.create({
        data: {
          name: `ttw323 cat ${suffix}-${counter}`,
          slug: `ttw323-cat-${suffix}-${counter}`,
        },
      });
      categoryIds.push(category.id);
      const product = await prisma.product.create({
        data: {
          categoryId: category.id,
          name: `ttw323 char ${counter}`,
          slug: `ttw323-char-${suffix}-${counter}`,
          prices: { create: { currency: 'NGN', amount: '1000.00' } },
        },
      });
      productIds.push(product.id);
      const auth = holders['catalog.manage'].auth;

      const option = await request(app.getHttpServer())
        .post(`/v1/admin/products/${product.id}/options`)
        .set('Authorization', auth)
        .send({ code: 'size', name: 'Size' })
        .expect((res) => expect(res.status).toBeLessThan(300));
      const optionId = (option.body as { id: string }).id;
      await request(app.getHttpServer())
        .post(`/v1/admin/products/${product.id}/options/${optionId}/values`)
        .set('Authorization', auth)
        .send({ valueCode: 'm', displayName: 'M' })
        .expect((res) => expect(res.status).toBeLessThan(300));

      const variants = await prisma.productVariant.findMany({
        where: { productId: product.id },
        include: { inventory: true, prices: true },
      });
      expect(variants).toHaveLength(1);
      expect(variants[0].isAvailable).toBe(false);
      expect(variants[0].inventory).toBeNull();
      expect(variants[0].prices).toHaveLength(0);
    });
  });

  describe('a right removed from a role', () => {
    it('applies to an open session at once', async () => {
      const roleId = await createRole(['catalog.manage']);
      const actor = await createUser(UserRole.ADMIN, 'revoked', roleId);
      const route: Route = {
        method: 'patch',
        path: '/v1/admin/categories/ttw323-none',
        body: {},
        permission: 'catalog.manage',
      };
      const before = await call(route, actor);
      expect(before.status).not.toBe(403);

      await prisma.adminRolePermission.deleteMany({
        where: { roleId, permission: 'catalog.manage' },
      });

      await call(route, actor).expect(403);
    });
  });
});
