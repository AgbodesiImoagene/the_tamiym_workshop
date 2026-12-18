/** TTW-342: client calls of account deletion. The rules themselves are covered by the API tests. */
import { apiClient } from '@/lib/api';
import {
  deleteAccount,
  erasureNote,
  getDeletedAccounts,
  restoreAccount,
} from '@/lib/account-deletion';

jest.mock('@/lib/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));

const api = apiClient as unknown as { get: jest.Mock; post: jest.Mock };

beforeEach(() => jest.clearAllMocks());

describe('account deletion client', () => {
  it('sends the reason in the body, never in the address', async () => {
    await deleteAccount('usr 1', 'Fraud confirmed by support');
    expect(api.post).toHaveBeenCalledWith('/admin/users/usr%201/delete', {
      reason: 'Fraud confirmed by support',
    });
  });

  it('restores an account', async () => {
    await restoreAccount('usr 1');
    expect(api.post).toHaveBeenCalledWith('/admin/users/usr%201/restore', {});
  });

  it('reads one page of deleted accounts, with the search', async () => {
    await getDeletedAccounts({ page: 2, q: '  ada ' });
    expect(api.get).toHaveBeenCalledWith('/admin/users/deleted?page=2&limit=10&q=ada');
  });

  it('says why an erasure is late, and nothing when it is not', () => {
    expect(erasureNote(null)).toBeNull();
    expect(erasureNote('OPEN_BUSINESS')).toBe('Erasure waits: open business or money owed');
    expect(erasureNote('LEGAL_HOLD')).toBe('Erasure waits: legal hold');
    expect(erasureNote('ERASURE_FAILED')).toBe('Erasure failed, it will be retried');
  });
});
