/** One page of a paginated list: the shape every paginated API route returns (TTW-354). */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Reads a `?page=` value: any whole number from 1, else 1. */
export function parsePageParam(value: string | null | undefined): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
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
