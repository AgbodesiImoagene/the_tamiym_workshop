import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  normalizePageQuery,
  paginate,
} from './paginate';

describe('normalizePageQuery', () => {
  it('defaults to page 1 and the default limit', () => {
    expect(normalizePageQuery()).toEqual({
      page: 1,
      limit: DEFAULT_PAGE_LIMIT,
      skip: 0,
    });
  });

  it('computes skip from page and limit', () => {
    expect(normalizePageQuery({ page: 3, limit: 20 })).toEqual({
      page: 3,
      limit: 20,
      skip: 40,
    });
  });

  it('caps the limit and floors page and limit at 1', () => {
    expect(normalizePageQuery({ limit: 5000 }).limit).toBe(MAX_PAGE_LIMIT);
    expect(normalizePageQuery({ page: 0, limit: 0 })).toEqual({
      page: 1,
      limit: DEFAULT_PAGE_LIMIT,
      skip: 0,
    });
    expect(normalizePageQuery({ page: -4 }).page).toBe(1);
  });

  it('ignores non-integer and NaN values', () => {
    expect(normalizePageQuery({ page: Number.NaN, limit: 2.9 })).toEqual({
      page: 1,
      limit: 2,
      skip: 0,
    });
  });
});

describe('paginate', () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ id: i + 1 }));
  const source = (total = rows.length) => ({
    count: jest.fn<Promise<number>, []>().mockResolvedValue(total),
    findMany: jest
      .fn<Promise<{ id: number }[]>, [{ skip: number; take: number }]>()
      .mockImplementation(({ skip, take }) =>
        Promise.resolve(rows.slice(skip, skip + take)),
      ),
  });

  it('returns the requested window and the totals', async () => {
    const result = await paginate({ page: 2, limit: 10 }, source());
    expect(result.items.map((r) => r.id)).toEqual([
      11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
    ]);
    expect(result).toMatchObject({
      total: 25,
      page: 2,
      limit: 10,
      totalPages: 3,
    });
  });

  it('returns a short last page', async () => {
    const result = await paginate({ page: 3, limit: 10 }, source());
    expect(result.items).toHaveLength(5);
  });

  it('returns no items, but the right total, past the last page', async () => {
    const result = await paginate({ page: 9, limit: 10 }, source());
    expect(result.items).toEqual([]);
    expect(result).toMatchObject({ total: 25, page: 9, totalPages: 3 });
  });

  it('reports one page for an empty list', async () => {
    const result = await paginate({}, source(0));
    expect(result).toMatchObject({ total: 0, totalPages: 1, page: 1 });
  });

  it('passes the capped window to the source', async () => {
    const s = source();
    await paginate({ page: 2, limit: 9999 }, s);
    expect(s.findMany).toHaveBeenCalledWith({
      skip: MAX_PAGE_LIMIT,
      take: MAX_PAGE_LIMIT,
    });
  });
});
