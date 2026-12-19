import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  AuthSurface,
  CampaignStatus,
  ModerationStatus,
  OrderStatus,
  PaymentStatus,
  ProductStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-139: an organiser lists the orders of their own campaign, one page at a time, and another
 * organiser cannot. Real Postgres, two real organisers.
 */
describe('Organiser campaign orders (TTW-139)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const userIds: string[] = [];
  const campaignIds: string[] = [];
  let productId: string;
  let variantId: string;
  let categoryId: string;
  let buyerEmail: string;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);

    const category = await prisma.category.create({
      data: { name: `T139 cat ${stamp}`, slug: `t139-cat-${stamp}` },
    });
    categoryId = category.id;
    const product = await prisma.product.create({
      data: {
        name: `T139 tee ${stamp}`,
        slug: `t139-tee-${stamp}`,
        status: ProductStatus.ACTIVE,
        categoryId,
        prices: { create: [{ currency: 'NGN', amount: 1000 }] },
        variants: {
          create: [
            {
              name: 'Default',
              sku: `T139-${stamp}`,
              isAvailable: true,
              prices: { create: [{ currency: 'NGN', amount: 1000 }] },
            },
          ],
        },
      },
      include: { variants: true },
    });
    productId = product.id;
    variantId = product.variants[0].id;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.order.deleteMany({
        where: { campaignId: { in: campaignIds } },
      });
      await prisma.address.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.campaign.deleteMany({ where: { id: { in: campaignIds } } });
      await prisma.product.deleteMany({ where: { id: productId } });
      await prisma.category.deleteMany({ where: { id: categoryId } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await closeE2eApp(app);
  });

  async function user(role: UserRole, label: string) {
    const created = await prisma.user.create({
      data: {
        email: `t139-${label}-${stamp}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role,
        status: UserStatus.ACTIVE,
        firstName: 'T139',
        lastName: label,
        phone: '+2348022222222',
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(created.id);
    const session = await authService.login(
      { email: created.email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    return { user: created, auth: `Bearer ${session.access_token}` };
  }

  async function campaignOf(organizerId: string, label: string) {
    const campaign = await prisma.campaign.create({
      data: {
        organizerId,
        title: `T139 ${label}`,
        slug: `t139-${label}-${stamp}`,
        status: CampaignStatus.ACTIVE,
        moderationStatus: ModerationStatus.APPROVED,
        approvedRevision: 1,
      },
    });
    campaignIds.push(campaign.id);
    return campaign;
  }

  async function addOrder(
    buyerId: string,
    addressId: string,
    campaignId: string,
    status: OrderStatus,
    paymentStatus: PaymentStatus,
    minutesAgo: number,
  ) {
    await prisma.order.create({
      data: {
        userId: buyerId,
        shippingAddressId: addressId,
        campaignId,
        status,
        paymentStatus,
        currency: 'NGN',
        subtotalAmount: 1000,
        totalAmount: 1000,
        createdAt: new Date(Date.now() - minutesAgo * 60_000),
        shipLine1: '1 Secret Street',
        shipCity: 'Lagos',
        shipState: 'Lagos',
        shipCountry: 'Nigeria',
        items: {
          create: [
            {
              productId,
              variantId,
              campaignId,
              quantity: 2,
              unitBasePrice: 500,
              unitFinalPrice: 500,
              productNameSnapshot: 'T139 tee',
              variantDisplaySnapshot: 'Default',
              snapshotSource: 'PURCHASE',
            },
          ],
        },
      },
    });
  }

  it('pages through the orders, summarises the whole campaign, and keeps other organisers out', async () => {
    const a = await user(UserRole.ORGANIZER, 'orga');
    const b = await user(UserRole.ORGANIZER, 'orgb');
    const buyer = await user(UserRole.CUSTOMER, 'buyer');
    buyerEmail = buyer.user.email;
    const address = await prisma.address.create({
      data: {
        userId: buyer.user.id,
        addressLine1: '1 Secret Street',
        city: 'Lagos',
        state: 'Lagos',
        country: 'Nigeria',
      },
    });
    const campaign = await campaignOf(a.user.id, 'a');
    const other = await campaignOf(b.user.id, 'b');

    // 20 paid, 3 refunded, 2 waiting for payment: 25 orders, 20 of them raising money.
    let minutes = 1;
    for (let i = 0; i < 20; i += 1)
      await addOrder(
        buyer.user.id,
        address.id,
        campaign.id,
        OrderStatus.PAID,
        PaymentStatus.SUCCEEDED,
        minutes++,
      );
    for (let i = 0; i < 3; i += 1)
      await addOrder(
        buyer.user.id,
        address.id,
        campaign.id,
        OrderStatus.REFUNDED,
        PaymentStatus.SUCCEEDED,
        minutes++,
      );
    for (let i = 0; i < 2; i += 1)
      await addOrder(
        buyer.user.id,
        address.id,
        campaign.id,
        OrderStatus.PENDING_PAYMENT,
        PaymentStatus.PENDING,
        minutes++,
      );
    await addOrder(
      buyer.user.id,
      address.id,
      other.id,
      OrderStatus.PAID,
      PaymentStatus.SUCCEEDED,
      1,
    );

    const get = (id: string, auth: string | null, query = '') => {
      const r = request(app.getHttpServer()).get(
        `/v1/campaigns/${id}/orders${query}`,
      );
      return auth ? r.set('Authorization', auth) : r;
    };

    const first = await get(campaign.id, a.auth, '?page=1&limit=20').expect(
      200,
    );
    const second = await get(campaign.id, a.auth, '?page=2&limit=20').expect(
      200,
    );
    const body1 = first.body as {
      items: { id: string }[];
      total: number;
      summary: Record<string, unknown>;
    };
    const body2 = second.body as {
      items: { id: string }[];
      total: number;
      page: number;
    };

    expect(body1.items).toHaveLength(20);
    expect(body2.items).toHaveLength(5);
    expect(body1.total).toBe(25);
    expect(body2.page).toBe(2);
    expect(first.body.totalPages).toBe(2);
    const ids = [...body1.items, ...body2.items].map((o) => o.id);
    expect(new Set(ids).size).toBe(25);

    // The summary covers the whole campaign whatever the page: paid only, refunded and unpaid left out.
    expect(body1.summary).toEqual({
      paidOrders: 20,
      itemsSold: 40,
      paidTotal: '20000',
      currency: 'NGN',
    });

    // No buyer identity or delivery data anywhere in the answer.
    const text = JSON.stringify(first.body) + JSON.stringify(second.body);
    expect(text).not.toContain(buyerEmail);
    expect(text).not.toContain('Secret Street');
    expect(text).not.toContain('2348022222222');
    expect(text).not.toContain('shippingBreakdown');

    // Another organiser, the buyer, an anonymous caller, bad paging and an unknown campaign.
    await get(campaign.id, b.auth).expect(403);
    await get(campaign.id, buyer.auth).expect(403);
    await get(campaign.id, null).expect(401);
    await get(campaign.id, a.auth, '?limit=500').expect(400);
    await get(campaign.id, a.auth, '?page=0').expect(400);
    await get('does-not-exist', a.auth).expect(404);

    // Each organiser sees only their own campaign.
    const mine = await get(other.id, b.auth).expect(200);
    expect((mine.body as { total: number }).total).toBe(1);
  });
});
