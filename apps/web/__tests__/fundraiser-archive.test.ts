/**
 * TTW-141 (Q32): an ended campaign stays visible as an archive. The page reads its state from the
 * public payload only.
 */
import { fundraiserArchiveSummary, type PublicFundraiser } from '../lib/fundraisers';

const base: PublicFundraiser = {
  id: 'camp-1',
  title: 'School Drive',
  slug: 'school-drive',
  currentAmount: 42000,
  goalAmount: 100000,
  currency: 'NGN',
  performance: { currentAmount: 42000, goalAmount: 100000, currency: 'NGN' },
  products: [],
};

describe('fundraiserArchiveSummary', () => {
  it('is null while the campaign is live', () => {
    expect(fundraiserArchiveSummary({ ...base, status: 'ACTIVE' })).toBeNull();
  });

  it('summarises an ended campaign', () => {
    const summary = fundraiserArchiveSummary({
      ...base,
      status: 'ENDED',
      paidOrderCount: 5,
      endDate: '2026-12-01T23:59:59.000Z',
    });
    expect(summary).toEqual({
      raised: 42000,
      goal: 100000,
      currency: 'NGN',
      paidOrderCount: 5,
      endDate: '2026-12-01T23:59:59.000Z',
    });
  });

  it('copes with a missing supporter count and goal', () => {
    const summary = fundraiserArchiveSummary({
      ...base,
      status: 'ENDED',
      goalAmount: null,
      performance: { currentAmount: 0, goalAmount: null, currency: 'NGN' },
      currentAmount: 0,
    });
    expect(summary).toMatchObject({ raised: 0, goal: null, paidOrderCount: null, endDate: null });
  });
});
