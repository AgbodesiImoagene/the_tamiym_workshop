/**
 * TTW-253: the order history shows no stand-in picture; a card says the image is not
 * available when there is none. TTW-308: a card shows the photo of its first item.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import DashboardOrdersPage from '@/app/dashboard/orders/page';
import { getCustomerOrders } from '@/lib/dashboard';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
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

jest.mock('@/lib/dashboard', () => ({
  getCustomerOrders: jest.fn(),
}));

function order(id: string, name: string, imageUrl?: string | null) {
  return {
    id,
    status: 'PAID',
    paymentStatus: 'PAID',
    totalAmount: 5000,
    currency: 'NGN',
    createdAt: '2026-11-01T10:00:00.000Z',
    items: [
      {
        id: `${id}-item`,
        quantity: 1,
        productNameSnapshot: name,
        variantDisplaySnapshot: 'Black / S',
        snapshotSource: 'ORDER',
        unitFinalPrice: 5000,
        ...(imageUrl !== undefined ? { imageUrl } : {}),
      },
    ],
  };
}

describe('order history page', () => {
  it('says the image is not available, with no stand-in picture, on each order', async () => {
    jest
      .mocked(getCustomerOrders)
      .mockResolvedValue([order('o1', 'Classic Tee'), order('o2', 'Workshop Hoodie')] as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={client}>
        <DashboardOrdersPage />
      </QueryClientProvider>
    );

    await screen.findByText('Classic Tee');
    expect(screen.getAllByText('Image not available')).toHaveLength(2);
    expect(container.querySelector('img[src*="product-fallback"]')).toBeNull();
  });

  it('shows the photo of the first item, and the tile only where there is none (TTW-308)', async () => {
    jest
      .mocked(getCustomerOrders)
      .mockResolvedValue([
        order('o1', 'Classic Tee', 'https://cdn.example.com/tee.webp'),
        order('o2', 'Workshop Hoodie', null),
      ] as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <DashboardOrdersPage />
      </QueryClientProvider>
    );

    await screen.findByText('Classic Tee');
    expect(screen.getByAltText('Classic Tee, Black / S')).toBeInTheDocument();
    expect(screen.getAllByText('Image not available')).toHaveLength(1);
  });

  it('falls back to the tile when the picture cannot load (TTW-308)', async () => {
    jest
      .mocked(getCustomerOrders)
      .mockResolvedValue([order('o1', 'Classic Tee', 'https://cdn.example.com/bad.webp')] as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <DashboardOrdersPage />
      </QueryClientProvider>
    );

    fireEvent.error(await screen.findByAltText('Classic Tee, Black / S'));
    expect(await screen.findByText('Image not available')).toBeInTheDocument();
  });
});
