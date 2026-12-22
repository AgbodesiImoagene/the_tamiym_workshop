import { AdminRefundsListService } from './admin-refunds-list.service';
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
  const refund = { count: jest.fn(), findMany: jest.fn() };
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
      providerRef: { contains: 'abc', mode: 'insensitive' },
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
      providerRef: '123',
      createdAt: createdAt.toISOString(),
      updatedAt: createdAt.toISOString(),
      settledAt: null,
      customer: row.order.user,
    });
  });

  it('gives the settlement date once the provider confirmation was applied', async () => {
    const settled = new Date('2026-01-02T00:00:00.000Z');
    refund.findMany.mockResolvedValue([
      { ...row, settlementClaim: { createdAt: settled } },
    ]);
    const page = await service.list({});
    expect(page.items[0].settledAt).toBe(settled.toISOString());
  });
});
