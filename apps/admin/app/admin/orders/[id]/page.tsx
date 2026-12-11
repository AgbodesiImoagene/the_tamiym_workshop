'use client';

import { AdminShell, formatAdminCurrency, formatAdminDate } from '@/components/admin-shell';
import { AdminOrderShipments } from '@/components/admin-order-shipments';
import { AdminStatusBadge } from '@/components/admin-status-badge';
import { ItemPhoto, OrderPrintFiles } from '@/components/order-print-files';
import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { createAdminRefund, getAdminOrder, updateAdminOrderStatus } from '@/lib/dashboard';
import { orderAccess } from '@/lib/order-access';
import type { ApiError } from '@/lib/api';
import {
  clearRefundAttempt,
  loadRefundAttempt,
  refundErrorMessage,
  refundOutcomeNotice,
  refundReasonLabel,
  saveRefundAttempt,
  shouldRenewRefundKey,
  type RefundAttempt,
} from '@/lib/refunds';
import { OrderStatus } from '@tamiym/types';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Textarea,
} from '@tamiym/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';

// FULFILLED and DELIVERED are not choices here: only the shipment panel moves an order
// there (TTW-040), and the API refuses them on this route.
const statusOptions = [OrderStatus.PROCESSING, OrderStatus.CANCELLED];

export default function AdminOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;
  const queryClient = useQueryClient();
  const [selectedStatus, setSelectedStatus] = useState(OrderStatus.PROCESSING);
  // null until the admin types, so a late payment can be prefilled.
  const [typedRefundAmount, setRefundAmount] = useState<string | null>(null);
  const [refundReasonCode, setRefundReasonCode] = useState('');
  const [refundNote, setRefundNote] = useState('');
  const [attempt, setAttempt] = useState<RefundAttempt | null>(() => loadRefundAttempt(orderId));
  const [attemptError, setAttemptError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const permissions = useMyAdminPermissions();
  const access = orderAccess(permissions.held, !permissions.isLoading && !permissions.isError);

  const orderQuery = useQuery({
    queryKey: ['admin-order', orderId],
    queryFn: () => getAdminOrder(orderId),
    enabled: typeof orderId === 'string' && access.canView,
  });

  const statusMutation = useMutation({
    mutationFn: (status: string) => updateAdminOrderStatus(orderId, status),
    onSuccess: async () => {
      setMessage('Order status updated.');
      setError(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-order', orderId] });
      await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: (mutationError: Error) => {
      setError(mutationError.message || 'We could not update the order status.');
      setMessage(null);
    },
  });

  const forgetAttempt = (key: string) => {
    clearRefundAttempt(orderId, key);
    setAttempt(null);
    setAttemptError(null);
  };

  const resetRefundForm = () => {
    setRefundAmount(null);
    setRefundReasonCode('');
    setRefundNote('');
  };

  const refreshOrder = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-order', orderId] });
    await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
  };

  const refundMutation = useMutation({
    mutationFn: ({ key, ...input }: RefundAttempt) =>
      createAdminRefund(orderId, { ...input, idempotencyKey: key }),
    onSuccess: async (result, sent) => {
      const notice = refundOutcomeNotice(result);
      if (notice) {
        forgetAttempt(sent.key);
        resetRefundForm();
        setMessage(notice.tone === 'success' ? notice.text : null);
        setError(notice.tone === 'error' ? notice.text : null);
      }
      await refreshOrder();
    },
    onError: async (mutationError: ApiError, sent) => {
      if (shouldRenewRefundKey({ errorStatusCode: mutationError.statusCode })) {
        forgetAttempt(sent.key);
        setError(refundErrorMessage(mutationError));
      } else {
        // Without a status the API did not answer: there is nothing of its own to show.
        setAttemptError(mutationError.statusCode ? refundErrorMessage(mutationError) : null);
      }
      await refreshOrder();
    },
  });

  const sendRefund = (next: RefundAttempt) => {
    setMessage(null);
    setError(null);
    setAttemptError(null);
    // Saved before sending: a reload during the request must not lose the key.
    saveRefundAttempt(orderId, next);
    setAttempt(next);
    refundMutation.mutate(next);
  };

  const order = orderQuery.data;
  const allowedReasonCodes = order?.refundOptions?.allowedReasonCodes ?? [];
  const refundBlockedMessage = order?.refundOptions?.blockedMessage ?? null;
  const requiredAmount = order?.refundOptions?.requiredAmount ?? null;
  const unresolved = attempt !== null && !refundMutation.isPending;
  const refundBlocked = allowedReasonCodes.length === 0 || unresolved;
  const refundAmount = typedRefundAmount ?? (requiredAmount === null ? '' : String(requiredAmount));
  // A refetch can withdraw the chosen reason (the order moved on).
  const reasonCode = allowedReasonCodes.includes(refundReasonCode)
    ? refundReasonCode
    : requiredAmount === null
      ? ''
      : allowedReasonCodes[0];

  return (
    <AdminShell
      activeNav="orders"
      title="Order detail"
      description="Review the full order context before moving status or initiating any refund flow."
    >
      {permissions.isLoading ? (
        <p className="text-sm text-black/55">Loading order detail...</p>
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
      ) : orderQuery.isLoading ? (
        <p className="text-sm text-black/55">Loading order detail...</p>
      ) : !order ? (
        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardContent className="space-y-4 p-8">
            <h2 className="text-xl font-semibold text-tamiym-blue">Order unavailable</h2>
            <p className="text-sm text-black/65">
              We could not load this order right now. It may not exist or the API request failed.
            </p>
            <Link
              href="/admin/orders"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-accent px-5 text-sm font-medium text-accent-foreground"
            >
              Back to orders
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Order summary</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl bg-[#f7f9fc] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                    Order ID
                  </p>
                  <p className="mt-2 text-sm font-semibold text-tamiym-blue">{order.id}</p>
                  <div className="mt-3 flex flex-wrap gap-2" data-testid="admin-order-status">
                    <AdminStatusBadge value={order.status} />
                    <AdminStatusBadge value={order.paymentStatus} />
                  </div>
                </div>
                <div className="rounded-2xl bg-[#f7f9fc] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                    Created
                  </p>
                  <p className="mt-2 text-sm text-black/75">{formatAdminDate(order.createdAt)}</p>
                  <p className="mt-3 text-sm font-semibold text-tamiym-blue">
                    {formatAdminCurrency(Number(order.totalAmount), order.currency)}
                  </p>
                </div>
                <div className="rounded-2xl bg-[#f7f9fc] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                    Customer
                  </p>
                  <p className="mt-2 text-sm font-semibold text-black">
                    {[order.user.firstName, order.user.lastName].filter(Boolean).join(' ') ||
                      'Unnamed customer'}
                  </p>
                  <p className="mt-1 text-sm text-black/65">{order.user.email}</p>
                </div>
                <div className="rounded-2xl bg-[#f7f9fc] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-black/45">
                    Shipping address
                  </p>
                  <div className="mt-2 space-y-1 text-sm text-black/65">
                    <p className="font-semibold text-black">
                      {order.shipRecipientName || 'No recipient name'}
                    </p>
                    <p>{order.shipLine1}</p>
                    {order.shipLine2 ? <p>{order.shipLine2}</p> : null}
                    <p>
                      {order.shipCity}, {order.shipState}
                    </p>
                    {order.shipPostalCode ? <p>{order.shipPostalCode}</p> : null}
                    <p>{order.shipCountry}</p>
                    {order.shipPhone ? <p>{order.shipPhone}</p> : null}
                    {order.shipLandmark ? <p>Landmark: {order.shipLandmark}</p> : null}
                    {order.shipInstructions ? (
                      <div className="pt-2">
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                          Delivery instructions
                        </p>
                        <p
                          data-testid="order-delivery-instructions"
                          className="mt-1 whitespace-pre-wrap break-words text-foreground"
                        >
                          {order.shipInstructions}
                        </p>
                      </div>
                    ) : null}
                  </div>
                </div>
              </CardContent>
            </Card>

            {order.customerNote ? (
              <Card className="rounded-[1.75rem] border-black/8 shadow-none">
                <CardHeader>
                  <CardTitle>Customer note</CardTitle>
                </CardHeader>
                <CardContent>
                  <p
                    data-testid="admin-order-customer-note"
                    className="whitespace-pre-wrap break-words text-sm text-black/75"
                  >
                    {order.customerNote}
                  </p>
                </CardContent>
              </Card>
            ) : null}

            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Items</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {order.items.map((item) => (
                  <div key={item.id} className="rounded-2xl border border-black/8 bg-[#f7f9fc] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <ItemPhoto
                          url={item.productPreview?.photoUrl}
                          alt={`${item.product.name}, ${item.variant.name}`}
                        />
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-tamiym-blue">
                            {item.product.name}
                          </p>
                          <p className="text-xs text-black/55">
                            Variant: {item.variant.name} ({item.variant.sku})
                          </p>
                          {item.design ? (
                            <p className="text-xs text-black/55">Design: {item.design.name}</p>
                          ) : null}
                        </div>
                      </div>
                      <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-black/70">
                        Qty {item.quantity}
                      </span>
                    </div>
                    {item.design || item.printFiles ? (
                      <OrderPrintFiles
                        printFiles={item.printFiles}
                        productPreview={item.productPreview}
                      />
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Refunds</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {(order.refunds ?? []).length === 0 ? (
                  <p className="text-sm text-black/55">No refunds recorded for this order.</p>
                ) : (
                  (order.refunds ?? []).map((refund) => (
                    <div
                      key={refund.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/8 bg-[#f7f9fc] p-4"
                    >
                      <div className="space-y-1">
                        <AdminStatusBadge value={refund.status} />
                        <p className="text-xs text-black/55">
                          {formatAdminDate(refund.createdAt)}
                          {refund.reason ? ` · ${refund.reason}` : ''}
                        </p>
                      </div>
                      <p className="text-sm font-semibold text-tamiym-blue">
                        {formatAdminCurrency(
                          Number(refund.amount),
                          refund.currency || order.currency
                        )}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Payment and shipping totals</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-black/68">
                <div className="flex items-center justify-between rounded-2xl bg-[#f7f9fc] px-4 py-3">
                  <span>Subtotal</span>
                  <span className="font-semibold text-black">
                    {formatAdminCurrency(Number(order.subtotalAmount), order.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-[#f7f9fc] px-4 py-3">
                  <span>Discount</span>
                  <span className="font-semibold text-black">
                    {formatAdminCurrency(Number(order.discountAmount), order.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-[#f7f9fc] px-4 py-3">
                  <span>Shipping fee</span>
                  <span className="font-semibold text-black">
                    {formatAdminCurrency(Number(order.shippingFee), order.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-[#f7f9fc] px-4 py-3">
                  <span>Total</span>
                  <span className="font-semibold text-tamiym-blue">
                    {formatAdminCurrency(Number(order.totalAmount), order.currency)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            {access.showActions ? (
              <Card className="rounded-[1.75rem] border-black/8 shadow-none">
                <CardHeader>
                  <CardTitle>Actions</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  {access.canManage ? (
                    <div className="space-y-2">
                      <Label htmlFor="status">Update status</Label>
                      <select
                        id="status"
                        value={selectedStatus}
                        onChange={(event) => setSelectedStatus(event.target.value as OrderStatus)}
                        className="h-11 w-full rounded-xl border border-black/10 bg-white px-3 text-sm"
                      >
                        {statusOptions.map((status) => (
                          <option key={status} value={status}>
                            {status.replaceAll('_', ' ')}
                          </option>
                        ))}
                      </select>
                      <Button
                        className="w-full"
                        onClick={() => {
                          setMessage(null);
                          setError(null);
                          statusMutation.mutate(selectedStatus);
                        }}
                        disabled={statusMutation.isPending}
                      >
                        {statusMutation.isPending ? 'Updating...' : 'Update order status'}
                      </Button>
                    </div>
                  ) : null}

                  {access.canRefund ? (
                    <>
                      {refundBlockedMessage ? (
                        <p className="text-sm text-muted-foreground" data-testid="refund-blocked">
                          {refundBlockedMessage}
                        </p>
                      ) : null}
                      <div className="space-y-2">
                        <Label htmlFor="refundAmount">Refund amount</Label>
                        <Input
                          id="refundAmount"
                          type="number"
                          min="0"
                          step="0.01"
                          value={refundAmount}
                          onChange={(event) => setRefundAmount(event.target.value)}
                          placeholder="Amount in major currency"
                          disabled={refundBlocked}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="refundReason">Refund reason</Label>
                        <select
                          id="refundReason"
                          value={reasonCode}
                          onChange={(event) => setRefundReasonCode(event.target.value)}
                          required
                          disabled={refundBlocked}
                          className="h-11 w-full rounded-xl border border-input bg-background px-3 text-sm disabled:opacity-50"
                        >
                          <option value="" disabled>
                            Select a reason
                          </option>
                          {allowedReasonCodes.map((code) => (
                            <option key={code} value={code}>
                              {refundReasonLabel(code)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="refundNote">Note (visible to the customer)</Label>
                        <Textarea
                          id="refundNote"
                          value={refundNote}
                          onChange={(event) => setRefundNote(event.target.value)}
                          placeholder="Optional context for this refund"
                          disabled={refundBlocked}
                        />
                      </div>
                      <Button
                        variant="secondary"
                        className="w-full"
                        onClick={() =>
                          sendRefund({
                            key: `admin-refund:${orderId}:${crypto.randomUUID()}`,
                            amount: Number(refundAmount),
                            reasonCode,
                            reason: refundNote || undefined,
                          })
                        }
                        disabled={
                          refundMutation.isPending || refundBlocked || !refundAmount || !reasonCode
                        }
                      >
                        {refundMutation.isPending ? 'Submitting...' : 'Initiate refund'}
                      </Button>

                      {unresolved ? (
                        <div
                          role="alert"
                          data-testid="refund-unresolved"
                          className="space-y-3 rounded-2xl border border-destructive/40 p-4 text-sm"
                        >
                          <p className="font-semibold text-destructive">
                            We do not know if this refund went through. Check the Refunds list
                            before retrying.
                          </p>
                          <p className="text-muted-foreground">
                            {formatAdminCurrency(attempt.amount, order.currency)} ·{' '}
                            {refundReasonLabel(attempt.reasonCode)}
                          </p>
                          {attemptError ? (
                            <p className="text-muted-foreground">{attemptError}</p>
                          ) : null}
                          <Button className="w-full" onClick={() => sendRefund(attempt)}>
                            Retry this refund
                          </Button>
                          <Button
                            variant="outline"
                            className="w-full"
                            onClick={() => {
                              forgetAttempt(attempt.key);
                              resetRefundForm();
                            }}
                          >
                            Start a different refund
                          </Button>
                        </div>
                      ) : null}
                    </>
                  ) : null}

                  {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
                  {error ? <p className="text-sm text-red-700">{error}</p> : null}
                </CardContent>
              </Card>
            ) : null}

            <AdminOrderShipments
              orderId={orderId}
              orderStatus={order.status}
              shipments={order.shipments ?? []}
              canManage={access.canManage}
              onChanged={async () => {
                await queryClient.invalidateQueries({ queryKey: ['admin-order', orderId] });
                await queryClient.invalidateQueries({ queryKey: ['admin-orders'] });
              }}
            />

            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Status guide</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm leading-6 text-black/65">
                <p>`PROCESSING` after payment verification and production handoff.</p>
                <p>`FULFILLED` is set automatically when you create the shipment.</p>
                <p>`DELIVERED` is set automatically when the shipment is marked as delivered.</p>
                <p>`PARTIALLY_REFUNDED` after a provider-confirmed partial refund.</p>
                <p>`REFUNDED` only when confirmed refunds cover the full capture.</p>
                <p>`CANCELLED` is only safe for orders that have not progressed.</p>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
