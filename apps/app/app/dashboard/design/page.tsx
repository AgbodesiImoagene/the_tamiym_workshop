'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getMyDesignsPage, deleteDesign, duplicateDesign, type Design } from '@/lib/designs';
import { getDashboardProducts } from '@/lib/products';
import { designThumbnailSrc } from '@/lib/design-thumbnail';
import { Badge, Button, ConfirmDialog, Pagination, useClampPage, useLocalPage } from '@tamiym/ui';
import { useCurrentUser } from '@/lib/current-user';
import { DesignModerationPanel } from '@/components/design-moderation-panel';

type BadgeVariant = 'brand' | 'accent' | 'neutral' | 'danger';

const MODERATION_BADGE: Record<string, { label: string; variant: BadgeVariant }> = {
  APPROVED: { label: 'Approved', variant: 'brand' },
  PENDING: { label: 'Pending review', variant: 'neutral' },
  FLAGGED: { label: 'Flagged', variant: 'accent' },
  REJECTED: { label: 'Rejected', variant: 'danger' },
};

/** Cards shown under "Start from a product". */
const START_PRODUCTS_COUNT = 6;

export default function DashboardDesignPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useCurrentUser();
  const [confirmDesign, setConfirmDesign] = useState<Design | null>(null);

  const { page, setPage } = useLocalPage();
  const designsQuery = useQuery({
    queryKey: ['my-designs', 'page', page],
    queryFn: () => getMyDesignsPage({ page }),
    placeholderData: keepPreviousData,
    enabled: !!user,
  });
  useClampPage(page, setPage, designsQuery.data?.totalPages, designsQuery.isPlaceholderData);

  const productsQuery = useQuery({
    queryKey: ['dashboard-products-design'],
    queryFn: () => getDashboardProducts({ limit: START_PRODUCTS_COUNT }),
    enabled: !!user,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteDesign(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['my-designs'] }),
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) => duplicateDesign(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['my-designs'] }),
  });

  const designs: Design[] = designsQuery.data?.items ?? [];
  const products = productsQuery.data ?? [];

  return (
    <>
      <div className="space-y-10">
        {/* Hero */}
        <div className="rounded-3xl border border-black/10 bg-gradient-to-br from-blue-50 to-white p-8 shadow-sm">
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900">Design Workshop</h1>
          <p className="mt-2 text-zinc-600">Create, customise, and manage your product designs.</p>
        </div>

        {/* My Designs */}
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold text-zinc-900">My Designs</h2>
          </div>

          {designsQuery.isLoading ? (
            <p className="text-sm text-zinc-500">Loading designs…</p>
          ) : designsQuery.isError ? (
            <div
              role="alert"
              className="space-y-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-sm"
            >
              {(designsQuery.error as { statusCode?: number } | null)?.statusCode === 401 ? (
                <>
                  <p className="text-destructive">Your session has ended. Sign in again.</p>
                  <Link
                    href="/auth/login"
                    className="inline-block font-medium text-foreground underline hover:text-primary"
                  >
                    Sign in
                  </Link>
                </>
              ) : (designsQuery.error as { statusCode?: number } | null)?.statusCode === 403 ? (
                <p className="text-destructive">You are not allowed to see these designs.</p>
              ) : (
                <>
                  <p className="text-destructive">We could not load your designs.</p>
                  <Button type="button" variant="outline" onClick={() => designsQuery.refetch()}>
                    Try again
                  </Button>
                </>
              )}
            </div>
          ) : designs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-300 bg-white py-16 text-center">
              <p className="text-sm text-zinc-500">
                You have no designs yet. Start by choosing a product below.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {designs.map((design) => {
                const moderation =
                  MODERATION_BADGE[design.moderationStatus] ?? MODERATION_BADGE.PENDING;

                return (
                  <article
                    key={design.id}
                    className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm"
                  >
                    {/* Thumbnail */}
                    <div className="relative h-48 bg-zinc-100">
                      {designThumbnailSrc(design.thumbnailUrl) ? (
                        <Image
                          src={designThumbnailSrc(design.thumbnailUrl) as string}
                          alt={design.name}
                          fill
                          // Private picture: the browser loads it with the session cookie,
                          // the image optimizer (server side, no cookie) must not.
                          unoptimized
                          className="object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-zinc-400 text-sm">
                          No preview
                        </div>
                      )}
                    </div>

                    {/* Meta */}
                    <div className="space-y-2 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-zinc-900 line-clamp-1">{design.name}</p>
                        <Badge variant={moderation.variant}>{moderation.label}</Badge>
                      </div>
                      <p className="text-xs text-zinc-500">{design.product.name}</p>
                      <DesignModerationPanel
                        designName={design.name}
                        moderation={design.moderation}
                      />

                      {/* Actions */}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <Link
                          href={`/dashboard/design/${design.id}/edit`}
                          className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-700"
                        >
                          Edit
                        </Link>
                        {design.moderationStatus !== 'REJECTED' ? (
                          <Link
                            href={`/dashboard/products/${design.productId}?designId=${design.id}`}
                            className="rounded-lg border border-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-900 hover:bg-zinc-50"
                          >
                            Order
                          </Link>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => duplicateMutation.mutate(design.id)}
                          disabled={duplicateMutation.isPending}
                          className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                        >
                          Duplicate
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDesign(design)}
                          disabled={deleteMutation.isPending}
                          className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {designsQuery.data && designsQuery.data.total > 0 ? (
            <div className="mt-4">
              <Pagination
                label="Designs"
                page={designsQuery.data.page}
                totalPages={designsQuery.data.totalPages}
                total={designsQuery.data.total}
                limit={designsQuery.data.limit}
                noun="design"
                busy={designsQuery.isFetching}
                onPageChange={setPage}
              />
            </div>
          ) : null}
        </section>

        {/* Start from a product */}
        <section>
          <h2 className="mb-4 text-xl font-bold text-zinc-900">Start from a product</h2>

          {productsQuery.isLoading ? (
            <p className="text-sm text-zinc-500">Loading products…</p>
          ) : products.length === 0 ? (
            <p className="text-sm text-zinc-500">No products available.</p>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {products.slice(0, START_PRODUCTS_COUNT).map((product) => {
                const imageUrl = product.productImageRoles[0]?.image?.url ?? null;
                const price = product.prices[0];

                return (
                  <article
                    key={product.id}
                    className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm"
                  >
                    <div className="relative h-48 bg-zinc-100">
                      {imageUrl ? (
                        <Image src={imageUrl} alt={product.name} fill className="object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-zinc-400 text-sm">
                          No image
                        </div>
                      )}
                    </div>
                    <div className="space-y-2 p-4">
                      <p className="font-semibold text-zinc-900">{product.name}</p>
                      {price && (
                        <p className="text-xs text-zinc-500">
                          From{' '}
                          {new Intl.NumberFormat('en-NG', {
                            style: 'currency',
                            currency: price.currency,
                          }).format(price.amount / 100)}
                        </p>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => router.push(`/dashboard/design/new/${product.id}`)}
                      >
                        Design this product
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
      <ConfirmDialog
        open={!!confirmDesign}
        onOpenChange={(open) => {
          if (!open) setConfirmDesign(null);
        }}
        title={`Delete "${confirmDesign?.name}"?`}
        description="This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (confirmDesign) deleteMutation.mutate(confirmDesign.id);
          setConfirmDesign(null);
        }}
      />
    </>
  );
}
