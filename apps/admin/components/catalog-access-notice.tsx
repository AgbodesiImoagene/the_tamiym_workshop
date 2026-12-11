'use client';

import type { CatalogAccessState } from '@/lib/catalog-access';

/**
 * TTW-323: one line above a gated screen. A failed permission check is never shown as read-only:
 * it says so and offers a retry. When the admin can see the screen but not change it, one line
 * explains why the controls are missing. Nothing is shown while loading or when they can change it.
 */
export function CatalogAccessNotice({
  state,
  canChange,
  subject,
  onRetry,
}: {
  state: CatalogAccessState;
  canChange: boolean;
  /** What the admin can look at, in the sentence "You can view {subject} but not change it." */
  subject: string;
  onRetry: () => void;
}) {
  if (state === 'error') {
    return (
      <p className="mb-4 text-sm text-red-700" role="alert" data-testid="catalog-access-error">
        Could not check your permissions.{' '}
        <button type="button" className="font-semibold underline" onClick={onRetry}>
          Retry
        </button>
      </p>
    );
  }
  if (state === 'ready' && !canChange) {
    return (
      <p className="mb-4 text-sm text-black/65" data-testid="catalog-read-only">
        You can view {subject} but not change it.
      </p>
    );
  }
  return null;
}
