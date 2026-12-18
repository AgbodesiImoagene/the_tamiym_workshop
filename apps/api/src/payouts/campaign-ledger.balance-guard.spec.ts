import { BadRequestException } from '@nestjs/common';
import {
  CampaignLedgerService,
  PAYOUT_INSUFFICIENT_BALANCE,
  insufficientBalance,
  isInsufficientBalance,
  subtractMoney,
  toKobo,
} from './campaign-ledger.service';
import type { PrismaService } from '../prisma/prisma.service';

/** TTW-344: collaborators of the campaign balance guard. */
describe('CampaignLedgerService balance guard (TTW-344)', () => {
  const service = new CampaignLedgerService({} as PrismaService);

  it('recognises its own refusal and nothing else', () => {
    expect(isInsufficientBalance(insufficientBalance())).toBe(true);
    expect(insufficientBalance().getResponse()).toMatchObject({
      code: PAYOUT_INSUFFICIENT_BALANCE,
    });
    expect(isInsufficientBalance(new BadRequestException('other'))).toBe(false);
    expect(
      isInsufficientBalance(new BadRequestException({ code: 'OTHER' })),
    ).toBe(false);
    expect(isInsufficientBalance(new Error('x'))).toBe(false);
    expect(isInsufficientBalance(null)).toBe(false);
  });

  it('lockCampaigns locks nothing for an empty list and once per distinct id otherwise', async () => {
    const tx = { $queryRaw: jest.fn().mockResolvedValue([]) };
    await service.lockCampaigns(tx as never, []);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    await service.lockCampaigns(tx as never, ['b', 'a', 'b']);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('getHeldByQueuedLines sums only QUEUED run lines, per campaign, optionally excluding a run', async () => {
    const tx = {
      payout: {
        groupBy: jest.fn().mockResolvedValue([
          { campaignId: 'c1', _sum: { amount: 700 } },
          { campaignId: 'c2', _sum: { amount: null } },
        ]),
      },
    };
    const held = await service.getHeldByQueuedLines(['c1', 'c2'], {
      excludeRunId: 'run-1',
      tx: tx as never,
    });
    expect(held.get('c1')).toBe(700);
    expect(held.get('c2')).toBe(0);
    expect(tx.payout.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'QUEUED',
          isManualAdjustment: false,
          NOT: { payoutRunId: 'run-1' },
        }),
      }),
    );
  });

  it('getHeldByQueuedLines asks nothing for no campaign', async () => {
    const tx = { payout: { groupBy: jest.fn() } };
    expect(
      (await service.getHeldByQueuedLines([], { tx: tx as never })).size,
    ).toBe(0);
    expect(tx.payout.groupBy).not.toHaveBeenCalled();
  });

  it('getBalanceNow sums the entries available now, reservations included', async () => {
    const tx = {
      campaignBalanceLedgerEntry: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 250 } }),
      },
    };
    expect(await service.getBalanceNow('c1', tx as never)).toBe(250);
    tx.campaignBalanceLedgerEntry.aggregate.mockResolvedValue({
      _sum: { amount: null },
    });
    expect(await service.getBalanceNow('c1', tx as never)).toBe(0);
  });

  it('compares money in kobo, free of float error', () => {
    expect(300.3 - 100.1).not.toBe(200.2);
    expect(subtractMoney(300.3, 100.1)).toBe(200.2);
    expect(toKobo(subtractMoney(300.3, 100.1))).toBe(toKobo(200.2));
  });
});
