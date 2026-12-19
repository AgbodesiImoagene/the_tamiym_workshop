/** One page of a paginated list: the shape every paginated API route returns (TTW-354). */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Reads a `?page=` value: any whole number from 1, else 1. */
/** Highest page the API accepts (`MAX_PAGE_NUMBER` in `apps/api/src/common/pagination`). */
const MAX_PAGE_NUMBER = 1_000_000;

export function parsePageParam(value: string | null | undefined): number {
  const parsed = Number.parseInt(value ?? '', 10);
  // Same cap as the API (400 above it): an absurd `?page=` falls back to the last real page.
  return Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, MAX_PAGE_NUMBER) : 1;
}

/** Keeps a page inside 1..totalPages (a page past the end after a delete or a new filter). */
export function clampPage(page: number, totalPages: number): number {
  return Math.min(Math.max(1, page), Math.max(1, totalPages));
}

/** Builds `page=2&limit=10&status=PAID`: empty and undefined filters are left out. */
export function buildPageQuery(
  params: { page?: number; limit?: number } & Record<
    string,
    string | number | boolean | undefined | null
  >
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  return search.toString();
}
