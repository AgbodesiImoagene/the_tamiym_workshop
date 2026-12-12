/**
 * TTW-333: an emptied optional field must reach the API as `null` when editing
 * (the API then clears it); `undefined` would be dropped from the JSON and the
 * old value would stay. On creation, an empty field is simply left out.
 */
import {
  buildDiscountFormPayload,
  validateDiscountFormValue,
  type DiscountFormValues,
} from '@/lib/discount-form-payload';

const empty: DiscountFormValues = {
  code: '',
  type: 'PERCENTAGE',
  valuePercent: '10',
  valueAmount: '',
  minOrderAmount: '',
  startAt: '',
  endAt: '',
  maxRedemptions: '',
};

describe('buildDiscountFormPayload', () => {
  it('sends null for emptied optional fields when editing', () => {
    const payload = buildDiscountFormPayload(empty, true);
    expect(payload.code).toBeNull();
    expect(payload.minOrderAmount).toBeNull();
    expect(payload.startAt).toBeNull();
    expect(payload.endAt).toBeNull();
    expect(payload.maxRedemptions).toBeNull();
  });

  it('leaves emptied optional fields out when creating', () => {
    const payload = buildDiscountFormPayload(empty, false);
    expect(payload.code).toBeUndefined();
    expect(payload.startAt).toBeUndefined();
    expect(payload.endAt).toBeUndefined();
    expect(payload.maxRedemptions).toBeUndefined();
    expect(payload.minOrderAmount).toBeUndefined();
  });

  it('sends filled fields as values in both modes', () => {
    const filled = {
      ...empty,
      code: ' SAVE10 ',
      minOrderAmount: '5000',
      startAt: '2026-12-01T10:00',
      maxRedemptions: '50',
    };
    for (const editing of [true, false]) {
      const payload = buildDiscountFormPayload(filled, editing);
      expect(payload.code).toBe('SAVE10');
      expect(payload.minOrderAmount).toBe(5000);
      expect(payload.maxRedemptions).toBe(50);
      expect(payload.startAt).toBe(new Date('2026-12-01T10:00').toISOString());
    }
  });

  it('never sends null for the percent, the amount or the currency', () => {
    const payload = buildDiscountFormPayload(empty, true);
    expect(payload.valueAmount).toBeUndefined();
    expect(payload.currency).toBeUndefined();
    expect(payload.valuePercent).toBe(10);
  });
});

describe('validateDiscountFormValue', () => {
  it('asks for a percent when a percentage discount has none', () => {
    expect(validateDiscountFormValue({ ...empty, valuePercent: '' })).toBe(
      'Enter the percent off.',
    );
  });
  it('asks for an amount when a fixed discount has none', () => {
    expect(
      validateDiscountFormValue({ ...empty, type: 'FIXED', valueAmount: '' }),
    ).toBe('Enter the amount off.');
  });
  it('accepts a filled value', () => {
    expect(validateDiscountFormValue(empty)).toBeNull();
    expect(
      validateDiscountFormValue({ ...empty, type: 'FIXED', valueAmount: '500' }),
    ).toBeNull();
  });
});
