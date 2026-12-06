/**
 * TTW-316: client calls for the admin invitation routes documented in TTW-315
 * (POST/GET /admin/admin-invitations, DELETE /admin/admin-invitations/:id).
 * `apiClient` is mocked: these tests pin the method, path and body the page sends.
 * The routes themselves are covered by the TTW-315 API tests.
 */
import { apiClient } from '@/lib/api';
import { createAdminInvitation, getAdminInvitations, revokeAdminInvitation } from '@/lib/dashboard';

jest.mock('@/lib/api', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

const api = apiClient as unknown as {
  get: jest.Mock;
  post: jest.Mock;
  delete: jest.Mock;
};

beforeEach(() => jest.clearAllMocks());

describe('admin invitation client', () => {
  it('creates an invitation with POST /admin/admin-invitations and the five fields', async () => {
    api.post.mockResolvedValue({ id: 'inv_1' });
    const input = {
      email: 'new.admin@example.com',
      firstName: 'New',
      lastName: 'Admin',
      reason: 'Joins the support team',
      adminRoleId: 'role-1',
    };
    await createAdminInvitation(input);
    expect(api.post).toHaveBeenCalledWith('/admin/admin-invitations', input);
  });

  it('lists pending invitations with GET /admin/admin-invitations', async () => {
    api.get.mockResolvedValue([]);
    await expect(getAdminInvitations()).resolves.toEqual([]);
    expect(api.get).toHaveBeenCalledWith('/admin/admin-invitations');
  });

  it('revokes with DELETE /admin/admin-invitations/:id, encoding the id', async () => {
    api.delete.mockResolvedValue(undefined);
    await revokeAdminInvitation('inv/1');
    expect(api.delete).toHaveBeenCalledWith('/admin/admin-invitations/inv%2F1');
  });
});
