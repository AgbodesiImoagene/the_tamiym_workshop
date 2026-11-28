/**
 * TTW-278: once a quote is shown, every amount of the order summary comes from it. Before
 * that the summary shows the cart.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DashboardCheckoutPage from '@/app/dashboard/checkout/page';
import { addCartItem, type CartItem } from '@/lib/cart-store';
import { quoteOrder, type OrderQuote } from '@/lib/checkout';
import { getGeoLgas, getGeoStates } from '@/lib/geo';
import { getUserAddresses, upsertPrimaryAddress } from '@/lib/profile';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

jest.mock('@/components/customer-dashboard-shell', () => ({
  formatCurrency: (amount: number, currency: string) => `${currency} ${amount}`,
}));

jest.mock('@/lib/auth', () => ({
  authApi: {
    getMe: jest.fn().mockResolvedValue({ id: 'user-1', email: 'buyer@example.com' }),
  },
}));

jest.mock('@/lib/checkout', () => ({
  createOrder: jest.fn(),
  initiateOrderPayment: jest.fn(),
  quoteOrder: jest.fn(),
}));

jest.mock('@/lib/geo', () => ({
  ...jest.requireActual('@/lib/geo'),
  getGeoStates: jest.fn(),
  getGeoLgas: jest.fn(),
}));

jest.mock('@/lib/profile', () => ({
  getUserAddresses: jest.fn(),
  upsertPrimaryAddress: jest.fn(),
}));

const savedAddress = {
  id: 'addr-1',
  recipientName: 'Ada',
  phone: '+2348000000000',
  addressLine1: '1 Allen Avenue',
  addressLine2: null,
  city: 'Ikeja',
  state: 'Lagos',
  postalCode: null,
  country: 'Nigeria',
  isDefault: true,
};

function cartLine(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productId: 'prod-1',
    productName: 'Classic Tee',
    variantId: 'var-1',
    variantName: 'Medium / Navy',
    optionSummary: 'Size: Medium',
    quantity: 10,
    unitPrice: 6500,
    currency: 'NGN',
    imageUrl: null,
    ...overrides,
  };
}

function quoted(
  lineTotal: number,
  overrides: Partial<OrderQuote['items'][number]> = {}
): OrderQuote['items'][number] {
  return {
    variantId: 'var-1',
    designId: null,
    quantity: 10,
    unitFinalPrice: lineTotal / 10,
    lineTotal,
    ...overrides,
  };
}

/** 10 units at a bulk price of 6,000 instead of the cart price of 6,500. */
function bulkQuote(overrides: Partial<OrderQuote> = {}): OrderQuote {
  return {
    currency: 'NGN',
    subtotalAmount: 60000,
    discountAmount: 0,
    shippingFee: 2000,
    vatAmount: 4326,
    totalAmount: 62000,
    pricesIncludeVat: true,
    roundingAdjustment: 0,
    items: [quoted(60000)],
    ...overrides,
  };
}

function renderCheckout() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <DashboardCheckoutPage />
    </QueryClientProvider>
  );
}

async function reviewQuote() {
  await waitFor(() => expect(screen.getByLabelText('City')).toHaveValue('Ikeja'));
  fireEvent.click(screen.getByRole('button', { name: 'Review quote' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Place order and pay' })).toBeEnabled()
  );
}

async function quotedSummary(quote: OrderQuote = bulkQuote()) {
  jest.mocked(quoteOrder).mockResolvedValue(quote);
  renderCheckout();
  await reviewQuote();
}

/** The amount written next to a label of the summary. */
const amount = (label: string) =>
  screen.getByText(label, { exact: true }).parentElement?.lastElementChild?.textContent;
const lines = () => screen.getAllByTestId('summary-line');
const noRow = (label: string) =>
  expect(screen.queryByText(label, { exact: true })).not.toBeInTheDocument();

// Fake timers: waitFor counts its timeout in fake time, so a busy CPU cannot fail it (TTW-182).
beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  window.localStorage.clear();
  const { authApi } = jest.requireMock('@/lib/auth');
  authApi.getMe.mockResolvedValue({ id: 'user-1', email: 'buyer@example.com' });
  jest.mocked(getGeoStates).mockResolvedValue([{ code: 'LA', name: 'Lagos' }]);
  jest.mocked(getGeoLgas).mockResolvedValue([]);
  jest.mocked(getUserAddresses).mockResolvedValue([savedAddress]);
  jest.mocked(upsertPrimaryAddress).mockResolvedValue(savedAddress);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('checkout summary before the quote (TTW-278)', () => {
  it('shows the cart amounts', async () => {
    addCartItem(cartLine());
    renderCheckout();

    await waitFor(() => expect(lines()).toHaveLength(1));
    expect(within(lines()[0]).getByText('NGN 65000')).toBeInTheDocument();
    expect(amount('Items subtotal')).toBe('NGN 65000');
    expect(amount('Shipping')).toBe('Quote first');
    expect(amount('VAT')).toBe('Quote first');
    expect(amount('Total')).toBe('NGN 65000');
    noRow('Discount');
    noRow('Rounding');
  });
});

describe('checkout summary after the quote (TTW-278)', () => {
  it('shows the quoted line, subtotal, shipping, VAT and total', async () => {
    addCartItem(cartLine());
    await quotedSummary();

    expect(within(lines()[0]).getByText('NGN 60000')).toBeInTheDocument();
    expect(amount('Items subtotal')).toBe('NGN 60000');
    expect(amount('Shipping')).toBe('NGN 2000');
    expect(amount('VAT (included)')).toBe('NGN 4326');
    expect(amount('Total')).toBe('NGN 62000');
    expect(screen.queryByText('NGN 65000')).not.toBeInTheDocument();
  });

  it('matches each line to its variant and design, whatever the order', async () => {
    addCartItem(cartLine({ designId: 'des-1', designName: 'Logo A' }));
    addCartItem(cartLine({ designId: 'des-2', designName: 'Logo B' }));
    addCartItem(cartLine({ variantId: 'var-2', variantName: 'Large / White' }));
    await quotedSummary(
      bulkQuote({
        items: [
          quoted(63000, { variantId: 'var-2' }),
          quoted(62000, { designId: 'des-2' }),
          quoted(61000, { designId: 'des-1' }),
        ],
      })
    );

    expect(lines()[0]).toHaveTextContent('Logo A');
    expect(lines()[0]).toHaveTextContent('NGN 61000');
    expect(lines()[1]).toHaveTextContent('Logo B');
    expect(lines()[1]).toHaveTextContent('NGN 62000');
    expect(lines()[2]).toHaveTextContent('Large / White');
    expect(lines()[2]).toHaveTextContent('NGN 63000');
  });

  it('keeps the cart amount of a line the quote does not list', async () => {
    addCartItem(cartLine());
    await quotedSummary(bulkQuote({ items: [] }));

    expect(within(lines()[0]).getByText('NGN 65000')).toBeInTheDocument();
  });

  it('shows a discount, taken off', async () => {
    addCartItem(cartLine());
    await quotedSummary(bulkQuote({ discountAmount: 500 }));

    expect(amount('Discount')).toBe('−NGN 500');
  });

  it('shows no discount or rounding row when there is none', async () => {
    addCartItem(cartLine());
    await quotedSummary();

    noRow('Discount');
    noRow('Rounding');
  });

  it('says "VAT" when prices do not include it', async () => {
    addCartItem(cartLine());
    await quotedSummary(bulkQuote({ pricesIncludeVat: false }));

    expect(amount('VAT')).toBe('NGN 4326');
    noRow('VAT (included)');
  });

  it.each([
    [40, '+NGN 40'],
    [-45.5, '−NGN 45.5'],
  ])('shows a rounding of %p with its sign', async (roundingAdjustment, written) => {
    addCartItem(cartLine());
    await quotedSummary(bulkQuote({ roundingAdjustment }));

    expect(amount('Rounding')).toBe(written);
  });

  it('hides a rounding below one naira', async () => {
    addCartItem(cartLine());
    await quotedSummary(bulkQuote({ roundingAdjustment: -0.4 }));

    noRow('Rounding');
  });

  it('goes back to the cart amounts when the address changes', async () => {
    addCartItem(cartLine());
    await quotedSummary(bulkQuote({ discountAmount: 500, roundingAdjustment: 40 }));

    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Lekki' } });

    expect(within(lines()[0]).getByText('NGN 65000')).toBeInTheDocument();
    expect(amount('Items subtotal')).toBe('NGN 65000');
    expect(amount('VAT')).toBe('Quote first');
    expect(amount('Total')).toBe('NGN 65000');
    noRow('Discount');
    noRow('Rounding');
  });
});
