/** TTW-325: which campaign and moderation controls an admin is offered, from the API's permissions. */
import { campaignAccess } from '@/lib/campaign-access';

const held = (...codes: string[]) => new Set(codes);
const none = { canReview: false, canModerate: false };

describe('campaignAccess', () => {
  it('offers nothing while the permissions are loading or failed to load', () => {
    expect(campaignAccess(held('campaigns.review', 'moderation.manage'), false)).toEqual(none);
  });

  it('offers nothing without either right', () => {
    expect(campaignAccess(held('orders.view', 'payouts.approve'), true)).toEqual(none);
  });

  it('the two rights do not imply each other', () => {
    expect(campaignAccess(held('campaigns.review'), true)).toEqual({
      canReview: true,
      canModerate: false,
    });
    expect(campaignAccess(held('moderation.manage'), true)).toEqual({
      canReview: false,
      canModerate: true,
    });
  });

  it('both rights: everything', () => {
    expect(campaignAccess(held('campaigns.review', 'moderation.manage'), true)).toEqual({
      canReview: true,
      canModerate: true,
    });
  });
});
