'use client';

import { useDebouncedValue } from '@/lib/use-debounced-value';
import { AdminShell, formatAdminCurrency, formatAdminDate } from '@/components/admin-shell';
import { AdminStatusBadge } from '@/components/admin-status-badge';
import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { ADMIN_REFUNDS_PAGE_SIZE, getAdminRefundsPage } from '@/lib/dashboard';
import { orderAccess } from '@/lib/order-access';
import {
  refundDayParam,
  refundDetailHref,
  refundRangeError,
  refundReasonCodeOptions,
  refundReasonCodeParam,
  refundReasonLabel,
  refundStatusFilters,
  refundStatusParam,
} from '@/lib/refunds';
import { useClampPage, useUrlPage } from '@/lib/use-page';
import {
  Button,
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

const PAGE_DESCRIPTION =
  'Follow the refunds of every order. Open a refund to see its order, where a refund is started.';

function AdminRefundsPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // An unknown status in the address would only give a 400: fall back to every refund.
  const status = refundStatusParam(searchParams.get('status'));
  const query = searchParams.get('q') ?? '';
  // An unknown reason in the address would only give a 400: it is dropped.
  const reasonCode = refundReasonCodeParam(searchParams.get('reasonCode'));
  // A day the API would refuse is ignored, like an unknown status.
  const from = refundDayParam(searchParams.get('from'));
  const to = refundDayParam(searchParams.get('to'));
  const rangeError = refundRangeError(from, to);

  const permissions = useMyAdminPermissions();
  const access = orderAccess(permissions.held, !permissions.isLoading && !permissions.isError);

  const { page, setPage } = useUrlPage();
  // One request per pause in typing, not per key.
  const needle = useDebouncedValue(query.trim());

  const refundsQuery = useQuery({
    queryKey: ['admin-refunds', { status, query: needle, from, to, reasonCode, page }],
    queryFn: () =>
      getAdminRefundsPage({
        page,
        status: status === 'ALL' ? undefined : status,
        q: needle || undefined,
        from,
        to,
        reasonCode,
      }),
    enabled: access.canView && !rangeError,
    placeholderData: keepPreviousData,
  });
  const refunds = refundsQuery.data?.items ?? [];

  useClampPage(page, setPage, refundsQuery.data?.totalPages, refundsQuery.isPlaceholderData);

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
    <AdminShell activeNav="refunds" title="Refunds" description={PAGE_DESCRIPTION}>
      {permissions.isLoading ? (
        <p className="text-sm text-black/55">Loading refunds...</p>
      ) : permissions.isError ? (
        <p className="text-sm text-red-700" role="alert">
          We could not check your access. Reload the page to try again.
        </p>
      ) : !access.canView ? (
        <Card
          className="rounded-[1.75rem] border-black/8 shadow-none"
          data-testid="refunds-no-access"
        >
          <CardContent className="space-y-2 p-8">
            <h2 className="text-xl font-semibold text-tamiym-blue">You don&apos;t have access</h2>
            <p className="text-sm text-black/65">
              Seeing refunds needs the &quot;See orders&quot; permission. Ask an admin who can edit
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
            <CardContent className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="refund-status">Refund status</Label>
                <select
                  id="refund-status"
                  value={status}
                  onChange={(event) => updateFilter('status', event.target.value)}
                  className="h-11 w-full rounded-xl border border-black/10 bg-white px-3 text-sm"
                >
                  {refundStatusFilters().map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="refund-reason">Reason</Label>
                <select
                  id="refund-reason"
                  value={reasonCode ?? 'ALL'}
                  onChange={(event) => updateFilter('reasonCode', event.target.value)}
                  className="h-11 w-full rounded-xl border border-black/10 bg-white px-3 text-sm"
                >
                  <option value="ALL">All reasons</option>
                  {refundReasonCodeOptions().map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="refund-query">Customer or order</Label>
                <Input
                  id="refund-query"
                  value={query}
                  maxLength={100}
                  onChange={(event) => updateFilter('q', event.target.value)}
                  placeholder="Search by email, name, order id or Paystack reference"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="refund-from">From</Label>
                <Input
                  id="refund-from"
                  type="date"
                  value={from ?? ''}
                  max={to}
                  onChange={(event) => updateFilter('from', event.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="refund-to">To</Label>
                <Input
                  id="refund-to"
                  type="date"
                  value={to ?? ''}
                  min={from}
                  onChange={(event) => updateFilter('to', event.target.value)}
                />
              </div>
              {rangeError ? (
                <p className="text-sm text-red-700 md:col-span-2" role="alert">
                  {rangeError}
                </p>
              ) : (
                <p className="text-sm text-black/55 md:col-span-2">
                  Days follow Lagos time. Both days are included (years 2000 to 2100).
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-[1.75rem] border-black/8 shadow-none">
            <CardHeader>
              <CardTitle>Refunds</CardTitle>
            </CardHeader>
            <CardContent>
              {refundsQuery.isLoading ? (
                <p className="text-sm text-black/55">Loading refunds...</p>
              ) : refundsQuery.isError ? (
                <div className="space-y-3" role="alert">
                  <p className="text-sm text-red-700">We could not load the refunds right now.</p>
                  <Button type="button" variant="outline" onClick={() => refundsQuery.refetch()}>
                    Try again
                  </Button>
                </div>
              ) : refunds.length ? (
                <div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full border-separate border-spacing-y-3">
                      <thead>
                        <tr className="text-left text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                          <th className="px-4 py-2">Order</th>
                          <th className="px-4 py-2">Customer</th>
                          <th className="px-4 py-2">Started</th>
                          <th className="px-4 py-2">Status</th>
                          <th className="px-4 py-2">Amount</th>
                          <th className="px-4 py-2">Reason</th>
                          <th className="px-4 py-2">
                            <span className="sr-only">Details</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {refunds.map((refund) => {
                          const detailHref = refundDetailHref(refund.id, searchParams.toString());
                          return (
                            <tr
                              key={refund.id}
                              className="cursor-pointer bg-white transition hover:bg-[#f7f9fc]"
                              onClick={(event) => {
                                // A click on a link or a button keeps its own target.
                                if ((event.target as HTMLElement).closest('a, button')) return;
                                // Selecting text to copy (an email, a reference) is not a click.
                                if (window.getSelection()?.toString()) return;
                                router.push(detailHref);
                              }}
                            >
                              <td className="rounded-l-2xl border-y border-l border-black/8 px-4 py-4">
                                <Link
                                  href={`/admin/orders/${refund.orderId}`}
                                  className="block text-sm font-semibold text-tamiym-blue"
                                >
                                  {refund.orderId}
                                </Link>
                                {refund.providerRef ? (
                                  <p className="text-xs text-black/55">
                                    Paystack ref {refund.providerRef}
                                  </p>
                                ) : null}
                              </td>
                              <td className="border-y border-black/8 px-4 py-4 text-sm text-black/68">
                                <p className="font-medium text-black">
                                  {[refund.customer.firstName, refund.customer.lastName]
                                    .filter(Boolean)
                                    .join(' ') || 'Unnamed customer'}
                                </p>
                                <p className="text-xs text-black/55">{refund.customer.email}</p>
                              </td>
                              <td className="border-y border-black/8 px-4 py-4 text-sm text-black/68">
                                {formatAdminDate(refund.createdAt)}
                                {refund.settledAt ? (
                                  <p className="text-xs text-black/55">
                                    Settled {formatAdminDate(refund.settledAt)}
                                  </p>
                                ) : null}
                              </td>
                              <td className="border-y border-black/8 px-4 py-4">
                                <div className="flex flex-wrap items-center gap-1">
                                  <AdminStatusBadge value={refund.status} />
                                  {refund.stuck ? <AdminStatusBadge value="STUCK" /> : null}
                                </div>
                              </td>
                              <td className="border-y border-black/8 px-4 py-4 text-sm font-semibold text-black">
                                {formatAdminCurrency(Number(refund.amount), refund.currency)}
                              </td>
                              <td className="border-y border-black/8 px-4 py-4 text-sm text-black/68">
                                {refund.reasonCode ? (
                                  <p className="font-medium text-black">
                                    {refundReasonLabel(refund.reasonCode)}
                                  </p>
                                ) : null}
                                <p>{refund.note ?? (refund.reasonCode ? '' : 'No note')}</p>
                              </td>
                              <td className="rounded-r-2xl border-y border-r border-black/8 px-4 py-4">
                                <Link
                                  href={detailHref}
                                  className="text-sm font-semibold text-tamiym-blue underline"
                                >
                                  Details
                                  <span className="sr-only"> of refund {refund.id}</span>
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {refundsQuery.data ? (
                    <Pagination
                      label="Refunds"
                      page={refundsQuery.data.page}
                      totalPages={refundsQuery.data.totalPages}
                      total={refundsQuery.data.total}
                      limit={ADMIN_REFUNDS_PAGE_SIZE}
                      noun="refund"
                      busy={refundsQuery.isFetching}
                      onPageChange={setPage}
                    />
                  ) : null}
                </div>
              ) : (
                <EmptyState
                  title="No refunds match these filters"
                  description="Try another status or period, or clear the search. A refund is started from an order."
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </AdminShell>
  );
}

export default function AdminRefundsPage() {
  return (
    <Suspense
      fallback={
        <AdminShell activeNav="refunds" title="Refunds" description={PAGE_DESCRIPTION}>
          <p className="text-sm text-black/55">Loading refunds...</p>
        </AdminShell>
      }
    >
      <AdminRefundsPageContent />
    </Suspense>
  );
}
