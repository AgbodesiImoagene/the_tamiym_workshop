import { AdminRefundsListService } from './admin-refunds-list.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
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
  const config = { get: jest.fn() };
  const service = new AdminRefundsListService(
    { refund } as never,
    config as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    refund.count.mockResolvedValue(1);
    refund.findMany.mockResolvedValue([row]);
    config.get.mockReturnValue(undefined);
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

  describe('full name search (TTW-372)', () => {
    const customerOr = () => whereOf().OR[2].order.user.OR;
    const like = (value: string) => ({ contains: value, mode: 'insensitive' });

    it('a single word searches the email and the two names, as before', async () => {
      await service.list({ q: 'Ada' });
      expect(customerOr()).toHaveLength(3);
    });

    it('two words also match first name then last name, and last name then first name', async () => {
      await service.list({ q: 'Ada Obi' });
      expect(customerOr()).toEqual(
        expect.arrayContaining([
          { email: like('Ada Obi') },
          { firstName: like('Ada Obi') },
          { lastName: like('Ada Obi') },
          { AND: [{ firstName: like('Ada') }, { lastName: like('Obi') }] },
          { AND: [{ lastName: like('Ada') }, { firstName: like('Obi') }] },
        ]),
      );
    });

    it('extra spaces are ignored, and more than two words keep the rest together', async () => {
      await service.list({ q: '  Ada    Van  Obi ' });
      expect(customerOr()).toEqual(
        expect.arrayContaining([
          { AND: [{ firstName: like('Ada') }, { lastName: like('Van Obi') }] },
        ]),
      );
    });

    it('the order id and the provider reference still search the whole text', async () => {
      await service.list({ q: 'Ada Obi' });
      expect(whereOf().OR[0]).toEqual({ orderId: like('Ada Obi') });
    });
  });

  it('combines a status and a search in one query', async () => {
    await service.list({ status: 'open', q: 'abc' });
    const where = whereOf();
    expect(where.status).toEqual({ in: expect.any(Array) });
    expect(where.OR).toHaveLength(3);
  });

  describe('date range (TTW-371)', () => {
    it('from is the start of that Lagos day, to is the start of the next one', async () => {
      await service.list({ from: '2026-03-10', to: '2026-03-12' });
      // Lagos is UTC+1 all year: 00:00 on the 10th is 23:00 UTC on the 9th.
      expect(whereOf()).toEqual({
        createdAt: {
          gte: new Date('2026-03-09T23:00:00.000Z'),
          lt: new Date('2026-03-12T23:00:00.000Z'),
        },
      });
    });

    it('accepts one bound alone', async () => {
      await service.list({ from: '2026-03-10' });
      expect(whereOf()).toEqual({
        createdAt: { gte: new Date('2026-03-09T23:00:00.000Z') },
      });
      refund.findMany.mockClear();
      await service.list({ to: '2026-03-10' });
      expect(whereOf()).toEqual({
        createdAt: { lt: new Date('2026-03-10T23:00:00.000Z') },
      });
    });

    it('the same day on both sides is that whole day', async () => {
      await service.list({ from: '2026-03-10', to: '2026-03-10' });
      expect(whereOf().createdAt).toEqual({
        gte: new Date('2026-03-09T23:00:00.000Z'),
        lt: new Date('2026-03-10T23:00:00.000Z'),
      });
    });

    it('combines with a status and a search', async () => {
      await service.list({ status: 'FAILED', q: 'x', from: '2026-03-10' });
      expect(whereOf()).toMatchObject({
        status: 'FAILED',
        createdAt: { gte: expect.any(Date) },
        OR: expect.any(Array),
      });
    });

    it('refuses from after to, with a clear message, and never queries', async () => {
      await expect(
        service.list({ from: '2026-03-11', to: '2026-03-10' }),
      ).rejects.toThrow(
        new BadRequestException('"from" must be on or before "to"'),
      );
      expect(refund.findMany).not.toHaveBeenCalled();
    });

    it('refuses years outside 2000 to 2100 with a message that says so', async () => {
      for (const [from, to] of [
        ['1999-12-31', undefined],
        [undefined, '2101-01-01'],
        ['0050-01-01', undefined],
        [undefined, '9999-12-31'],
      ]) {
        await expect(service.list({ from, to })).rejects.toThrow(
          /between 2000 and 2100/,
        );
      }
      expect(refund.findMany).not.toHaveBeenCalled();
      await service.list({ from: '2000-01-01', to: '2100-12-31' });
      expect(refund.findMany).toHaveBeenCalled();
    });

    it('refuses a day that does not exist', async () => {
      await expect(service.list({ from: '2026-02-30' })).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.list({ to: '2026-13-01' })).rejects.toThrow(
        BadRequestException,
      );
      expect(refund.findMany).not.toHaveBeenCalled();
    });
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
      // In flight since January: past the stuck delay (TTW-370).
      stuck: true,
      createdAt: createdAt.toISOString(),
      updatedAt: createdAt.toISOString(),
      settledAt: null,
      customer: row.order.user,
    });
  });

  it('shows the code of the column, even when the text carries none (TTW-369)', async () => {
    refund.findMany.mockResolvedValue([
      {
        ...row,
        reason: 'Customer changed their mind',
        reasonCode: 'CHANGE_OF_MIND',
      },
    ]);
    const page = await service.list({});
    expect(page.items[0]).toMatchObject({
      reasonCode: 'CHANGE_OF_MIND',
      note: 'Customer changed their mind',
    });
  });

  it('filters on the reason code (TTW-369)', async () => {
    await service.list({ reasonCode: 'ADMIN_GOODWILL' });
    expect(whereOf()).toEqual({ reasonCode: 'ADMIN_GOODWILL' });
    refund.findMany.mockClear();
    await service.list({ reasonCode: 'ADMIN_GOODWILL', status: 'open' });
    expect(whereOf()).toMatchObject({
      reasonCode: 'ADMIN_GOODWILL',
      status: { in: expect.any(Array) },
    });
  });

  describe('stuck refunds (TTW-370)', () => {
    const HOUR = 60 * 60 * 1000;
    const ago = (hours: number) => new Date(Date.now() - hours * HOUR);

    it('flags a row with the one rule: a refund in flight for more than 24 hours, or needing attention', async () => {
      refund.findMany.mockResolvedValue([
        {
          ...row,
          id: 'a',
          status: RefundStatus.PROCESSING,
          createdAt: ago(30),
        },
        { ...row, id: 'b', status: RefundStatus.PROCESSING, createdAt: ago(2) },
        {
          ...row,
          id: 'c',
          status: RefundStatus.NEEDS_ATTENTION,
          createdAt: ago(0),
        },
        {
          ...row,
          id: 'd',
          status: RefundStatus.SUCCEEDED,
          createdAt: ago(500),
        },
      ]);
      const page = await service.list({});
      expect(page.items.map((i) => [i.id, i.stuck])).toEqual([
        ['a', true],
        ['b', false],
        ['c', true],
        ['d', false],
      ]);
    });

    it('follows the delay of the setting', async () => {
      config.get.mockReturnValue('1');
      refund.findMany.mockResolvedValue([
        { ...row, status: RefundStatus.PROCESSING, createdAt: ago(2) },
      ]);
      const page = await service.list({});
      expect(page.items[0].stuck).toBe(true);
      expect(config.get).toHaveBeenCalledWith('REFUND_STUCK_AFTER_HOURS');
    });

    it('"stuck" in the status filter is the same rule as a database filter', async () => {
      await service.list({ status: 'stuck' });
      const where = whereOf();
      expect(where.AND[0].OR).toEqual([
        { status: RefundStatus.NEEDS_ATTENTION },
        {
          status: { in: [RefundStatus.INITIATED, RefundStatus.PROCESSING] },
          createdAt: { lt: expect.any(Date) },
        },
      ]);
      expect(where.status).toBeUndefined();
    });

    it('"stuck" combines with a search without losing either', async () => {
      await service.list({ status: 'stuck', q: 'abc' });
      const where = whereOf();
      expect(where.AND).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ OR: expect.any(Array) }),
        ]),
      );
      expect(JSON.stringify(where)).toContain('abc');
      expect(JSON.stringify(where)).toContain('NEEDS_ATTENTION');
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

    it('says whether the refund is stuck (TTW-370)', async () => {
      refund.findMany.mockResolvedValue([]);
      refund.findUnique.mockResolvedValue({
        ...detailRow,
        status: RefundStatus.NEEDS_ATTENTION,
      });
      expect(await service.findOne('r1')).toMatchObject({ stuck: true });
      refund.findUnique.mockResolvedValue({
        ...detailRow,
        status: RefundStatus.SUCCEEDED,
        createdAt: new Date('2020-01-01T00:00:00.000Z'),
      });
      expect(await service.findOne('r1')).toMatchObject({ stuck: false });
    });

    it('reads the code from the column first (TTW-369)', async () => {
      refund.findUnique.mockResolvedValue({
        ...detailRow,
        reason: 'Customer asked by phone',
        reasonCode: 'ADMIN_GOODWILL',
      });
      refund.findMany.mockResolvedValue([]);
      const out = await service.findOne('r1');
      expect(out).toMatchObject({
        reasonCode: 'ADMIN_GOODWILL',
        note: 'Customer asked by phone',
      });
      expect(refund.findUnique.mock.calls[0][0].select).toMatchObject({
        reasonCode: true,
      });
    });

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
