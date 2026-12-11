/** TTW-322: which payout controls an admin is offered, from the permissions the API reports. */
import { payoutAccess } from '@/lib/payout-access';

const held = (...codes: string[]) => new Set(codes);
const none = { canView: false, canPrepare: false, canApprove: false };

describe('payoutAccess', () => {
  it('offers nothing while the permissions are loading or failed to load', () => {
    expect(payoutAccess(held('payouts.view', 'payouts.prepare', 'payouts.approve'), false)).toEqual(
      none
    );
  });

  it('offers nothing without any payout right', () => {
    expect(payoutAccess(held('orders.view', 'reconciliation.view'), true)).toEqual(none);
  });

  it('view only: sees the screens, no controls', () => {
    expect(payoutAccess(held('payouts.view'), true)).toEqual({
      canView: true,
      canPrepare: false,
      canApprove: false,
    });
  });

  it('prepare does not imply approve, and neither implies view', () => {
    expect(payoutAccess(held('payouts.prepare'), true)).toEqual({
      canView: false,
      canPrepare: true,
      canApprove: false,
    });
    expect(payoutAccess(held('payouts.view', 'payouts.approve'), true)).toEqual({
      canView: true,
      canPrepare: false,
      canApprove: true,
    });
  });

  it('all three rights: everything', () => {
    expect(payoutAccess(held('payouts.view', 'payouts.prepare', 'payouts.approve'), true)).toEqual({
      canView: true,
      canPrepare: true,
      canApprove: true,
    });
  });
});
