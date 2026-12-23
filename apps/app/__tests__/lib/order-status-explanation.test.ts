import { OrderStatus } from '@tamiym/types';
import { getOrderStatusExplanation } from '@/lib/order-status';

describe('getOrderStatusExplanation (TTW-385)', () => {
  it.each(Object.values(OrderStatus))('gives a sentence for %s', (status) => {
    expect(getOrderStatusExplanation(status).length).toBeGreaterThan(10);
  });

  it('says the payment is received for a paid order', () => {
    expect(getOrderStatusExplanation(OrderStatus.PAID)).toMatch(/we have your payment/i);
  });

  it('falls back for an unknown status', () => {
    expect(getOrderStatusExplanation(undefined)).toMatch(/checking/i);
  });
});
