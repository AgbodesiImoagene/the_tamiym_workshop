/**
 * TTW-368: the call behind the refund detail page, and the two links between the list and the detail.
 * The list sends its own query string in `from`; the detail goes back to the list with it. The path is
 * fixed, so `from` is only ever a query string.
 */
import { apiClient } from '@/lib/api';
import { getAdminRefund } from '@/lib/dashboard';
import { refundDetailHref, refundsListHref } from '@/lib/refunds';

jest.mock('@/lib/api', () => ({
  apiClient: { get: jest.fn() },
}));

const api = apiClient as unknown as { get: jest.Mock };

beforeEach(() => jest.clearAllMocks());

describe('getAdminRefund', () => {
  it('asks for one refund by id', async () => {
    api.get.mockResolvedValue({ id: 'r1' });
    await getAdminRefund('r1');
    expect(api.get).toHaveBeenCalledWith('/admin/refunds/r1');
  });

  it('escapes the id so it cannot change the path', async () => {
    api.get.mockResolvedValue({});
    await getAdminRefund('a/b?c');
    expect(api.get).toHaveBeenCalledWith('/admin/refunds/a%2Fb%3Fc');
  });
});

describe('refundDetailHref', () => {
  it('opens the detail and remembers the list filters', () => {
    expect(refundDetailHref('r1', 'status=open&page=2')).toBe(
      '/admin/refunds/r1?from=status%3Dopen%26page%3D2'
    );
  });

  it('adds nothing when the list has no filter', () => {
    expect(refundDetailHref('r1', '')).toBe('/admin/refunds/r1');
  });
});

describe('refundsListHref', () => {
  it('goes back to the list with its filters', () => {
    expect(refundsListHref('status=open&page=2')).toBe('/admin/refunds?status=open&page=2');
  });

  it('goes to the plain list without a filter', () => {
    expect(refundsListHref(null)).toBe('/admin/refunds');
    expect(refundsListHref('')).toBe('/admin/refunds');
  });

  it('keeps only a query string: no other address can be smuggled in', () => {
    expect(refundsListHref('//evil.example/x')).toBe('/admin/refunds?%2F%2Fevil.example%2Fx=');
    expect(refundsListHref('status=open#frag')).toBe('/admin/refunds?status=open%23frag');
    expect(refundsListHref('a'.repeat(600))).toBe('/admin/refunds');
  });
});
