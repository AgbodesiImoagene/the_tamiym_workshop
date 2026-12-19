'use client';

import { clampPage, parsePageParam } from '@tamiym/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

/**
 * TTW-355: the page number of a list kept in the URL (`?page=`), so it can be shared and survives a
 * reload. Use it where the filters already live in the URL. The page must sit under a Suspense
 * boundary (it reads the search params). Pair it with `useClampPage`.
 */
export function useUrlPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const page = parsePageParam(searchParams.get('page'));

  const setPage = useCallback(
    (next: number) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next <= 1) params.delete('page');
      else params.set('page', String(next));
      router.replace(params.toString() ? `${pathname}?${params.toString()}` : pathname);
    },
    [pathname, router, searchParams]
  );

  return { page, setPage };
}

export { useClampPage, useLocalPage } from '@tamiym/ui';
