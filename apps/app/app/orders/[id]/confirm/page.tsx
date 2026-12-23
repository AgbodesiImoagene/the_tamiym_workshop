'use client';

import { OrderStatusBanner } from '@/components/order-status-banner';
import { CustomerDashboardShell, formatCurrency } from '@/components/customer-dashboard-shell';
import { ApiError } from '@/lib/auth';
import { displayNameOf, useRequireUser } from '@/lib/current-user';
import { clearCartIfPendingOrder } from '@/lib/cart-store';
import { getCustomerOrderDetail, initiateOrderPayment } from '@/lib/checkout';
import {
  canDownloadInvoice,
  hasBlockingRefund,
  REFUNDED_ORDER_NO_RECEIPT,
  saveOrderInvoice,
} from '@/lib/invoice-download';
import { formatOrderStatusLabel, getOrderStatusExplanation } from '@/lib/order-status';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

export default function OrderConfirmPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const { user, error } = useRequireUser();
  const [retryMessage, setRetryMessage] = useState<string | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [isDownloadingReceipt, setIsDownloadingReceipt] = useState(false);

  const orderQuery = useQuery({
    queryKey: ['customer-order-confirm', params.id],
    queryFn: () => getCustomerOrderDetail(params.id),
    enabled: !!user && typeof params.id === 'string',
    refetchInterval: (query) => {
      const paymentStatus = query.state.data?.paymentStatus;
      return paymentStatus === 'PENDING' || paymentStatus === 'INITIATED' ? 3000 : false;
    },
  });

  // The checkout keeps the cart until the backend confirms payment (TTW-037).
  const confirmedOrderId =
    orderQuery.data?.paymentStatus === 'SUCCEEDED' ? orderQuery.data.id : null;
  useEffect(() => {
    if (confirmedOrderId) {
      clearCartIfPendingOrder(confirmedOrderId);
    }
  }, [confirmedOrderId]);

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

  async function handleDownloadReceipt() {
    if (isDownloadingReceipt || !orderQuery.data) {
      return;
    }
    setReceiptError(null);
    setIsDownloadingReceipt(true);
    try {
      await saveOrderInvoice(orderQuery.data.id, 'receipt');
    } catch (err) {
      const apiError = err as ApiError;
      setReceiptError(apiError.message || 'We could not prepare this receipt. Please try again.');
    } finally {
      setIsDownloadingReceipt(false);
    }
  }

  if (error && error.statusCode !== 401) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-red-700">{error.message || 'Failed to load user data'}</p>
      </div>
    );
  }

  return (
    <CustomerDashboardShell activeNav="orders" displayName={displayNameOf(user)}>
      <div className="mt-10 grid gap-8 lg:mt-0 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="space-y-6 rounded-[28px] border border-black/10 bg-white p-6 shadow-[0_4px_12px_rgba(0,0,0,0.08)]">
          <div className="space-y-2">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#004385]">
              Order Confirmation
            </p>
            {orderQuery.data ? (
              <OrderStatusBanner
                paymentStatus={orderQuery.data.paymentStatus}
                orderStatus={orderQuery.data.status}
              />
            ) : (
              <h1 className="text-[32px] font-bold tracking-[-0.02em] text-black/90">
                Checking payment status
              </h1>
            )}
            {searchParams.get('reference') ? (
              <p className="text-xs text-black/55">
                Paystack reference: {searchParams.get('reference')}
              </p>
            ) : null}
          </div>

          {orderQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading order details...</p>
          ) : orderQuery.isError ? (
            <p className="text-sm text-red-700">We could not load this order right now.</p>
          ) : orderQuery.data ? (
            <>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl bg-[#f8fbff] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/50">
                    Order ID
                  </p>
                  <p className="mt-2 break-all text-sm font-semibold text-black">
                    {orderQuery.data.id}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f8fbff] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/50">
                    Payment
                  </p>
                  <p className="mt-2 text-sm font-semibold text-black">
                    {orderQuery.data.paymentStatus}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f8fbff] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/50">
                    Order status
                  </p>
                  <p className="mt-2 text-sm font-semibold text-black">
                    {formatOrderStatusLabel(orderQuery.data.status)}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-black/60">
                    {getOrderStatusExplanation(orderQuery.data.status)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f8fbff] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/50">
                    Total
                  </p>
                  <p className="mt-2 text-sm font-semibold text-black">
                    {formatCurrency(orderQuery.data.totalAmount, String(orderQuery.data.currency))}
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <h2 className="text-xl font-bold text-black/90">Items</h2>
                <div className="space-y-3">
                  {orderQuery.data.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-4 rounded-2xl border border-black/10 p-4"
                    >
                      <div>
                        <p className="font-semibold text-black">{item.productNameSnapshot}</p>
                        <p className="text-sm text-black/60">{item.variantDisplaySnapshot}</p>
                      </div>
                      <p className="text-sm font-semibold text-black">Qty {item.quantity}</p>
                    </div>
                  ))}
                </div>
              </div>

              {retryMessage ? <p className="text-sm text-red-700">{retryMessage}</p> : null}
              {orderQuery.data.paymentStatus === 'SUCCEEDED' &&
              hasBlockingRefund(orderQuery.data.refunds) ? (
                <p className="text-sm text-black/60">{REFUNDED_ORDER_NO_RECEIPT}</p>
              ) : null}
              {receiptError ? (
                <p role="alert" className="text-sm text-red-700">
                  {receiptError}
                </p>
              ) : null}

              <div className="flex flex-wrap gap-3">
                <Link
                  href={`/dashboard/orders/${orderQuery.data.id}`}
                  className="hover:bg-tamiym-blue/90 transition inline-flex rounded-lg bg-[#004385] px-5 py-3 text-sm font-semibold text-white"
                >
                  View order detail
                </Link>
                <button
                  type="button"
                  onClick={() => void orderQuery.refetch()}
                  className="enabled:hover:bg-black/5 transition inline-flex rounded-lg border border-black/15 px-5 py-3 text-sm font-semibold text-black"
                >
                  Refresh status
                </button>
                {canDownloadInvoice(
                  orderQuery.data.paymentStatus,
                  orderQuery.data.status,
                  orderQuery.data.refunds
                ) ? (
                  <button
                    type="button"
                    onClick={() => void handleDownloadReceipt()}
                    disabled={isDownloadingReceipt}
                    className="enabled:hover:bg-black/5 transition inline-flex rounded-lg border border-black/15 px-5 py-3 text-sm font-semibold text-black disabled:opacity-60"
                  >
                    {isDownloadingReceipt ? 'Preparing receipt...' : 'Download receipt'}
                  </button>
                ) : null}
                {orderQuery.data.paymentRetryEligible ? (
                  <button
                    type="button"
                    onClick={() => void handleRetryPayment()}
                    disabled={isRetrying}
                    className="enabled:hover:bg-tamiym-blue/5 transition inline-flex rounded-lg border border-[#004385] px-5 py-3 text-sm font-semibold text-[#004385] disabled:opacity-60"
                  >
                    {isRetrying ? 'Redirecting...' : 'Retry payment'}
                  </button>
                ) : null}
              </div>
            </>
          ) : null}
        </section>

        <aside className="h-fit rounded-[28px] border border-black/10 bg-white p-6 shadow-[0_4px_12px_rgba(0,0,0,0.08)]">
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-black/90">What happens next?</h2>
            <div className="space-y-3 text-sm leading-6 text-black/70">
              <p>1. We verify the Paystack redirect against your real order status.</p>
              <p>2. Successful payments move your order into the production queue.</p>
              <p>3. You can track the latest status anytime from your order detail page.</p>
            </div>
          </div>
        </aside>
      </div>
    </CustomerDashboardShell>
  );
}
