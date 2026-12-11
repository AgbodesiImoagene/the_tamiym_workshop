import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { PaystackRefundClient } from '../src/orders/paystack-refund.client';
import { PrismaService } from '../src/prisma/prisma.service';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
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

type RefundOptions = {
  allowedReasonCodes: string[];
  blockedMessage: string | null;
};

/**
 * TTW-329: the admin order tells the screen which refund reasons it may offer, and the
 * refund route accepts the body the screen posts. Real Postgres and HTTP; only the
 * Paystack refund call is stubbed.
 */
describe('Refund from the admin order (e2e)', () => {
  const suffix = `${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminAuth: string;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    const authService = app.get(AuthService);
    const admin = await makeUser(UserRole.ADMIN, 'admin');
    const challenge = await authService.login(
      { email: admin.email, password: PASSWORD },
      AuthSurface.ADMIN,
    );
    if (!isMfaChallengeResponse(challenge)) {
      throw new Error('expected MFA enrollment challenge');
    }
    const enrollment = await authService.adminMfaEnrollStart(
      challenge.mfa_token,
    );
    const session = await authService.adminMfaEnrollConfirm(
      challenge.mfa_token,
      generateTotpCode(enrollment.secret),
    );
    adminAuth = `Bearer ${session.access_token}`;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  async function makeUser(role: UserRole, label: string) {
    return prisma.user.create({
      data: {
        email: `refund-ui-${label}-${suffix}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role,
        // TTW-321: an admin needs a role holding the order rights.
        ...(role === UserRole.ADMIN
          ? { adminRoleId: SUPER_ADMIN_ROLE_ID }
          : {}),
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        firstName: 'Refund',
        lastName: label,
      },
    });
  }

  async function makeOrder(
    label: string,
    status: OrderStatus,
    paymentStatus: PaymentStatus,
  ) {
    const customer = await makeUser(UserRole.CUSTOMER, label);
    const address = await prisma.address.create({
      data: {
        userId: customer.id,
        addressLine1: '1 Test Street',
        city: 'Lagos',
        state: 'Lagos',
        country: 'Nigeria',
      },
    });
    const order = await prisma.order.create({
      data: {
        userId: customer.id,
        shippingAddressId: address.id,
        status,
        paymentStatus,
        currency: 'NGN',
        subtotalAmount: TOTAL,
        totalAmount: TOTAL,
        shipLine1: address.addressLine1,
        shipCity: address.city,
        shipState: address.state,
        shipCountry: 'Nigeria',
      },
    });
    const providerRef = `psk_ttw329_${label}_${suffix}`;
    await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: PaymentProvider.PAYSTACK,
        providerRef,
        status: paymentStatus,
        currency: 'NGN',
        amount: TOTAL,
        idempotencyKey: providerRef,
      },
    });
    return order;
  }

  async function refundOptionsOf(orderId: string): Promise<RefundOptions> {
    const response = await request(app.getHttpServer())
      .get(`/v1/admin/orders/${orderId}`)
      .set('Authorization', adminAuth)
      .expect(200);
    return (response.body as { refundOptions: RefundOptions }).refundOptions;
  }

  function postRefund(orderId: string, body: Record<string, unknown>) {
    return request(app.getHttpServer())
      .post(`/v1/admin/orders/${orderId}/refund`)
      .set('Authorization', adminAuth)
      .send(body);
  }

  it('starts a refund with a reason the order offers', async () => {
    const providerRefundId = String(Date.now() * 1000);
    const createRefund = jest
      .spyOn(app.get(PaystackRefundClient), 'createRefund')
      .mockResolvedValue({
        providerRefundId,
        providerStatus: 'pending',
        amountKobo: 2500 * 100,
        currency: 'NGN',
        transactionReference: `psk_ttw329_paid_${suffix}`,
      } as Awaited<ReturnType<PaystackRefundClient['createRefund']>>);
    const order = await makeOrder(
      'paid',
      OrderStatus.PAID,
      PaymentStatus.SUCCEEDED,
    );

    const options = await refundOptionsOf(order.id);
    expect(options.blockedMessage).toBeNull();
    expect(options.allowedReasonCodes).toContain('DEFECT_OR_NOT_AS_DESCRIBED');
    expect(options.allowedReasonCodes).not.toContain('CARRIER_LOSS_OR_DAMAGE');

    const response = await postRefund(order.id, {
      amount: 2500,
      reasonCode: 'DEFECT_OR_NOT_AS_DESCRIBED',
      reason: 'Torn seam',
      idempotencyKey: `ui-${suffix}`,
    }).expect(200);

    expect(response.body).toMatchObject({
      orderId: order.id,
      status: 'PROCESSING',
    });
    expect(createRefund).toHaveBeenCalledTimes(1);
  });

  it('replays one refund for a repeated key and makes a second one for a new key', async () => {
    let calls = 0;
    const createRefund = jest
      .spyOn(app.get(PaystackRefundClient), 'createRefund')
      .mockImplementation((params) => {
        calls += 1;
        return Promise.resolve({
          providerRefundId: String(Date.now() * 1000 + calls),
          providerStatus: 'pending',
          amountKobo: params.amountKobo,
          currency: 'NGN',
          transactionReference: params.transactionReference,
        } as Awaited<ReturnType<PaystackRefundClient['createRefund']>>);
      });
    const order = await makeOrder(
      'twice',
      OrderStatus.PAID,
      PaymentStatus.SUCCEEDED,
    );
    const body = { amount: 2500, reasonCode: 'ADMIN_GOODWILL' };

    const first = await postRefund(order.id, {
      ...body,
      idempotencyKey: `first-${suffix}`,
    }).expect(200);
    const replay = await postRefund(order.id, {
      ...body,
      idempotencyKey: `first-${suffix}`,
    }).expect(200);
    await postRefund(order.id, {
      ...body,
      idempotencyKey: `second-${suffix}`,
    }).expect(200);

    expect((replay.body as { id: string }).id).toBe(
      (first.body as { id: string }).id,
    );
    expect(createRefund).toHaveBeenCalledTimes(2);
    expect(await prisma.refund.count({ where: { orderId: order.id } })).toBe(2);
  });

  it('refuses with a readable message a reason the order does not offer', async () => {
    const createRefund = jest.spyOn(
      app.get(PaystackRefundClient),
      'createRefund',
    );
    const order = await makeOrder(
      'refused',
      OrderStatus.PAID,
      PaymentStatus.SUCCEEDED,
    );

    const response = await postRefund(order.id, {
      amount: 2500,
      reasonCode: 'CARRIER_LOSS_OR_DAMAGE',
    }).expect(400);

    expect((response.body as { message: string }).message).toContain(
      'require a fulfilled or delivered order',
    );
    expect(createRefund).not.toHaveBeenCalled();
  });

  it('offers only the late-payment reason on a cancelled order with captured money', async () => {
    const order = await makeOrder(
      'late',
      OrderStatus.CANCELLED,
      PaymentStatus.SUCCEEDED,
    );
    expect(await refundOptionsOf(order.id)).toEqual({
      allowedReasonCodes: ['LATE_PAYMENT_AFTER_CANCELLATION'],
      blockedMessage: null,
      requiredAmount: TOTAL,
    });
  });

  it('offers nothing, with the reason why, on a cancelled order without a captured payment', async () => {
    const order = await makeOrder(
      'unpaid',
      OrderStatus.CANCELLED,
      PaymentStatus.FAILED,
    );
    expect(await refundOptionsOf(order.id)).toEqual({
      allowedReasonCodes: [],
      blockedMessage: 'Order is terminal and cannot receive a new refund.',
      requiredAmount: null,
    });
  });
});
