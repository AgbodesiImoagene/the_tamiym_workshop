'use client';

import { Button } from './ui/button';

export interface PaginationProps {
  /** Names the landmark, for example "Orders". */
  label: string;
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  /** Singular noun for the count, for example "order". */
  noun: string;
  /** Plural noun when it is not the singular plus an "s", for example "categories". */
  nounPlural?: string;
  /** True while the next page loads: the buttons stay disabled. */
  busy?: boolean;
  onPageChange: (page: number) => void;
}

/** TTW-354: the one footer of every paginated list, under the table or the cards. */
export function Pagination({
  label,
  page,
  totalPages,
  total,
  limit,
  noun,
  nounPlural,
  busy,
  onPageChange,
}: PaginationProps) {
  const first = total === 0 ? 0 : (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);
  return (
    <nav
      aria-label={`${label} pagination`}
      className="flex flex-col gap-3 border-t border-black/8 bg-black/[0.02] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-xs text-black/60" aria-live="polite">
        {first}–{last} of {total} {total === 1 ? noun : (nounPlural ?? `${noun}s`)} · Page {page} of{' '}
        {totalPages}
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-lg"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1 || busy}
        >
          Previous
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-lg"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages || busy}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
