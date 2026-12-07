/**
 * TTW-318: client calls behind the Admin team tabs. `apiClient` is mocked: these tests pin the
 * method and query string the page sends. The routes are covered by the API tests.
 */
import { apiClient } from '@/lib/api';
import { deleteAdminAccount, getAdminInvitationsPage, getAdminsPage } from '@/lib/dashboard';

jest.mock('@/lib/api', () => ({
  apiClient: { get: jest.fn(), delete: jest.fn() },
}));

const api = apiClient as unknown as { get: jest.Mock; delete: jest.Mock };

beforeEach(() => jest.clearAllMocks());

describe('getAdminsPage', () => {
  it('asks GET /admin/users/admins for one page of 10', async () => {
    api.get.mockResolvedValue({ items: [], total: 0, page: 1, limit: 10, totalPages: 1 });
    await getAdminsPage({ page: 1 });
    expect(api.get).toHaveBeenCalledWith('/admin/users/admins?page=1&limit=10');
  });

  it('sends the trimmed search and the status, and leaves a blank search out', async () => {
    api.get.mockResolvedValue({});
    await getAdminsPage({ page: 3, q: '  ada ', status: 'SUSPENDED' });
    expect(api.get).toHaveBeenCalledWith(
      '/admin/users/admins?page=3&limit=10&q=ada&status=SUSPENDED'
    );
    await getAdminsPage({ page: 1, q: '   ' });
    expect(api.get).toHaveBeenLastCalledWith('/admin/users/admins?page=1&limit=10');
  });

  it('encodes the search', async () => {
    api.get.mockResolvedValue({});
    await getAdminsPage({ page: 1, q: 'a&b=c' });
    expect(api.get).toHaveBeenCalledWith('/admin/users/admins?page=1&limit=10&q=a%26b%3Dc');
  });
});

describe('getAdminInvitationsPage', () => {
  it('asks GET /admin/admin-invitations/page, with the status and search when given', async () => {
    api.get.mockResolvedValue({});
    await getAdminInvitationsPage({ page: 2, q: 'nia', status: 'EXPIRED' });
    expect(api.get).toHaveBeenCalledWith(
      '/admin/admin-invitations/page?page=2&limit=10&q=nia&status=EXPIRED'
    );
    await getAdminInvitationsPage({ page: 1 });
    expect(api.get).toHaveBeenLastCalledWith('/admin/admin-invitations/page?page=1&limit=10');
  });

  it('can ask for a single row, to count pending invitations from `total`', async () => {
    api.get.mockResolvedValue({});
    await getAdminInvitationsPage({ page: 1, limit: 1, status: 'PENDING' });
    expect(api.get).toHaveBeenCalledWith(
      '/admin/admin-invitations/page?page=1&limit=1&status=PENDING'
    );
  });
});

describe('deleteAdminAccount (TTW-320)', () => {
  it('asks DELETE /admin/users/admins/:id, never the role route', async () => {
    api.delete.mockResolvedValue({ deleted: true });
    await expect(deleteAdminAccount('adm 2')).resolves.toEqual({ deleted: true });
    expect(api.delete).toHaveBeenCalledWith('/admin/users/admins/adm%202');
  });
});
