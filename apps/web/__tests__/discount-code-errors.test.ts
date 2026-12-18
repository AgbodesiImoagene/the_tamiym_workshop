/** TTW-096: a refused discount code is recognised by its stable code, not by the server wording. */
import { discountCodeErrorMessage } from '../lib/checkout-errors';

describe('discountCodeErrorMessage', () => {
  it.each([
    ['DISCOUNT_CODE_INVALID', 'This discount code is not valid for your order.'],
    ['DISCOUNT_MINIMUM_NOT_MET', 'Your order is below the minimum amount for this discount code.'],
    ['DISCOUNT_EXHAUSTED', 'This discount code has already been used the maximum number of times.'],
  ])('gives the customer a message for %s', (code, message) => {
    expect(discountCodeErrorMessage({ code, message: 'server wording' })).toBe(message);
  });

  it('ignores every other error', () => {
    expect(discountCodeErrorMessage({ code: 'SOMETHING_ELSE' })).toBeNull();
    expect(discountCodeErrorMessage(new Error('boom'))).toBeNull();
    expect(discountCodeErrorMessage(null)).toBeNull();
    expect(discountCodeErrorMessage('DISCOUNT_EXHAUSTED')).toBeNull();
  });
});
