/**
 * TTW-111: client calls and the wording shown before and after a suspension. The routes
 * themselves are covered by the API tests.
 */
import { apiClient } from '@/lib/api';
import {
  getSuspensionOverview,
  openBusinessLines,
  reinstateAccount,
  releaseFrozen,
  restartFailureText,
  suspendAccount,
  type SuspensionOverview,
} from '@/lib/account-suspension';

jest.mock('@/lib/api', () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
}));

const api = apiClient as unknown as { get: jest.Mock; post: jest.Mock };

beforeEach(() => jest.clearAllMocks());

const nothing: SuspensionOverview = {
  suspension: null,
  campaigns: [],
  payouts: [],
  orders: [],
  unpaidOrderCount: 0,
  frozen: { campaigns: [], payouts: [], orders: [] },
  demotionBlockers: [],
};

describe('client calls', () => {
  it('reads and writes the suspension routes of one account', async () => {
    await getSuspensionOverview('u 1');
    expect(api.get).toHaveBeenCalledWith('/admin/users/u%201/suspension');

    await suspendAccount('u1', { reason: 'r'.repeat(10), orderPolicy: 'FREEZE' });
    expect(api.post).toHaveBeenLastCalledWith('/admin/users/u1/suspend', {
      reason: 'r'.repeat(10),
      orderPolicy: 'FREEZE',
    });

    await reinstateAccount('u1', { reason: 'r'.repeat(10), campaignIds: ['c'], orderIds: [] });
    expect(api.post).toHaveBeenLastCalledWith('/admin/users/u1/reinstate', {
      reason: 'r'.repeat(10),
      campaignIds: ['c'],
      orderIds: [],
    });

    await releaseFrozen('u1', { orderIds: ['o'] });
    expect(api.post).toHaveBeenLastCalledWith('/admin/users/u1/release', { orderIds: ['o'] });
  });
});

describe('openBusinessLines', () => {
  it('says nothing is in progress when nothing is', () => {
    expect(openBusinessLines(nothing)).toEqual([]);
  });

  it('counts what a suspension touches and warns about money already sent', () => {
    const payout = (id: string, state: 'NOT_SENT' | 'AWAITING_APPROVAL' | 'SENT') => ({
      id,
      state,
      campaignTitle: 'Drive',
      amount: '1000.00',
      status: 'QUEUED' as const,
    });
    const campaign = (id: string, status: 'ACTIVE' | 'PAUSED' | 'REVIEW') => ({
      id,
      status,
      title: 'Drive',
      endDate: null,
    });
    const lines = openBusinessLines({
      ...nothing,
      campaigns: [campaign('a', 'ACTIVE'), campaign('b', 'PAUSED')],
      payouts: [payout('1', 'NOT_SENT'), payout('2', 'AWAITING_APPROVAL'), payout('3', 'SENT')],
      orders: [{ id: 'o', relation: 'CAMPAIGN', status: 'PAID', totalAmount: '5000.00' }],
      unpaidOrderCount: 2,
    });

    expect(lines).toEqual([
      '1 active campaign will be paused.',
      '1 payout not sent yet will be cancelled. The money stays in the campaign balance.',
      '1 manual adjustment awaiting approval cannot be approved while suspended.',
      '1 payout is already with Paystack and cannot be recalled.',
      '1 paid order not yet shipped: choose below what happens to it.',
      '2 unpaid orders: campaign orders can no longer be paid.',
    ]);
  });
});

describe('restartFailureText', () => {
  it('names the campaign that could not be restarted', () => {
    expect(
      restartFailureText(
        [{ id: 'c1', message: 'Set a future end date before activating or resuming.' }],
        { c1: 'Winter drive' }
      )
    ).toBe('Winter drive: Set a future end date before activating or resuming.');
  });
});
