'use client';

import { useQuery } from '@tanstack/react-query';
import { countedQueueOf, countWaiting } from '@/lib/moderation-queue-count';

/**
 * TTW-391: how many items wait for a decision, shown next to a queue's tab. Nothing is shown
 * while loading, when nothing waits, when the tab has no counter, or when the count cannot be
 * read: a counter must never turn into an error banner. The number is hidden from screen
 * readers so the tab keeps its name ("Media"): the queue's own page states its total. The key
 * starts with the queue lists' key, so a decision on a list or a detail page refreshes it.
 */
export function ModerationQueueCount({ href }: { href: string }) {
  const queue = countedQueueOf(href);
  const { data } = useQuery({
    queryKey: [queue === 'media' ? 'admin-media' : 'admin-designs', 'waiting-count', queue],
    queryFn: () => countWaiting(queue!),
    enabled: queue !== null,
    staleTime: 30_000,
    retry: false,
  });
  if (queue === null || !data || data < 1) return null;
  return (
    <span
      data-testid={`queue-count-${queue}`}
      aria-hidden="true"
      className="ml-1.5 rounded-full bg-primary-100 px-1.5 py-0.5 text-xs font-semibold text-primary-800"
    >
      {data}
    </span>
  );
}
