/**
 * TTW-321: which order controls the signed-in admin is offered. The API refuses the calls anyway
 * (`orders.view`, `orders.manage`, `orders.refund`): this only hides what would be refused.
 * While the permissions are loading or failed to load (`loaded` false) nothing is granted.
 */
export interface OrderAccess {
  canView: boolean;
  canManage: boolean;
  canRefund: boolean;
  /** The order page "Actions" card: shown when at least one of its two kinds of control is. */
  showActions: boolean;
}

export function orderAccess(held: ReadonlySet<string>, loaded: boolean): OrderAccess {
  const canView = loaded && held.has('orders.view');
  const canManage = loaded && held.has('orders.manage');
  const canRefund = loaded && held.has('orders.refund');
  return { canView, canManage, canRefund, showActions: canManage || canRefund };
}
