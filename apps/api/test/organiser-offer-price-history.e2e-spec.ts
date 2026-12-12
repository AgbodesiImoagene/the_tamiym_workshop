import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuditService } from '../src/audit/audit.service';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  AuthSurface,
  CampaignStatus,
  ModerationStatus,
  ProductStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-331 (slice 4): an organiser adding, changing or removing the selling price of a fundraiser
 * offer leaves a journal entry (actor role ORGANIZER) in the same transaction as the change.
 */
describe('Organiser offer price history (TTW-331)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const userIds: string[] = [];

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: userIds } },
      });
    }
    await closeE2eApp(app);
  });

  afterEach(() => jest.restoreAllMocks());

  async function organiser() {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const user = await prisma.user.create({
      data: {
        email: `t331-org-${stamp}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ORGANIZER,
        status: UserStatus.ACTIVE,
        firstName: 'T331',
        lastName: 'Organiser',
        phone: '+2348011111111',
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
    const session = await authService.login(
      { email: user.email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    const category = await prisma.category.create({
      data: {
        name: `T331 offer cat ${stamp}`,
        slug: `t331-offer-cat-${stamp}`,
      },
    });
    const product = await prisma.product.create({
      data: {
        name: `T331 offer tee ${stamp}`,
        slug: `t331-offer-tee-${stamp}`,
        status: ProductStatus.ACTIVE,
        categoryId: category.id,
        prices: { create: [{ currency: 'NGN', amount: 4000 }] },
        variants: {
          create: [
            {
              name: 'Default',
              sku: `T331-OFFER-${stamp}`,
              isAvailable: true,
              prices: { create: [{ currency: 'NGN', amount: 4000 }] },
            },
          ],
        },
      },
    });
    const design = await prisma.design.create({
      data: {
        userId: user.id,
        productId: product.id,
        name: `T331 design ${stamp}`,
        designData: { version: 1, productId: product.id, views: {} },
        moderationStatus: ModerationStatus.PENDING,
      },
    });
    const campaign = await prisma.campaign.create({
      data: {
        organizerId: user.id,
        title: 'T331 offer draft',
        slug: `t331-offer-draft-${stamp}`,
        status: CampaignStatus.DRAFT,
        draftRevision: 1,
      },
    });
    return {
      user,
      auth: `Bearer ${session.access_token}`,
      product,
      design,
      campaign,
    };
  }

  const priceEntries = (campaignId: string) =>
    prisma.auditLog.findMany({
      where: { entityType: 'CampaignProductPrice', targetId: campaignId },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
    });

  it('records adding, changing and removing an offer price, with the organiser as the actor', async () => {
    const o = await organiser();
    const added = await request(app.getHttpServer())
      .post(`/v1/campaigns/${o.campaign.id}/offers`)
      .set('Authorization', o.auth)
      .send({
        expectedRevision: 1,
        productId: o.product.id,
        designId: o.design.id,
        price: 50_000,
      })
      .expect(201);
    const offerId = added.body.offers[0].id as string;

    // a design-only change leaves the price alone: no entry
    await request(app.getHttpServer())
      .patch(`/v1/campaigns/${o.campaign.id}/offers/${offerId}`)
      .set('Authorization', o.auth)
      .send({ expectedRevision: 2, price: 50_000 })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/v1/campaigns/${o.campaign.id}/offers/${offerId}`)
      .set('Authorization', o.auth)
      .send({ expectedRevision: 3, price: 60_000.5 })
      .expect(200);
    await request(app.getHttpServer())
      .delete(`/v1/campaigns/${o.campaign.id}/offers/${offerId}`)
      .set('Authorization', o.auth)
      .send({ expectedRevision: 4 })
      .expect(200);

    const rows = await priceEntries(o.campaign.id);
    expect(rows.map((r) => r.eventName)).toEqual([
      'campaign.offer_price.set',
      'campaign.offer_price.set',
      'campaign.offer_price.delete',
    ]);
    expect(rows.map((r) => r.action)).toEqual(['CREATE', 'UPDATE', 'DELETE']);
    expect(rows[0].before).toBeNull();
    expect(rows[0].after).toEqual({ currency: 'NGN', amount: '50000.00' });
    expect(rows[1].before).toEqual(rows[0].after);
    expect(rows[1].after).toEqual({ currency: 'NGN', amount: '60000.50' });
    expect(rows[2].before).toEqual(rows[1].after);
    expect(rows[2].after).toBeNull();
    for (const row of rows) {
      expect(row.actorUserId).toBe(o.user.id);
      expect(row.actorRole).toBe('ORGANIZER');
      expect(row.targetType).toBe('Campaign');
      expect(row.metadata).toMatchObject({
        offerId,
        productId: o.product.id,
        designId: o.design.id,
      });
    }
  });

  it('a refused price (below the floor) leaves no entry', async () => {
    const o = await organiser();
    await request(app.getHttpServer())
      .post(`/v1/campaigns/${o.campaign.id}/offers`)
      .set('Authorization', o.auth)
      .send({
        expectedRevision: 1,
        productId: o.product.id,
        designId: o.design.id,
        price: 1,
      })
      .expect(400);
    expect(await priceEntries(o.campaign.id)).toHaveLength(0);
  });

  it('T4: when the entry cannot be written the offer is not created, changed or removed', async () => {
    const o = await organiser();
    const added = await request(app.getHttpServer())
      .post(`/v1/campaigns/${o.campaign.id}/offers`)
      .set('Authorization', o.auth)
      .send({
        expectedRevision: 1,
        productId: o.product.id,
        designId: o.design.id,
        price: 50_000,
      })
      .expect(201);
    const offerId = added.body.offers[0].id as string;
    jest
      .spyOn(AuditService.prototype, 'logStrict')
      .mockRejectedValue(new Error('audit down'));
    await request(app.getHttpServer())
      .patch(`/v1/campaigns/${o.campaign.id}/offers/${offerId}`)
      .set('Authorization', o.auth)
      .send({ expectedRevision: 2, price: 70_000 })
      .expect(500);
    await request(app.getHttpServer())
      .delete(`/v1/campaigns/${o.campaign.id}/offers/${offerId}`)
      .set('Authorization', o.auth)
      .send({ expectedRevision: 2 })
      .expect(500);
    jest.restoreAllMocks();
    const price = await prisma.campaignProductPrice.findFirstOrThrow({
      where: { campaignProductId: offerId },
    });
    expect(price.amount.toFixed(2)).toBe('50000.00');
    expect(await priceEntries(o.campaign.id)).toHaveLength(1);
  });
});
