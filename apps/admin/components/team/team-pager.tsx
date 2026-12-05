'use client';

import { Button } from '@tamiym/ui';

interface TeamPagerProps {
  /** Names the landmark, for example "Admins". */
  label: string;
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  /** Singular noun for the count, for example "admin". */
  noun: string;
  busy?: boolean;
  onPageChange: (page: number) => void;
}

/** TTW-318: the footer of a team table. It is the last thing on the page: nothing sits below it. */
export function TeamPager({
  label,
  page,
  totalPages,
  total,
  pageSize,
  noun,
  busy,
  onPageChange,
}: TeamPagerProps) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  return (
    <nav
      aria-label={`${label} pagination`}
      className="flex flex-col gap-3 border-t border-black/8 bg-black/[0.02] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-xs text-black/60" aria-live="polite">
        {first}–{last} of {total} {noun}
        {total === 1 ? '' : 's'} · Page {page} of {totalPages}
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
