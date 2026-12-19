/**
 * TTW-307: the product list can be searched by name.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DashboardProductsPage from '@/app/dashboard/products/page';
import { getDashboardCategories, getDashboardProductsPage } from '@/lib/products';

jest.mock('@/lib/current-user', () => ({ useCurrentUser: () => ({ user: { id: 'u1' } }) }));
jest.mock('@/components/product-card', () => ({
  ProductCard: ({ product }: { product: { name: string } }) => <article>{product.name}</article>,
}));
jest.mock('@/lib/products', () => ({
  getDashboardCategories: jest.fn(),
  getDashboardProductsPage: jest.fn(),
}));

function asPage<T>(items: T[]) {
  return { items, total: items.length, page: 1, limit: 12, totalPages: 1 };
}

const productsMock = jest.mocked(getDashboardProductsPage);
const categoriesMock = jest.mocked(getDashboardCategories);

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DashboardProductsPage />
    </QueryClientProvider>
  );
}

const lastCall = () => productsMock.mock.calls[productsMock.mock.calls.length - 1][0];

describe('Product list search', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    categoriesMock.mockResolvedValue([{ id: 'c1', name: 'Apparel', slug: 'apparel' }]);
    productsMock.mockResolvedValue(asPage([{ id: 'p1', name: 'Campus Hoodie' }]) as never);
  });

  it('waits for a pause in typing, then searches from page 1', async () => {
    jest.useFakeTimers();
    try {
      renderPage();
      const box = screen.getByRole('searchbox', { name: 'Search products' });
      fireEvent.change(box, { target: { value: 'hoo' } });
      fireEvent.change(box, { target: { value: 'hoodie' } });
      expect(productsMock.mock.calls.every(([p]) => !p?.nameContains)).toBe(true);

      await act(async () => {
        jest.advanceTimersByTime(400);
      });
      await waitFor(() => expect(lastCall()).toMatchObject({ nameContains: 'hoodie', page: 1 }));
      expect(productsMock.mock.calls.filter(([p]) => p?.nameContains === 'hoo')).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('says nothing matched and clears the search, without the preview cards', async () => {
    renderPage();
    await screen.findByText('Campus Hoodie');
    productsMock.mockResolvedValue(asPage([]) as never);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search products' }), {
      target: { value: 'zzz' },
    });

    expect(await screen.findByText('No products match "zzz".')).toBeInTheDocument();
    expect(screen.queryByText(/Preview/)).not.toBeInTheDocument();

    productsMock.mockResolvedValue(asPage([{ id: 'p1', name: 'Campus Hoodie' }]) as never);
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByRole('searchbox', { name: 'Search products' })).toHaveValue('');
    expect(await screen.findByText('Campus Hoodie')).toBeInTheDocument();
    expect(lastCall()?.nameContains).toBeUndefined();
  });
});
