/**
 * TTW-153: the delivery options of a fundraiser quote and how they are written.
 */
import {
  deliveryDaysText,
  optionChangeNeedsNewOrderKey,
  selectedServiceLevel,
  serviceLevelLabel,
  type ShippingOption,
} from '../lib/delivery-options';
import {
  SERVICE_LEVEL_NOT_OFFERED_MESSAGE,
  SHIPPING_SERVICE_LEVEL_NOT_OFFERED,
  isServiceLevelNotOffered,
} from '../lib/checkout-errors';

const option = (serviceLevel: string, isSelected: boolean): ShippingOption => ({
  serviceLevel,
  fee: 2000,
  currency: 'NGN',
  minDeliveryDays: null,
  maxDeliveryDays: null,
  isSelected,
});

describe('serviceLevelLabel', () => {
  it('writes a stored capitals name for the customer', () => {
    expect(serviceLevelLabel('EXPRESS')).toBe('Express');
    expect(serviceLevelLabel('STANDARD')).toBe('Standard');
    expect(serviceLevelLabel('NEXT DAY-2')).toBe('Next day-2');
  });
});

describe('deliveryDaysText', () => {
  it('writes a range, a single value, or nothing', () => {
    expect(deliveryDaysText(3, 5)).toBe('3-5 days');
    expect(deliveryDaysText(2, 2)).toBe('2 days');
    expect(deliveryDaysText(1, 1)).toBe('1 day');
    expect(deliveryDaysText(null, 4)).toBe('4 days');
    expect(deliveryDaysText(2, null)).toBe('2 days');
    expect(deliveryDaysText(null, null)).toBeNull();
  });
});

describe('selectedServiceLevel', () => {
  it('returns the option the quote uses', () => {
    expect(selectedServiceLevel([option('STANDARD', false), option('EXPRESS', true)])).toBe(
      'EXPRESS'
    );
  });

  it('returns undefined when the quote lists no option or none is selected', () => {
    expect(selectedServiceLevel(undefined)).toBeUndefined();
    expect(selectedServiceLevel([])).toBeUndefined();
    expect(selectedServiceLevel([option('STANDARD', false)])).toBeUndefined();
  });
});

describe('isServiceLevelNotOffered', () => {
  it('matches the stable code from the API only', () => {
    expect(
      isServiceLevelNotOffered({ code: SHIPPING_SERVICE_LEVEL_NOT_OFFERED, message: 'x' })
    ).toBe(true);
    expect(isServiceLevelNotOffered({ code: 'SHIPPING_ADDRESS_NOT_COVERED' })).toBe(false);
    expect(isServiceLevelNotOffered(null)).toBe(false);
    expect(isServiceLevelNotOffered('SHIPPING_SERVICE_LEVEL_NOT_OFFERED')).toBe(false);
  });

  it('has a customer wording', () => {
    expect(SERVICE_LEVEL_NOT_OFFERED_MESSAGE).toMatch(/delivery option/i);
  });
});

describe('optionChangeNeedsNewOrderKey', () => {
  it('needs a new key only when an order already exists for the cart revision', () => {
    expect(optionChangeNeedsNewOrderKey({ pendingOrderId: 'order-1' })).toBe(true);
    expect(optionChangeNeedsNewOrderKey({ pendingOrderId: null })).toBe(false);
    expect(optionChangeNeedsNewOrderKey({ pendingOrderId: undefined })).toBe(false);
  });
});
