/**
 * TTW-293: a cart line opens its product page. The line controls keep working.
 * TTW-389: a cart with an unpaid order says so, and warns before it is edited.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import DashboardCartPage from '@/app/dashboard/cart/page';
import { addCartItem, getCart, setCartPendingOrder, type CartItem } from '@/lib/cart-store';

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

  describe('unpaid order banner (TTW-389)', () => {
    const banner = () => screen.queryByText('You have an unpaid order for these items');

    it('is absent when the cart has no pending order', () => {
      addCartItem(cartLine());
      render(<DashboardCartPage />);

      expect(banner()).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Pay now' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Edit cart' })).not.toBeInTheDocument();
    });

    it('is absent on an empty cart', () => {
      render(<DashboardCartPage />);
      expect(banner()).not.toBeInTheDocument();
    });

    describe('with a pending order', () => {
      beforeEach(() => {
        addCartItem(cartLine());
        setCartPendingOrder('order-1');
      });

      it('shows the message and "Pay now" leads to the order confirmation', () => {
        render(<DashboardCartPage />);

        expect(banner()).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Pay now' })).toHaveAttribute(
          'href',
          '/orders/order-1/confirm'
        );
      });

      it('locks the line controls until the customer chooses to edit', () => {
        render(<DashboardCartPage />);

        expect(screen.getByRole('button', { name: '+' })).toBeDisabled();
        expect(screen.getByRole('button', { name: '-' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Remove' })).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: '+' }));
        expect(getCart()?.lines[0].quantity).toBe(2);
        expect(getCart()?.pendingOrderId).toBe('order-1');
      });

      it('greys out "Proceed to checkout" until the customer chooses to edit', () => {
        render(<DashboardCartPage />);

        expect(screen.getByRole('button', { name: 'Proceed to checkout' })).toBeDisabled();
        expect(screen.queryByRole('link', { name: 'Proceed to checkout' })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Edit cart' }));
        fireEvent.click(screen.getByRole('button', { name: 'Edit anyway' }));

        expect(screen.getByRole('link', { name: 'Proceed to checkout' })).toHaveAttribute(
          'href',
          '/dashboard/checkout'
        );
      });

      it('"Edit cart" warns that the unpaid order will be abandoned, and changes nothing yet', () => {
        render(<DashboardCartPage />);
        fireEvent.click(screen.getByRole('button', { name: 'Edit cart' }));

        const dialog = screen.getByRole('alertdialog');
        expect(dialog).toHaveTextContent(/abandon/i);
        expect(getCart()?.pendingOrderId).toBe('order-1');
        // The dialog hides the page from the accessibility tree while it is open.
        expect(screen.getByRole('button', { name: '+', hidden: true })).toBeDisabled();
      });

      it('"Cancel" keeps the banner and the lock', () => {
        render(<DashboardCartPage />);
        fireEvent.click(screen.getByRole('button', { name: 'Edit cart' }));
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(banner()).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '+' })).toBeDisabled();
        expect(getCart()?.pendingOrderId).toBe('order-1');
      });

      it('"Edit anyway" unlocks the controls; the first edit abandons the order', () => {
        render(<DashboardCartPage />);
        fireEvent.click(screen.getByRole('button', { name: 'Edit cart' }));
        fireEvent.click(screen.getByRole('button', { name: 'Edit anyway' }));

        expect(getCart()?.pendingOrderId).toBe('order-1');
        expect(screen.getByRole('button', { name: '+' })).toBeEnabled();

        fireEvent.click(screen.getByRole('button', { name: '+' }));
        expect(getCart()?.lines[0].quantity).toBe(3);
        expect(getCart()?.pendingOrderId).toBeNull();
        expect(banner()).not.toBeInTheDocument();
      });
    });
  });
});
