/**
 * TTW-280: each related product on the product page is the card of the product list:
 * photo, colours, name, size range, price line and badges.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import ProductDetailPage from '@/app/dashboard/products/[id]/page';
import {
  getDashboardProductDetail,
  getDashboardProducts,
  type DashboardProduct,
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

const category = { id: 'c1', name: 'T-Shirts', slug: 't-shirts' };

const detail: DashboardProductDetail = {
  id: 'p1',
  name: 'Classic Tee',
  slug: 'classic-tee',
  category,
  prices: [{ amount: 5000, currency: 'NGN' }],
  productImageRoles: [],
  images: [],
  variants: [],
};

const premium: DashboardProduct = {
  id: 'p2',
  name: 'Premium Tee',
  slug: 'premium-tee',
  category,
  prices: [{ amount: 7000, currency: 'NGN' }],
  productImageRoles: [{ image: { url: '/premium.png', altText: 'Premium tee front' } }],
  colors: [{ code: 'RED', name: 'Red', hex: '#ef2557' }],
  sizeRange: 'S-5XL',
  bulkTier: { minQuantity: 30, pricePerUnit: 6000 },
  isBestSeller: true,
  expressProduction: true,
};

const bare: DashboardProduct = {
  id: 'p3',
  name: 'Bare Tee',
  slug: 'bare-tee',
  category,
  prices: [],
  productImageRoles: [],
  colors: [],
  sizeRange: null,
  bulkTier: null,
};

function renderPage(products: DashboardProduct[]) {
  jest.mocked(getDashboardProductDetail).mockResolvedValue(detail);
  jest.mocked(getDashboardProducts).mockResolvedValue(products);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ProductDetailPage />
    </QueryClientProvider>
  );
}

async function relatedCard(name: string) {
  const region = await screen.findByRole('region', { name: /related products/i });
  const link = within(region).getByRole('link', { name: `View product: ${name}` });
  const card = link.closest('article');
  if (!card) throw new Error(`No card for ${name}`);
  return card;
}

describe('related product cards (TTW-280)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the photo of a related product', async () => {
    renderPage([premium]);
    const card = await relatedCard('Premium Tee');

    expect(within(card).getByRole('img', { name: 'Premium tee front' })).toHaveAttribute(
      'src',
      '/premium.png'
    );
    expect(within(card).queryByText('Image not available')).not.toBeInTheDocument();
  });

  it('says the image is not available, with no stand-in picture, when there is no photo', async () => {
    renderPage([bare]);
    const card = await relatedCard('Bare Tee');

    expect(within(card).getByText('Image not available')).toBeInTheDocument();
    expect(card.querySelector('img')).toBeNull();
  });

  it('shows the colours, size range, price line and badges of the product list card', async () => {
    renderPage([premium]);
    const card = await relatedCard('Premium Tee');

    expect(within(card).getByRole('img', { name: 'Red' })).toHaveStyle({
      backgroundColor: '#ef2557',
    });
    expect(within(card).getByText('S-5XL')).toBeInTheDocument();
    expect(within(card).getByText('NGN 6000 each for 30 items')).toBeInTheDocument();
    expect(within(card).getByText('No Minimum')).toBeInTheDocument();
    expect(within(card).getByText('Best Seller')).toBeInTheDocument();
    expect(within(card).getByText('2-Day Express Production Available')).toBeInTheDocument();
  });

  it('invents nothing for a product without colours, sizes, price or badges', async () => {
    renderPage([bare]);
    const card = await relatedCard('Bare Tee');

    expect(within(card).getByText('Quote on request')).toBeInTheDocument();
    expect(within(card).queryAllByTestId('product-colour')).toHaveLength(0);
    // No size range: the name stands alone on its line.
    expect(within(card).getByText('Bare Tee').parentElement?.children).toHaveLength(1);
    expect(within(card).queryByText('Best Seller')).not.toBeInTheDocument();
    expect(within(card).queryByText(/express production/i)).not.toBeInTheDocument();
  });

  it('makes the whole card one link to that product', async () => {
    renderPage([premium]);
    const card = await relatedCard('Premium Tee');

    const links = within(card).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/dashboard/products/p2');
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
  });

  it('hides the section when the related products cannot be read', async () => {
    jest.mocked(getDashboardProductDetail).mockResolvedValue(detail);
    jest.mocked(getDashboardProducts).mockRejectedValue(new Error('network'));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ProductDetailPage />
      </QueryClientProvider>
    );

    await screen.findByRole('heading', { name: 'Classic Tee', level: 1 });
    await waitFor(() => expect(getDashboardProducts).toHaveBeenCalled());
    // The failed read has settled: the section is not merely still loading.
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.queryByRole('region', { name: /related products/i })).not.toBeInTheDocument();
  });
});
