/** TTW-393: My Designs shows the verdict panel on each card, and an explicit error state. */
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DashboardDesignPage from '@/app/dashboard/design/page';
import { getMyDesignsPage } from '@/lib/designs';
import { getDashboardProducts } from '@/lib/products';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('next/image', () => ({ __esModule: true, default: () => null }));
jest.mock('@/lib/current-user', () => ({ useCurrentUser: () => ({ user: { id: 'u1' } }) }));
jest.mock('@/lib/products', () => ({ getDashboardProducts: jest.fn() }));
jest.mock('@/lib/designs', () => ({
  ...jest.requireActual('@/lib/designs'),
  getMyDesignsPage: jest.fn(),
  deleteDesign: jest.fn(),
  duplicateDesign: jest.fn(),
}));

const design = (over: object) => ({
  id: 'd1',
  productId: 'p1',
  name: 'Rejected tee',
  moderationStatus: 'REJECTED',
  thumbnailUrl: null,
  product: { id: 'p1', name: 'Tee', slug: 'tee' },
  moderation: null,
  ...over,
});

function page() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <DashboardDesignPage />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  (getDashboardProducts as jest.Mock).mockResolvedValue([]);
});

describe('My Designs page', () => {
  it('shows the reason and the Appeal button on a rejected design', async () => {
    (getMyDesignsPage as jest.Mock).mockResolvedValue({
      items: [
        design({
          moderation: {
            decisionId: 'dec1',
            outcome: 'REJECTED',
            customerExplanation: 'Your content was rejected under our content policy.',
            decidedAt: '2026-12-20T10:00:00.000Z',
            appealableUntil: '2027-01-03T10:00:00.000Z',
            canAppeal: true,
            appeal: null,
          },
        }),
        design({ id: 'd2', name: 'Fine tee', moderationStatus: 'APPROVED' }),
      ],
      total: 2,
      page: 1,
      limit: 12,
      totalPages: 1,
    });
    page();
    expect(await screen.findByText(/rejected under our content policy/i)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Appeal' })).toHaveLength(1);
  });

  it('says so when the designs cannot be loaded, with a way to retry', async () => {
    (getMyDesignsPage as jest.Mock).mockRejectedValue({ statusCode: 500, message: 'boom' });
    page();
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not load your designs/i);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });

  it('says so when the designs are not allowed (403)', async () => {
    (getMyDesignsPage as jest.Mock).mockRejectedValue({ statusCode: 403, message: 'Forbidden' });
    page();
    expect(await screen.findByRole('alert')).toHaveTextContent(/not allowed/i);
  });

  it('asks to sign in again when the session ended', async () => {
    (getMyDesignsPage as jest.Mock).mockRejectedValue({ statusCode: 401, message: 'Unauthorized' });
    page();
    expect(await screen.findByRole('alert')).toHaveTextContent(/sign in again/i);
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/auth/login');
  });
});
