import { apiClient } from './api';
import type { OrderStatus, PaymentStatus } from '@tamiym/types';
import type { ShippingOption } from './delivery-options';

export interface QuoteLineItem {
  variantId: string;
  quantity: number;
  designId?: string;
  campaignId?: string;
}

export interface OrderQuote {
  currency: string;
  subtotalAmount: number;
  discountAmount: number;
  shippingFee: number;
  vatAmount: number;
  totalAmount: number;
  /** True when `vatAmount` is already part of the prices (TTW-278). */
  pricesIncludeVat?: boolean;
  /** What rounding the total added (above 0) or removed (below 0). */
  roundingAdjustment?: number;
  /** TTW-153: every delivery option of the zone; `shippingFee` is that of the selected one. */
  shippingOptions?: ShippingOption[];
  /** One entry per quoted line: the server unit price, view surcharge included (TTW-058). */
  items: Array<{
    variantId: string;
    designId?: string | null;
    quantity: number;
    unitFinalPrice: number;
    lineTotal: number;
  }>;
}

export interface CustomerOrderOptionPresentation {
  option: string;
  optionCode: string;
  value: string;
  valueCode: string;
}

export interface CustomerOrderItemDetail {
  id: string;
  productId: string;
  variantId: string;
  designId?: string | null;
  campaignId?: string | null;
  quantity: number;
  unitFinalPrice: number;
  lineTotal: number;
  productNameSnapshot: string;
  variantDisplaySnapshot: string;
  optionPresentationSnapshot?: CustomerOrderOptionPresentation[] | null;
  /** Photo of the ordered product in the ordered colour (TTW-306); null when it has none. */
  imageUrl?: string | null;
  snapshotSource: string;
  snapshotVersion: number;
  legacySnapshotDisclosure?: boolean;
}

export interface CustomerOrderShippingSnapshot {
  recipientName?: string | null;
  phone?: string | null;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  postalCode?: string | null;
  country: string;
  landmark?: string | null;
  instructions?: string | null;
}

export interface CustomerOrderPaymentSummary {
  id: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  providerRef?: string | null;
  createdAt: string;
  expiresAt?: string | null;
}

export interface CustomerOrderRefundSummary {
  id: string;
  status: string;
  amount: number;
  currency: string;
  reason?: string | null;
  createdAt: string;
}

/** Explicit customer order-detail contract (TTW-033). */
export interface CustomerOrderDetail {
  policyVersion: string;
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  currency: string;
  subtotalAmount: number;
  shippingFee: number;
  discountAmount: number;
  vatAmount?: number | null;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string | null;
  cancelledAt?: string | null;
  paymentReference?: string | null;
  items: CustomerOrderItemDetail[];
  shipping: CustomerOrderShippingSnapshot;
  /** Plain text typed by the customer at checkout; show it as text, never as HTML. */
  customerNote?: string | null;
  payments: CustomerOrderPaymentSummary[];
  refunds: CustomerOrderRefundSummary[];
  refundedAmountConfirmed: number;
  campaign?: { id: string; title: string; slug: string } | null;
  campaignId?: string | null;
  paymentRetryEligible: boolean;
  shipment?: CustomerShipmentSummary | null;
  shipmentPlaceholder?: string | null;
}

export interface CustomerShipmentEvent {
  id: string;
  type: string;
  occurredAt: string;
  customerMessage?: string | null;
  exceptionCode?: string | null;
}

export interface CustomerShipmentSummary {
  policyVersion: string;
  id: string;
  status: string;
  carrierName: string;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  estimatedDeliveryAt?: string | null;
  exceptionCode?: string | null;
  exceptionMessage?: string | null;
  events: CustomerShipmentEvent[];
}

export async function quoteOrder(input: {
  shippingAddressId: string;
  items: QuoteLineItem[];
  /** The delivery option chosen among the quote's options; left out, the server picks one. */
  serviceLevel?: string;
  /** Discount code (TTW-096); left out, only discounts without a code apply. */
  discountCode?: string;
}) {
  return apiClient.post<OrderQuote>('/orders/quote', input);
}

export async function createOrder(input: {
  shippingAddressId: string;
  items: QuoteLineItem[];
  idempotencyKey?: string;
  customerNote?: string;
  serviceLevel?: string;
  discountCode?: string;
}) {
  // A known idempotency key returns the existing order, whatever its state (TTW-037).
  return apiClient.post<{
    id: string;
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    expiresAt?: string | null;
  }>('/orders', input);
}

export async function initiateOrderPayment(orderId: string, customerEmail?: string) {
  return apiClient.post<{
    authorizationUrl: string;
    reference: string;
    accessCode: string;
  }>(`/orders/${orderId}/initiate-payment`, { customerEmail });
}

export async function getCustomerOrderDetail(orderId: string) {
  return apiClient.get<CustomerOrderDetail>(`/orders/${orderId}`);
}

/** Cancel one of my unpaid orders (TTW-107). Returns the cancelled order. */
export async function cancelCustomerOrder(orderId: string) {
  return apiClient.post<CustomerOrderDetail>(`/orders/${orderId}/cancel`, {});
}

/** Download the VAT invoice of one of my paid orders (TTW-108). Returns the PDF. */
export async function downloadOrderInvoice(orderId: string): Promise<Blob> {
  return apiClient.getBlob(`/orders/${orderId}/invoice`);
}
