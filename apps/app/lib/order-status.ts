import { OrderStatus, PaymentStatus } from '@tamiym/types';

export interface OrderStatusPresentation {
  title: string;
  body: string;
  tone: 'success' | 'danger' | 'warning' | 'neutral' | 'info';
}

/**
 * Shared customer-facing order/payment status copy (TTW-033).
 * Used by confirmation and account order detail.
 */
export function getOrderStatusPresentation(
  paymentStatus?: PaymentStatus,
  orderStatus?: OrderStatus
): OrderStatusPresentation {
  if (paymentStatus === PaymentStatus.SUCCEEDED) {
    if (orderStatus === OrderStatus.DELIVERED) {
      return {
        title: 'Delivered',
        body: 'Your order has been delivered. Thank you for shopping with Tamiym Workshop.',
        tone: 'success',
      };
    }
    if (orderStatus === OrderStatus.FULFILLED) {
      return {
        title: 'On the way',
        body: 'Your order has been fulfilled and is heading to fulfillment/shipping.',
        tone: 'info',
      };
    }
    if (orderStatus === OrderStatus.PROCESSING) {
      return {
        title: 'In production',
        body: 'Payment is confirmed and your order is being prepared.',
        tone: 'info',
      };
    }
    if (orderStatus === OrderStatus.PARTIALLY_REFUNDED) {
      return {
        title: 'Partially refunded',
        body: 'A partial refund has been confirmed for this order. Remaining fulfillment continues as shown below.',
        tone: 'warning',
      };
    }
    if (orderStatus === OrderStatus.REFUNDED) {
      return {
        title: 'Refunded',
        body: 'This order has been fully refunded.',
        tone: 'neutral',
      };
    }
    return {
      title: 'Payment confirmed',
      body: 'Your payment was received successfully. We have your order and it is now in our fulfillment flow.',
      tone: 'success',
    };
  }

  if (paymentStatus === PaymentStatus.FAILED) {
    return {
      title: 'Payment failed',
      body: 'The payment attempt did not complete. You can retry payment when it is still eligible.',
      tone: 'danger',
    };
  }

  if (orderStatus === OrderStatus.CANCELLED) {
    return {
      title: 'Order cancelled',
      body: 'This order is no longer active. Create a new order from your cart when you are ready.',
      tone: 'neutral',
    };
  }

  return {
    title: 'Waiting for payment confirmation',
    body: 'We are still checking the payment status for this order. Paystack and the webhook can take a moment to settle.',
    tone: 'warning',
  };
}

export function formatOrderStatusLabel(status: string): string {
  return status.replaceAll('_', ' ');
}

/**
 * One plain sentence for the customer under the "Order status" value (TTW-385).
 * An unknown or missing status gets a neutral "we are checking" sentence.
 */
export function getOrderStatusExplanation(orderStatus?: OrderStatus): string {
  switch (orderStatus) {
    case OrderStatus.DRAFT:
      return 'Your order has been created but not placed yet.';
    case OrderStatus.PENDING_PAYMENT:
      return 'We are waiting for your payment to be confirmed. This usually takes a few moments.';
    case OrderStatus.PAID:
      return 'We have your payment. Your order will move to production shortly.';
    case OrderStatus.PROCESSING:
      return 'Your order is being produced and prepared for shipping.';
    case OrderStatus.FULFILLED:
      return 'Your order is ready and on its way to you.';
    case OrderStatus.DELIVERED:
      return 'Your order has been delivered. Thank you for shopping with us.';
    case OrderStatus.CANCELLED:
      return 'This order was cancelled and will not be produced.';
    case OrderStatus.PARTIALLY_REFUNDED:
      return 'Part of your payment has been refunded. The rest of your order continues as planned.';
    case OrderStatus.REFUNDED:
      return 'Your payment has been fully refunded.';
    default:
      return 'We are checking the latest status of your order.';
  }
}
