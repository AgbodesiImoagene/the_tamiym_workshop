import { AdminRefundsListService } from './admin-refunds-list.service';
import { NotFoundException } from '@nestjs/common';
import { RefundStatus } from '../generated/prisma/enums';

/** TTW-367: how the filters become a database query, and what a row exposes. */
describe('AdminRefundsListService', () => {
  const createdAt = new Date('2026-01-01T10:00:00.000Z');
  const row = {
    id: 'r1',
    orderId: 'o1',
    status: RefundStatus.PROCESSING,
    amount: { toString: () => '250.5' },
    currency: 'NGN',
    reason: null,
    providerRef: '123',
    createdAt,
    updatedAt: createdAt,
    settlementClaim: null,
    order: {
      user: { id: 'u1', email: 'a@b.c', firstName: 'A', lastName: 'B' },
    },
  };
  const refund = {
    count: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
  };
  const service = new AdminRefundsListService({ refund } as never);

  beforeEach(() => {
    jest.resetAllMocks();
    refund.count.mockResolvedValue(1);
    refund.findMany.mockResolvedValue([row]);
  });

  const whereOf = () => refund.findMany.mock.calls[0][0].where;

  it('has no filter by default and orders newest first with the id last', async () => {
    await service.list({});
    expect(whereOf()).toEqual({});
    expect(refund.findMany.mock.calls[0][0]).toMatchObject({
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: 0,
      take: 10,
    });
  });

  it('"open" means the three in-flight statuses', async () => {
    await service.list({ status: 'open' });
    expect(whereOf()).toEqual({
      status: {
        in: [
          RefundStatus.INITIATED,
          RefundStatus.PROCESSING,
          RefundStatus.NEEDS_ATTENTION,
        ],
      },
    });
  });

  it('filters on one status', async () => {
    await service.list({ status: 'FAILED' });
    expect(whereOf()).toEqual({ status: 'FAILED' });
  });

  it('searches the order id, the provider reference and the customer', async () => {
    await service.list({ q: '  abc  ' });
    const or = whereOf().OR;
    expect(or).toHaveLength(3);
    expect(or[0]).toEqual({
      orderId: { contains: 'abc', mode: 'insensitive' },
    });
    expect(or[1]).toEqual({
      AND: [
        { providerRef: { contains: 'abc', mode: 'insensitive' } },
        { NOT: { providerRef: { startsWith: 'driving:' } } },
      ],
    });
    expect(or[2].order.user.OR).toHaveLength(3);
  });

  it('combines a status and a search in one query', async () => {
    await service.list({ status: 'open', q: 'abc' });
    const where = whereOf();
    expect(where.status).toEqual({ in: expect.any(Array) });
    expect(where.OR).toHaveLength(3);
  });

  it('ignores a blank search', async () => {
    await service.list({ q: '   ' });
    expect(whereOf()).toEqual({});
  });

  it('returns an explicit row with no provider internals', async () => {
    const page = await service.list({ page: 2, limit: 5 });
    expect(page).toMatchObject({ total: 1, page: 2, limit: 5, totalPages: 1 });
    expect(page.items[0]).toEqual({
      id: 'r1',
      orderId: 'o1',
      status: RefundStatus.PROCESSING,
      amount: '250.5',
      currency: 'NGN',
      reason: null,
      reasonCode: null,
      note: null,
      providerRef: '123',
      createdAt: createdAt.toISOString(),
      updatedAt: createdAt.toISOString(),
      settledAt: null,
      customer: row.order.user,
    });
  });

  it('splits the reason into a code and a note', async () => {
    refund.findMany.mockResolvedValue([
      { ...row, reason: 'ADMIN_GOODWILL: Late parcel' },
    ]);
    const page = await service.list({});
    expect(page.items[0]).toMatchObject({
      reason: 'ADMIN_GOODWILL: Late parcel',
      reasonCode: 'ADMIN_GOODWILL',
      note: 'Late parcel',
    });
  });

  it('does not show the in-flight placeholder as a provider reference', async () => {
    refund.findMany.mockResolvedValue([{ ...row, providerRef: 'driving:r1' }]);
    const page = await service.list({});
    expect(page.items[0].providerRef).toBeNull();
  });

  it('gives the settlement date once the provider confirmation was applied', async () => {
    const settled = new Date('2026-01-02T00:00:00.000Z');
    refund.findMany.mockResolvedValue([
      { ...row, settlementClaim: { createdAt: settled } },
    ]);
    const page = await service.list({});
    expect(page.items[0].settledAt).toBe(settled.toISOString());
  });

  describe('findOne', () => {
    const detailRow = {
      ...row,
      reason: 'DEFECT_OR_NOT_AS_DESCRIBED: Torn seam',
      order: {
        id: 'o1',
        status: 'PAID',
        paymentStatus: 'SUCCEEDED',
        totalAmount: { toString: () => '1000' },
        currency: 'NGN',
        createdAt,
        user: row.order.user,
      },
      payment: {
        id: 'p1',
        providerRef: 'txn_1',
        status: 'SUCCEEDED',
        amount: { toString: () => '1000' },
        currency: 'NGN',
        createdAt,
      },
    };

    it('returns the refund with its order, payment and the other refunds', async () => {
      refund.findUnique.mockResolvedValue(detailRow);
      refund.findMany.mockResolvedValue([
        {
          id: 'r2',
          status: RefundStatus.FAILED,
          amount: { toString: () => '100' },
          currency: 'NGN',
          createdAt,
        },
      ]);
      const out = await service.findOne('r1');
      expect(out).toMatchObject({
        id: 'r1',
        reasonCode: 'DEFECT_OR_NOT_AS_DESCRIBED',
        note: 'Torn seam',
        sentToProvider: true,
        order: { id: 'o1', totalAmount: '1000', paymentStatus: 'SUCCEEDED' },
        payment: { providerRef: 'txn_1', amount: '1000' },
        otherRefunds: [{ id: 'r2', status: 'FAILED', amount: '100' }],
      });
      expect(refund.findMany.mock.calls[0][0]).toMatchObject({
        where: { orderId: 'o1', id: { not: 'r1' } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: 20,
      });
    });

    it('gives a null payment when the refund has none, and no provider reference for a placeholder', async () => {
      refund.findUnique.mockResolvedValue({
        ...detailRow,
        payment: null,
        providerRef: 'driving:r1',
      });
      refund.findMany.mockResolvedValue([]);
      const out = await service.findOne('r1');
      expect(out.payment).toBeNull();
      expect(out.providerRef).toBeNull();
      expect(out.sentToProvider).toBe(false);
      expect(out.otherRefunds).toEqual([]);
    });

    it('answers 404, without asking the database, for an id that cannot exist', async () => {
      for (const id of ['\u0000', 'a'.repeat(65), 'a b', '']) {
        await expect(service.findOne(id)).rejects.toBeInstanceOf(
          NotFoundException,
        );
      }
      expect(refund.findUnique).not.toHaveBeenCalled();
    });

    it('answers 404 for an unknown id', async () => {
      refund.findUnique.mockResolvedValue(null);
      await expect(service.findOne('nope')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
