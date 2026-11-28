/**
 * TTW-278, review follow-ups, with the real money formatter: the rows written in the summary
 * add up to the total, and a quote that arrives after a change is not shown.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DashboardCheckoutPage from '@/app/dashboard/checkout/page';
import { addCartItem, type CartItem } from '@/lib/cart-store';
import { quoteOrder, type OrderQuote } from '@/lib/checkout';
import { getGeoLgas, getGeoStates } from '@/lib/geo';
import { getUserAddresses, upsertPrimaryAddress } from '@/lib/profile';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/dashboard/checkout',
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
    quantity: 1,
    unitPrice: 5000,
    currency: 'NGN',
    imageUrl: null,
    ...overrides,
  };
}

function quote(
  lineTotals: number[],
  rest: Omit<OrderQuote, 'currency' | 'items' | 'subtotalAmount' | 'discountAmount'> &
    Partial<Pick<OrderQuote, 'subtotalAmount' | 'discountAmount'>>
): OrderQuote {
  return {
    currency: 'NGN',
    subtotalAmount: lineTotals.reduce((sum, value) => sum + value, 0),
    discountAmount: 0,
    items: lineTotals.map((lineTotal, index) => ({
      variantId: `var-${index + 1}`,
      designId: null,
      quantity: 1,
      unitFinalPrice: lineTotal,
      lineTotal,
    })),
    ...rest,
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

async function askForQuote() {
  await waitFor(() => expect(screen.getByLabelText('City')).toHaveValue('Ikeja'));
  fireEvent.click(screen.getByRole('button', { name: 'Review quote' }));
}

async function quotedSummary(value: OrderQuote) {
  jest.mocked(quoteOrder).mockResolvedValue(value);
  value.items.forEach((item) => addCartItem(cartLine({ variantId: item.variantId })));
  renderCheckout();
  await askForQuote();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Place order and pay' })).toBeEnabled()
  );
}

const written = (label: string) =>
  screen.queryByText(label, { exact: true })?.parentElement?.lastElementChild?.textContent;
const number = (text: string | null | undefined) =>
  text ? Number(text.replace('−', '-').replace(/[^0-9.-]/g, '')) : 0;
const lineAmounts = () =>
  screen.getAllByTestId('summary-line').map((line) => line.lastElementChild?.textContent);
const kobo = (value: number) => Math.round(value * 100);

/** What a customer gets when adding what is written. */
function expectWrittenRowsToAddUp({ vatIncluded }: { vatIncluded: boolean }) {
  expect(kobo(lineAmounts().reduce((sum, text) => sum + number(text), 0))).toBe(
    kobo(number(written('Items subtotal')))
  );
  const sum =
    number(written('Items subtotal')) +
    number(written('Discount')) +
    number(written('Shipping')) +
    (vatIncluded ? 0 : number(written('VAT'))) +
    number(written('Rounding'));
  expect(kobo(sum)).toBe(kobo(number(written('Total'))));
}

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

describe('checkout summary rows add up (TTW-278)', () => {
  it('writes the kobo of a VAT added on top', async () => {
    await quotedSummary(
      quote([4020], {
        shippingFee: 2000,
        vatAmount: 451.5,
        roundingAdjustment: 28.5,
        totalAmount: 6500,
        pricesIncludeVat: false,
      })
    );

    expect(written('VAT')).toBe('₦451.50');
    expect(written('Rounding')).toBe('+₦28.50');
    expectWrittenRowsToAddUp({ vatIncluded: false });
  });

  it.each([
    [4499.4, 0.6, '+₦0.60'],
    [4500.6, -0.6, '−₦0.60'],
  ])('writes a rounding below one naira on a price of %p', async (price, adjustment, row) => {
    await quotedSummary(
      quote([price], {
        shippingFee: 2000,
        vatAmount: 453.44,
        roundingAdjustment: adjustment,
        totalAmount: 6500,
        pricesIncludeVat: true,
      })
    );

    expect(written('Rounding')).toBe(row);
    expectWrittenRowsToAddUp({ vatIncluded: true });
  });

  it('writes the kobo of the lines, so that they add up to the subtotal', async () => {
    await quotedSummary(
      quote([100.5, 100.5], {
        shippingFee: 2000,
        vatAmount: 153.56,
        roundingAdjustment: -1,
        totalAmount: 2200,
        pricesIncludeVat: true,
      })
    );

    expect(lineAmounts()).toEqual(['₦100.50', '₦100.50']);
    expect(written('Items subtotal')).toBe('₦201.00');
    expectWrittenRowsToAddUp({ vatIncluded: true });
  });

  it('writes whole naira when only the included VAT has kobo', async () => {
    await quotedSummary(
      quote([60000], {
        shippingFee: 2000,
        vatAmount: 4325.58,
        roundingAdjustment: 0,
        totalAmount: 62000,
        pricesIncludeVat: true,
      })
    );

    expect(lineAmounts()).toEqual(['₦60,000']);
    expect(written('VAT (included)')).toBe('₦4,326');
    expect(written('Total')).toBe('₦62,000');
    expectWrittenRowsToAddUp({ vatIncluded: true });
  });
});

describe('checkout quote that arrives late (TTW-278)', () => {
  const answer = quote([60000], {
    shippingFee: 2000,
    vatAmount: 4325.58,
    totalAmount: 62000,
    pricesIncludeVat: true,
  });

  async function pendingQuote() {
    let resolve!: (value: OrderQuote) => void;
    jest.mocked(quoteOrder).mockReturnValue(new Promise((done) => (resolve = done)));
    addCartItem(cartLine());
    renderCheckout();
    await askForQuote();
    await waitFor(() => expect(quoteOrder).toHaveBeenCalledTimes(1));
    return () => act(async () => resolve(answer));
  }

  const expectNoQuote = async () => {
    await waitFor(() => expect(screen.getByRole('button', { name: 'Review quote' })).toBeEnabled());
    expect(written('Shipping')).toBe('Quote first');
    expect(screen.getByRole('button', { name: 'Place order and pay' })).toBeDisabled();
  };

  it('is not shown after the cart changed', async () => {
    const arrive = await pendingQuote();

    act(() => addCartItem(cartLine()));
    await arrive();

    await expectNoQuote();
    expect(lineAmounts()).toEqual(['₦10,000']);
  });

  it('is not shown after the address changed', async () => {
    const arrive = await pendingQuote();

    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Lekki' } });
    await arrive();

    await expectNoQuote();
  });

  it('is shown when nothing changed', async () => {
    const arrive = await pendingQuote();

    await arrive();

    await waitFor(() => expect(written('Total')).toBe('₦62,000'));
  });
});
