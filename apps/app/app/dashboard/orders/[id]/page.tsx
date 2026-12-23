'use client';

import { formatCurrency } from '@/components/customer-dashboard-shell';
import { OrderItemPhoto } from '@/components/order-item-photo';
import { OrderStatusBanner } from '@/components/order-status-banner';
import { ApiError } from '@/lib/auth';
import {
  cancelCustomerOrder,
  downloadOrderInvoice,
  getCustomerOrderDetail,
  initiateOrderPayment,
} from '@/lib/checkout';
import { OrderStatus, PaymentStatus } from '@tamiym/types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { useCurrentUser } from '@/lib/current-user';

/** Statuses of a paid order that can be invoiced (TTW-108). Mirrors the API's rule. */
const INVOICEABLE_STATUSES: string[] = [
  OrderStatus.PAID,
  OrderStatus.PROCESSING,
  OrderStatus.FULFILLED,
  OrderStatus.DELIVERED,
];

export default function DashboardOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const { user } = useCurrentUser();
  const [retryMessage, setRetryMessage] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const queryClient = useQueryClient();
  const [isConfirmingCancel, setIsConfirmingCancel] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isDownloadingInvoice, setIsDownloadingInvoice] = useState(false);
  const [invoiceError, setInvoiceError] = useState<string | null>(null);

  const orderQuery = useQuery({
    queryKey: ['customer-order-detail', params.id],
    queryFn: () => getCustomerOrderDetail(params.id),
    enabled: !!user && typeof params.id === 'string',
    refetchInterval: (query) => {
      // A cancelled order keeps its pending payment status but nothing can settle on it any more.
      if (query.state.data?.status === OrderStatus.CANCELLED) {
        return false;
      }
      const paymentStatus = query.state.data?.paymentStatus;
      return paymentStatus === PaymentStatus.PENDING || paymentStatus === PaymentStatus.INITIATED
        ? 5000
        : false;
    },
  });

  async function handleRetryPayment() {
    if (!orderQuery.data?.paymentRetryEligible) {
      return;
    }

    setRetryMessage(null);
    setIsRetrying(true);
    try {
      const payment = await initiateOrderPayment(orderQuery.data.id, user?.email);
      window.location.assign(payment.authorizationUrl);
    } catch (err) {
      const apiError = err as ApiError;
      setRetryMessage(apiError.message || 'We could not restart payment for this order.');
    } finally {
      setIsRetrying(false);
    }
  }

  async function handleCancelOrder() {
    if (isCancelling) {
      return;
    }
    setCancelError(null);
    setIsCancelling(true);
    try {
      const cancelled = await cancelCustomerOrder(params.id);
      queryClient.setQueryData(['customer-order-detail', params.id], cancelled);
      setIsConfirmingCancel(false);
    } catch (err) {
      const apiError = err as ApiError;
      setCancelError(apiError.message || 'We could not cancel this order.');
      // The order may have changed (for example, it was just paid): show its real state.
      void orderQuery.refetch();
    } finally {
      setIsCancelling(false);
    }
  }

  async function handleDownloadInvoice() {
    if (isDownloadingInvoice) {
      return;
    }
    setInvoiceError(null);
    setIsDownloadingInvoice(true);
    try {
      const file = await downloadOrderInvoice(params.id);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `invoice-${params.id}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const apiError = err as ApiError;
      setInvoiceError(apiError.message || 'We could not prepare this invoice.');
    } finally {
      setIsDownloadingInvoice(false);
    }
  }

  const order = orderQuery.data;

  return (
    <>
      <div className="mt-10 space-y-6 lg:mt-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#004385]">
              Order detail
            </p>
            <h1 className="mt-1 text-[32px] font-bold tracking-[-0.02em] text-black/90">
              {order ? `Order ${order.id.slice(0, 8)}…` : 'Order'}
            </h1>
          </div>
          <Link
            href="/dashboard/orders"
            className="text-sm font-semibold text-[#004385] underline-offset-4 hover:underline"
          >
            Back to orders
          </Link>
        </div>

        {orderQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading order details...</p>
        ) : orderQuery.isError ? (
          <p className="text-sm text-red-700">
            We could not find this order, or you do not have access to it.
          </p>
        ) : order ? (
          <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
            <section className="space-y-6 rounded-[28px] border border-black/10 bg-white p-6 shadow-[0_4px_12px_rgba(0,0,0,0.08)]">
              <OrderStatusBanner paymentStatus={order.paymentStatus} orderStatus={order.status} />

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl bg-[#f8fbff] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/50">
                    Total
                  </p>
                  <p className="mt-2 text-sm font-semibold text-black">
                    {formatCurrency(order.totalAmount, order.currency)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f8fbff] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/50">
                    Subtotal
                  </p>
                  <p className="mt-2 text-sm font-semibold text-black">
                    {formatCurrency(order.subtotalAmount, order.currency)}
                  </p>
                </div>
                {order.discountAmount > 0 ? (
                  <div className="rounded-2xl bg-[#f8fbff] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/50">
                      Discount
                    </p>
                    <p className="mt-2 text-sm font-semibold text-black">
                      −{formatCurrency(order.discountAmount, order.currency)}
                    </p>
                  </div>
                ) : null}
                <div className="rounded-2xl bg-[#f8fbff] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/50">
                    Shipping
                  </p>
                  <p className="mt-2 text-sm font-semibold text-black">
                    {formatCurrency(order.shippingFee, order.currency)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f8fbff] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/50">
                    Refunded
                  </p>
                  <p className="mt-2 text-sm font-semibold text-black">
                    {formatCurrency(order.refundedAmountConfirmed, order.currency)}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-xl font-bold text-black/90">Items</h2>
                {order.items.map((item) => (
                  <div key={item.id} className="rounded-2xl border border-black/10 p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex min-w-0 items-start gap-4">
                        <OrderItemPhoto
                          url={item.imageUrl}
                          alt={`${item.productNameSnapshot}, ${item.variantDisplaySnapshot}`}
                        />
                        <div>
                          <p className="font-semibold text-black">{item.productNameSnapshot}</p>
                          <p className="text-sm text-black/60">{item.variantDisplaySnapshot}</p>
                          {item.legacySnapshotDisclosure ? (
                            <p className="mt-1 text-xs text-amber-800">
                              Display names were backfilled from the current catalogue and may not
                              match what you originally saw.
                            </p>
                          ) : null}
                        </div>
                      </div>
                      <div className="text-right text-sm">
                        <p className="font-semibold text-black">Qty {item.quantity}</p>
                        <p className="text-black/70">
                          {formatCurrency(item.lineTotal, order.currency)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <h2 className="text-xl font-bold text-black/90">Shipping destination</h2>
                <p className="text-sm leading-6 text-black/75">
                  {[order.shipping.recipientName, order.shipping.line1, order.shipping.line2]
                    .filter(Boolean)
                    .join(', ')}
                  <br />
                  {[order.shipping.city, order.shipping.state, order.shipping.postalCode]
                    .filter(Boolean)
                    .join(', ')}
                  <br />
                  {order.shipping.country}
                  {order.shipping.phone ? (
                    <>
                      <br />
                      {order.shipping.phone}
                    </>
                  ) : null}
                </p>
                {order.shipping.instructions ? (
                  <div className="pt-1">
                    <h3 className="text-sm font-semibold text-foreground">Delivery instructions</h3>
                    <p
                      data-testid="order-delivery-instructions"
                      className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground"
                    >
                      {order.shipping.instructions}
                    </p>
                  </div>
                ) : null}
              </div>

              {order.customerNote ? (
                <div className="space-y-2">
                  <h2 className="text-xl font-bold text-black/90">Order note</h2>
                  <p className="whitespace-pre-wrap break-words text-sm leading-6 text-black/75">
                    {order.customerNote}
                  </p>
                </div>
              ) : null}

              {order.campaign ? (
                <div className="rounded-2xl bg-[#f8fbff] p-4 text-sm">
                  <p className="font-semibold text-black">Campaign</p>
                  <p className="mt-1 text-black/70">{order.campaign.title}</p>
                </div>
              ) : null}

              {order.refunds.length > 0 ? (
                <div className="space-y-3">
                  <h2 className="text-xl font-bold text-black/90">Refunds</h2>
                  {order.refunds.map((refund) => (
                    <div
                      key={refund.id}
                      className="flex items-center justify-between rounded-2xl border border-black/10 p-4 text-sm"
                    >
                      <div>
                        <p className="font-semibold">{refund.status.replaceAll('_', ' ')}</p>
                        {refund.reason ? <p className="text-black/60">{refund.reason}</p> : null}
                      </div>
                      <p className="font-semibold">
                        {formatCurrency(refund.amount, refund.currency)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : null}

              {order.shipment ? (
                <div className="space-y-3 rounded-2xl border border-black/10 p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-xl font-bold text-black/90">Shipment</h2>
                    <p className="text-sm font-semibold text-black/70">
                      {order.shipment.status.replaceAll('_', ' ')}
                    </p>
                  </div>
                  <p className="text-sm text-black/70">{order.shipment.carrierName}</p>
                  {order.shipment.trackingNumber ? (
                    <p className="text-sm text-black/80">
                      Tracking:{' '}
                      {order.shipment.trackingUrl ? (
                        <a
                          href={order.shipment.trackingUrl}
                          className="hover:opacity-80 transition font-semibold text-[#004385] underline"
                          target="_blank"
                          rel="noreferrer"
                        >
                          {order.shipment.trackingNumber}
                        </a>
                      ) : (
                        <span className="font-semibold">{order.shipment.trackingNumber}</span>
                      )}
                    </p>
                  ) : null}
                  {order.shipment.estimatedDeliveryAt ? (
                    <p className="text-sm text-black/60">
                      Estimated delivery:{' '}
                      {new Date(order.shipment.estimatedDeliveryAt).toLocaleDateString()}
                    </p>
                  ) : null}
                  {order.shipment.exceptionMessage ? (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      {order.shipment.exceptionMessage}
                    </p>
                  ) : null}
                  <ol className="space-y-2 border-t border-black/10 pt-3">
                    {order.shipment.events.map((event) => (
                      <li key={event.id} className="text-sm text-black/75">
                        <span className="font-semibold">{event.type.replaceAll('_', ' ')}</span>
                        <span className="text-black/50">
                          {' '}
                          · {new Date(event.occurredAt).toLocaleString()}
                        </span>
                        {event.customerMessage ? (
                          <p className="text-black/60">{event.customerMessage}</p>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-black/15 bg-[#fafafa] p-4 text-sm text-black/70">
                  {order.shipmentPlaceholder ?? 'Shipping updates will appear here when available.'}
                </div>
              )}

              {retryMessage ? <p className="text-sm text-red-700">{retryMessage}</p> : null}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void orderQuery.refetch()}
                  className="enabled:hover:bg-black/5 transition inline-flex rounded-lg border border-black/15 px-5 py-3 text-sm font-semibold text-black"
                >
                  Refresh
                </button>
                {order.paymentStatus === PaymentStatus.SUCCEEDED &&
                INVOICEABLE_STATUSES.includes(order.status) ? (
                  <button
                    type="button"
                    onClick={() => void handleDownloadInvoice()}
                    disabled={isDownloadingInvoice}
                    className="enabled:hover:bg-black/5 transition inline-flex rounded-lg border border-border px-5 py-3 text-sm font-semibold text-foreground disabled:opacity-60"
                  >
                    {isDownloadingInvoice ? 'Preparing invoice...' : 'Download invoice'}
                  </button>
                ) : null}
                {order.paymentRetryEligible ? (
                  <button
                    type="button"
                    onClick={() => void handleRetryPayment()}
                    disabled={isRetrying}
                    className="enabled:hover:bg-tamiym-blue/5 transition inline-flex rounded-lg border border-[#004385] px-5 py-3 text-sm font-semibold text-[#004385] disabled:opacity-60"
                  >
                    {isRetrying ? 'Redirecting...' : 'Retry payment'}
                  </button>
                ) : null}
                {order.status === OrderStatus.PENDING_PAYMENT && !isConfirmingCancel ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCancelError(null);
                      setIsConfirmingCancel(true);
                    }}
                    className="inline-flex rounded-lg border border-destructive px-5 py-3 text-sm font-semibold text-destructive"
                  >
                    Cancel order
                  </button>
                ) : null}
                <Link
                  href={`/orders/${order.id}/confirm`}
                  className="hover:bg-tamiym-blue/90 transition inline-flex rounded-lg bg-[#004385] px-5 py-3 text-sm font-semibold text-white"
                >
                  Payment confirmation
                </Link>
              </div>

              {order.status === OrderStatus.PENDING_PAYMENT && isConfirmingCancel ? (
                <div
                  role="group"
                  aria-labelledby="cancel-order-title"
                  className="space-y-3 rounded-2xl border border-destructive p-4"
                >
                  <h2 id="cancel-order-title" className="text-base font-bold text-foreground">
                    Cancel this order?
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    The order will be cancelled and its stock is released. This cannot be undone. If
                    you have already paid, do not cancel: contact support instead.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => void handleCancelOrder()}
                      disabled={isCancelling}
                      className="enabled:hover:opacity-90 transition inline-flex rounded-lg bg-destructive px-5 py-3 text-sm font-semibold text-destructive-foreground disabled:opacity-60"
                    >
                      {isCancelling ? 'Cancelling...' : 'Yes, cancel order'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsConfirmingCancel(false)}
                      disabled={isCancelling}
                      className="enabled:hover:bg-black/5 transition inline-flex rounded-lg border border-border px-5 py-3 text-sm font-semibold text-foreground disabled:opacity-60"
                    >
                      Keep order
                    </button>
                  </div>
                </div>
              ) : null}
              {invoiceError ? (
                <p role="alert" className="text-sm text-destructive">
                  {invoiceError}
                </p>
              ) : null}
              {cancelError ? (
                <p role="alert" className="text-sm text-destructive">
                  {cancelError}
                </p>
              ) : null}
            </section>

            <aside className="h-fit space-y-4 rounded-[28px] border border-black/10 bg-white p-6 shadow-[0_4px_12px_rgba(0,0,0,0.08)]">
              <h2 className="text-xl font-bold text-black/90">Payment attempts</h2>
              {order.payments.length === 0 ? (
                <p className="text-sm text-black/60">No payment attempts yet.</p>
              ) : (
                <ul className="space-y-3 text-sm">
                  {order.payments.map((payment) => (
                    <li key={payment.id} className="rounded-2xl bg-[#f8fbff] p-3">
                      <p className="font-semibold">{payment.status.replaceAll('_', ' ')}</p>
                      <p className="mt-1 text-black/70">
                        {formatCurrency(payment.amount, payment.currency)}
                      </p>
                      {payment.providerRef ? (
                        <p className="mt-1 text-xs text-black/50">Ref {payment.providerRef}</p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {order.paymentReference ? (
                <p className="text-xs text-black/55">
                  Order payment reference: {order.paymentReference}
                </p>
              ) : null}
            </aside>
          </div>
        ) : null}
      </div>
    </>
  );
}
