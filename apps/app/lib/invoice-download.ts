import { OrderStatus, PaymentStatus } from '@tamiym/types';
import { downloadOrderInvoice } from '@/lib/checkout';

/** Statuses of a paid order that can be invoiced (TTW-108). Mirrors the API's rule. */
const INVOICEABLE_STATUSES: string[] = [
  OrderStatus.PAID,
  OrderStatus.PROCESSING,
  OrderStatus.FULFILLED,
  OrderStatus.DELIVERED,
];

/** True when the order is paid and the API will produce its invoice / receipt PDF. */
export function canDownloadInvoice(paymentStatus: string, orderStatus: string): boolean {
  return paymentStatus === PaymentStatus.SUCCEEDED && INVOICEABLE_STATUSES.includes(orderStatus);
}

/** Fetches the invoice PDF of an order and saves it through the browser (TTW-108, TTW-385). */
export async function saveOrderInvoice(orderId: string, filePrefix = 'invoice'): Promise<void> {
  const file = await downloadOrderInvoice(orderId);
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filePrefix}-${orderId}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
