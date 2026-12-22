/**
 * TTW-367: the call behind the admin "Refunds" page. `GET /admin/refunds` filters and pages on the
 * server; the page sends only the filters that are set.
 */
import { apiClient } from '@/lib/api';
import { ADMIN_REFUNDS_PAGE_SIZE, getAdminRefundsPage } from '@/lib/dashboard';

jest.mock('@/lib/api', () => ({
  apiClient: { get: jest.fn() },
}));

const api = apiClient as unknown as { get: jest.Mock };

beforeEach(() => jest.clearAllMocks());

describe('getAdminRefundsPage', () => {
  it('asks for the first page with the shared page size when nothing is set', async () => {
    api.get.mockResolvedValue({ items: [] });
    await getAdminRefundsPage({});
    expect(api.get).toHaveBeenCalledWith(`/admin/refunds?limit=${ADMIN_REFUNDS_PAGE_SIZE}`);
  });

  it('sends the page, the status and the search, and leaves out what is not set', async () => {
    api.get.mockResolvedValue({ items: [] });
    await getAdminRefundsPage({ page: 3, status: 'open', q: 'a@b.c' });
    const url = api.get.mock.calls[0][0] as string;
    const params = new URLSearchParams(url.split('?')[1]);
    expect(url.startsWith('/admin/refunds?')).toBe(true);
    expect(params.get('page')).toBe('3');
    expect(params.get('status')).toBe('open');
    expect(params.get('q')).toBe('a@b.c');
    expect(params.get('limit')).toBe(String(ADMIN_REFUNDS_PAGE_SIZE));
  });
});
