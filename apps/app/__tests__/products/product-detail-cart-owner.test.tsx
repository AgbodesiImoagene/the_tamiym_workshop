/**
 * TTW-364: "Add to cart" must never write a cart that has no owner. The cart is kept under the
 * signed-in account (TTW-363) and `setCartOwner` deletes the base key, so a line added before
 * `/auth/me` answered (or after it failed) would be lost while the page said it was added.
 * The product page shows no buttons until the current user is known; these tests pin that.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import ProductDetailPage from '@/app/dashboard/products/[id]/page';
import { CUSTOMER_CART_STORAGE_KEY, clearCart, clearCartOwner, getCart } from '@/lib/cart-store';
import { authApi } from '@/lib/auth';
import {
  getDashboardProductDetail,
  getDashboardProducts,
  type DashboardProductDetail,
} from '@/lib/products';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useParams: () => ({ id: 'p1' }),
  useSearchParams: () => ({ get: () => null }),
}));

jest.mock('next/image', () => ({
  __esModule: true,
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

jest.mock('@/components/customer-dashboard-shell', () => ({
  CustomerDashboardShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  formatCurrency: (amount: number, currency: string) => `${currency} ${amount}`,
}));

jest.mock('@/lib/auth', () => ({ authApi: { getMe: jest.fn() } }));
jest.mock('@/lib/products', () => ({
  getDashboardProductDetail: jest.fn(),
  getDashboardProducts: jest.fn(),
}));

const detail = {
  id: 'p1',
  name: 'Classic Tee',
  slug: 'classic-tee',
  description: 'A soft cotton tee',
  category: { id: 'c1', name: 'T-Shirts', slug: 't-shirts' },
  prices: [{ amount: 5000, currency: 'NGN' }],
  productImageRoles: [],
  resolvedBasePrice: 5000,
  resolvedCurrency: 'NGN',
  images: [],
  variants: [
    {
      id: 'v-b-s',
      name: 'Black / S',
      sku: 'SKU-1',
      isAvailable: true,
      inStock: true,
      availableQuantity: null,
      resolvedPrice: 5000,
      resolvedCompareAt: null,
      resolvedCurrency: 'NGN',
      optionValues: [
        {
          option: { code: 'color', name: 'Colour' },
          optionValue: { valueCode: 'BLACK', displayName: 'Black' },
        },
        {
          option: { code: 'size', name: 'Size' },
          optionValue: { valueCode: 'S', displayName: 'S' },
        },
      ],
    },
  ],
} as unknown as DashboardProductDetail;

let lastClient: QueryClient;
const getMeMock = jest.mocked(authApi.getMe);

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  lastClient = client;
  return render(
    <QueryClientProvider client={client}>
      <ProductDetailPage />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  clearCartOwner();
  clearCart();
  jest.mocked(getDashboardProductDetail).mockResolvedValue(detail);
  jest.mocked(getDashboardProducts).mockResolvedValue([]);
});

describe('product page without a known user (TTW-364)', () => {
  it('offers no way to add to the cart while /auth/me has not answered', async () => {
    getMeMock.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(await screen.findByText('Loading product...')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to cart' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Proceed To Checkout' })).not.toBeInTheDocument();
    expect(window.localStorage.getItem(CUSTOMER_CART_STORAGE_KEY)).toBeNull();
  });

  it('offers no way to add to the cart when /auth/me fails with a server error', async () => {
    getMeMock.mockRejectedValue({ statusCode: 500, message: 'boom' });
    renderPage();

    await waitFor(() => expect(getMeMock).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('button', { name: 'Add to cart' })).not.toBeInTheDocument();
    expect(getCart()).toBeNull();
  });

  it('keeps the added line once the user is known (the owner is set before the page unlocks)', async () => {
    const { setCartOwner } = jest.requireActual('@/lib/cart-store');
    getMeMock.mockImplementation(async () => {
      setCartOwner('user-1');
      return { id: 'user-1', email: 'buyer@example.com' } as never;
    });
    renderPage();

    await screen.findByRole('heading', { name: 'Classic Tee', level: 1 });
    fireEvent.change(screen.getByLabelText('Quantity for S'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));
    await screen.findByText(/2 items were added to your cart/i);

    expect(getCart()?.lines).toHaveLength(1);
    expect(window.localStorage.getItem(CUSTOMER_CART_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(`${CUSTOMER_CART_STORAGE_KEY}:user-1`)).not.toBeNull();
  });

  it('removes the buttons when the session ends on a 401 after the user was known', async () => {
    getMeMock.mockResolvedValueOnce({ id: 'user-1', email: 'buyer@example.com' } as never);
    renderPage();
    await screen.findByRole('button', { name: 'Add to cart' });

    getMeMock.mockRejectedValue({ statusCode: 401, message: 'Unauthorized' });
    await act(async () => {
      await lastClient.refetchQueries({ queryKey: ['auth', 'me'] });
    });

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Add to cart' })).not.toBeInTheDocument()
    );
    expect(screen.getByText('Loading product...')).toBeInTheDocument();
  });
});
