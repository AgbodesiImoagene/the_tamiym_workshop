import { BadRequestException, ConflictException } from '@nestjs/common';
import { INestApplication } from '@nestjs/common';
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
/** The e2e database is never emptied, so ids must not repeat across runs. */
function uniqueNumber(): number {
  sequence += 1;
  return Date.now() * 1000 + sequence;
}

/**
 * TTW-330: one refund is sent to Paystack at most once. The real client runs;
 * only its HTTP call is stubbed, so Paystack is never reached.
 */
describe('Refund is sent to Paystack at most once (e2e)', () => {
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
    posts.mockRejectedValue(new Error('unexpected Paystack call'));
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

  const timeout = () =>
    posts.mockRejectedValueOnce(
      new DOMException('The operation timed out', 'TimeoutError'),
    );
  const answer = (status: number, body: string) =>
    posts.mockResolvedValueOnce(new Response(body, { status }));
  const accepted = () => {
    const id = uniqueNumber();
    answer(
      200,
      JSON.stringify({ status: true, data: { id, status: 'pending' } }),
    );
    return String(id);
  };

  async function paidOrder() {
    const suffix = `ttw330-${uniqueNumber()}`;
    const user = await prisma.user.create({
      data: {
        email: `${suffix}@example.com`,
        passwordHash: await bcrypt.hash('TestPassword1!', 10),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'Cust',
        lastName: 'Once',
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
    return { orderId: order.id, txnRef };
  }

  const refund = (orderId: string, key: string, amount = 2_000) =>
    refunds.initiateRefund(
      orderId,
      amount,
      RefundReasonCode.ADMIN_GOODWILL,
      'once',
      undefined,
      key,
    );

  const rowsOf = (orderId: string) =>
    prisma.refund.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
    });

  const webhook = (event: string, txnRef: string, id: number) =>
    refunds.applyRefundWebhookEvent({
      event,
      data: {
        id,
        amount: 200_000,
        currency: 'NGN',
        transaction_reference: txnRef,
      },
    });

  it('keeps an unreadable success answer in flight and never sends it again', async () => {
    const { orderId } = await paidOrder();
    const key = `k-${uniqueNumber()}`;
    answer(200, '<html>proxy page</html>');

    await expect(refund(orderId, key)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(refund(orderId, key)).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(posts).toHaveBeenCalledTimes(1);
    expect((await rowsOf(orderId)).map((r) => r.status)).toEqual([
      RefundStatus.INITIATED,
    ]);
  });

  it('does not send again after a lost answer and a needs-attention webhook', async () => {
    const { orderId, txnRef } = await paidOrder();
    const key = `k-${uniqueNumber()}`;
    const paystackId = uniqueNumber();
    timeout();
    await expect(refund(orderId, key)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await webhook('refund.needs-attention', txnRef, paystackId);

    const retry = await refund(orderId, key);

    expect(posts).toHaveBeenCalledTimes(1);
    expect(retry.status).toBe(RefundStatus.NEEDS_ATTENTION);
    expect(retry.providerRef).toBe(String(paystackId));
  });

  it('does not send again when retried after a timeout, even in parallel', async () => {
    const { orderId } = await paidOrder();
    const key = `k-${uniqueNumber()}`;
    timeout();
    await expect(refund(orderId, key)).rejects.toBeInstanceOf(
      ConflictException,
    );

    const retries = await Promise.allSettled(
      Array.from({ length: 5 }, () => refund(orderId, key)),
    );

    expect(posts).toHaveBeenCalledTimes(1);
    expect(retries.map((r) => r.status)).toEqual(Array(5).fill('rejected'));
  });

  it('does not send again when the process stopped during the call', async () => {
    const { orderId } = await paidOrder();
    const key = `k-${uniqueNumber()}`;
    timeout();
    await expect(refund(orderId, key)).rejects.toBeInstanceOf(
      ConflictException,
    );
    // What a crash leaves behind: the drive claim, never released.
    const [row] = await rowsOf(orderId);
    await prisma.refund.update({
      where: { id: row.id },
      data: {
        providerRef: `driving:${row.id}`,
        updatedAt: new Date(Date.now() - 120_000),
      },
    });

    await expect(refund(orderId, key)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(posts).toHaveBeenCalledTimes(1);
  });

  it.each([RefundStatus.INITIATED, RefundStatus.NEEDS_ATTENTION])(
    'still sends a reserved refund that never left (%s)',
    async (status) => {
      const { orderId, txnRef } = await paidOrder();
      const key = `k-${uniqueNumber()}`;
      await prisma.refund.create({
        data: {
          orderId,
          provider: PaymentProvider.PAYSTACK,
          status,
          currency: 'NGN',
          amount: 2_000,
          transactionReference: txnRef,
          idempotencyKey: key,
        },
      });
      const paystackId = accepted();

      const sent = await refund(orderId, key);

      expect(posts).toHaveBeenCalledTimes(1);
      expect(sent.status).toBe(RefundStatus.PROCESSING);
      expect(sent.providerRef).toBe(paystackId);
    },
  );

  it('refuses another refund while one is unconfirmed, then allows it once Paystack confirms', async () => {
    const { orderId, txnRef } = await paidOrder();
    timeout();
    await expect(refund(orderId, `k-${uniqueNumber()}`)).rejects.toBeInstanceOf(
      ConflictException,
    );

    await expect(refund(orderId, `k-${uniqueNumber()}`)).rejects.toThrow(
      BadRequestException,
    );
    await expect(refund(orderId, `k-${uniqueNumber()}`, 1_000)).rejects.toThrow(
      /not confirmed/,
    );
    expect(posts).toHaveBeenCalledTimes(1);

    await webhook('refund.processed', txnRef, uniqueNumber());
    accepted();
    await refund(orderId, `k-${uniqueNumber()}`);

    expect(posts).toHaveBeenCalledTimes(2);
    expect((await rowsOf(orderId)).map((r) => r.status)).toEqual([
      RefundStatus.SUCCEEDED,
      RefundStatus.PROCESSING,
    ]);
  });

  it('gives the confirmation to the unconfirmed refund, not to an earlier refused one', async () => {
    const { orderId, txnRef } = await paidOrder();
    answer(400, JSON.stringify({ status: false, message: 'low balance' }));
    await expect(refund(orderId, `k-${uniqueNumber()}`)).rejects.toThrow(
      'low balance',
    );
    timeout();
    await expect(refund(orderId, `k-${uniqueNumber()}`)).rejects.toBeInstanceOf(
      ConflictException,
    );

    await webhook('refund.processed', txnRef, uniqueNumber());

    expect((await rowsOf(orderId)).map((r) => r.status)).toEqual([
      RefundStatus.FAILED,
      RefundStatus.SUCCEEDED,
    ]);
  });

  const reserveOnly = (
    orderId: string,
    txnRef: string,
    key: string,
    createdAt = new Date(),
  ) =>
    prisma.refund.create({
      data: {
        orderId,
        provider: PaymentProvider.PAYSTACK,
        status: RefundStatus.INITIATED,
        currency: 'NGN',
        amount: 2_000,
        transactionReference: txnRef,
        idempotencyKey: key,
        createdAt,
      },
    });

  it('refuses another key while a refund is reserved but not yet sent', async () => {
    const { orderId, txnRef } = await paidOrder();
    await reserveOnly(orderId, txnRef, `k-${uniqueNumber()}`);

    await expect(refund(orderId, `k-${uniqueNumber()}`)).rejects.toThrow(
      /not confirmed/,
    );
    expect(posts).not.toHaveBeenCalled();
  });

  it('retires an abandoned reservation so that it can never be sent after its replacement', async () => {
    const { orderId, txnRef } = await paidOrder();
    const abandoned = `k-${uniqueNumber()}`;
    await reserveOnly(
      orderId,
      txnRef,
      abandoned,
      new Date(Date.now() - 120_000),
    );
    accepted();

    await refund(orderId, `k-${uniqueNumber()}`);
    const late = await refund(orderId, abandoned);

    expect(late.status).toBe(RefundStatus.FAILED);
    expect(posts).toHaveBeenCalledTimes(1);
  });

  it("does not give another refund's event to the unconfirmed one", async () => {
    const { orderId, txnRef } = await paidOrder();
    accepted();
    await refund(orderId, `k-${uniqueNumber()}`);
    timeout();
    await expect(refund(orderId, `k-${uniqueNumber()}`)).rejects.toBeInstanceOf(
      ConflictException,
    );

    // No `id`: nothing says which of the two refunds this is about.
    await refunds.applyRefundWebhookEvent({
      event: 'refund.failed',
      data: { amount: 200_000, transaction_reference: txnRef },
    });

    expect((await rowsOf(orderId)).map((r) => r.status)).toEqual([
      RefundStatus.PROCESSING,
      RefundStatus.INITIATED,
    ]);
  });

  it('keeps the Paystack id when a webhook without it arrives during the call', async () => {
    const { orderId, txnRef } = await paidOrder();
    const paystackId = uniqueNumber();
    posts.mockImplementationOnce(async () => {
      await refunds.applyRefundWebhookEvent({
        event: 'refund.pending',
        data: { amount: 200_000, transaction_reference: txnRef },
      });
      return new Response(
        JSON.stringify({ status: true, data: { id: paystackId } }),
      );
    });

    const sent = await refund(orderId, `k-${uniqueNumber()}`);

    expect(sent.providerRef).toBe(String(paystackId));
    expect(sent.status).toBe(RefundStatus.PROCESSING);
  });

  const eventWithoutId = (event: string, txnRef: string) =>
    refunds.applyRefundWebhookEvent({
      event,
      data: { amount: 200_000, transaction_reference: txnRef },
    });

  it('never retires a reservation that Paystack has already reported', async () => {
    const { orderId, txnRef } = await paidOrder();
    await reserveOnly(
      orderId,
      txnRef,
      `k-${uniqueNumber()}`,
      new Date(Date.now() - 120_000),
    );
    await eventWithoutId('refund.pending', txnRef);

    await expect(refund(orderId, `k-${uniqueNumber()}`)).rejects.toThrow(
      /not confirmed/,
    );

    expect(posts).not.toHaveBeenCalled();
    expect((await rowsOf(orderId)).map((r) => r.status)).toEqual([
      RefundStatus.PROCESSING,
    ]);
  });

  it('does not fail the unconfirmed refund with a repeated event of an earlier failed one', async () => {
    const { orderId, txnRef } = await paidOrder();
    const first = Number(accepted());
    await refund(orderId, `k-${uniqueNumber()}`);
    await webhook('refund.failed', txnRef, first);
    timeout();
    await expect(refund(orderId, `k-${uniqueNumber()}`)).rejects.toBeInstanceOf(
      ConflictException,
    );

    await eventWithoutId('refund.failed', txnRef);

    expect((await rowsOf(orderId)).map((r) => r.status)).toEqual([
      RefundStatus.FAILED,
      RefundStatus.INITIATED,
    ]);
  });
});
