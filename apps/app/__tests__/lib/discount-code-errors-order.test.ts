/** TTW-096: a discount that runs out when the order is placed is worded for the customer, with or without a code. */
import { discountCodeErrorMessage } from '@/lib/checkout-errors';

describe('discountCodeErrorMessage when the order is placed', () => {
  const exhausted = { code: 'DISCOUNT_EXHAUSTED', message: 'server wording' };

  it('talks about the code when the customer typed one', () => {
    expect(discountCodeErrorMessage(exhausted, { hadCode: true })).toBe(
      'This discount code has already been used the maximum number of times.'
    );
  });

  it('does not mention a code the customer never typed', () => {
    expect(discountCodeErrorMessage(exhausted, { hadCode: false })).toBe(
      'A discount on your order is no longer available.'
    );
  });

  it('keeps the other messages unchanged', () => {
    expect(discountCodeErrorMessage({ code: 'DISCOUNT_CODE_INVALID' }, { hadCode: false })).toBe(
      'This discount code is not valid for your order.'
    );
  });
});
