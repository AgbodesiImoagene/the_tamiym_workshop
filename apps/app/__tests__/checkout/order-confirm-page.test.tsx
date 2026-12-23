/**
 * TTW-037: the standard cart is cleared only once the backend reports the pending
 * order as paid.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import OrderConfirmPage from '@/app/orders/[id]/confirm/page';
import { addCartItem, getCart, setCartPendingOrder } from '@/lib/cart-store';
import { downloadOrderInvoice, getCustomerOrderDetail } from '@/lib/checkout';

jest.mock('next/navigation', () => ({
  useParams: () => ({ id: 'order-1' }),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock('@/components/customer-dashboard-shell', () => ({
  CustomerDashboardShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  formatCurrency: (amount: number, currency: string) => `${currency} ${amount}`,
}));

jest.mock('@/components/order-status-banner', () => ({
  OrderStatusBanner: ({ paymentStatus }: { paymentStatus: string }) => <h1>{paymentStatus}</h1>,
}));

jest.mock('@/lib/auth', () => ({
  authApi: {
    getMe: jest.fn().mockResolvedValue({ id: 'user-1', email: 'buyer@example.com' }),
  },
}));

jest.mock('@/lib/checkout', () => ({
  getCustomerOrderDetail: jest.fn(),
  initiateOrderPayment: jest.fn(),
  downloadOrderInvoice: jest.fn(),
}));

function orderDetail(paymentStatus: string, status: string, refunds: { status: string }[] = []) {
  return {
    refunds,
    id: 'order-1',
    status,
    paymentStatus,
    currency: 'NGN',
    totalAmount: 7000,
    items: [],
    paymentRetryEligible: false,
  };
}

function seedPendingCart() {
  addCartItem({
    productId: 'prod-1',
    productName: 'Classic Tee',
    variantId: 'var-1',
    variantName: 'Small / Red',
    optionSummary: 'Size: Small',
    quantity: 1,
    unitPrice: 5000,
    currency: 'NGN',
  });
  setCartPendingOrder('order-1');
}

let client: QueryClient;

function renderConfirm() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <OrderConfirmPage />
    </QueryClientProvider>
  );
}

// Fake timers make waitFor/findBy count their timeout in fake time (Testing Library
// advances it 50 ms per check), so a busy CPU cannot make them give up early (TTW-182).
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  window.localStorage.clear();
});

afterEach(() => {
  client?.clear();
  jest.useRealTimers();
});

describe('OrderConfirmPage cart clearing', () => {
  it('clears the cart when its pending order is paid', async () => {
    seedPendingCart();
    (getCustomerOrderDetail as jest.Mock).mockResolvedValue(orderDetail('SUCCEEDED', 'PAID'));

    renderConfirm();

    await screen.findByRole('heading', { name: 'SUCCEEDED' });
    await waitFor(() => expect(getCart()?.lines ?? []).toHaveLength(0));
  });

  it('keeps the cart while the payment is not settled', async () => {
    seedPendingCart();
    (getCustomerOrderDetail as jest.Mock).mockResolvedValue(
      orderDetail('FAILED', 'PENDING_PAYMENT')
    );

    renderConfirm();

    await screen.findByRole('heading', { name: 'FAILED' });
    expect(getCart()?.lines).toHaveLength(1);
    expect(getCart()?.pendingOrderId).toBe('order-1');
  });
});

describe('OrderConfirmPage status text and receipt (TTW-385)', () => {
  it('explains the order status in plain language', async () => {
    (getCustomerOrderDetail as jest.Mock).mockResolvedValue(orderDetail('SUCCEEDED', 'PAID'));

    renderConfirm();

    await screen.findByRole('heading', { name: 'SUCCEEDED' });
    expect(screen.getByText(/we have your payment/i)).toBeInTheDocument();
  });

  it('does not offer a receipt before the payment is confirmed', async () => {
    (getCustomerOrderDetail as jest.Mock).mockResolvedValue(
      orderDetail('PENDING', 'PENDING_PAYMENT')
    );

    renderConfirm();

    await screen.findByRole('heading', { name: 'PENDING' });
    expect(screen.queryByRole('button', { name: /download receipt/i })).not.toBeInTheDocument();
  });

  it('downloads the receipt of a paid order', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    (getCustomerOrderDetail as jest.Mock).mockResolvedValue(orderDetail('SUCCEEDED', 'PAID'));
    (downloadOrderInvoice as jest.Mock).mockResolvedValue(new Blob(['pdf']));
    URL.createObjectURL = jest.fn(() => 'blob:receipt');
    URL.revokeObjectURL = jest.fn();

    renderConfirm();

    await user.click(await screen.findByRole('button', { name: /download receipt/i }));

    await waitFor(() => expect(downloadOrderInvoice).toHaveBeenCalledWith('order-1'));
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('shows the reason when the receipt cannot be prepared', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    (getCustomerOrderDetail as jest.Mock).mockResolvedValue(orderDetail('SUCCEEDED', 'PAID'));
    (downloadOrderInvoice as jest.Mock).mockRejectedValue(new Error('Invoice unavailable'));

    renderConfirm();

    await user.click(await screen.findByRole('button', { name: /download receipt/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invoice unavailable');
  });

  it.each(['PENDING', 'PROCESSING', 'SUCCEEDED'])(
    'hides the receipt button when a %s refund exists and says why',
    async (refundStatus) => {
      (getCustomerOrderDetail as jest.Mock).mockResolvedValue(
        orderDetail('SUCCEEDED', 'PAID', [{ status: refundStatus }])
      );

      renderConfirm();

      await screen.findByRole('heading', { name: 'SUCCEEDED' });
      expect(screen.queryByRole('button', { name: /download receipt/i })).not.toBeInTheDocument();
      expect(screen.getByText(/receipt is not available for refunded orders/i)).toBeInTheDocument();
    }
  );

  it('still offers the receipt when the only refund failed', async () => {
    (getCustomerOrderDetail as jest.Mock).mockResolvedValue(
      orderDetail('SUCCEEDED', 'PAID', [{ status: 'FAILED' }])
    );

    renderConfirm();

    expect(await screen.findByRole('button', { name: /download receipt/i })).toBeInTheDocument();
  });
});
