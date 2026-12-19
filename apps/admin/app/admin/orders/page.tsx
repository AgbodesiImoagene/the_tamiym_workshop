'use client';

import { useDebouncedValue } from '@/lib/use-debounced-value';
import { AdminShell, formatAdminCurrency, formatAdminDate } from '@/components/admin-shell';
import { AdminStatusBadge } from '@/components/admin-status-badge';
import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { ADMIN_ORDERS_PAGE_SIZE, getAdminOrdersPage } from '@/lib/dashboard';
import { orderAccess } from '@/lib/order-access';
import { useClampPage, useUrlPage } from '@/lib/use-page';
import { OrderStatus, PaymentStatus } from '@tamiym/types';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  Pagination,
} from '@tamiym/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Suspense } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

const orderStatusOptions = ['ALL', ...Object.values(OrderStatus)];
const paymentOptions = ['ALL', 'attention', ...Object.values(PaymentStatus)];

function AdminOrdersPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const status = searchParams.get('status') ?? 'ALL';
  const payment = searchParams.get('payment') ?? 'ALL';
  const query = searchParams.get('q') ?? '';

  const permissions = useMyAdminPermissions();
  const access = orderAccess(permissions.held, !permissions.isLoading && !permissions.isError);

  const { page, setPage } = useUrlPage();
  // One request per pause in typing, not per key.
  const needle = useDebouncedValue(query.trim());

  const ordersQuery = useQuery({
    queryKey: ['admin-orders', { status, payment, query: needle, page }],
    queryFn: () =>
      getAdminOrdersPage({
        page,
        status: status === 'ALL' ? undefined : status,
        payment: payment === 'ALL' ? undefined : payment,
        q: needle || undefined,
      }),
    enabled: access.canView,
    placeholderData: keepPreviousData,
  });
  const orders = ordersQuery.data?.items ?? [];

  useClampPage(page, setPage, ordersQuery.data?.totalPages, ordersQuery.isPlaceholderData);

  function updateFilter(name: string, value: string) {
    const next = new URLSearchParams(searchParams.toString());
    next.delete('page');
    if (!value || value === 'ALL') {
      next.delete(name);
    } else {
      next.set(name, value);
    }
    router.replace(next.toString() ? `${pathname}?${next.toString()}` : pathname);
  }

  return (
    <AdminShell
      activeNav="orders"
      title="Orders workspace"
      description="Filter the order queue by status and payment state, then open each detail view for higher-context actions like status transitions and refunds."
    >
      {permissions.isLoading ? (
        <p className="text-sm text-black/55">Loading orders...</p>
      ) : permissions.isError ? (
        <p className="text-sm text-red-700" role="alert">
          We could not check your access. Reload the page to try again.
        </p>
      ) : !access.canView ? (
        <Card
          className="rounded-[1.75rem] border-black/8 shadow-none"
          data-testid="orders-no-access"
        >
          <CardContent className="space-y-2 p-8">
            <h2 className="text-xl font-semibold text-tamiym-blue">You don&apos;t have access</h2>
            <p className="text-sm text-black/65">
              Seeing orders needs the &quot;See orders&quot; permission. Ask an admin who can edit
              roles.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <Card className="rounded-[1.75rem] border-black/8 shadow-none">
            <CardHeader>
              <CardTitle>Filters</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="status">Order status</Label>
                <select
                  id="status"
                  value={status}
                  onChange={(event) => updateFilter('status', event.target.value)}
                  className="h-11 w-full rounded-xl border border-black/10 bg-white px-3 text-sm"
                >
                  {orderStatusOptions.map((option) => (
                    <option key={option} value={option}>
                      {option.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="payment">Payment status</Label>
                <select
                  id="payment"
                  value={payment}
                  onChange={(event) => updateFilter('payment', event.target.value)}
                  className="h-11 w-full rounded-xl border border-black/10 bg-white px-3 text-sm"
                >
                  {paymentOptions.map((option) => (
                    <option key={option} value={option}>
                      {option === 'attention' ? 'Needs attention' : option.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="query">Customer or order</Label>
                <Input
                  id="query"
                  value={query}
                  onChange={(event) => updateFilter('q', event.target.value)}
                  placeholder="Search by email, name, or order id"
                />
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-[1.75rem] border-black/8 shadow-none">
            <CardHeader>
              <CardTitle>Order queue</CardTitle>
            </CardHeader>
            <CardContent>
              {ordersQuery.isLoading ? (
                <p className="text-sm text-black/55">Loading orders...</p>
              ) : ordersQuery.isError ? (
                <p className="text-sm text-red-700">We could not load admin orders right now.</p>
              ) : orders.length ? (
                <div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full border-separate border-spacing-y-3">
                      <thead>
                        <tr className="text-left text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                          <th className="px-4 py-2">Order</th>
                          <th className="px-4 py-2">Customer</th>
                          <th className="px-4 py-2">Created</th>
                          <th className="px-4 py-2">Status</th>
                          <th className="px-4 py-2">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orders.map((order) => (
                          <tr key={order.id} className="bg-white">
                            <td className="rounded-l-2xl border-y border-l border-black/8 px-4 py-4">
                              <Link
                                href={`/admin/orders/${order.id}`}
                                className="block text-sm font-semibold text-tamiym-blue"
                              >
                                {order.id}
                              </Link>
                            </td>
                            <td className="border-y border-black/8 px-4 py-4 text-sm text-black/68">
                              <div>
                                <p className="font-medium text-black">
                                  {[order.user.firstName, order.user.lastName]
                                    .filter(Boolean)
                                    .join(' ') || 'Unnamed customer'}
                                </p>
                                <p className="text-xs text-black/55">{order.user.email}</p>
                              </div>
                            </td>
                            <td className="border-y border-black/8 px-4 py-4 text-sm text-black/68">
                              {formatAdminDate(order.createdAt)}
                            </td>
                            <td className="border-y border-black/8 px-4 py-4">
                              <div className="flex flex-wrap gap-2">
                                <AdminStatusBadge value={order.status} />
                                <AdminStatusBadge value={order.paymentStatus} />
                              </div>
                            </td>
                            <td className="rounded-r-2xl border-y border-r border-black/8 px-4 py-4 text-sm font-semibold text-black">
                              {formatAdminCurrency(Number(order.totalAmount), order.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {ordersQuery.data ? (
                    <Pagination
                      label="Orders"
                      page={ordersQuery.data.page}
                      totalPages={ordersQuery.data.totalPages}
                      total={ordersQuery.data.total}
                      limit={ADMIN_ORDERS_PAGE_SIZE}
                      noun="order"
                      busy={ordersQuery.isFetching}
                      onPageChange={setPage}
                    />
                  ) : null}
                </div>
              ) : (
                <EmptyState
                  title="No orders match these filters"
                  description="Try broadening the filters or clear the search to reopen the full queue."
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </AdminShell>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense
      fallback={
        <AdminShell
          activeNav="orders"
          title="Orders workspace"
          description="Filter the order queue by status and payment state, then open each detail view for higher-context actions like status transitions and refunds."
        >
          <p className="text-sm text-black/55">Loading orders...</p>
        </AdminShell>
      }
    >
      <AdminOrdersPageContent />
    </Suspense>
  );
}
