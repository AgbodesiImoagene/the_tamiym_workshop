import { BadRequestException, INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { RefundsService } from '../src/orders/refunds.service';
import { RefundReasonCode } from '../src/orders/resolution-policy';
import {
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  RefundStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const REFUND_URL = 'https://api.paystack.co/refund';

let sequence = 0;
function uniqueNumber(): number {
  sequence += 1;
  return Date.now() * 1000 + sequence;
}

/**
 * TTW-369 (critical): the reason code of a refund is stored in its own column, written once with the
 * row, under the same idempotency rules. Real Postgres; only the HTTP call to Paystack is stubbed.
 */
describe('Refund reason code column (e2e, TTW-369)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let refunds: RefundsService;
  const realFetch = globalThis.fetch;
  const posts = jest.fn<Promise<Response>, [RequestInit | undefined]>();

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    refunds = app.get(RefundsService);
    const config = app.get(ConfigService);
    const get = config.get.bind(config) as (key: string) => unknown;
    jest
      .spyOn(config, 'get')
      .mockImplementation((key: string) =>
        key === 'PAYSTACK_SECRET_KEY' ? 'sk_test_stub' : get(key),
      );
  });

  beforeEach(() => {
    posts.mockReset();
    posts.mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            status: true,
            data: { id: uniqueNumber(), status: 'pending' },
          }),
          { status: 200 },
        ),
      ),
    );
    globalThis.fetch = ((input, init) =>
      input === REFUND_URL
        ? posts(init)
        : realFetch(input, init)) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  async function paidOrder() {
    const suffix = `ttw369-${uniqueNumber()}`;
    const user = await prisma.user.create({
      data: {
        email: `${suffix}@example.com`,
        passwordHash: await bcrypt.hash('TestPassword1!', 4),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'Cust',
        lastName: 'Code',
      },
    });
    const address = await prisma.address.create({
      data: {
        userId: user.id,
        addressLine1: '1 Test Street',
        city: 'Lagos',
        state: 'Lagos',
        country: 'Nigeria',
      },
    });
    const order = await prisma.order.create({
      data: {
        userId: user.id,
        shippingAddressId: address.id,
        status: OrderStatus.PAID,
        paymentStatus: PaymentStatus.SUCCEEDED,
        currency: 'NGN',
        subtotalAmount: 10_000,
        totalAmount: 10_000,
        shipLine1: address.addressLine1,
        shipCity: address.city,
        shipState: address.state,
        shipCountry: 'Nigeria',
      },
    });
    const txnRef = `psk_${suffix}`;
    await prisma.payment.create({
      data: {
        orderId: order.id,
        provider: PaymentProvider.PAYSTACK,
        providerRef: txnRef,
        status: PaymentStatus.SUCCEEDED,
        currency: 'NGN',
        amount: 10_000,
        idempotencyKey: txnRef,
      },
    });
    return order.id;
  }

  const rowsOf = (orderId: string) =>
    prisma.refund.findMany({ where: { orderId } });

  it('stores the code in its column, and the note next to it, when a note is given', async () => {
    const orderId = await paidOrder();
    await refunds.initiateRefund(
      orderId,
      1_000,
      RefundReasonCode.ADMIN_GOODWILL,
      'Kind gesture',
      undefined,
      `k-${uniqueNumber()}`,
    );
    const [row] = await rowsOf(orderId);
    expect(row.reasonCode).toBe('ADMIN_GOODWILL');
    // `reason` keeps "CODE: note": Paystack, the ledger and the notifications still read it.
    expect(row.reason).toBe('ADMIN_GOODWILL: Kind gesture');
  });

  it('stores the code when there is no note', async () => {
    const orderId = await paidOrder();
    await refunds.initiateRefund(
      orderId,
      1_000,
      RefundReasonCode.CHANGE_OF_MIND,
      undefined,
      undefined,
      `k-${uniqueNumber()}`,
    );
    const [row] = await rowsOf(orderId);
    expect(row.reasonCode).toBe('CHANGE_OF_MIND');
    expect(row.reason).toBe('CHANGE_OF_MIND');
  });

  it('a replay of the same key returns the first refund and never changes its code', async () => {
    const orderId = await paidOrder();
    const key = `k-${uniqueNumber()}`;
    await refunds.initiateRefund(
      orderId,
      1_000,
      RefundReasonCode.ADMIN_GOODWILL,
      'first',
      undefined,
      key,
    );
    // Same key, same amount, another code and note: the stored refund wins.
    await refunds.initiateRefund(
      orderId,
      1_000,
      RefundReasonCode.CHANGE_OF_MIND,
      'second',
      undefined,
      key,
    );
    const rows = await rowsOf(orderId);
    expect(rows).toHaveLength(1);
    expect(rows[0].reasonCode).toBe('ADMIN_GOODWILL');
    expect(rows[0].reason).toBe('ADMIN_GOODWILL: first');
    expect(posts).toHaveBeenCalledTimes(1);
  });

  it('ten parallel calls with one key leave one row, one code and one send', async () => {
    const orderId = await paidOrder();
    const key = `k-${uniqueNumber()}`;
    const codes = Object.values(RefundReasonCode);
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) =>
        refunds.initiateRefund(
          orderId,
          1_000,
          codes[i % codes.length],
          `note ${i}`,
          undefined,
          key,
        ),
      ),
    );
    const rows = await rowsOf(orderId);
    expect(rows).toHaveLength(1);
    expect(rows[0].reasonCode).not.toBeNull();
    // The code on the row is the one of the call that created it, whichever it was.
    expect(rows[0].reason?.startsWith(`${rows[0].reasonCode}: note `)).toBe(
      true,
    );
    expect(posts).toHaveBeenCalledTimes(1);
    // At least one call went through (some codes are refused by the policy on this order).
    expect(results.some((r) => r.status === 'fulfilled')).toBe(true);
    // Every call that succeeded saw that same row.
    for (const r of results) {
      if (r.status === 'fulfilled') expect(r.value.id).toBe(rows[0].id);
    }
  });

  it('keeps the code on the row when Paystack refuses the refund', async () => {
    const orderId = await paidOrder();
    posts.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: false, message: 'refused' }), {
        status: 400,
      }),
    );
    await refunds
      .initiateRefund(
        orderId,
        1_000,
        RefundReasonCode.DUPLICATE_OR_PRICING_ERROR,
        'dup',
        undefined,
        `k-${uniqueNumber()}`,
      )
      .catch(() => undefined);
    const [row] = await rowsOf(orderId);
    expect(row.reasonCode).toBe('DUPLICATE_OR_PRICING_ERROR');
    expect([RefundStatus.FAILED, RefundStatus.NEEDS_ATTENTION]).toContain(
      row.status,
    );
  });

  it('refuses a code that is not in the list before any row exists', async () => {
    const orderId = await paidOrder();
    await expect(
      refunds.initiateRefund(
        orderId,
        1_000,
        'MADE_UP' as unknown as RefundReasonCode,
        undefined,
        undefined,
        `k-${uniqueNumber()}`,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(await rowsOf(orderId)).toHaveLength(0);
    expect(posts).not.toHaveBeenCalled();
  });

  it('the database itself refuses a code that is not in the list', async () => {
    const orderId = await paidOrder();
    await expect(
      prisma.$executeRaw`
        INSERT INTO "refunds" ("id", "orderId", "amount", "reasonCode", "updatedAt")
        VALUES (${`bad-${uniqueNumber()}`}, ${orderId}, 1, 'MADE_UP', now())
      `,
    ).rejects.toThrow();
    expect(await rowsOf(orderId)).toHaveLength(0);
  });
});
