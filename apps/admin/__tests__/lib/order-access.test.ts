/** TTW-321: which order controls an admin is offered, from the permissions the API reports. */
import { orderAccess } from '@/lib/order-access';

const held = (...codes: string[]) => new Set(codes);

describe('orderAccess', () => {
  it('offers nothing while the permissions are loading or failed to load', () => {
    expect(orderAccess(held('orders.view', 'orders.manage', 'orders.refund'), false)).toEqual({
      canView: false,
      canManage: false,
      canRefund: false,
      showActions: false,
    });
  });

  it('offers nothing without any order right', () => {
    expect(orderAccess(held('admins.invite'), true)).toEqual({
      canView: false,
      canManage: false,
      canRefund: false,
      showActions: false,
    });
  });

  it('view only: sees orders, no controls and no Actions card', () => {
    expect(orderAccess(held('orders.view'), true)).toEqual({
      canView: true,
      canManage: false,
      canRefund: false,
      showActions: false,
    });
  });

  it('manage only: the Actions card shows with the status block, not the refund', () => {
    expect(orderAccess(held('orders.view', 'orders.manage'), true)).toEqual({
      canView: true,
      canManage: true,
      canRefund: false,
      showActions: true,
    });
  });

  it('refund only: the Actions card shows with the refund, not the status block', () => {
    expect(orderAccess(held('orders.view', 'orders.refund'), true)).toEqual({
      canView: true,
      canManage: false,
      canRefund: true,
      showActions: true,
    });
  });

  it('a right without orders.view gives no screen but is reported as held', () => {
    expect(orderAccess(held('orders.refund'), true)).toEqual({
      canView: false,
      canManage: false,
      canRefund: true,
      showActions: true,
    });
  });

  it('all three rights: everything', () => {
    expect(orderAccess(held('orders.view', 'orders.manage', 'orders.refund'), true)).toEqual({
      canView: true,
      canManage: true,
      canRefund: true,
      showActions: true,
    });
  });
});
