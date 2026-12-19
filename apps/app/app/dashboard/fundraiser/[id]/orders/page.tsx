'use client';

import { formatCurrency } from '@/components/customer-dashboard-shell';
import {
  CAMPAIGN_ORDERS_PAGE_SIZE,
  getCampaignOrders,
  orderStatusLabel,
  pageCount,
} from '@/lib/campaign-orders';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

export default function CampaignOrdersPage() {
  const params = useParams<{ id: string }>();
  const campaignId = params.id;

  const [page, setPage] = useState(1);

  const ordersQuery = useQuery({
    queryKey: ['campaign-orders', campaignId, page],
    queryFn: () => getCampaignOrders(campaignId, page),
    placeholderData: keepPreviousData,
    retry: false,
  });

  const orders = ordersQuery.data?.items ?? [];
  const summary = ordersQuery.data?.summary;
  const pages = pageCount(ordersQuery.data?.total ?? 0, CAMPAIGN_ORDERS_PAGE_SIZE);

  return (
    <div className="mt-10 space-y-8 lg:mt-0" data-testid="campaign-orders">
      <div className="space-y-2">
        <Link
          href={`/dashboard/fundraiser/${campaignId}`}
          className="text-sm text-[#004385] underline"
        >
          ← Back to the campaign
        </Link>
        <h1 className="text-[32px] font-bold tracking-[-0.02em] text-black/90">Campaign orders</h1>
        <p className="max-w-2xl text-sm text-black/65">
          Orders placed by your supporters. Supporter names and contact details are never shown
          here.
        </p>
      </div>

      {ordersQuery.isLoading ? (
        <p className="text-sm text-black/65" role="status">
          Loading orders...
        </p>
      ) : null}

      {ordersQuery.isError ? (
        <div
          className="space-y-3 rounded-2xl bg-[#fde8e8] px-4 py-4 text-sm text-[#8a1c1c]"
          role="alert"
          data-testid="campaign-orders-error"
        >
          <p>
            These orders could not be loaded. Check your connection, or they may belong to another
            organiser.
          </p>
          <button
            type="button"
            className="rounded-lg border border-[#8a1c1c] px-3 py-1 font-semibold"
            onClick={() => void ordersQuery.refetch()}
          >
            Try again
          </button>
          {page > 1 ? (
            <button
              type="button"
              className="ml-2 rounded-lg border border-[#8a1c1c] px-3 py-1 font-semibold"
              onClick={() => setPage(1)}
            >
              Back to the first page
            </button>
          ) : null}
        </div>
      ) : null}

      {ordersQuery.isSuccess && summary ? (
        <div aria-busy={ordersQuery.isPlaceholderData} className="space-y-8">
          <dl className="grid gap-4 sm:grid-cols-3" data-testid="campaign-orders-summary">
            <div className="rounded-2xl border border-black/15 bg-white p-4">
              <dt className="text-xs font-semibold uppercase text-black/60">Paid orders</dt>
              <dd className="text-2xl font-bold text-black/90">{summary.paidOrders}</dd>
            </div>
            <div className="rounded-2xl border border-black/15 bg-white p-4">
              <dt className="text-xs font-semibold uppercase text-black/60">Items sold</dt>
              <dd className="text-2xl font-bold text-black/90">{summary.itemsSold}</dd>
            </div>
            <div className="rounded-2xl border border-black/15 bg-white p-4">
              <dt className="text-xs font-semibold uppercase text-black/60">Raised</dt>
              <dd className="text-2xl font-bold text-black/90">
                {formatCurrency(Number(summary.paidTotal), summary.currency)}
              </dd>
            </div>
          </dl>

          {orders.length === 0 ? (
            <p className="rounded-2xl border border-black/15 bg-white p-6 text-sm text-black/70">
              No orders yet. Share your campaign link to get your first supporter.
            </p>
          ) : (
            <ul className="space-y-3" aria-label="Campaign orders">
              {orders.map((order) => (
                <li
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/15 bg-white p-4"
                  data-testid="campaign-order-row"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-black/90">
                      {order.items.map((i) => `${i.quantity} × ${i.product.name}`).join(', ')}
                    </p>
                    <p className="text-xs text-black/60">
                      {new Date(order.createdAt).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="rounded-full bg-[#cfddf8] px-3 py-1 text-xs font-medium text-[#004385]">
                      {orderStatusLabel(order.status)}
                    </span>
                    <span className="text-sm font-bold text-black/90">
                      {formatCurrency(Number(order.totalAmount), order.currency)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {pages > 1 ? (
            <nav
              className="flex items-center justify-between gap-3"
              aria-label="Orders pages"
              data-testid="campaign-orders-pager"
            >
              <button
                type="button"
                className="rounded-lg border border-[#004385] px-3 py-1 text-sm font-semibold text-[#004385] disabled:opacity-40"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </button>
              <p className="text-sm text-black/65" aria-live="polite">
                Page {page} of {pages}
              </p>
              <button
                type="button"
                className="rounded-lg border border-[#004385] px-3 py-1 text-sm font-semibold text-[#004385] disabled:opacity-40"
                disabled={page >= pages}
                onClick={() => setPage((current) => Math.min(pages, current + 1))}
              >
                Next
              </button>
            </nav>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
