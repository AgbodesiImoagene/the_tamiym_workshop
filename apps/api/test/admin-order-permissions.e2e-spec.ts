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
import { PaystackRefundClient } from '../src/orders/paystack-refund.client';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  ADMIN_MANAGER_ROLE_ID,
  SUPER_ADMIN_ROLE_ID,
} from '../src/auth/admin-permissions';
import {
  AuthSurface,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';
const TOTAL = 10_000;

type Route = {
  name: string;
  method: 'get' | 'post' | 'patch';
  path: string;
  body?: Record<string, unknown>;
  permission: 'orders.view' | 'orders.manage' | 'orders.refund';
};

/** The nine routes of TTW-321, aimed at ids that do not exist: past the guard, the answer is a 404/400. */
const ROUTES: Route[] = [
  {
    name: 'list orders',
    method: 'get',
    path: '/v1/admin/orders',
    permission: 'orders.view',
  },
  {
    name: 'read an order',
    method: 'get',
    path: '/v1/admin/orders/ttw321-none',
    permission: 'orders.view',
  },
  {
    name: 'read an invoice',
    method: 'get',
    path: '/v1/admin/orders/ttw321-none/invoice',
    permission: 'orders.view',
  },
  {
    name: 'list shipments of an order',
    method: 'get',
    path: '/v1/admin/orders/ttw321-none/shipments',
    permission: 'orders.view',
  },
  {
    name: 'read a shipment',
    method: 'get',
    path: '/v1/admin/shipments/ttw321-none',
    permission: 'orders.view',
  },
  {
    name: 'change an order status',
    method: 'patch',
    path: '/v1/admin/orders/ttw321-none',
    body: { status: 'PROCESSING' },
    permission: 'orders.manage',
  },
  {
    name: 'create a shipment',
    method: 'post',
    path: '/v1/admin/orders/ttw321-none/shipments',
    body: { carrierCode: 'MANUAL', idempotencyKey: 'ttw321-key' },
    permission: 'orders.manage',
  },
  {
    name: 'update a shipment',
    method: 'patch',
    path: '/v1/admin/shipments/ttw321-none',
    body: { status: 'DISPATCHED', idempotencyKey: 'ttw321-key' },
    permission: 'orders.manage',
  },
  {
    name: 'start a refund',
    method: 'post',
    path: '/v1/admin/orders/ttw321-none/refund',
    body: { amount: 100, reasonCode: 'ADMIN_GOODWILL' },
    permission: 'orders.refund',
  },
];

/**
 * TTW-321: the nine admin order, refund, shipment and invoice routes need `orders.view`,
 * `orders.manage` or `orders.refund`. Real Postgres and HTTP, production module wiring; only the
 * Paystack refund call is stubbed.
 */
describe('Admin order permissions (TTW-321)', () => {
  const suffix = `${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const orderIds: string[] = [];
  let counter = 0;

  type Actor = { id: string; auth: string };
  let viewOnly: Actor;
  let manageOnly: Actor;
  let refundOnly: Actor;
  let superAdmin: Actor;
  let adminManager: Actor;
  let noRole: Actor;
  let customer: Actor;

  async function createRole(permissions: string[]): Promise<string> {
    counter += 1;
    const role = await prisma.adminRole.create({
      data: {
        name: `ttw321 role ${suffix}-${counter}`,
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
    const email = `ttw321-${label}-${suffix}-${counter}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role,
        adminRoleId: role === UserRole.ADMIN ? (adminRoleId ?? null) : null,
        status: UserStatus.ACTIVE,
        firstName: 'Order',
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

  async function makePaidOrder(label: string) {
    const buyer = await createUser(UserRole.CUSTOMER, `buyer-${label}`);
    const address = await prisma.address.create({
      data: {
        userId: buyer.id,
        addressLine1: '1 Test Street',
        city: 'Lagos',
        state: 'Lagos',
        country: 'Nigeria',
      },
    });
    const order = await prisma.order.create({
      data: {
        userId: buyer.id,
        shippingAddressId: address.id,
        status: OrderStatus.PAID,
        paymentStatus: PaymentStatus.SUCCEEDED,
        currency: 'NGN',
        subtotalAmount: TOTAL,
        totalAmount: TOTAL,
        shipLine1: address.addressLine1,
        shipCity: address.city,
        shipState: address.state,
        shipCountry: 'Nigeria',
      },
    });
    orderIds.push(order.id);
    const providerRef = `psk_ttw321_${label}_${suffix}`;
    await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: PaymentProvider.PAYSTACK,
        providerRef,
        status: PaymentStatus.SUCCEEDED,
        currency: 'NGN',
        amount: TOTAL,
        idempotencyKey: providerRef,
      },
    });
    return order;
  }

  const call = (route: Route, actor: Actor) => {
    const req = request(app.getHttpServer())[route.method](route.path);
    req.set('Authorization', actor.auth);
    return route.body ? req.send(route.body) : req;
  };

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    await resetAuthIpRateLimits();

    viewOnly = await createUser(
      UserRole.ADMIN,
      'view',
      await createRole(['orders.view']),
    );
    manageOnly = await createUser(
      UserRole.ADMIN,
      'manage',
      await createRole(['orders.manage']),
    );
    refundOnly = await createUser(
      UserRole.ADMIN,
      'refund',
      await createRole(['orders.refund']),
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

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.refund.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.payment.deleteMany({
        where: { orderId: { in: orderIds } },
      });
      await prisma.shipment.deleteMany({
        where: { orderId: { in: orderIds } },
      });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: userIds } },
      });
      await prisma.authSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.address.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma.adminRole.deleteMany({ where: { id: { in: roleIds } } });
    }
    await closeE2eApp(app);
  });

  describe.each(ROUTES)('$name ($method $path)', (route) => {
    it(`needs ${route.permission}: an admin holding only another order right gets 403`, async () => {
      const others = [
        { code: 'orders.view', actor: viewOnly },
        { code: 'orders.manage', actor: manageOnly },
        { code: 'orders.refund', actor: refundOnly },
      ].filter((entry) => entry.code !== route.permission);
      for (const other of others) {
        await call(route, other.actor).expect(403);
      }
    });

    it(`is passed by an admin holding only ${route.permission}`, async () => {
      const holder = {
        'orders.view': viewOnly,
        'orders.manage': manageOnly,
        'orders.refund': refundOnly,
      }[route.permission];
      const response = await call(route, holder);
      expect(response.status).not.toBe(403);
      expect(response.status).not.toBe(401);
    });

    it('refuses the Admin manager, an admin without a role and a customer', async () => {
      await call(route, adminManager).expect(403);
      await call(route, noRole).expect(403);
      await call(route, customer).expect(403);
    });

    it('is still open to a Super admin', async () => {
      const response = await call(route, superAdmin);
      expect(response.status).not.toBe(403);
      expect(response.status).not.toBe(401);
    });
  });

  describe('a refused request changes nothing', () => {
    it('refund: no Refund row, no Paystack call, order untouched', async () => {
      const createRefund = jest.spyOn(
        app.get(PaystackRefundClient),
        'createRefund',
      );
      const order = await makePaidOrder('refused-refund');

      for (const actor of [viewOnly, manageOnly]) {
        await request(app.getHttpServer())
          .post(`/v1/admin/orders/${order.id}/refund`)
          .set('Authorization', actor.auth)
          .send({
            amount: 2500,
            reasonCode: 'ADMIN_GOODWILL',
            idempotencyKey: `ttw321-refused-${suffix}`,
          })
          .expect(403);
      }

      expect(createRefund).not.toHaveBeenCalled();
      expect(await prisma.refund.count({ where: { orderId: order.id } })).toBe(
        0,
      );
      const after = await prisma.order.findUniqueOrThrow({
        where: { id: order.id },
      });
      expect(after.status).toBe(OrderStatus.PAID);
    });

    it('status change and shipment creation: order and shipments untouched', async () => {
      const order = await makePaidOrder('refused-manage');

      await request(app.getHttpServer())
        .patch(`/v1/admin/orders/${order.id}`)
        .set('Authorization', viewOnly.auth)
        .send({ status: 'PROCESSING' })
        .expect(403);
      await request(app.getHttpServer())
        .post(`/v1/admin/orders/${order.id}/shipments`)
        .set('Authorization', refundOnly.auth)
        .send({ carrierCode: 'MANUAL', idempotencyKey: `ttw321-${suffix}` })
        .expect(403);

      const after = await prisma.order.findUniqueOrThrow({
        where: { id: order.id },
      });
      expect(after.status).toBe(OrderStatus.PAID);
      expect(
        await prisma.shipment.count({ where: { orderId: order.id } }),
      ).toBe(0);
      expect(
        await prisma.auditLog.count({
          where: { entityId: order.id, actorUserId: viewOnly.id },
        }),
      ).toBe(0);
    });

    it('shipment event: the shipment and its events stay untouched', async () => {
      const order = await makePaidOrder('refused-event');
      const shipment = await prisma.shipment.create({
        data: { orderId: order.id, policyVersion: 'ttw321-test' },
      });

      for (const actor of [viewOnly, refundOnly]) {
        await request(app.getHttpServer())
          .patch(`/v1/admin/shipments/${shipment.id}`)
          .set('Authorization', actor.auth)
          .send({
            status: 'DISPATCHED',
            idempotencyKey: `ttw321-event-${suffix}`,
            trackingNumber: 'TTW321TRACK',
          })
          .expect(403);
      }

      const after = await prisma.shipment.findUniqueOrThrow({
        where: { id: shipment.id },
      });
      expect(after.status).toBe(shipment.status);
      expect(after.trackingNumber).toBeNull();
      expect(after.dispatchedAt).toBeNull();
      expect(
        await prisma.shipmentEvent.count({
          where: { shipmentId: shipment.id },
        }),
      ).toBe(0);
    });
  });

  describe('a right removed from a role', () => {
    it('applies to an open session at once, including a same-key refund retry that leaves the row unchanged', async () => {
      jest
        .spyOn(app.get(PaystackRefundClient), 'createRefund')
        .mockResolvedValue({
          providerRefundId: String(Date.now() * 1000),
          providerStatus: 'pending',
          amountKobo: 2500 * 100,
          currency: 'NGN',
          transactionReference: `psk_ttw321_revoked_${suffix}`,
        } as Awaited<ReturnType<PaystackRefundClient['createRefund']>>);
      const roleId = await createRole(['orders.view', 'orders.refund']);
      const actor = await createUser(UserRole.ADMIN, 'revoked', roleId);
      const order = await makePaidOrder('revoked');
      const key = `ttw321-revoked-${suffix}`;
      const body = { amount: 2500, reasonCode: 'ADMIN_GOODWILL' };

      const first = await request(app.getHttpServer())
        .post(`/v1/admin/orders/${order.id}/refund`)
        .set('Authorization', actor.auth)
        .send({ ...body, idempotencyKey: key })
        .expect(200);
      const before = await prisma.refund.findMany({
        where: { orderId: order.id },
      });
      expect(before).toHaveLength(1);
      expect((first.body as { id: string }).id).toBe(before[0].id);

      await prisma.adminRolePermission.deleteMany({
        where: { roleId, permission: 'orders.refund' },
      });

      await request(app.getHttpServer())
        .post(`/v1/admin/orders/${order.id}/refund`)
        .set('Authorization', actor.auth)
        .send({ ...body, idempotencyKey: key })
        .expect(403);
      await request(app.getHttpServer())
        .get(`/v1/admin/orders/${order.id}`)
        .set('Authorization', actor.auth)
        .expect(200);

      const after = await prisma.refund.findMany({
        where: { orderId: order.id },
      });
      expect(after).toEqual(before);
    });
  });
});
