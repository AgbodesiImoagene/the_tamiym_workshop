/** One pagination contract for every table-style list (page numbers). Feeds use cursors instead. */
export const DEFAULT_PAGE_LIMIT = 10;
export const MAX_PAGE_LIMIT = 50;
/** Highest page number accepted: keeps `skip` inside the database integer range. */
export const MAX_PAGE_NUMBER = 1_000_000;

/** Dropdown "options" routes are not paged: they return id + label only, up to this many rows. */
export const ADMIN_OPTIONS_LIMIT = 500;

export interface PageResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface NormalizedPageQuery {
  page: number;
  limit: number;
  skip: number;
}

function wholeNumber(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.trunc(value)
    : undefined;
}

/** Clamps a raw page/limit to safe values. The DTO rejects bad input; this guards direct callers. */
export function normalizePageQuery(query?: {
  page?: number;
  limit?: number;
}): NormalizedPageQuery {
  const rawPage = wholeNumber(query?.page);
  const rawLimit = wholeNumber(query?.limit);
  const page = rawPage && rawPage >= 1 ? rawPage : 1;
  const limit =
    rawLimit && rawLimit >= 1
      ? Math.min(rawLimit, MAX_PAGE_LIMIT)
      : DEFAULT_PAGE_LIMIT;
  return { page, limit, skip: (page - 1) * limit };
}

export interface PageSource<T> {
  count(): Promise<number>;
  /** Must use a stable order (a unique column last) so pages never repeat or skip a row. */
  findMany(window: { skip: number; take: number }): Promise<T[]>;
}

export async function paginate<T>(
  query: { page?: number; limit?: number } | undefined,
  source: PageSource<T>,
): Promise<PageResponse<T>> {
  const { page, limit, skip } = normalizePageQuery(query);
  const [items, total] = await Promise.all([
    source.findMany({ skip, take: limit }),
    source.count(),
  ]);
  return {
    items,
    total,
    page,
    limit,
    totalPages: Math.max(Math.ceil(total / limit), 1),
  };
}

/**
 * An `options` route stops at ADMIN_OPTIONS_LIMIT rows. When it is hit, say so in the logs:
 * a dropdown then silently misses the rest.
 */
export function warnIfOptionsTruncated(
  logger: { warn: (message: string) => void },
  route: string,
  rows: readonly unknown[],
): void {
  if (rows.length >= ADMIN_OPTIONS_LIMIT) {
    logger.warn(
      `${route} reached its cap of ${ADMIN_OPTIONS_LIMIT} rows: some options are not offered`,
    );
  }
}
