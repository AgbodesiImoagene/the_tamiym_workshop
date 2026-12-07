/**
 * TTW-329: rules of the refund form. Reason labels come from
 * docs/orders/ttw-041-interim-policy.md; which reasons are offered comes from the API.
 */
import { refundErrorMessage, refundReasonLabel, shouldRenewRefundKey } from '@/lib/refunds';

describe('refundReasonLabel', () => {
  it('uses the meaning written in the policy', () => {
    expect(refundReasonLabel('DEFECT_OR_NOT_AS_DESCRIBED')).toBe('Quality / description remedy');
    expect(refundReasonLabel('LATE_PAYMENT_AFTER_CANCELLATION')).toBe(
      'Money captured after the order was cancelled'
    );
  });

  it('shows the code itself when it has no label', () => {
    expect(refundReasonLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW');
  });
});

describe('shouldRenewRefundKey', () => {
  it.each(['PROCESSING', 'SUCCEEDED', 'FAILED'])(
    'takes a new key once the refund is %s, so the next refund is a new one',
    (status) => {
      expect(shouldRenewRefundKey({ status })).toBe(true);
    }
  );

  it.each(['INITIATED', 'NEEDS_ATTENTION'])(
    'keeps the key while the refund is %s, so a retry drives the same one',
    (status) => {
      expect(shouldRenewRefundKey({ status })).toBe(false);
    }
  );

  it('takes a new key after a refusal (400)', () => {
    expect(shouldRenewRefundKey({ errorStatusCode: 400 })).toBe(true);
  });

  it.each([409, 500, 503, 401, undefined])(
    'keeps the key after an uncertain failure (%s), so a retry cannot refund twice',
    (errorStatusCode) => {
      expect(shouldRenewRefundKey({ errorStatusCode })).toBe(false);
    }
  );
});

describe('refundErrorMessage', () => {
  it('shows the API refusal', () => {
    expect(refundErrorMessage({ message: 'Order is terminal.' })).toBe('Order is terminal.');
  });

  it('joins the list of validation messages', () => {
    expect(refundErrorMessage({ message: ['amount too small', 'reasonCode missing'] })).toBe(
      'amount too small, reasonCode missing'
    );
  });

  it('falls back when there is no message', () => {
    expect(refundErrorMessage({ message: '' })).toBe('Refund could not be initiated.');
    expect(refundErrorMessage(new TypeError(''))).toBe('Refund could not be initiated.');
  });
});
