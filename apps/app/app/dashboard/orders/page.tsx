'use client';

import { formatCurrency } from '@/components/customer-dashboard-shell';
import { OrderCardPhoto } from '@/components/order-card-photo';
import { getCustomerOrdersPage } from '@/lib/dashboard';
import { Pagination, useClampPage, useLocalPage } from '@tamiym/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { useCurrentUser } from '@/lib/current-user';

export default function DashboardOrdersPage() {
  const { user } = useCurrentUser();

  const { page, setPage } = useLocalPage();
  const ordersQuery = useQuery({
    queryKey: ['customer-orders-history', page],
    queryFn: () => getCustomerOrdersPage({ page }),
    placeholderData: keepPreviousData,
    enabled: !!user,
  });
  useClampPage(page, setPage, ordersQuery.data?.totalPages, ordersQuery.isPlaceholderData);

  const orders = ordersQuery.data?.items ?? [];

  return (
    <>
      <div className="mt-10 space-y-8 lg:mt-0">
        <div className="space-y-5">
          <h1 className="text-[32px] font-bold tracking-[-0.02em] text-[rgba(0,0,0,0.86)]">
            Orders
          </h1>

          <div className="border-b border-black/10">
            <div className="grid grid-cols-2 text-center text-base font-medium">
              <Link
                href="/dashboard/design"
                className="border-b-[4px] border-transparent pb-3 pt-1 text-black transition hover:border-black/30"
              >
                My Designs
              </Link>
              <span className="border-b-[4px] border-[#1e39d2] pb-3 pt-1 text-[#1e39d2]">
                Order History
              </span>
            </div>
          </div>
        </div>

        {ordersQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading order history...</p>
        ) : ordersQuery.isError ? (
          <p className="text-sm text-red-700">We could not load your order history.</p>
        ) : orders.length === 0 ? (
          <div className="rounded-[28px] border border-dashed border-black/15 bg-[#f8fbff] px-6 py-12 text-center">
            <h2 className="text-xl font-bold text-black/90">No orders yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-black/65">
              When you place an order, it will show up here with payment status and shipping
              details. Start from products or your cart.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/dashboard/products"
                className="hover:bg-tamiym-blue/90 transition inline-flex rounded-full bg-[#004385] px-5 py-2.5 text-sm font-semibold text-white"
              >
                Browse products
              </Link>
              <Link
                href="/dashboard/cart"
                className="hover:bg-black/5 transition inline-flex rounded-full border border-black/15 px-5 py-2.5 text-sm font-semibold text-black"
              >
                Open cart
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-3">
            {orders.map((order) => {
              const title = order.items[0]?.productNameSnapshot ?? 'Workshop order';
              const subtitle = `${order.items.length} item${
                order.items.length === 1 ? '' : 's'
              } · ${order.status.replaceAll('_', ' ')}`;

              return (
                <article
                  key={order.id}
                  className="overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-[0_4px_4px_rgba(0,0,0,0.12)]"
                >
                  <div className="relative h-[260px]">
                    <OrderCardPhoto
                      url={order.items[0]?.imageUrl}
                      alt={`${title}, ${order.items[0]?.variantDisplaySnapshot ?? ''}`}
                    />
                  </div>
                  <div className="space-y-3 p-5">
                    <div className="space-y-1">
                      <p className="text-base font-bold">{title}</p>
                      <p className="text-sm text-black/70">{subtitle}</p>
                      <p className="text-sm font-medium text-black/85">
                        {formatCurrency(Number(order.totalAmount), order.currency)}
                      </p>
                    </div>
                    <Link
                      href={`/dashboard/orders/${order.id}`}
                      className="hover:brightness-95 transition inline-flex rounded-full bg-[#cfddf8] px-4 py-1.5 text-xs font-medium text-[#0f62fe]"
                    >
                      Order Details
                    </Link>
                  </div>
                </article>
              );
            })}
            <div className="md:col-span-2 xl:col-span-3">
              {ordersQuery.data ? (
                <Pagination
                  label="Orders"
                  page={ordersQuery.data.page}
                  totalPages={ordersQuery.data.totalPages}
                  total={ordersQuery.data.total}
                  limit={ordersQuery.data.limit}
                  noun="order"
                  busy={ordersQuery.isFetching}
                  onPageChange={setPage}
                />
              ) : null}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
