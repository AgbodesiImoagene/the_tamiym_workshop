/**
 * TTW-139: the organiser's sales screen. The API returns one page of orders plus a summary of the
 * whole campaign (paid orders only, refunded and cancelled ones left out: tested in the API).
 */
import { orderStatusLabel, pageCount } from '@/lib/campaign-orders';

describe('pageCount', () => {
  it('rounds up and is at least one page', () => {
    expect(pageCount(0, 20)).toBe(1);
    expect(pageCount(20, 20)).toBe(1);
    expect(pageCount(21, 20)).toBe(2);
    expect(pageCount(45, 20)).toBe(3);
  });
});

describe('orderStatusLabel', () => {
  it('labels every order status in plain English', () => {
    expect(orderStatusLabel('PAID')).toBe('Paid');
    expect(orderStatusLabel('PROCESSING')).toBe('Being prepared');
    expect(orderStatusLabel('DELIVERED')).toBe('Delivered');
    expect(orderStatusLabel('PARTIALLY_REFUNDED')).toBe('Partly refunded');
    expect(orderStatusLabel('REFUNDED')).toBe('Refunded');
    expect(orderStatusLabel('SOMETHING_NEW')).toBe('something new');
  });
});
