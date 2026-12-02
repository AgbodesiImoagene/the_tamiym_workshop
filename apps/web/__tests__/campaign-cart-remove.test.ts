/**
 * TTW-300: the fundraiser checkout removes the line the API refused, and names it
 * from the fundraiser it loaded (the cart holds ids only).
 */
import { addSelectionToCart, removeVariantFromCart } from '../lib/campaign-cart';
import { productNameForVariant } from '../lib/fundraisers';

const first = {
  campaignId: 'camp-1',
  campaignProductId: 'cp-1',
  productId: 'prod-1',
  variantId: 'var-1',
  designId: 'des-1',
  quantity: 2,
};
const second = { ...first, campaignProductId: 'cp-2', productId: 'prod-2', variantId: 'var-2' };

function twoLineCart() {
  return addSelectionToCart(addSelectionToCart(null, first), second);
}

describe('removeVariantFromCart', () => {
  it('drops only the lines of that variant and starts a new revision', () => {
    const cart = { ...twoLineCart(), pendingOrderId: 'order-1' };

    const next = removeVariantFromCart(cart, 'var-1');

    expect(next?.lines.map((line) => line.variantId)).toEqual(['var-2']);
    expect(next?.campaignId).toBe('camp-1');
    expect(next?.idempotencyKey).not.toBe(cart.idempotencyKey);
    expect(next?.pendingOrderId).toBeNull();
  });

  it('returns null when no line is left', () => {
    expect(removeVariantFromCart(addSelectionToCart(null, first), 'var-1')).toBeNull();
  });

  it('keeps every line when the variant is not in the cart', () => {
    const cart = twoLineCart();
    expect(removeVariantFromCart(cart, 'var-other')?.lines).toHaveLength(2);
  });
});

describe('productNameForVariant', () => {
  const products = [
    { productId: 'prod-1', product: { name: 'Classic Tee' } },
    { productId: 'prod-2', product: { name: 'Hoodie' } },
  ];

  it('finds the product name of the refused variant through the cart line', () => {
    expect(productNameForVariant(twoLineCart().lines, products, 'var-2')).toBe('Hoodie');
  });

  it('returns null when the line or the product is unknown', () => {
    expect(productNameForVariant(twoLineCart().lines, products, 'var-x')).toBeNull();
    expect(productNameForVariant(twoLineCart().lines, [], 'var-1')).toBeNull();
    expect(productNameForVariant(twoLineCart().lines, undefined, 'var-1')).toBeNull();
  });
});
