import { releaseDiscountRedemptions } from '../discounts/discount-redemptions';
import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { PayoutsService } from '../payouts/payouts.service';
import { CampaignLedgerService } from '../payouts/campaign-ledger.service';
import { AuditService } from '../audit/audit.service';
import {
  OrderStatus,
  PaymentStatus,
  NotificationChannel,
  AuditAction,
  AuditSource,
  PaymentProvider,
} from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';
import * as crypto from 'node:crypto';
import { ObservabilityService } from '../observability/observability.service';
import { NotificationOutboxDeliveryService } from '../mail/notification-outbox-delivery.service';
import { AdminNotifyService } from '../admin-notifications/admin-notify.service';
import {
  ADMIN_NOTIF_PAYMENT_CONFIRMED,
  ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER,
} from '../admin-notifications/admin-notification-events';
import { RefundsService } from './refunds.service';
import { RefundReasonCode } from './resolution-policy';
import { InventoryLifecycleService } from '../inventory/inventory-lifecycle.service';
import { InventoryLowStockNotifier } from '../admin-notifications/inventory-low-stock.notifier';

export interface PaystackWebhookEvent {
  event: string;
  data: {
    reference?: string;
    id?: number;
    status?: string;
    amount?: number | string;
    currency?: string;
    transaction_reference?: string;
    refund_reference?: string | null;
    transfer_code?: string;
    [key: string]: unknown;
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

@Injectable()
export class PaystackWebhookService {
  private readonly logger = new Logger(PaystackWebhookService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private payoutsService: PayoutsService,
    private campaignLedger: CampaignLedgerService,
    private audit: AuditService,
    private observability: ObservabilityService,
    private notificationOutboxDelivery: NotificationOutboxDeliveryService,
    private adminNotify: AdminNotifyService,
    private refundsService: RefundsService,
    private inventoryLifecycle: InventoryLifecycleService,
    private inventoryLowStockNotifier: InventoryLowStockNotifier,
  ) {}

  /**
   * Verify Paystack webhook signature (x-paystack-signature = HMAC SHA512 of body).
   */
  verifySignature(rawBody: string | Buffer, signature: string): boolean {
    const secret = this.config.get<string>('PAYSTACK_SECRET_KEY');
    if (!secret || typeof signature !== 'string' || signature.length === 0) {
      return false;
    }
    const expected = Buffer.from(
      crypto.createHmac('sha512', secret).update(rawBody).digest('hex'),
    );
    const received = Buffer.from(signature);
    // timingSafeEqual throws on unequal lengths. The length of a SHA-512 hex
    // digest is public, so rejecting early leaks nothing (TTW-248).
    if (received.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(expected, received);
  }

  /**
   * Process charge.success: settle payment/order exactly once under duplicate/concurrent delivery.
   * Keys off Payment.providerRef. Settlement lock is ChargeSettlementClaim (provider, businessKey).
   */
  async processChargeSuccess(event: PaystackWebhookEvent): Promise<void> {
    await this.observability.startSpan(
      'webhooks.paystack.charge_success',
      { 'paystack.reference': event.data?.reference },
      async () => {
        const reference = event.data?.reference;
        if (!reference) {
          return;
        }

        const payment = await this.prisma.payment.findFirst({
          where: { providerRef: reference },
          include: {
            order: {
              include: {
                user: { select: { id: true, email: true } },
                items: {
                  select: { id: true, variantId: true, quantity: true },
                },
              },
            },
            settlementClaim: true,
          },
        });
        if (!payment) {
          return;
        }
        if (
          payment.settlementClaim ||
          payment.status === PaymentStatus.SUCCEEDED
        ) {
          this.observability.recordChargeSettlement('duplicate');
          return;
        }

        const order = payment.order;
        if (
          order.status !== OrderStatus.PENDING_PAYMENT &&
          order.status !== OrderStatus.CANCELLED
        ) {
          // TTW-189: the order is already paid (or past payment). This money
          // is an extra capture: record it, count it and tell an admin.
          await this.handleExtraCapture(payment, order, event, reference);
          return;
        }
        if (order.status === OrderStatus.CANCELLED) {
          // TTW-088: record the captured money so an admin can refund it.
          const outcome = await this.recordLateCapture(
            payment,
            order,
            event,
            reference,
          );
          if (outcome === 'duplicate') {
            return;
          }
          this.logger.error(
            `charge.success received for CANCELLED order ${order.id} (ref: ${reference}). ` +
              (outcome === 'recorded'
                ? 'Capture recorded; refund required.'
                : 'Capture NOT recorded; manual refund required.'),
          );
          this.observability.recordWebhook(
            'charge.success.cancelled_order',
            'denied',
          );
          this.observability.recordChargeSettlement(
            outcome === 'recorded'
              ? 'late_captured'
              : outcome === 'malformed'
                ? 'malformed'
                : 'rejected',
          );
          await this.adminNotify.emit(
            ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER,
            {
              orderId: order.id,
              reference,
              amount: event.data?.amount,
              currency: event.data?.currency ?? order.currency,
              reason:
                outcome === 'recorded'
                  ? `Order was already CANCELLED. Payment recorded: refund it in full with reason ${RefundReasonCode.LATE_PAYMENT_AFTER_CANCELLATION}`
                  : outcome === 'malformed'
                    ? 'Order was already CANCELLED and the event had no amount or currency: check the capture in the Paystack dashboard'
                    : 'Order was already CANCELLED',
            },
          );
          return;
        }
        if (order.expiresAt && order.expiresAt < new Date()) {
          await this.cancelPendingAndReleaseInventory(
            order,
            'charge_success_expired_reject',
          );
          // TTW-088: the order is now cancelled; record the captured money.
          const outcome = await this.recordLateCapture(
            payment,
            order,
            event,
            reference,
          );
          if (outcome === 'duplicate') {
            return;
          }
          this.logger.error(
            `charge.success received for expired order ${order.id} (ref: ${reference}). ` +
              (outcome === 'recorded'
                ? 'Capture recorded; refund required.'
                : 'Capture NOT recorded; manual refund required.'),
          );
          this.observability.recordWebhook(
            'charge.success.expired_order',
            'denied',
          );
          this.observability.recordChargeSettlement(
            outcome === 'recorded'
              ? 'late_captured'
              : outcome === 'malformed'
                ? 'malformed'
                : 'rejected',
          );
          await this.adminNotify.emit(
            ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER,
            {
              orderId: order.id,
              reference,
              amount: event.data?.amount,
              currency: event.data?.currency ?? order.currency,
              reason:
                outcome === 'recorded'
                  ? `Order was already expired. Payment recorded: refund it in full with reason ${RefundReasonCode.LATE_PAYMENT_AFTER_CANCELLATION}`
                  : outcome === 'malformed'
                    ? 'Order was already expired and the event had no amount or currency: check the capture in the Paystack dashboard'
                    : 'Order was already expired',
            },
          );
          return;
        }
        if (event.data?.amount == null || event.data?.currency == null) {
          // TTW-248: fail closed. A settlement needs both fields to be checked.
          // The event is malformed, not a wrong payment: nothing is written,
          // the order stays PENDING_PAYMENT with its stock reserved, and an
          // admin is told so the capture is checked at Paystack.
          const missing = [
            event.data?.amount == null ? 'amount' : null,
            event.data?.currency == null ? 'currency' : null,
          ]
            .filter(Boolean)
            .join(' and ');
          this.logger.error(
            `charge.success without ${missing} for order ${order.id} (ref: ${reference}). ` +
              'Not settled; order left awaiting payment.',
          );
          this.observability.recordWebhook(
            'charge.success.missing_amount_or_currency',
            'denied',
          );
          this.observability.recordChargeSettlement('malformed');
          await this.adminNotify.emit(
            ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER,
            {
              orderId: order.id,
              reference,
              amount: event.data?.amount,
              currency: event.data?.currency ?? order.currency,
              reason: `Paystack reported a successful charge without ${missing} (amount or currency missing). The order was NOT marked paid and is still awaiting payment, with its stock reserved. Check this payment in the Paystack dashboard: if the money was captured, ask an engineer to settle the order by hand (a resent webhook settles it only if it carries the amount and currency); if not, cancel the order`,
            },
          );
          return;
        }
        const expectedKobo = Math.round(Number(order.totalAmount) * 100);
        if (event.data.amount !== expectedKobo) {
          this.logger.error(
            `charge.success amount mismatch for order ${order.id}: ` +
              `expected ${expectedKobo} kobo, got ${event.data.amount} (ref: ${reference})`,
          );
          this.observability.recordWebhook(
            'charge.success.amount_mismatch',
            'denied',
          );
          this.observability.recordChargeSettlement('rejected');
          await this.cancelPendingAndReleaseInventory(
            order,
            'charge_success_amount_mismatch_reject',
          );
          await this.adminNotify.emit(
            ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER,
            {
              orderId: order.id,
              reference,
              amount: event.data.amount,
              currency: event.data?.currency ?? order.currency,
              reason: `Amount mismatch: expected ${expectedKobo} kobo, received ${event.data.amount} kobo`,
            },
          );
          return;
        }
        if (event.data.currency !== order.currency) {
          this.logger.error(
            `charge.success currency mismatch for order ${order.id}: ` +
              `expected ${order.currency}, got ${event.data.currency} (ref: ${reference})`,
          );
          this.observability.recordWebhook(
            'charge.success.currency_mismatch',
            'denied',
          );
          this.observability.recordChargeSettlement('rejected');
          await this.cancelPendingAndReleaseInventory(
            order,
            'charge_success_currency_mismatch_reject',
          );
          await this.adminNotify.emit(
            ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER,
            {
              orderId: order.id,
              reference,
              amount: event.data?.amount,
              currency: event.data.currency,
              reason: `Currency mismatch: expected ${order.currency}, received ${event.data.currency}`,
            },
          );
          return;
        }
        if (event.data?.status != null && event.data.status !== 'success') {
          return;
        }

        const settledAt = new Date();
        let availableAt: Date | undefined;
        if (order.campaignId) {
          const holdDays = await this.campaignLedger.getSettlementHoldDays();
          availableAt = new Date(settledAt);
          availableAt.setDate(availableAt.getDate() + holdDays);
        }

        const businessKey = `charge.success:${reference}`;
        const paymentConfirmedDedupeKey = `PaymentConfirmed:${order.id}`;
        let notificationId: string | undefined;

        try {
          await this.prisma.$transaction(async (tx) => {
            await tx.chargeSettlementClaim.create({
              data: {
                provider: payment.provider ?? PaymentProvider.PAYSTACK,
                businessKey,
                paymentId: payment.id,
                orderId: order.id,
              },
            });

            await tx.payment.update({
              where: { id: payment.id },
              data: {
                status: PaymentStatus.SUCCEEDED,
                rawEvent: event as unknown as object,
              },
            });

            const orderUpdate = await tx.order.updateMany({
              where: {
                id: order.id,
                status: OrderStatus.PENDING_PAYMENT,
              },
              data: {
                status: OrderStatus.PAID,
                paymentStatus: PaymentStatus.SUCCEEDED,
              },
            });
            if (orderUpdate.count !== 1) {
              throw new Error(
                `charge.success claim won but order ${order.id} was not PENDING_PAYMENT`,
              );
            }

            await this.inventoryLifecycle.consumeOrderItems(
              order.id,
              order.items.map((i) => ({
                id: i.id,
                variantId: i.variantId,
                quantity: i.quantity,
              })),
              tx,
              {
                reason: 'charge_success',
                settlementBusinessKey: businessKey,
              },
            );

            if (order.campaignId) {
              await tx.campaign.update({
                where: { id: order.campaignId },
                data: {
                  currentAmount: { increment: order.totalAmount },
                },
              });
              await this.campaignLedger.createPaymentSettled(
                order.campaignId,
                order.id,
                Number(order.totalAmount),
                order.currency,
                settledAt,
                {
                  availableAt,
                  metadata: { orderTotal: Number(order.totalAmount) },
                },
                tx,
              );
            }

            await this.audit.log(
              {
                eventName: 'webhook.payment.charge_success',
                action: AuditAction.STATUS_CHANGE,
                entityType: 'Order',
                entityId: order.id,
                before: { status: order.status, paymentStatus: payment.status },
                after: {
                  status: OrderStatus.PAID,
                  paymentStatus: PaymentStatus.SUCCEEDED,
                  providerRef: reference,
                  settlementBusinessKey: businessKey,
                },
                metadata: event as unknown as object,
                note: 'Paystack charge.success settled payment',
                source: AuditSource.WEBHOOK,
              },
              tx,
            );

            const orderUser = (
              payment.order as { user?: { id: string; email: string } }
            )?.user;
            if (orderUser?.email) {
              const notification = await tx.notificationOutbox.create({
                data: {
                  eventName: 'PaymentConfirmed',
                  channel: NotificationChannel.EMAIL,
                  recipient: orderUser.email,
                  recipientUserId: orderUser.id,
                  dedupeKey: paymentConfirmedDedupeKey,
                  payload: {
                    orderId: order.id,
                    reference,
                    amount: Number(order.totalAmount),
                    currency: order.currency,
                  },
                },
              });
              notificationId = notification.id;
            }
          });
        } catch (error) {
          if (isUniqueConstraintError(error)) {
            this.observability.recordChargeSettlement('duplicate');
            this.logger.log(
              `Duplicate charge.success ignored for ref ${reference} (settlement claim already exists)`,
            );
            return;
          }
          throw error;
        }

        this.observability.recordChargeSettlement('settled');

        // Low-stock alerts after commit so counters reflect consume (TTW-014).
        await Promise.all(
          order.items.map(async (item) => {
            const inv = await this.prisma.inventoryItem.findUnique({
              where: { variantId: item.variantId },
            });
            if (!inv?.trackInventory) return;
            const afterAvailable = inv.stockOnHand - inv.reserved;
            const previousAvailable = afterAvailable + item.quantity;
            await this.inventoryLowStockNotifier.afterInventoryChange(
              item.variantId,
              previousAvailable,
            );
          }),
        );

        if (notificationId) {
          await this.notificationOutboxDelivery.enqueueDelivery(notificationId);
        }

        const orderUser = (
          payment.order as { user?: { id: string; email: string } }
        )?.user;
        await this.adminNotify.emit(ADMIN_NOTIF_PAYMENT_CONFIRMED, {
          orderId: order.id,
          reference,
          amount: Number(order.totalAmount),
          currency: order.currency,
          userId: orderUser?.id ?? '',
        });
      },
    );
  }

  /**
   * TTW-189: a second charge captured for an order that is already paid or
   * past payment. Nothing is settled. The capture is recorded with a
   * ChargeSettlementClaim only (database-enforced once per payment), the
   * Payment keeps its status so refund tooling and reconciliation keep
   * pointing at the settling payment, and an admin is told to refund it.
   * Records whatever Paystack captured, even if the amount differs, because
   * the money is held either way. No Paystack call is made here.
   */
  private async handleExtraCapture(
    payment: { id: string; provider: PaymentProvider | null },
    order: { id: string; status: OrderStatus; currency: string },
    event: PaystackWebhookEvent,
    reference: string,
  ): Promise<void> {
    if (event.data?.status != null && event.data.status !== 'success') {
      return;
    }
    const businessKey = `charge.success:${reference}`;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.chargeSettlementClaim.create({
          data: {
            provider: payment.provider ?? PaymentProvider.PAYSTACK,
            businessKey,
            paymentId: payment.id,
            orderId: order.id,
          },
        });
        await tx.payment.update({
          where: { id: payment.id },
          data: { rawEvent: event as unknown as object },
        });
        await this.audit.log(
          {
            eventName: 'webhook.payment.extra_capture_recorded',
            action: AuditAction.STATUS_CHANGE,
            entityType: 'Order',
            entityId: order.id,
            before: { status: order.status },
            after: {
              status: order.status,
              extraCaptureProviderRef: reference,
              settlementBusinessKey: businessKey,
            },
            metadata: event as unknown as object,
            note: 'Paystack charge.success captured again for an order that is not awaiting payment; refund required',
            source: AuditSource.WEBHOOK,
          },
          tx,
        );
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        this.observability.recordChargeSettlement('duplicate');
        this.logger.log(
          `Duplicate extra charge.success ignored for ref ${reference} (settlement claim already exists)`,
        );
        return;
      }
      throw error;
    }

    this.logger.error(
      `charge.success captured again for ${order.status} order ${order.id} (ref: ${reference}). ` +
        'Extra capture recorded; refund required.',
    );
    this.observability.recordWebhook('charge.success.extra_capture', 'denied');
    this.observability.recordChargeSettlement('extra_capture');
    await this.adminNotify.emit(ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER, {
      orderId: order.id,
      reference,
      amount: event.data?.amount,
      currency: event.data?.currency ?? order.currency,
      reason: `Order is ${order.status}: this is an extra capture and the customer was charged twice. Payment recorded: refund it in full from the Paystack dashboard`,
    });
  }

  /**
   * TTW-088: a charge captured for an order that is already cancelled. Records
   * the money (claim + payment SUCCEEDED) in one transaction so an admin can
   * refund it. The order stays CANCELLED; stock, campaign totals and ledger are
   * untouched because none of them was ever applied for this payment.
   * Only records when Paystack's amount and currency match the order, so a
   * mismatching capture keeps going through manual handling.
   */
  private async recordLateCapture(
    payment: { id: string; provider: PaymentProvider | null },
    order: { id: string; totalAmount: unknown; currency: string },
    event: PaystackWebhookEvent,
    reference: string,
  ): Promise<'recorded' | 'duplicate' | 'skipped' | 'malformed'> {
    const amount = event.data?.amount;
    const currency = event.data?.currency;
    if (amount == null || currency == null) {
      // TTW-248: fail closed with a distinct reason (nothing is recorded).
      return 'malformed';
    }
    if (event.data?.status != null && event.data.status !== 'success') {
      return 'skipped';
    }
    const expectedKobo = Math.round(Number(order.totalAmount) * 100);
    if (amount !== expectedKobo || currency !== order.currency) {
      return 'skipped';
    }

    const businessKey = `charge.success:${reference}`;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.chargeSettlementClaim.create({
          data: {
            provider: payment.provider ?? PaymentProvider.PAYSTACK,
            businessKey,
            paymentId: payment.id,
            orderId: order.id,
          },
        });
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.SUCCEEDED,
            rawEvent: event as unknown as object,
          },
        });
        await this.audit.log(
          {
            eventName: 'webhook.payment.late_capture_recorded',
            action: AuditAction.STATUS_CHANGE,
            entityType: 'Order',
            entityId: order.id,
            before: { status: OrderStatus.CANCELLED },
            after: {
              status: OrderStatus.CANCELLED,
              paymentStatus: PaymentStatus.SUCCEEDED,
              providerRef: reference,
              settlementBusinessKey: businessKey,
            },
            metadata: event as unknown as object,
            note: 'Paystack charge.success captured after cancellation; refund required',
            source: AuditSource.WEBHOOK,
          },
          tx,
        );
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        this.observability.recordChargeSettlement('duplicate');
        this.logger.log(
          `Duplicate late charge.success ignored for ref ${reference} (settlement claim already exists)`,
        );
        return 'duplicate';
      }
      throw error;
    }
    return 'recorded';
  }

  /**
   * Reject unsettled charge.success paths that must not leave reserved stock
   * while an INITIATED payment blocks expiry cron (TTW-014).
   */
  private async cancelPendingAndReleaseInventory(
    order: {
      id: string;
      items: Array<{ id: string; variantId: string; quantity: number }>;
    },
    reason: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const cancelled = await tx.order.updateMany({
        where: {
          id: order.id,
          status: OrderStatus.PENDING_PAYMENT,
        },
        data: {
          status: OrderStatus.CANCELLED,
          cancelledAt: new Date(),
        },
      });
      await this.inventoryLifecycle.releaseOrderItems(
        order.id,
        order.items.map((i) => ({
          id: i.id,
          variantId: i.variantId,
          quantity: i.quantity,
        })),
        tx,
        { reason },
      );
      // TTW-096: only the call that cancelled the order gives its discount uses
      // back; an order paid or cancelled meanwhile keeps them.
      if (cancelled.count === 1) {
        await releaseDiscountRedemptions(tx, order.id);
      }
    });
  }

  /**
   * Process transfer webhook events: exactly-once status + ledger + run completion (TTW-011).
   */
  async processTransferEvent(
    event: string,
    reference: string | undefined,
    rawPayload?: object,
  ): Promise<boolean> {
    if (!reference) return false;
    if (
      event !== 'transfer.success' &&
      event !== 'transfer.failed' &&
      event !== 'transfer.reversed'
    ) {
      return false;
    }
    this.observability.recordWebhook(event, 'success');
    return this.payoutsService.applyTransferWebhookEvent(
      event,
      reference,
      rawPayload,
    );
  }

  /**
   * Parse raw body and process event. Returns true if handled.
   */
  async handleWebhook(
    rawBody: string | Buffer,
    signature: string,
  ): Promise<boolean> {
    if (!this.verifySignature(rawBody, signature)) {
      this.observability.recordWebhook('paystack.invalid_signature', 'denied');
      throw new UnauthorizedException('Invalid webhook signature');
    }

    const payload = JSON.parse(
      typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8'),
    ) as PaystackWebhookEvent;

    if (payload.event === 'charge.success') {
      this.observability.recordWebhook(payload.event, 'success');
      await this.processChargeSuccess(payload);
      return true;
    }

    if (
      payload.event === 'refund.pending' ||
      payload.event === 'refund.processing' ||
      payload.event === 'refund.needs-attention' ||
      payload.event === 'refund.failed' ||
      payload.event === 'refund.processed'
    ) {
      this.observability.recordWebhook(payload.event, 'success');
      return this.refundsService.applyRefundWebhookEvent(payload);
    }

    const ref = payload.data?.reference ?? payload.data?.transfer_code;
    if (
      payload.event === 'transfer.success' ||
      payload.event === 'transfer.failed' ||
      payload.event === 'transfer.reversed'
    ) {
      return this.processTransferEvent(payload.event, ref, payload as object);
    }

    return false;
  }
}
