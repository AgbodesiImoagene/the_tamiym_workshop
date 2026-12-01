/**
 * TTW-293: a cart line opens its product page. The line controls keep working.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import DashboardCartPage from '@/app/dashboard/cart/page';
import { addCartItem, getCart, type CartItem } from '@/lib/cart-store';

jest.mock('@/components/customer-dashboard-shell', () => ({
  formatCurrency: (amount: number, currency: string) => `${currency} ${amount}`,
}));

function cartLine(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productId: 'prod-1',
    productName: 'Classic Tee',
    variantId: 'var-1',
    variantName: 'Medium / Navy',
    optionSummary: 'Size: Medium',
    quantity: 2,
    unitPrice: 6500,
    currency: 'NGN',
    imageUrl: '/assets/customer/tutorial-video-one.jpg',
    ...overrides,
  };
}

const nameLink = () => screen.getByRole('link', { name: 'Classic Tee' });
const pictureLink = () => screen.getByAltText('Classic Tee').closest('a');

describe('Cart page', () => {
  beforeEach(() => window.localStorage.clear());

  describe('a line opens its product', () => {
    it('from the product name and from the picture', () => {
      addCartItem(cartLine());
      render(<DashboardCartPage />);

      expect(nameLink()).toHaveAttribute('href', '/dashboard/products/prod-1');
      expect(pictureLink()).toHaveAttribute('href', '/dashboard/products/prod-1');
    });

    it('with the design printed on that line', () => {
      addCartItem(cartLine({ designId: 'des-1', designName: 'Logo A' }));
      render(<DashboardCartPage />);

      const href = '/dashboard/products/prod-1?designId=des-1';
      expect(nameLink()).toHaveAttribute('href', href);
      expect(pictureLink()).toHaveAttribute('href', href);
    });

    it('with one link only for the keyboard and screen readers', () => {
      addCartItem(cartLine());
      render(<DashboardCartPage />);

      expect(screen.getAllByRole('link', { name: 'Classic Tee' })).toHaveLength(1);
      expect(pictureLink()).toHaveAttribute('tabindex', '-1');
      expect(pictureLink()).toHaveAttribute('aria-hidden', 'true');
    });

    it('also when the line has no picture', () => {
      addCartItem(cartLine({ imageUrl: null }));
      const { container } = render(<DashboardCartPage />);

      expect(
        container.querySelectorAll('article a[href="/dashboard/products/prod-1"]')
      ).toHaveLength(2);
    });
  });

  describe('line controls', () => {
    beforeEach(() => addCartItem(cartLine()));

    it('adds one', () => {
      render(<DashboardCartPage />);
      fireEvent.click(screen.getByRole('button', { name: '+' }));

      expect(getCart()?.lines[0].quantity).toBe(3);
      expect(screen.getByText('3 item(s) ready for checkout')).toBeInTheDocument();
    });

    it('removes one, never below one', () => {
      render(<DashboardCartPage />);
      fireEvent.click(screen.getByRole('button', { name: '-' }));
      fireEvent.click(screen.getByRole('button', { name: '-' }));

      expect(getCart()?.lines[0].quantity).toBe(1);
    });

    it('removes the line and shows the empty cart', () => {
      render(<DashboardCartPage />);
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

      expect(getCart()).toBeNull();
      expect(screen.getByRole('link', { name: 'Browse products' })).toHaveAttribute(
        'href',
        '/dashboard/products'
      );
    });

    it('leads to checkout', () => {
      render(<DashboardCartPage />);

      expect(screen.getByRole('link', { name: 'Proceed to checkout' })).toHaveAttribute(
        'href',
        '/dashboard/checkout'
      );
    });
  });
});
