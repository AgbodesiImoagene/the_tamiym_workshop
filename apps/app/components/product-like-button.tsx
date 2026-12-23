'use client';

import { getProductLike, likeProduct, unlikeProduct } from '@/lib/products';
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef } from 'react';

/**
 * TTW-277: the like count of a product and the heart of the signed-in user. The heart only
 * shows what the server returned; until then it cannot be pressed.
 */
export function ProductLikeButton({
  productId,
  userId,
  initialCount,
}: {
  productId: string;
  userId: string;
  /** Count of the product detail, shown until the like state arrives. */
  initialCount: number;
}) {
  const countId = useId();
  const queryClient = useQueryClient();
  const queryKey = ['dashboard-product-like', userId, productId];
  const likeQuery = useQuery({
    queryKey,
    queryFn: () => getProductLike(productId),
    retry: false,
    // Offline, the call must fail and say so, not wait in silence.
    networkMode: 'always',
  });
  const write = useMutation({
    mutationKey: queryKey,
    mutationFn: (liked: boolean) => (liked ? likeProduct(productId) : unlikeProduct(productId)),
    networkMode: 'always',
    onSuccess: async (state) => {
      // A read still in flight may hold the state from before this write.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, state);
    },
  });
  // Also true for a write sent before the customer left the page and came back.
  const saving = useIsMutating({ mutationKey: queryKey }) > 0;
  const send = (liked: boolean) => {
    // Asked to the cache: a second press can come before `saving` is drawn.
    if (queryClient.isMutating({ mutationKey: queryKey }) > 0) return;
    write.mutate(liked);
  };

  const state = likeQuery.data;
  const count = state?.likeCount ?? initialCount;
  // Stays true while loading again, so that "Try again" keeps the keyboard focus.
  const loadFailed = !state && likeQuery.errorUpdateCount > 0;
  const errorMessage = write.isError
    ? 'We could not save your like.'
    : loadFailed
      ? 'We could not load your like.'
      : null;
  const reloading = !write.isError && likeQuery.isFetching;

  // "Try again" disappears once it works: its focus goes to the heart.
  const heartRef = useRef<HTMLButtonElement>(null);
  const focusHeart = useRef(false);
  useEffect(() => {
    if (!state || !focusHeart.current) return;
    focusHeart.current = false;
    // Not if the customer moved elsewhere meanwhile.
    if (document.activeElement === document.body) heartRef.current?.focus();
  }, [state]);

  const retry = () => {
    if (write.isError) {
      heartRef.current?.focus();
      send(write.variables);
    } else if (!likeQuery.isFetching) {
      focusHeart.current = true;
      void likeQuery.refetch();
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        ref={heartRef}
        type="button"
        aria-label="Like this product"
        aria-describedby={countId}
        aria-pressed={state?.likedByMe}
        // Not `disabled` while saving: the keyboard focus must stay on the button.
        aria-disabled={saving || undefined}
        disabled={!state}
        onClick={() => (state ? send(!state.likedByMe) : undefined)}
        className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm font-semibold text-foreground hover:border-destructive disabled:opacity-60 aria-disabled:opacity-60"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-4 w-4 text-destructive"
          fill={state?.likedByMe ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        </svg>
        <span aria-hidden="true">{count}</span>
      </button>
      <span id={countId} className="sr-only">
        {count === 1 ? '1 like' : `${count} likes`}
      </span>
      {errorMessage ? (
        <p
          role="alert"
          className="flex flex-wrap items-center justify-end gap-x-2 text-xs text-destructive"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            aria-disabled={reloading || undefined}
            onClick={retry}
            className="enabled:hover:opacity-80 transition font-semibold underline aria-disabled:opacity-60"
          >
            Try again
          </button>
        </p>
      ) : null}
    </div>
  );
}
