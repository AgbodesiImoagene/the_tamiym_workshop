import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PaystackRefundClient,
  PaystackRefundTransientError,
} from './paystack-refund.client';

describe('PaystackRefundClient', () => {
  const originalFetch = globalThis.fetch;
  let client: PaystackRefundClient;

  beforeEach(() => {
    client = new PaystackRefundClient({
      get: (key: string) =>
        key === 'PAYSTACK_SECRET_KEY' ? 'sk_test' : undefined,
    } as ConfigService);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('creates a refund and maps provider fields', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () =>
        Promise.resolve({
          status: true,
          data: {
            id: 42,
            status: 'pending',
            amount: 150000,
            currency: 'NGN',
            transaction_reference: 'txn_abc',
            refund_reference: null,
          },
        }),
    });

    const result = await client.createRefund({
      transactionReference: 'txn_abc',
      amountKobo: 150000,
      customerNote: 'test',
    });

    expect(result.providerRefundId).toBe('42');
    expect(result.providerStatus).toBe('pending');
    expect(result.transactionReference).toBe('txn_abc');
  });

  it('throws BadRequestException when provider is not configured', async () => {
    client = new PaystackRefundClient({
      get: () => undefined,
    } as unknown as ConfigService);
    await expect(
      client.createRefund({
        transactionReference: 'txn',
        amountKobo: 100,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws transient error on 5xx', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => Promise.resolve({ message: 'unavailable' }),
    });
    await expect(
      client.createRefund({
        transactionReference: 'txn',
        amountKobo: 100,
      }),
    ).rejects.toBeInstanceOf(PaystackRefundTransientError);
  });

  it('throws BadRequestException on hard 4xx', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () =>
        Promise.resolve({ status: false, message: 'bad request' }),
    });
    await expect(
      client.createRefund({
        transactionReference: 'txn',
        amountKobo: 100,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws transient error on network failure', async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new Error('ECONNRESET'));
    await expect(
      client.createRefund({
        transactionReference: 'txn',
        amountKobo: 100,
      }),
    ).rejects.toBeInstanceOf(PaystackRefundTransientError);
  });

  // TTW-330: only an explicit refusal may be recorded as a failure.
  function answerWith(status: number, json: () => Promise<unknown>) {
    globalThis.fetch = jest
      .fn()
      .mockResolvedValue({ ok: status < 300, status, json });
    return client.createRefund({
      transactionReference: 'txn',
      amountKobo: 100,
    });
  }

  it.each<[string, number, () => Promise<unknown>]>([
    [
      'a 2xx whose body cannot be read',
      200,
      () => Promise.reject(new SyntaxError('Unexpected end of JSON input')),
    ],
    ['a 2xx with a null body', 200, () => Promise.resolve(null)],
    ['a 2xx without a verdict', 201, () => Promise.resolve({})],
    [
      'an accepted refund without an id',
      200,
      () => Promise.resolve({ status: true, data: {} }),
    ],
    ['a request timeout answer', 408, () => Promise.resolve({})],
  ])('treats %s as an uncertain outcome', async (_name, status, json) => {
    await expect(answerWith(status, json)).rejects.toBeInstanceOf(
      PaystackRefundTransientError,
    );
  });

  it('throws BadRequestException when a 2xx explicitly refuses', async () => {
    await expect(
      answerWith(200, () =>
        Promise.resolve({ status: false, message: 'refused' }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
