'use client';

import { useCallback, useEffect, useState } from 'react';
import { clampPage } from './pagination';

/**
 * The page number of a list whose filters are kept in the component. Call `resetPage()` whenever
 * a filter changes. Pair it with `useClampPage`.
 */
export function useLocalPage() {
  const [page, setPage] = useState(1);
  const resetPage = useCallback(() => setPage(1), []);
  return { page, setPage, resetPage };
}

/**
 * A page past the last one (a stale link, a filter that leaves fewer pages, rows deleted) must not
 * strand the reader on an empty page: bring it back inside the range once the answer is settled.
 */
export function useClampPage(
  page: number,
  setPage: (page: number) => void,
  totalPages: number | undefined,
  isPlaceholderData: boolean
) {
  useEffect(() => {
    if (totalPages !== undefined && !isPlaceholderData && page > totalPages) {
      setPage(clampPage(page, totalPages));
    }
  }, [isPlaceholderData, page, setPage, totalPages]);
}
