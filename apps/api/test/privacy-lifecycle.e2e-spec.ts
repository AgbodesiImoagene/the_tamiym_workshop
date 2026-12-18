import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Response } from 'supertest';
import { App } from 'supertest/types';
import {
  OrderItemSnapshotSource,
  OrderStatus,
  PaymentStatus,
} from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';

const CUSTOMER_ORIGIN = 'http://localhost:3000';
const PASSWORD = 'TestPassword1!';

function cookieValue(res: Response, name: string): string | undefined {
  const setCookie = res.headers['set-cookie'];
  const cookies: string[] = Array.isArray(setCookie)
    ? setCookie
    : setCookie
      ? [setCookie]
      : [];
  for (const raw of cookies) {
    const [pair] = raw.split(';');
    const [key, value] = pair.split('=');
    if (key === name) return decodeURIComponent(value ?? '');
  }
  return undefined;
}

describe('Privacy lifecycle (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createE2eApp();
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  async function registerAgent(email: string) {
    const agent = request.agent(app.getHttpServer());
    const registerRes = await agent
      .post('/v1/auth/register')
      .set('Origin', CUSTOMER_ORIGIN)
      .send({
        email,
        password: PASSWORD,
        firstName: 'Privacy',
        lastName: 'Tester',
      })
      .expect(201);
    const csrf =
      (registerRes.body.csrf_token as string) ||
      cookieValue(registerRes, 'ttw_customer_csrf') ||
      '';
    return { agent, csrf, userId: registerRes.body.user.id as string };
  }

  it('exports personal data then revokes the download', async () => {
    const email = `privacy-export-${Date.now()}@example.com`;
    const { agent, csrf } = await registerAgent(email);

    const exportRes = await agent
      .post('/v1/privacy/export')
      .set('Origin', CUSTOMER_ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ password: PASSWORD })
      .expect(201);

    expect(exportRes.body).toMatchObject({
      type: 'EXPORT',
      status: 'COMPLETED',
    });
    expect(exportRes.body.downloadPath).toContain(exportRes.body.id);

    const downloadRes = await agent
      .post(`/v1/privacy/requests/${exportRes.body.id}/export`)
      .set('Origin', CUSTOMER_ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ password: PASSWORD })
      .expect(200);

    expect(downloadRes.body.data.user.email).toBe(email);
    expect(downloadRes.body.checksum).toMatch(/^[a-f0-9]{64}$/);

    await agent
      .post(`/v1/privacy/requests/${exportRes.body.id}/cancel`)
      .set('Origin', CUSTOMER_ORIGIN)
      .set('x-csrf-token', csrf)
      .expect(200);

    await agent
      .post(`/v1/privacy/requests/${exportRes.body.id}/export`)
      .set('Origin', CUSTOMER_ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ password: PASSWORD })
      .expect(410);
  });

  it('erases an account, revokes access, and blocks re-login', async () => {
    const email = `privacy-erase-${Date.now()}@example.com`;
    const { agent, csrf } = await registerAgent(email);

    const eraseRes = await agent
      .post('/v1/privacy/erasure')
      .set('Origin', CUSTOMER_ORIGIN)
      .set('x-csrf-token', csrf)
      .send({ password: PASSWORD })
      .expect(200);

    expect(eraseRes.body).toMatchObject({
      type: 'ERASURE',
      status: 'COMPLETED',
    });
    expect(
      eraseRes.body.actions.some(
        (a: { systemCode: string }) => a.systemCode === 'postgres.sessions',
      ),
    ).toBe(true);

    await agent
      .get('/v1/privacy/requests')
      .set('Origin', CUSTOMER_ORIGIN)
      .expect(401);

    await request(app.getHttpServer())
      .post('/v1/auth/login')
      .set('Origin', CUSTOMER_ORIGIN)
      .send({ email, password: PASSWORD })
      .expect(401);
  });

  describe('a partially refunded order (TTW-343)', () => {
    async function partiallyRefundedOrder(userId: string) {
      const prisma = app.get(PrismaService);
      const tag = `ttw343-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
      const category = await prisma.category.create({
        data: { name: tag, slug: tag },
      });
      const product = await prisma.product.create({
        data: { categoryId: category.id, name: 'Tee', slug: tag },
      });
      const variant = await prisma.productVariant.create({
        data: { productId: product.id, name: 'M', sku: tag },
      });
      const address = await prisma.address.create({
        data: {
          userId,
          recipientName: 'Ada',
          phone: '+2348031111111',
          addressLine1: '1 Main Street',
          city: 'Ikeja',
          state: 'Lagos',
        },
      });
      return prisma.order.create({
        data: {
          user: { connect: { id: userId } },
          shippingAddress: { connect: { id: address.id } },
          status: OrderStatus.PARTIALLY_REFUNDED,
          paymentStatus: PaymentStatus.SUCCEEDED,
          subtotalAmount: 5000,
          totalAmount: 5000,
          shipLine1: '1 Main Street',
          shipCity: 'Ikeja',
          shipState: 'Lagos',
          items: {
            create: {
              productId: product.id,
              variantId: variant.id,
              quantity: 1,
              unitBasePrice: 5000,
              unitFinalPrice: 5000,
              productNameSnapshot: 'Tee',
              variantDisplaySnapshot: 'M',
              snapshotSource: OrderItemSnapshotSource.PURCHASE,
            },
          },
        },
      });
    }

    const erase = (agent: ReturnType<typeof request.agent>, csrf: string) =>
      agent
        .post('/v1/privacy/erasure')
        .set('Origin', CUSTOMER_ORIGIN)
        .set('x-csrf-token', csrf)
        .send({ password: PASSWORD });

    it('blocks erasure while it has not shipped, and allows it once it has', async () => {
      const { agent, csrf, userId } = await registerAgent(
        `privacy-partial-${Date.now()}@example.com`,
      );
      const order = await partiallyRefundedOrder(userId);

      const blocked = await erase(agent, csrf).expect(403);
      expect(blocked.body).toMatchObject({
        code: 'PRIVACY_OPEN_OBLIGATIONS',
        openOrders: 1,
      });

      await app.get(PrismaService).shipment.create({
        data: {
          orderId: order.id,
          status: 'DISPATCHED',
          dispatchedAt: new Date(),
          policyVersion: 'test',
        },
      });
      await erase(agent, csrf).expect(200);
    });
  });

  it('does not allow one user to download another user export', async () => {
    const a = await registerAgent(`privacy-a-${Date.now()}@example.com`);
    const b = await registerAgent(`privacy-b-${Date.now()}@example.com`);

    const exportRes = await a.agent
      .post('/v1/privacy/export')
      .set('Origin', CUSTOMER_ORIGIN)
      .set('x-csrf-token', a.csrf)
      .send({ password: PASSWORD })
      .expect(201);

    await b.agent
      .post(`/v1/privacy/requests/${exportRes.body.id}/export`)
      .set('Origin', CUSTOMER_ORIGIN)
      .set('x-csrf-token', b.csrf)
      .send({ password: PASSWORD })
      .expect(404);
  });
});
