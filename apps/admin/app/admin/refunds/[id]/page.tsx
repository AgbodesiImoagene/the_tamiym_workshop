'use client';

import { AdminShell, formatAdminCurrency, formatAdminDate } from '@/components/admin-shell';
import { AdminStatusBadge } from '@/components/admin-status-badge';
import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { getAdminRefund } from '@/lib/dashboard';
import { orderAccess } from '@/lib/order-access';
import { refundReasonLabel, refundsListHref } from '@/lib/refunds';
import { Button, Card, CardContent, CardHeader, CardTitle } from '@tamiym/ui';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

const PAGE_DESCRIPTION =
  'Everything known about one refund: why it was made, where Paystack stands, and its order.';

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-[#f7f9fc] p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">{label}</p>
      <div className="mt-2 text-sm font-semibold text-tamiym-blue">{children}</div>
    </div>
  );
}

function AdminRefundDetailContent() {
  const params = useParams<{ id: string }>();
  const refundId = params.id;
  const backHref = refundsListHref(useSearchParams().get('from'));

  const permissions = useMyAdminPermissions();
  const access = orderAccess(permissions.held, !permissions.isLoading && !permissions.isError);

  const refundQuery = useQuery({
    queryKey: ['admin-refund', refundId],
    queryFn: () => getAdminRefund(refundId),
    enabled: access.canView,
    // A refund that does not exist stays missing: retrying would only wait.
    retry: (count, error) => (error as { statusCode?: number }).statusCode !== 404 && count < 2,
  });
  const refund = refundQuery.data;
  const notFound = (refundQuery.error as { statusCode?: number } | null)?.statusCode === 404;

  const back = (
    <Link
      href={backHref}
      className="inline-flex h-11 items-center justify-center rounded-xl border border-black/10 bg-white px-5 text-sm font-medium text-tamiym-blue"
    >
      Back to refunds
    </Link>
  );

  return (
    <AdminShell activeNav="refunds" title="Refund detail" description={PAGE_DESCRIPTION}>
      {permissions.isLoading ? (
        <p className="text-sm text-black/55">Loading refund...</p>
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
      ) : refundQuery.isLoading ? (
        <p className="text-sm text-black/55">Loading refund...</p>
      ) : notFound ? (
        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardContent className="space-y-4 p-8" data-testid="refund-not-found">
            <h2 className="text-xl font-semibold text-tamiym-blue">Refund not found</h2>
            <p className="text-sm text-black/65">
              This refund does not exist, or the address is wrong.
            </p>
            {back}
          </CardContent>
        </Card>
      ) : !refund ? (
        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardContent className="space-y-4 p-8" role="alert">
            <h2 className="text-xl font-semibold text-tamiym-blue">Refund unavailable</h2>
            <p className="text-sm text-black/65">We could not load this refund right now.</p>
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" onClick={() => refundQuery.refetch()}>
                Try again
              </Button>
              {back}
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          <div>{back}</div>

          <Card className="rounded-[1.75rem] border-black/8 shadow-none">
            <CardHeader>
              <CardTitle>Refund</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <Fact label="Refund ID">{refund.id}</Fact>
              <Fact label="Status">
                <AdminStatusBadge value={refund.status} />
                {refund.stuck ? (
                  <span className="ml-2 inline-flex items-center gap-2">
                    <AdminStatusBadge value="STUCK" />
                    <span className="text-sm text-black/65">
                      Still not settled: check it in the Paystack dashboard.
                    </span>
                  </span>
                ) : null}
              </Fact>
              <Fact label="Amount">
                {formatAdminCurrency(Number(refund.amount), refund.currency)}
              </Fact>
              <Fact label="Paystack refund reference">
                {refund.sentToProvider
                  ? refund.providerRef
                  : refund.status === 'FAILED'
                    ? 'None: the refund failed before Paystack gave it a reference'
                    : 'Not yet: Paystack has not answered this refund'}
              </Fact>
              <Fact label="Started">{formatAdminDate(refund.createdAt)}</Fact>
              <Fact label="Settled">
                {refund.settledAt ? formatAdminDate(refund.settledAt) : 'Not settled yet'}
              </Fact>
              <Fact label="Reason">
                {refund.reasonCode ? refundReasonLabel(refund.reasonCode) : 'No reason code'}
              </Fact>
              <Fact label="Note">{refund.note ?? 'No note'}</Fact>
            </CardContent>
          </Card>

          <Card className="rounded-[1.75rem] border-black/8 shadow-none">
            <CardHeader>
              <CardTitle>Order</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <Fact label="Order">
                <Link href={`/admin/orders/${refund.order.id}`} className="underline">
                  {refund.order.id}
                </Link>
              </Fact>
              <Fact label="Customer">
                <span className="block">
                  {[refund.customer.firstName, refund.customer.lastName]
                    .filter(Boolean)
                    .join(' ') || 'Unnamed customer'}
                </span>
                <span className="block text-xs font-normal text-black/55">
                  {refund.customer.email}
                </span>
              </Fact>
              <Fact label="Order status">
                <div className="flex flex-wrap gap-2">
                  <AdminStatusBadge value={refund.order.status} />
                  <AdminStatusBadge value={refund.order.paymentStatus} />
                </div>
              </Fact>
              <Fact label="Order total">
                {formatAdminCurrency(Number(refund.order.totalAmount), refund.order.currency)}
              </Fact>
            </CardContent>
          </Card>

          <Card className="rounded-[1.75rem] border-black/8 shadow-none">
            <CardHeader>
              <CardTitle>Payment refunded</CardTitle>
            </CardHeader>
            <CardContent>
              {refund.payment ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <Fact label="Paystack transaction">{refund.payment.providerRef ?? '—'}</Fact>
                  <Fact label="Payment status">
                    <AdminStatusBadge value={refund.payment.status} />
                  </Fact>
                  <Fact label="Amount paid">
                    {formatAdminCurrency(Number(refund.payment.amount), refund.payment.currency)}
                  </Fact>
                  <Fact label="Paid on">{formatAdminDate(refund.payment.createdAt)}</Fact>
                </div>
              ) : (
                <p className="text-sm text-black/65">No payment is recorded for this refund.</p>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-[1.75rem] border-black/8 shadow-none">
            <CardHeader>
              <CardTitle>Other refunds of this order</CardTitle>
            </CardHeader>
            <CardContent>
              {refund.otherRefunds.length ? (
                <ul className="space-y-3" data-testid="other-refunds">
                  {refund.otherRefunds.map((other) => (
                    <li
                      key={other.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/8 bg-white px-4 py-3 text-sm"
                    >
                      <Link
                        href={`/admin/refunds/${encodeURIComponent(other.id)}`}
                        className="font-semibold text-tamiym-blue"
                      >
                        {other.id}
                      </Link>
                      <span className="text-black/68">{formatAdminDate(other.createdAt)}</span>
                      <AdminStatusBadge value={other.status} />
                      <span className="font-semibold text-black">
                        {formatAdminCurrency(Number(other.amount), other.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-black/65">This is the only refund of the order.</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </AdminShell>
  );
}

export default function AdminRefundDetailPage() {
  return (
    <Suspense
      fallback={
        <AdminShell activeNav="refunds" title="Refund detail" description={PAGE_DESCRIPTION}>
          <p className="text-sm text-black/55">Loading refund...</p>
        </AdminShell>
      }
    >
      <AdminRefundDetailContent />
    </Suspense>
  );
}
