import { OrderStatus } from '../generated/prisma/enums';
import { countOpenObligations } from './open-obligations';

describe('countOpenObligations', () => {
  const makeDb = (orders = 0) => {
    const count = jest.fn().mockResolvedValue(0);
    const orderCount = jest.fn().mockResolvedValue(orders);
    return {
      db: {
        order: { count: orderCount },
        campaign: { count },
        payout: { count },
      } as never,
      orderCount,
    };
  };

  it('counts open orders, campaigns and payouts', async () => {
    const { db } = makeDb(2);
    await expect(countOpenObligations(db, 'u1')).resolves.toEqual({
      openOrders: 2,
      openCampaigns: 0,
      openPayouts: 0,
    });
  });

  it('keeps a partially refunded order open only until a parcel has left (TTW-343)', async () => {
    const { db, orderCount } = makeDb();
    await countOpenObligations(db, 'u1');
    expect(orderCount).toHaveBeenCalledWith({
      where: {
        userId: 'u1',
        OR: [
          {
            status: {
              in: [
                OrderStatus.DRAFT,
                OrderStatus.PENDING_PAYMENT,
                OrderStatus.PAID,
                OrderStatus.PROCESSING,
              ],
            },
          },
          {
            status: { in: [OrderStatus.PARTIALLY_REFUNDED] },
            shipments: { none: { dispatchedAt: { not: null } } },
          },
        ],
      },
    });
  });
});
