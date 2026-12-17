import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { assertAccountActive, assertOrderNotFrozen } from './account-locks';
import { organiserDemotionBlockers } from './open-business';

/** TTW-111: the rules on mocks; the same paths run on a real database in the e2e spec. */
function db() {
  return {
    $queryRaw: jest.fn().mockResolvedValue([]),
    order: {
      findUnique: jest.fn().mockResolvedValue({
        userId: 'buyer',
        campaign: { organizerId: 'org' },
      }),
    },
    accountSuspensionItem: { findFirst: jest.fn().mockResolvedValue(null) },
    accountSuspension: { findFirst: jest.fn().mockResolvedValue(null) },
    campaign: { count: jest.fn().mockResolvedValue(0) },
    payout: { count: jest.fn().mockResolvedValue(0) },
    campaignBalanceLedgerEntry: { groupBy: jest.fn().mockResolvedValue([]) },
  };
}
const as = (mock: ReturnType<typeof db>) =>
  mock as unknown as Prisma.TransactionClient;

describe('account locks', () => {
  it('lets an active account through and refuses a suspended or unknown one', async () => {
    const tx = db();
    tx.$queryRaw.mockResolvedValueOnce([{ id: 'u', status: 'ACTIVE' }]);
    await expect(assertAccountActive(as(tx), 'u')).resolves.toBeUndefined();

    tx.$queryRaw.mockResolvedValueOnce([{ id: 'u', status: 'SUSPENDED' }]);
    await expect(assertAccountActive(as(tx), 'u')).rejects.toThrow(
      BadRequestException,
    );
    await expect(assertAccountActive(as(tx), 'gone')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refuses an order held by a suspension, before or after it is lifted', async () => {
    const tx = db();
    await expect(assertOrderNotFrozen(as(tx), 'o')).resolves.toBeUndefined();

    tx.accountSuspensionItem.findFirst.mockResolvedValueOnce({ id: 'i' });
    await expect(assertOrderNotFrozen(as(tx), 'o')).rejects.toThrow(
      ConflictException,
    );
    tx.accountSuspension.findFirst.mockResolvedValueOnce({ id: 's' });
    await expect(assertOrderNotFrozen(as(tx), 'o')).rejects.toThrow(
      ConflictException,
    );

    tx.order.findUnique.mockResolvedValueOnce(null);
    await expect(assertOrderNotFrozen(as(tx), 'none')).resolves.toBeUndefined();
  });
});

describe('organiser demotion blockers', () => {
  it('is empty when nothing is open', async () => {
    await expect(organiserDemotionBlockers(as(db()), 'u')).resolves.toEqual([]);
  });

  it('names open campaigns, unfinished payouts and money still owed', async () => {
    const tx = db();
    tx.campaign.count.mockResolvedValue(1);
    tx.payout.count.mockResolvedValue(2);
    tx.campaignBalanceLedgerEntry.groupBy.mockResolvedValue([
      { _sum: { amount: new Prisma.Decimal(500) } },
      { _sum: { amount: new Prisma.Decimal(-100) } },
      { _sum: { amount: null } },
    ]);

    await expect(organiserDemotionBlockers(as(tx), 'u')).resolves.toEqual([
      'Campaigns in review, active or paused: 1',
      'Unfinished payouts: 2',
      'Campaign money still owed: NGN 500.00',
    ]);
  });
});
