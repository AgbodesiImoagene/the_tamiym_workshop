/**
 * TTW-277: the product page shows the like count and lets the signed-in user like the
 * product or remove the like. The heart only ever shows what the server returned.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ProductDetailPage from '@/app/dashboard/products/[id]/page';
import {
  getDashboardProductDetail,
  getDashboardProducts,
  getProductLike,
  likeProduct,
  unlikeProduct,
  type DashboardProductDetail,
  type ProductLikeState,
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
  getProductLike: jest.fn(),
  likeProduct: jest.fn(),
  unlikeProduct: jest.fn(),
}));

const detailMock = jest.mocked(getDashboardProductDetail);
const listMock = jest.mocked(getDashboardProducts);
const readMock = jest.mocked(getProductLike);
const likeMock = jest.mocked(likeProduct);
const unlikeMock = jest.mocked(unlikeProduct);

const detail: DashboardProductDetail = {
  id: 'p1',
  name: 'Classic Tee',
  slug: 'classic-tee',
  category: { id: 'c1', name: 'T-Shirts', slug: 't-shirts' },
  prices: [],
  productImageRoles: [],
  resolvedBasePrice: 5000,
  resolvedCurrency: 'NGN',
  images: [],
  variants: [],
  likeCount: 12,
};

const state = (likedByMe: boolean, likeCount: number): ProductLikeState => ({
  productId: 'p1',
  likedByMe,
  likeCount,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

async function openPage(
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
) {
  const view = render(
    <QueryClientProvider client={client}>
      <ProductDetailPage />
    </QueryClientProvider>
  );
  await screen.findByRole('heading', { name: 'Classic Tee', level: 1 });
  return { client, view };
}

/** Lets React Query tell the page about an answer: it does so on a later timer. */
const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 30)));
const retryButton = () => screen.getByRole('button', { name: 'Try again' });

const heart = () => screen.getByRole('button', { name: 'Like this product' });
const pressed = (value: boolean) =>
  waitFor(() => expect(heart()).toHaveAttribute('aria-pressed', String(value)));

beforeEach(() => {
  jest.resetAllMocks();
  const { authApi } = jest.requireMock('@/lib/auth');
  authApi.getMe.mockResolvedValue({ id: 'user-1', email: 'buyer@example.com' });
  detailMock.mockResolvedValue(detail);
  listMock.mockResolvedValue([]);
  readMock.mockResolvedValue(state(false, 12));
  likeMock.mockResolvedValue(state(true, 13));
  unlikeMock.mockResolvedValue(state(false, 12));
});

describe('product page like count (TTW-277)', () => {
  it('shows the count and the pressed state the server returns', async () => {
    readMock.mockResolvedValue(state(true, 14));
    await openPage();

    await pressed(true);
    expect(heart()).toHaveTextContent('14');
    expect(heart()).toHaveAccessibleDescription('14 likes');
    expect(readMock).toHaveBeenCalledWith('p1');
  });

  it('writes "1 like" for a single like', async () => {
    readMock.mockResolvedValue(state(true, 1));
    await openPage();

    await pressed(true);
    expect(heart()).toHaveAccessibleDescription('1 like');
  });

  it('shows the count of the product while loading, without guessing the pressed state', async () => {
    readMock.mockReturnValue(new Promise(() => {}));
    await openPage();

    expect(heart()).toHaveTextContent('12');
    expect(heart()).toBeDisabled();
    expect(heart()).not.toHaveAttribute('aria-pressed');
    fireEvent.click(heart());
    expect(likeMock).not.toHaveBeenCalled();
  });

  it('shows no like button, and asks nothing, when the product has no like count', async () => {
    detailMock.mockResolvedValue({ ...detail, likeCount: undefined });
    await openPage();

    expect(screen.queryByRole('button', { name: 'Like this product' })).not.toBeInTheDocument();
    expect(readMock).not.toHaveBeenCalled();
  });
});

describe('liking a product (TTW-277)', () => {
  it('likes the product and shows the count the server answers', async () => {
    likeMock.mockResolvedValue(state(true, 20));
    await openPage();
    await pressed(false);

    fireEvent.click(heart());

    await pressed(true);
    expect(heart()).toHaveTextContent('20');
    expect(likeMock).toHaveBeenCalledWith('p1');
    expect(unlikeMock).not.toHaveBeenCalled();
  });

  it('removes the like', async () => {
    readMock.mockResolvedValue(state(true, 13));
    await openPage();
    await pressed(true);

    fireEvent.click(heart());

    await pressed(false);
    expect(heart()).toHaveTextContent('12');
    expect(unlikeMock).toHaveBeenCalledWith('p1');
    expect(likeMock).not.toHaveBeenCalled();
  });

  it('keeps the former state, and the focus, until the server answers', async () => {
    const write = deferred<ProductLikeState>();
    likeMock.mockReturnValue(write.promise);
    await openPage();
    await pressed(false);

    heart().focus();
    fireEvent.click(heart());

    await waitFor(() => expect(heart()).toHaveAttribute('aria-disabled', 'true'));
    expect(heart()).toHaveAttribute('aria-pressed', 'false');
    expect(heart()).toHaveTextContent('12');
    expect(heart()).not.toBeDisabled();
    expect(heart()).toHaveFocus();

    await act(async () => write.resolve(state(true, 13)));
    await pressed(true);
    expect(heart()).not.toHaveAttribute('aria-disabled');
  });

  it('sends one write for repeated presses', async () => {
    const write = deferred<ProductLikeState>();
    likeMock.mockReturnValue(write.promise);
    await openPage();
    await pressed(false);

    // Both before React draws again, then once more while the call runs.
    act(() => {
      heart().click();
      heart().click();
    });
    await waitFor(() => expect(heart()).toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(heart());
    await act(async () => write.resolve(state(true, 13)));

    await pressed(true);
    expect(likeMock).toHaveBeenCalledTimes(1);
    expect(unlikeMock).not.toHaveBeenCalled();
  });

  it('can be pressed again after the answer', async () => {
    await openPage();
    await pressed(false);

    fireEvent.click(heart());
    await pressed(true);
    fireEvent.click(heart());

    await pressed(false);
    expect(unlikeMock).toHaveBeenCalledTimes(1);
  });

  it('is not overwritten by a read that was still in flight', async () => {
    const { client } = await openPage();
    await pressed(false);
    const read = deferred<ProductLikeState>();
    readMock.mockReturnValue(read.promise);
    act(() => {
      void client.invalidateQueries({ queryKey: ['dashboard-product-like'] });
    });

    fireEvent.click(heart());
    await pressed(true);
    await act(async () => read.resolve(state(false, 12)));
    await settle();

    expect(heart()).toHaveAttribute('aria-pressed', 'true');
    expect(heart()).toHaveTextContent('13');
  });

  it('stays one write, and keeps its answer, after leaving the page and coming back', async () => {
    const write = deferred<ProductLikeState>();
    likeMock.mockReturnValue(write.promise);
    const { client, view } = await openPage();
    await pressed(false);
    fireEvent.click(heart());
    view.unmount();

    // Coming back reads the state again, while the write still runs.
    const read = deferred<ProductLikeState>();
    readMock.mockReturnValue(read.promise);
    await openPage(client);

    await waitFor(() => expect(heart()).toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(heart());
    expect(likeMock).toHaveBeenCalledTimes(1);

    await act(async () => write.resolve(state(true, 13)));
    await pressed(true);
    await act(async () => read.resolve(state(false, 12)));
    await settle();

    expect(heart()).toHaveAttribute('aria-pressed', 'true');
    expect(heart()).toHaveTextContent('13');
  });
});

describe('product like errors (TTW-277)', () => {
  it('says the like could not be loaded and loads it on "Try again"', async () => {
    readMock.mockRejectedValueOnce({ statusCode: 500, message: 'boom' });
    readMock.mockResolvedValue(state(true, 13));
    await openPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your like.');
    expect(heart()).toBeDisabled();
    expect(heart()).not.toHaveAttribute('aria-pressed');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await pressed(true);
    expect(screen.queryByText('We could not load your like.')).not.toBeInTheDocument();
  });

  it('keeps the former state when liking fails, and likes on "Try again"', async () => {
    likeMock.mockRejectedValueOnce({ statusCode: 500, message: 'boom' });
    await openPage();
    await pressed(false);

    fireEvent.click(heart());

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not save your like.');
    expect(heart()).toHaveAttribute('aria-pressed', 'false');
    expect(heart()).toHaveTextContent('12');

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await pressed(true);
    expect(likeMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('repeats the removal, not a like, when removing fails', async () => {
    readMock.mockResolvedValue(state(true, 13));
    unlikeMock.mockRejectedValueOnce({ statusCode: 500, message: 'boom' });
    await openPage();
    await pressed(true);

    fireEvent.click(heart());
    await screen.findByRole('alert');
    expect(heart()).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await pressed(false);
    expect(unlikeMock).toHaveBeenCalledTimes(2);
    expect(likeMock).not.toHaveBeenCalled();
  });
});

describe('product like errors, review follow-ups (TTW-277)', () => {
  it('moves the focus to the heart on "Try again" after a failed write', async () => {
    likeMock.mockRejectedValueOnce({ statusCode: 500, message: 'boom' });
    const write = deferred<ProductLikeState>();
    likeMock.mockReturnValue(write.promise);
    await openPage();
    await pressed(false);
    fireEvent.click(heart());
    await screen.findByRole('alert');

    retryButton().focus();
    fireEvent.click(retryButton());

    await waitFor(() => expect(heart()).toHaveAttribute('aria-disabled', 'true'));
    expect(heart()).toHaveFocus();
    await act(async () => write.resolve(state(true, 13)));
    await pressed(true);
    expect(heart()).toHaveFocus();
  });

  it('keeps the focus while loading again, then gives it to the heart', async () => {
    readMock.mockRejectedValueOnce({ statusCode: 500, message: 'boom' });
    const read = deferred<ProductLikeState>();
    readMock.mockReturnValue(read.promise);
    await openPage();
    await screen.findByRole('alert');

    retryButton().focus();
    fireEvent.click(retryButton());
    await settle();

    expect(retryButton()).toHaveFocus();
    expect(retryButton()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(retryButton());
    expect(readMock).toHaveBeenCalledTimes(2);

    await act(async () => read.resolve(state(true, 13)));
    await pressed(true);
    await waitFor(() => expect(heart()).toHaveFocus());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('offers "Try again" again when loading fails twice', async () => {
    readMock.mockRejectedValue({ statusCode: 500, message: 'boom' });
    await openPage();
    await screen.findByRole('alert');

    retryButton().focus();
    fireEvent.click(retryButton());
    await settle();

    expect(readMock).toHaveBeenCalledTimes(2);
    expect(retryButton()).toHaveFocus();
    expect(retryButton()).not.toHaveAttribute('aria-disabled');
  });

  it('says a like could not be saved when the browser is offline', async () => {
    likeMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await openPage();
    await pressed(false);
    act(() => onlineManager.setOnline(false));
    try {
      fireEvent.click(heart());

      expect(await screen.findByRole('alert')).toHaveTextContent('We could not save your like.');
    } finally {
      act(() => onlineManager.setOnline(true));
    }
  });
});
