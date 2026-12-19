/**
 * TTW-139: the organiser's sales screen. Amounts come from the API as decimal strings.
 */
import {
  orderStatusLabel,
  summarizeCampaignOrders,
  type CampaignOrder,
} from '@/lib/campaign-orders';

function order(over: Partial<CampaignOrder>): CampaignOrder {
  return {
    id: 'o1',
    status: 'PAID',
    paymentStatus: 'SUCCEEDED',
    currency: 'NGN',
    totalAmount: '16000',
    createdAt: '2026-12-19T10:00:00.000Z',
    items: [{ id: 'i1', quantity: 2, product: { id: 'p1', name: 'Tee', slug: 'tee' } }],
    ...over,
  };
}

describe('summarizeCampaignOrders', () => {
  it('counts only paid orders and adds their totals', () => {
    const summary = summarizeCampaignOrders([
      order({ id: 'a', totalAmount: '16000' }),
      order({ id: 'b', totalAmount: '4000.50' }),
      order({ id: 'c', status: 'PENDING_PAYMENT', paymentStatus: 'PENDING', totalAmount: '999' }),
    ]);
    expect(summary).toEqual({ paidOrders: 2, itemsSold: 4, paidTotal: 20000.5, currency: 'NGN' });
  });

  it('does not count refunded or cancelled orders as raised', () => {
    const summary = summarizeCampaignOrders([
      order({ id: 'a', totalAmount: '5000' }),
      order({ id: 'b', status: 'REFUNDED', totalAmount: '7000' }),
      order({ id: 'c', status: 'CANCELLED', totalAmount: '3000' }),
    ]);
    expect(summary).toMatchObject({ paidOrders: 1, paidTotal: 5000 });
  });

  it('labels every order status in plain English', () => {
    expect(orderStatusLabel('PROCESSING')).toBe('Being prepared');
    expect(orderStatusLabel('DELIVERED')).toBe('Delivered');
    expect(orderStatusLabel('PARTIALLY_REFUNDED')).toBe('Partly refunded');
    expect(orderStatusLabel('REFUNDED')).toBe('Refunded');
    expect(orderStatusLabel('SOMETHING_NEW')).toBe('something new');
  });

  it('is empty for no orders', () => {
    expect(summarizeCampaignOrders([])).toEqual({
      paidOrders: 0,
      itemsSold: 0,
      paidTotal: 0,
      currency: 'NGN',
    });
  });
});
