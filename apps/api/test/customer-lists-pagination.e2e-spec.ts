import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import {
  closeE2eApp,
  createE2eApp,
  resetAuthIpRateLimits,
} from './utils/create-e2e-app';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  AuthSurface,
  CampaignStatus,
  OrderStatus,
  PaymentStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-356: the customer lists (`GET /orders`, `/campaigns`, `/designs`) use the shared page
 * contract. Real Postgres and HTTP. Rows share one `createdAt` (the case that breaks an unstable
 * order) and a second customer owns rows of every kind, which must never leak.
 */
describe('Customer list pagination (TTW-356)', () => {
  const tag = `ttw356-${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authA: string;
  let authB: string;
  const userIds: string[] = [];
  const orderIds: string[] = [];
  const campaignIds: string[] = [];
  const designIds: string[] = [];
  const productIds: string[] = [];
  const categoryIds: string[] = [];
  const mineOrders: string[] = [];
  let latestPlacedId = '';

  const get = (auth: string, path: string) =>
    request(app.getHttpServer()).get(`/v1${path}`).set('Authorization', auth);

  async function walk(auth: string, path: string, limit: number) {
    const ids: string[] = [];
    let total = -1;
    for (let page = 1; page <= 100; page += 1) {
      const sep = path.includes('?') ? '&' : '?';
      const res = await get(
        auth,
        `${path}${sep}limit=${limit}&page=${page}`,
      ).expect(200);
      total = res.body.total;
      ids.push(...res.body.items.map((i: { id: string }) => i.id));
      if (page >= res.body.totalPages) break;
    }
    return { ids, total };
  }

  async function makeCustomer(name: string) {
    const user = await prisma.user.create({
      data: {
        email: `${tag}-${name}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.CUSTOMER,
        firstName: name,
        lastName: 'Paged',
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
    const session = await app
      .get(AuthService)
      .login({ email: user.email, password: PASSWORD }, AuthSurface.CUSTOMER);
    return { user, auth: `Bearer ${session.access_token}` };
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    await resetAuthIpRateLimits();

    const a = await makeCustomer('a');
    const b = await makeCustomer('b');
    authA = a.auth;
    authB = b.auth;

    const category = await prisma.category.create({
      data: { name: `${tag} cat`, slug: `${tag}-cat` },
    });
    categoryIds.push(category.id);
    const product = await prisma.product.create({
      data: { categoryId: category.id, name: `${tag} p`, slug: `${tag}-p` },
    });
    productIds.push(product.id);

    const t0 = new Date('2026-01-01T10:00:00.000Z');
    const t1 = new Date('2026-02-01T10:00:00.000Z');
    const makeOrder = async (
      owner: { id: string },
      status: OrderStatus,
      createdAt: Date,
    ) => {
      const address = await prisma.address.create({
        data: {
          userId: owner.id,
          addressLine1: '1 Test Street',
          city: 'Lagos',
          state: 'Lagos',
          country: 'Nigeria',
        },
      });
      const order = await prisma.order.create({
        data: {
          user: { connect: { id: owner.id } },
          shippingAddress: { connect: { id: address.id } },
          status,
          paymentStatus: PaymentStatus.SUCCEEDED,
          currency: 'NGN',
          subtotalAmount: 1000,
          totalAmount: 1000,
          createdAt,
          shipLine1: '1 Test Street',
          shipCity: 'Lagos',
          shipState: 'Lagos',
          shipCountry: 'Nigeria',
        },
      });
      orderIds.push(order.id);
      return order.id;
    };
    // 12 orders for A: 9 placed (4 PAID, 2 DELIVERED, 1 PROCESSING, 1 FULFILLED, newest PAID),
    // 2 waiting for payment, 1 cancelled.
    const plan: [OrderStatus, Date][] = [
      ...Array(4).fill([OrderStatus.PAID, t0]),
      ...Array(2).fill([OrderStatus.DELIVERED, t0]),
      [OrderStatus.PROCESSING, t0],
      [OrderStatus.FULFILLED, t0],
      ...Array(2).fill([OrderStatus.PENDING_PAYMENT, t0]),
      [OrderStatus.CANCELLED, t0],
      [OrderStatus.PAID, t1],
    ] as [OrderStatus, Date][];
    for (const [status, at] of plan) {
      const id = await makeOrder(a.user, status, at);
      mineOrders.push(id);
      if (at === t1) latestPlacedId = id;
    }
    await makeOrder(b.user, OrderStatus.DELIVERED, t1);

    for (let i = 0; i < 7; i += 1) {
      const c = await prisma.campaign.create({
        data: {
          organizerId: a.user.id,
          title: `${tag} campaign ${i}`,
          slug: `${tag}-campaign-${i}`,
          status: CampaignStatus.DRAFT,
          createdAt: t0,
        },
      });
      campaignIds.push(c.id);
    }
    await prisma.campaign
      .create({
        data: {
          organizerId: b.user.id,
          title: `${tag} other`,
          slug: `${tag}-other`,
          status: CampaignStatus.DRAFT,
        },
      })
      .then((c) => campaignIds.push(c.id));

    for (const [owner, n] of [
      [a.user, 7],
      [b.user, 1],
    ] as const) {
      for (let i = 0; i < n; i += 1) {
        const d = await prisma.design.create({
          data: {
            userId: owner.id,
            productId: product.id,
            name: `${tag} design ${i}`,
            designData: {},
            updatedAt: t0,
          },
        });
        designIds.push(d.id);
      }
    }
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.design.deleteMany({ where: { id: { in: designIds } } });
      await prisma.campaign.deleteMany({ where: { id: { in: campaignIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
      await prisma.address.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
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

  describe('orders', () => {
    it('walks every page of my orders without a duplicate or a gap, and never shows another customer', async () => {
      const { ids, total } = await walk(authA, '/orders', 5);
      expect(total).toBe(12);
      expect([...ids].sort()).toEqual([...mineOrders].sort());
    });

    it('gives the page shape, newest first, with the card fields', async () => {
      const res = await get(authA, '/orders?limit=5').expect(200);
      expect(res.body).toMatchObject({
        page: 1,
        limit: 5,
        total: 12,
        totalPages: 3,
      });
      expect(res.body.items[0].id).toBe(latestPlacedId);
      expect(res.body.items[0]).toHaveProperty('items');
      expect(res.body.items[0]).toHaveProperty('totalAmount');
    });

    it('answers an empty page past the end and refuses bad input', async () => {
      const res = await get(authA, '/orders?page=9&limit=5').expect(200);
      expect(res.body.items).toEqual([]);
      expect(res.body.total).toBe(12);
      await get(authA, '/orders?limit=51').expect(400);
      await get(authA, '/orders?page=0').expect(400);
    });

    it('summarises every placed order, not just one page', async () => {
      const res = await get(authA, '/orders/summary').expect(200);
      expect(res.body).toMatchObject({
        placedCount: 9,
        deliveredCount: 2,
        pendingCount: 7,
      });
      expect(res.body.latestPlaced.id).toBe(latestPlacedId);
      const other = await get(authB, '/orders/summary').expect(200);
      expect(other.body).toMatchObject({ placedCount: 1, deliveredCount: 1 });
    });

    it('summary is not shadowed by :id and needs a signed-in customer', async () => {
      await get(authA, '/orders/summary').expect(200);
      await request(app.getHttpServer()).get('/v1/orders').expect(401);
      await request(app.getHttpServer()).get('/v1/orders/summary').expect(401);
    });
  });

  describe('campaigns', () => {
    it('walks my campaigns with one createdAt, without another organiser', async () => {
      const { ids, total } = await walk(authA, '/campaigns', 3);
      expect(total).toBe(7);
      expect(new Set(ids).size).toBe(7);
      expect(ids.every((id) => campaignIds.slice(0, 7).includes(id))).toBe(
        true,
      );
    });

    it('summarises every campaign of mine, and is not shadowed by :id', async () => {
      const res = await get(authA, '/campaigns/summary').expect(200);
      expect(res.body).toEqual({ total: 7, totalRaised: 0, currency: 'NGN' });
      await request(app.getHttpServer())
        .get('/v1/campaigns/summary')
        .expect(401);
    });

    it('refuses bad input', async () => {
      await get(authA, '/campaigns?limit=0').expect(400);
    });
  });

  describe('designs', () => {
    it('walks my designs with one updatedAt, without another customer', async () => {
      const { ids, total } = await walk(authA, '/designs', 3);
      expect(total).toBe(7);
      expect(new Set(ids).size).toBe(7);
    });

    it('serves light options for pickers, mine only, and is not shadowed by :id', async () => {
      const res = await get(authA, '/designs/options').expect(200);
      expect(res.body).toHaveLength(7);
      expect(Object.keys(res.body[0]).sort()).toEqual(
        expect.arrayContaining(['id', 'name']),
      );
      const other = await get(authB, '/designs/options').expect(200);
      expect(other.body).toHaveLength(1);
    });
  });
});
