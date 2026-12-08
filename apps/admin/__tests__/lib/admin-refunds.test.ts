/**
 * TTW-329: rules of the refund form. Reason labels come from
 * docs/orders/ttw-041-interim-policy.md; which reasons are offered comes from the API.
 */
import {
  clearRefundAttempt,
  loadRefundAttempt,
  refundErrorMessage,
  refundOutcomeNotice,
  refundReasonLabel,
  saveRefundAttempt,
  shouldRenewRefundKey,
} from '@/lib/refunds';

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

describe('a refund Paystack already holds (review B1)', () => {
  it.each(['NEEDS_ATTENTION', 'INITIATED'])(
    'takes a new key for a %s refund with a provider id, so it is never sent again',
    (status) => {
      expect(shouldRenewRefundKey({ status, providerRef: '991001' })).toBe(true);
    }
  );

  it('keeps the key while the request is still being sent to Paystack', () => {
    expect(shouldRenewRefundKey({ status: 'INITIATED', providerRef: 'driving:abc' })).toBe(false);
  });
});

describe('refundOutcomeNotice', () => {
  it('presents processing and confirmed refunds as success', () => {
    expect(refundOutcomeNotice({ status: 'PROCESSING', providerRef: '1' })).toEqual({
      tone: 'success',
      text: 'Refund processing. Money settles when Paystack confirms.',
    });
    expect(refundOutcomeNotice({ status: 'SUCCEEDED', providerRef: '1' })).toEqual({
      tone: 'success',
      text: 'Refund confirmed by provider.',
    });
  });

  it('never presents a failed refund as success', () => {
    expect(refundOutcomeNotice({ status: 'FAILED' })).toEqual({
      tone: 'error',
      text: 'Refund failed at Paystack. Check the Paystack dashboard before trying again.',
    });
  });

  it('says when Paystack needs more information', () => {
    expect(refundOutcomeNotice({ status: 'NEEDS_ATTENTION', providerRef: '1' })).toEqual({
      tone: 'error',
      text: 'Paystack needs more information to complete this refund. Check the Paystack dashboard.',
    });
  });

  it('has nothing final to say while the outcome is unknown', () => {
    expect(refundOutcomeNotice({ status: 'INITIATED', providerRef: null })).toBeNull();
    expect(refundOutcomeNotice({ status: 'NEEDS_ATTENTION', providerRef: null })).toBeNull();
  });
});

describe('the unresolved refund of an order', () => {
  const attempt = {
    key: 'admin-refund:order-1:abc',
    amount: 2500,
    reasonCode: 'ADMIN_GOODWILL',
    reason: 'Late parcel',
  };

  beforeEach(() => window.sessionStorage.clear());

  it('survives a reload, for that order only', () => {
    saveRefundAttempt('order-1', attempt);
    expect(loadRefundAttempt('order-1')).toEqual(attempt);
    expect(loadRefundAttempt('order-2')).toBeNull();
  });

  it('is not erased by the late answer of an older refund', () => {
    saveRefundAttempt('order-1', attempt);
    clearRefundAttempt('order-1', 'admin-refund:order-1:older');
    expect(loadRefundAttempt('order-1')).toEqual(attempt);
  });

  it('is forgotten once resolved', () => {
    saveRefundAttempt('order-1', attempt);
    clearRefundAttempt('order-1', attempt.key);
    expect(loadRefundAttempt('order-1')).toBeNull();
  });

  it('ignores a stored value it cannot use', () => {
    window.sessionStorage.setItem('ttw_admin_refund_attempt:order-1', '{"key":1}');
    expect(loadRefundAttempt('order-1')).toBeNull();
    window.sessionStorage.setItem('ttw_admin_refund_attempt:order-1', 'not json');
    expect(loadRefundAttempt('order-1')).toBeNull();
  });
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
