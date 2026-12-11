/**
 * TTW-322: which payout controls the signed-in admin is offered. The API refuses the calls anyway
 * (`payouts.view`, `payouts.prepare`, `payouts.approve`): this only hides what would be refused.
 * While the permissions are loading or failed to load (`loaded` false) nothing is granted.
 */
export interface PayoutAccess {
  /** The payout screens and their queries. */
  canView: boolean;
  /** Create a run, request a manual adjustment. */
  canPrepare: boolean;
  /** Approve, execute, retry, approve a manual adjustment, change a campaign payout policy. */
  canApprove: boolean;
}

export function payoutAccess(held: ReadonlySet<string>, loaded: boolean): PayoutAccess {
  return {
    canView: loaded && held.has('payouts.view'),
    canPrepare: loaded && held.has('payouts.prepare'),
    canApprove: loaded && held.has('payouts.approve'),
  };
}
