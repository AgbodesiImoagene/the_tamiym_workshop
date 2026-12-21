/**
 * TTW-297: a product with an option other than colour and size (here "Fit") shows one distinct
 * row per variant on the product page, and the cart receives the variant that was chosen.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import ProductDetailPage from '@/app/dashboard/products/[id]/page';
import { clearCart, getCart } from '@/lib/cart-store';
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

jest.mock('@/lib/auth', () => ({
  authApi: {
    getMe: jest.fn().mockResolvedValue({ id: 'user-1', email: 'buyer@example.com' }),
  },
}));

jest.mock('@/lib/products', () => ({
  getDashboardProductDetail: jest.fn(),
  getDashboardProducts: jest.fn(),
}));

const detailMock = jest.mocked(getDashboardProductDetail);
const listMock = jest.mocked(getDashboardProducts);

function makeVariant(
  id: string,
  size: [string, string],
  fit: [string, string],
  extra: Partial<DashboardProductDetail['variants'][number]> = {}
): DashboardProductDetail['variants'][number] {
  return {
    id,
    name: `Black / ${size[1]} / ${fit[1]}`,
    sku: `SKU-${id}`,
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
        optionValue: { valueCode: size[0], displayName: size[1] },
      },
      {
        option: { code: 'fit', name: 'Fit' },
        optionValue: { valueCode: fit[0], displayName: fit[1] },
      },
    ],
    ...extra,
  };
}

const SLIM: [string, string] = ['SLIM', 'Slim'];
const REGULAR: [string, string] = ['REGULAR', 'Regular'];

const detail: DashboardProductDetail = {
  id: 'p1',
  name: 'Classic Tee',
  slug: 'classic-tee',
  category: { id: 'c1', name: 'T-Shirts', slug: 't-shirts' },
  prices: [{ amount: 5000, currency: 'NGN' }],
  productImageRoles: [],
  resolvedBasePrice: 5000,
  resolvedCurrency: 'NGN',
  images: [],
  variants: [
    makeVariant('v-m-slim', ['M', 'M'], SLIM),
    makeVariant('v-m-regular', ['M', 'M'], REGULAR),
    makeVariant('v-l-slim', ['L', 'L'], SLIM, { inStock: false, availableQuantity: 0 }),
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ProductDetailPage />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  clearCart();
  detailMock.mockResolvedValue(detail);
  listMock.mockResolvedValue([]);
});

describe('product page with a third option (TTW-297)', () => {
  it('shows one distinct row per variant, named by its size and its other options', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Classic Tee', level: 1 });

    expect(screen.getByLabelText('Quantity for M · Slim')).toBeInTheDocument();
    expect(screen.getByLabelText('Quantity for M · Regular')).toBeInTheDocument();
    expect(screen.getByLabelText('Quantity for L · Slim')).toBeInTheDocument();
  });

  it('does not call a product without any price out of stock (TTW-361)', async () => {
    detailMock.mockResolvedValue({
      ...detail,
      prices: [],
      resolvedBasePrice: null,
      variants: [makeVariant('v1', ['M', 'M'], SLIM, { resolvedPrice: null })],
    });
    renderPage();
    await screen.findByRole('heading', { name: 'Classic Tee', level: 1 });

    expect(screen.getByTestId('stock-status')).toHaveTextContent('Unavailable');
    expect(screen.queryByText(/out of stock/i)).not.toBeInTheDocument();
  });

  it('marks only the row without a price as unavailable (TTW-361)', async () => {
    detailMock.mockResolvedValue({
      ...detail,
      prices: [],
      resolvedBasePrice: null,
      variants: [
        makeVariant('v1', ['M', 'M'], SLIM),
        makeVariant('v2', ['M', 'M'], REGULAR, { resolvedPrice: null }),
      ],
    });
    renderPage();
    await screen.findByRole('heading', { name: 'Classic Tee', level: 1 });

    expect(screen.getByLabelText('Quantity for M · Slim')).toBeEnabled();
    expect(screen.getByLabelText('Quantity for M · Regular')).toBeDisabled();
    expect(screen.getByText('M · Regular · Unavailable')).toBeInTheDocument();
    expect(screen.getByText('No price yet')).toBeInTheDocument();
    expect(screen.queryByText('NGN 0 each')).not.toBeInTheDocument();
  });

  it('still says which row is out of stock, with its full name', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Classic Tee', level: 1 });

    expect(screen.getByLabelText('Quantity for L · Slim')).toBeDisabled();
    expect(screen.getByText('L · Slim · Out of stock')).toBeInTheDocument();
  });

  it('adds to the cart the variant of the row that was chosen', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Classic Tee', level: 1 });

    fireEvent.change(screen.getByLabelText('Quantity for M · Regular'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));

    await screen.findByText(/2 items were added to your cart/i);
    const lines = getCart()?.lines ?? [];
    expect(lines.map((line) => [line.variantId, line.quantity])).toEqual([['v-m-regular', 2]]);
    expect(lines[0].optionSummary).toBe('Colour: Black • Size: M • Fit: Regular');
  });
});
