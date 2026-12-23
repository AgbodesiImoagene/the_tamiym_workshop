import { buildPageQuery, type Page } from '@tamiym/ui';
import { apiClient } from './api';

/** The two queues that show a counter on their tab (TTW-391). */
export type CountedQueue = 'designs' | 'media';

const QUEUE_PATH: Record<CountedQueue, string> = {
  designs: '/admin/designs',
  media: '/admin/media',
};

/**
 * How many items of a queue wait for a human: those PENDING plus those FLAGGED. No dedicated
 * endpoint: the paginated lists already return `total`, so one item per page is enough.
 */
export async function countWaiting(queue: CountedQueue): Promise<number> {
  const totals = await Promise.all(
    (['PENDING', 'FLAGGED'] as const).map(async (status) => {
      const query = buildPageQuery({ limit: 1, status });
      const page = await apiClient.get<Page<unknown>>(`${QUEUE_PATH[queue]}?${query}`);
      return page.total;
    })
  );
  return totals[0] + totals[1];
}

/** The queue a tab links to, when it is one that has a counter. */
export function countedQueueOf(href: string): CountedQueue | null {
  if (href.endsWith('/moderation/designs')) return 'designs';
  if (href.endsWith('/moderation/media')) return 'media';
  return null;
}
