/**
 * TTW-367: the call behind the admin "Refunds" page. `GET /admin/refunds` filters and pages on the
 * server; the page sends only the filters that are set.
 */
import { apiClient } from '@/lib/api';
import { ADMIN_REFUNDS_PAGE_SIZE, getAdminRefundsPage } from '@/lib/dashboard';
import {
  refundDayParam,
  refundRangeError,
  refundReasonCodeOptions,
  refundReasonCodeParam,
  refundReasonLabel,
  refundStatusFilters,
  refundStatusParam,
} from '@/lib/refunds';
import { RefundReasonCode, RefundStatus } from '@tamiym/types';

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

/** TTW-371: the period filter. */
describe('refund date range', () => {
  it('sends from and to when they are set', async () => {
    api.get.mockResolvedValue({ items: [] });
    await getAdminRefundsPage({ from: '2026-03-10', to: '2026-03-12' });
    const params = new URLSearchParams((api.get.mock.calls[0][0] as string).split('?')[1]);
    expect(params.get('from')).toBe('2026-03-10');
    expect(params.get('to')).toBe('2026-03-12');
  });

  it('keeps only a real day written YYYY-MM-DD from the address', () => {
    expect(refundDayParam('2026-03-10')).toBe('2026-03-10');
    expect(refundDayParam('2026-02-30')).toBeUndefined();
    expect(refundDayParam('2026-3-1')).toBeUndefined();
    expect(refundDayParam('yesterday')).toBeUndefined();
    expect(refundDayParam('2026-03-10T10:00:00Z')).toBeUndefined();
    // The API refuses years outside 2000 to 2100: the page must not send them.
    expect(refundDayParam('0000-01-01')).toBeUndefined();
    expect(refundDayParam('1999-12-31')).toBeUndefined();
    expect(refundDayParam('2101-01-01')).toBeUndefined();
    expect(refundDayParam('2000-01-01')).toBe('2000-01-01');
    expect(refundDayParam('2100-12-31')).toBe('2100-12-31');
    expect(refundDayParam('')).toBeUndefined();
    expect(refundDayParam(null)).toBeUndefined();
  });

  it('tells when the start day is after the end day, and only then', () => {
    expect(refundRangeError('2026-03-11', '2026-03-10')).toMatch(/on or before/);
    expect(refundRangeError('2026-03-10', '2026-03-10')).toBeNull();
    expect(refundRangeError('2026-03-10', undefined)).toBeNull();
    expect(refundRangeError(undefined, '2026-03-10')).toBeNull();
    expect(refundRangeError(undefined, undefined)).toBeNull();
  });
});

/** TTW-369: the reason filter. */
describe('refund reason filter', () => {
  it('sends the reason code when it is set', async () => {
    api.get.mockResolvedValue({ items: [] });
    await getAdminRefundsPage({ reasonCode: 'ADMIN_GOODWILL' });
    const params = new URLSearchParams((api.get.mock.calls[0][0] as string).split('?')[1]);
    expect(params.get('reasonCode')).toBe('ADMIN_GOODWILL');
  });

  it('every code the API knows has a readable label and is offered in the filter', () => {
    const codes = Object.values(RefundReasonCode);
    expect(codes.length).toBeGreaterThan(0);
    expect(
      refundReasonCodeOptions()
        .map((o) => o.code)
        .sort()
    ).toEqual([...codes].sort());
    for (const code of codes) {
      expect(refundReasonLabel(code)).not.toBe(code);
    }
  });

  it('keeps a known reason code from the address and drops anything else', () => {
    expect(refundReasonCodeParam('ADMIN_GOODWILL')).toBe('ADMIN_GOODWILL');
    expect(refundReasonCodeParam('admin_goodwill')).toBeUndefined();
    expect(refundReasonCodeParam('MADE_UP')).toBeUndefined();
    expect(refundReasonCodeParam('')).toBeUndefined();
    expect(refundReasonCodeParam(null)).toBeUndefined();
  });
});

/** TTW-370: the "Stuck" choice of the status filter. */
describe('refund status filter', () => {
  it('offers every refund status, the in-flight group and the stuck group', () => {
    const values = refundStatusFilters().map((o) => o.value);
    expect(values).toEqual(['ALL', 'open', 'stuck', ...Object.values(RefundStatus)]);
    expect(refundStatusFilters().find((o) => o.value === 'stuck')?.label).toBe(
      'Stuck (needs attention or late)'
    );
    expect(refundStatusFilters().find((o) => o.value === 'open')?.label).toBe('Still in flight');
    expect(refundStatusFilters().find((o) => o.value === 'NEEDS_ATTENTION')?.label).toBe(
      'NEEDS ATTENTION'
    );
  });

  it('keeps a known status from the address and falls back to every refund otherwise', () => {
    expect(refundStatusParam('stuck')).toBe('stuck');
    expect(refundStatusParam('open')).toBe('open');
    expect(refundStatusParam('FAILED')).toBe('FAILED');
    expect(refundStatusParam('failed')).toBe('ALL');
    expect(refundStatusParam('MADE_UP')).toBe('ALL');
    expect(refundStatusParam(null)).toBe('ALL');
  });

  it('sends the stuck status to the API', async () => {
    api.get.mockResolvedValue({ items: [] });
    await getAdminRefundsPage({ status: 'stuck' });
    const params = new URLSearchParams((api.get.mock.calls[0][0] as string).split('?')[1]);
    expect(params.get('status')).toBe('stuck');
  });
});
