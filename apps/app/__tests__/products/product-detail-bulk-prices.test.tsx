/**
 * TTW-277: the product page shows the bulk prices of the chosen colour. Display only: they
 * change neither the headline price nor the cart.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProductDetailPage from '@/app/dashboard/products/[id]/page';
import { clearCart, getCart } from '@/lib/cart-store';
import {
  getDashboardProductDetail,
  getDashboardProducts,
  type BulkPricingTier,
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

const tier = (
  minQuantity: number,
  maxQuantity: number | null,
  pricePerUnit: number
): BulkPricingTier => ({ minQuantity, maxQuantity, pricePerUnit, currency: 'NGN' });

function makeVariant(
  id: string,
  colour: string,
  size: string,
  bulkPricingTiers: BulkPricingTier[] = []
): DashboardProductDetail['variants'][number] {
  return {
    id,
    name: `${colour} ${size}`,
    sku: `SKU-${id}`,
    isAvailable: true,
    inStock: true,
    availableQuantity: null,
    resolvedPrice: 5000,
    resolvedCurrency: 'NGN',
    optionValues: [
      {
        option: { code: 'color', name: 'Colour' },
        optionValue: { valueCode: colour.toUpperCase(), displayName: colour },
      },
      {
        option: { code: 'size', name: 'Size' },
        optionValue: { valueCode: size, displayName: size },
      },
    ],
    bulkPricingTiers,
  };
}

const detail: DashboardProductDetail = {
  id: 'p1',
  name: 'Classic Tee',
  slug: 'classic-tee',
  prices: [],
  productImageRoles: [],
  resolvedBasePrice: 5000,
  resolvedCurrency: 'NGN',
  images: [],
  bulkPricingTiers: [tier(10, 24, 4000), tier(25, null, 3500)],
  variants: [
    makeVariant('v-n-s', 'Navy', 'S'),
    makeVariant('v-n-m', 'Navy', 'M'),
    makeVariant('v-w-s', 'White', 'S'),
    makeVariant('v-w-xl', 'White', 'XL', [tier(5, null, 4200)]),
  ],
};

async function openPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ProductDetailPage />
    </QueryClientProvider>
  );
  await screen.findByRole('heading', { name: 'Classic Tee', level: 1 });
}

const section = () => screen.getByRole('region', { name: 'Bulk prices' });
const rows = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
    );

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.clear();
  clearCart();
  detailMock.mockResolvedValue(detail);
  listMock.mockResolvedValue([]);
});

describe('product page bulk prices (TTW-277)', () => {
  it('lists the quantity ranges and prices of the chosen colour', async () => {
    await openPage();

    const table = within(section()).getByRole('table', { name: 'Bulk prices for every size' });
    expect(within(table).getByRole('columnheader', { name: 'Total quantity' })).toBeVisible();
    expect(within(table).getByRole('columnheader', { name: 'Price each' })).toBeVisible();
    expect(rows(table)).toEqual([
      ['10–24', 'NGN 4000'],
      ['25 or more', 'NGN 3500'],
    ]);
    expect(section()).toHaveTextContent(
      'Prices for every size count the total quantity of this product across colours and sizes. Prices for a named size count that size only. Extra charges may apply; the final price is calculated at checkout.'
    );
  });

  it('follows the colour, with one named table per set of prices', async () => {
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'White' }));

    expect(within(section()).getAllByRole('table')).toHaveLength(2);
    expect(rows(within(section()).getByRole('table', { name: 'Size S' }))).toEqual([
      ['10–24', 'NGN 4000'],
      ['25 or more', 'NGN 3500'],
    ]);
    expect(rows(within(section()).getByRole('table', { name: 'Size XL' }))).toEqual([
      ['5 or more', 'NGN 4200'],
    ]);
  });

  it('shows the product prices of a product that cannot be ordered yet', async () => {
    detailMock.mockResolvedValue({ ...detail, variants: [] });
    await openPage();

    expect(rows(within(section()).getByRole('table'))).toHaveLength(2);
  });

  it('shows nothing without bulk prices', async () => {
    detailMock.mockResolvedValue({
      ...detail,
      bulkPricingTiers: [],
      variants: [makeVariant('v-n-s', 'Navy', 'S')],
    });
    await openPage();

    expect(screen.queryByText('Bulk prices')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('changes neither the headline price nor the cart line', async () => {
    await openPage();
    fireEvent.change(screen.getByLabelText('Quantity for S'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to cart' }));

    expect(screen.getByTestId('product-price')).toHaveTextContent('NGN 5000');
    expect(getCart()?.lines).toMatchObject([{ variantId: 'v-n-s', quantity: 30, unitPrice: 5000 }]);
  });
});
