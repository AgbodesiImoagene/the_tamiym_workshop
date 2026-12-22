import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CampaignLedgerService } from '../payouts/campaign-ledger.service';
import {
  OrderStatus,
  PaymentProvider,
  RefundStatus,
  PaymentStatus,
  NotificationChannel,
  AuditAction,
  AuditOutcome,
  AuditSource,
  ShipmentDirection,
  ShipmentStatus,
} from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';
import { DEFAULT_CURRENCY } from '../constants';
import { ObservabilityService } from '../observability/observability.service';
import { NotificationOutboxDeliveryService } from '../mail/notification-outbox-delivery.service';
import { OUTBOX_EVENT_REFUND_COMPLETED } from '../mail/mail-outbox-templates';
import { AdminNotifyService } from '../admin-notifications/admin-notify.service';
import { ADMIN_NOTIF_REFUND_COMPLETED } from '../admin-notifications/admin-notification-events';
import {
  PaystackRefundClient,
  PaystackRefundTransientError,
} from './paystack-refund.client';
import {
  evaluateRefundEligibility,
  RefundReasonCode,
} from './resolution-policy';
import { assertResolutionAllowed } from './resolution-policy.assert';

/** Order statuses that may receive a new provider refund attempt. */
const REFUNDABLE_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  OrderStatus.PAID,
  OrderStatus.PROCESSING,
  OrderStatus.FULFILLED,
  OrderStatus.DELIVERED,
  OrderStatus.PARTIALLY_REFUNDED,
]);

/** Statuses that count toward the cumulative captured-value cap. */
const IN_FLIGHT_OR_SUCCEEDED: ReadonlySet<RefundStatus> = new Set([
  RefundStatus.INITIATED,
  RefundStatus.PROCESSING,
  RefundStatus.NEEDS_ATTENTION,
  RefundStatus.SUCCEEDED,
]);

/** Non-terminal statuses eligible for provider status updates. */
const IN_FLIGHT: ReadonlySet<RefundStatus> = new Set([
  RefundStatus.INITIATED,
  RefundStatus.PROCESSING,
  RefundStatus.NEEDS_ATTENTION,
]);

/** Audit event when a provider refund id already belongs to another refund (TTW-081). */
const PROVIDER_REF_CONFLICT_EVENT = 'refund.provider_ref_conflict';

/** Age after which a drive claim is considered abandoned (TTW-013). */
const STALE_INITIATED_MS = 45_000;

/** A refund id issued by Paystack; `driving:` is our own in-flight placeholder. */
function hasProviderId(providerRef: string | null | undefined): boolean {
  return providerRef != null && !providerRef.startsWith('driving:');
}

/** Sent to Paystack, still in flight, and Paystack never gave it an id (TTW-330). */
function isUnconfirmed(refund: {
  status: RefundStatus;
  providerRef: string | null;
  providerRequestedAt: Date | null;
}): boolean {
  return (
    IN_FLIGHT.has(refund.status) &&
    refund.providerRequestedAt != null &&
    !hasProviderId(refund.providerRef)
  );
}

export type PaystackRefundWebhookPayload = {
  event: string;
  data: {
    id?: number;
    status?: string;
    amount?: number | string;
    currency?: string;
    transaction_reference?: string;
    refund_reference?: string | null;
    customer_note?: string;
    merchant_note?: string;
    [key: string]: unknown;
  };
};

type RefundWithRelations = Prisma.RefundGetPayload<{
  include: {
    order: {
      include: {
        user: { select: { id: true; email: true; firstName: true } };
      };
    };
    settlementClaim: true;
    payment: true;
  };
}>;

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

function money(n: Prisma.Decimal | number | string): number {
  return Number(n);
}

function providerAmountMajor(
  amount: number | string | undefined,
): number | null {
  if (amount == null) return null;
  const raw = money(amount);
  if (!Number.isFinite(raw)) return null;
  // Paystack refund webhooks report kobo as integer/string.
  return raw / 100;
}

function providerStatusToRefundStatus(
  providerStatus: string | undefined,
): RefundStatus {
  switch ((providerStatus ?? '').toLowerCase()) {
    case 'processed':
      return RefundStatus.SUCCEEDED;
    case 'failed':
      return RefundStatus.FAILED;
    case 'needs-attention':
      return RefundStatus.NEEDS_ATTENTION;
    case 'processing':
      return RefundStatus.PROCESSING;
    case 'pending':
    default:
      return RefundStatus.PROCESSING;
  }
}

function deriveOrderStatusAfterRefund(
  current: OrderStatus,
  succeededSum: number,
  captured: number,
): OrderStatus {
  if (succeededSum + 1e-9 >= captured) {
    return OrderStatus.REFUNDED;
  }
  // Keep fulfilment progress; only rewrite unpaid/paid money states.
  if (
    current === OrderStatus.PAID ||
    current === OrderStatus.PARTIALLY_REFUNDED
  ) {
    return OrderStatus.PARTIALLY_REFUNDED;
  }
  return current;
}

@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);

  constructor(
    private prisma: PrismaService,
    private campaignLedger: CampaignLedgerService,
    private audit: AuditService,
    private observability: ObservabilityService,
    private notificationOutboxDelivery: NotificationOutboxDeliveryService,
    private adminNotify: AdminNotifyService,
    private paystackRefundClient: PaystackRefundClient,
  ) {}

  /**
   * TTW-041: server-side refund eligibility.
   * Shipment EXCEPTION alone never grants a refund (explicit reason still required).
   * Prefer the tx-scoped overload after FOR UPDATE so reason×status cannot TOCTOU.
   */
  private async assertRefundPolicy(
    orderId: string,
    reasonCode: RefundReasonCode,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    const order = await db.order.findUnique({
      where: { id: orderId },
      select: {
        status: true,
        items: { select: { designId: true } },
      },
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    const shipment = await db.shipment.findFirst({
      where: {
        orderId,
        direction: ShipmentDirection.OUTBOUND,
        status: { not: ShipmentStatus.CANCELLED },
      },
      select: { status: true, deliveredAt: true },
      orderBy: { createdAt: 'desc' },
    });

    // TTW-088: only a CANCELLED order can be refunded without being paid, and
    // only when a provider payment was actually captured.
    const hasCapturedPayment =
      order.status === OrderStatus.CANCELLED
        ? (await db.payment.findFirst({
            where: {
              orderId,
              status: PaymentStatus.SUCCEEDED,
              providerRef: { not: null },
            },
            select: { id: true },
          })) != null
        : undefined;

    assertResolutionAllowed(
      evaluateRefundEligibility({
        orderStatus: order.status,
        hasCapturedPayment,
        hasCustomizedLine: order.items.some((item) => item.designId != null),
        activeOutboundShipmentStatus: shipment?.status ?? null,
        deliveredAt: shipment?.deliveredAt ?? null,
        reasonCode,
      }),
    );
  }

  /**
   * Initiate a provider refund. Reserves an INITIATED row under the cumulative
   * cap before calling Paystack. Financial effects apply only on
   * provider-confirmed `refund.processed` settlement (TTW-013).
   * Eligibility is server-authoritative (TTW-041); clients must not invent it.
   * A retry of the same key skips live matrix checks. A refund is sent to
   * Paystack at most once (TTW-330): a retry only sends one that never left.
   */
  async initiateRefund(
    orderId: string,
    amount: number,
    reasonCode: RefundReasonCode,
    reason?: string,
    actorUserId?: string,
    idempotencyKey?: string,
  ) {
    return this.observability.startSpan(
      'refunds.initiate',
      { 'order.id': orderId, 'refund.amount': amount },
      async () => {
        if (!(amount > 0)) {
          throw new BadRequestException('Refund amount must be greater than 0');
        }

        const persistedReason = reason?.trim()
          ? `${reasonCode}: ${reason.trim()}`
          : reasonCode;

        // Clear only stale drive claims (never release the captured-value cap).
        await this.clearStaleDriveClaims();

        if (idempotencyKey) {
          const existing = await this.prisma.refund.findUnique({
            where: { idempotencyKey },
          });
          if (existing) {
            if (existing.orderId !== orderId) {
              throw new ConflictException(
                'Idempotency key already used for a different order',
              );
            }
            if (money(existing.amount) !== amount) {
              throw new ConflictException(
                'Idempotency key already used with a different amount',
              );
            }
            // The drive claim decides whether anything may still be sent.
            // Skip live policy: the row already reserved under the captured-value cap.
            if (
              existing.status === RefundStatus.INITIATED ||
              existing.status === RefundStatus.NEEDS_ATTENTION
            ) {
              if (existing.status === RefundStatus.NEEDS_ATTENTION) {
                // Escalated by the stale sweep before it was ever sent.
                await this.prisma.refund.updateMany({
                  where: {
                    id: existing.id,
                    status: RefundStatus.NEEDS_ATTENTION,
                    providerRef: null,
                    providerRequestedAt: null,
                  },
                  data: { status: RefundStatus.INITIATED },
                });
              }
              return this.driveProviderForReservedRefund(
                existing.id,
                money(existing.amount),
                reason,
                actorUserId,
              );
            }
            this.observability.recordRefund({
              outcome:
                existing.status === RefundStatus.FAILED ? 'failure' : 'success',
            });
            this.observability.recordRefundSettlement('reused');
            return existing;
          }
        }

        // New initiate: optimistic check, then authoritative re-check under FOR UPDATE.
        await this.assertRefundPolicy(orderId, reasonCode);

        const reserved = await this.reserveRefundRow(
          orderId,
          amount,
          persistedReason,
          reasonCode,
          idempotencyKey,
        );

        if (reserved.reused && reserved.refund.providerRef) {
          this.observability.recordRefund({ outcome: 'success' });
          this.observability.recordRefundSettlement('reused');
          return reserved.refund;
        }

        return this.driveProviderForReservedRefund(
          reserved.refund.id,
          amount,
          persistedReason,
          actorUserId,
        );
      },
    );
  }

  /**
   * Serialize per-order refund reservations with FOR UPDATE so concurrent
   * admins cannot breach the captured-value cap under Read Committed.
   */
  private async reserveRefundRow(
    orderId: string,
    amount: number,
    reason: string | undefined,
    reasonCode: RefundReasonCode,
    idempotencyKey: string | undefined,
  ): Promise<{
    refund: {
      id: string;
      orderId: string;
      status: RefundStatus;
      amount: Prisma.Decimal;
      providerRef: string | null;
      transactionReference: string | null;
      idempotencyKey: string | null;
    };
    paymentProviderRef: string;
    reused?: boolean;
  }> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE
      `;

      // Re-check under the order lock so concurrent identical keys share one row.
      if (idempotencyKey) {
        const existing = await tx.refund.findUnique({
          where: { idempotencyKey },
        });
        if (existing) {
          const payment = await tx.payment.findFirst({
            where: {
              orderId,
              status: PaymentStatus.SUCCEEDED,
              providerRef: { not: null },
            },
            orderBy: { createdAt: 'asc' },
          });
          return {
            refund: existing,
            paymentProviderRef:
              payment?.providerRef ?? existing.transactionReference ?? '',
            reused: true,
          };
        }
      }

      // Authoritative TTW-041 matrix under the same lock as the captured-value cap.
      await this.assertRefundPolicy(orderId, reasonCode, tx);

      const order = await tx.order.findUnique({
        where: { id: orderId },
      });
      if (!order) {
        throw new NotFoundException('Order not found');
      }
      const isLatePayment =
        reasonCode === RefundReasonCode.LATE_PAYMENT_AFTER_CANCELLATION;
      if (
        !REFUNDABLE_ORDER_STATUSES.has(order.status) &&
        !(isLatePayment && order.status === OrderStatus.CANCELLED)
      ) {
        throw new BadRequestException(
          `Order status ${order.status} is not refundable`,
        );
      }

      const payment = await tx.payment.findFirst({
        where: {
          orderId,
          status: PaymentStatus.SUCCEEDED,
          providerRef: { not: null },
        },
        orderBy: { createdAt: 'asc' },
      });
      if (!payment?.providerRef) {
        throw new BadRequestException(
          'No succeeded Paystack payment found for this order',
        );
      }

      // TTW-088: one refund covers one captured payment. If several attempts
      // were captured, refuse loudly rather than strand the others.
      if (isLatePayment) {
        const capturedCount = await tx.payment.count({
          where: {
            orderId,
            status: PaymentStatus.SUCCEEDED,
            providerRef: { not: null },
          },
        });
        if (capturedCount > 1) {
          throw new BadRequestException(
            'Several captured payments exist for this order; a late payment cannot be refunded automatically',
          );
        }
      }

      const captured = money(payment.amount);
      if (amount > captured) {
        throw new BadRequestException(
          `Refund amount must be between 0 and ${captured}`,
        );
      }
      // TTW-088: a late payment is refunded in full, in one refund.
      if (isLatePayment && Math.abs(amount - captured) > 1e-9) {
        throw new BadRequestException(
          `A late payment must be refunded in full (${captured})`,
        );
      }

      let prior = await tx.refund.findMany({
        where: {
          orderId,
          status: { in: [...IN_FLIGHT_OR_SUCCEEDED] },
        },
        select: {
          id: true,
          amount: true,
          status: true,
          providerRef: true,
          providerRequestedAt: true,
          createdAt: true,
        },
      });
      // TTW-330: a reservation abandoned before its send is retired, so that it
      // can never leave after the refund that replaces it. The condition is
      // re-checked under the row lock, so a send claimed meanwhile wins.
      const abandoned = prior.filter(
        (r) =>
          IN_FLIGHT.has(r.status) &&
          r.providerRef == null &&
          r.providerRequestedAt == null &&
          r.createdAt.getTime() < Date.now() - STALE_INITIATED_MS,
      );
      if (abandoned.length > 0) {
        const ids = abandoned.map((r) => r.id);
        const retired = await tx.refund.updateMany({
          where: {
            id: { in: ids },
            status: { in: [...IN_FLIGHT] },
            providerRef: null,
            providerRequestedAt: null,
          },
          data: { status: RefundStatus.FAILED },
        });
        this.logger.warn(
          `Retired ${retired.count} refund reservations never sent: ${ids.join(', ')}`,
        );
        prior = await tx.refund.findMany({
          where: { orderId, status: { in: [...IN_FLIGHT_OR_SUCCEEDED] } },
        });
      }
      const committed = prior.reduce((sum, r) => sum + money(r.amount), 0);
      if (committed + amount > captured + 1e-9) {
        throw new BadRequestException(
          `Refund would exceed captured value: committed=${committed}, request=${amount}, captured=${captured}`,
        );
      }
      // TTW-330: a new key could otherwise send the same intended refund again.
      if (
        prior.some(
          (r) => IN_FLIGHT.has(r.status) && !hasProviderId(r.providerRef),
        )
      ) {
        throw new BadRequestException(
          'A refund on this order is not confirmed yet. Check the Paystack dashboard before starting another one.',
        );
      }

      try {
        const refund = await tx.refund.create({
          data: {
            orderId,
            paymentId: payment.id,
            provider: PaymentProvider.PAYSTACK,
            status: RefundStatus.INITIATED,
            currency: (order.currency as 'NGN') ?? DEFAULT_CURRENCY,
            amount,
            reason: reason ?? null,
            // TTW-369: written here only, with the row, under the order lock.
            reasonCode,
            transactionReference: payment.providerRef,
            idempotencyKey: idempotencyKey ?? null,
          },
        });
        return {
          refund,
          paymentProviderRef: payment.providerRef,
        };
      } catch (error) {
        if (isUniqueConstraintError(error) && idempotencyKey) {
          const raced = await tx.refund.findUnique({
            where: { idempotencyKey },
          });
          if (raced) {
            return {
              refund: raced,
              paymentProviderRef: payment.providerRef,
              reused: true,
            };
          }
        }
        throw error;
      }
    });
  }

  private async driveProviderForReservedRefund(
    refundId: string,
    amount: number,
    reason: string | undefined,
    actorUserId: string | undefined,
  ) {
    // Single-flight: claim the drive under a row lock so concurrent identical
    // retries cannot both POST to Paystack for the same reservation.
    const claim = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT id FROM "refunds" WHERE id = ${refundId} FOR UPDATE
      `;
      const row = await tx.refund.findUniqueOrThrow({
        where: { id: refundId },
        include: { payment: true },
      });
      const skip = { outcome: 'skip' as const, refund: row };
      if (!IN_FLIGHT.has(row.status) || hasProviderId(row.providerRef)) {
        return skip;
      }
      // Another request is calling Paystack right now.
      if (
        row.providerRef != null &&
        row.updatedAt.getTime() >= Date.now() - STALE_INITIATED_MS
      ) {
        return skip;
      }
      if (row.providerRequestedAt != null) {
        return { outcome: 'unconfirmed' as const, refund: row };
      }
      if (row.status !== RefundStatus.INITIATED) {
        return skip;
      }
      // Committed before the call, so even a crash cannot lead to a second send.
      await tx.refund.update({
        where: { id: refundId },
        data: {
          providerRef: `driving:${refundId}`,
          providerRequestedAt: new Date(),
        },
      });
      return {
        outcome: 'send' as const,
        refund: { ...row, providerRef: `driving:${refundId}` },
      };
    });

    if (claim.outcome === 'unconfirmed') {
      this.observability.recordRefundSettlement('reused');
      throw new ConflictException(
        'This refund was already sent to Paystack and is not confirmed yet. It will not be sent again. Check the Paystack dashboard.',
      );
    }

    if (claim.outcome === 'skip') {
      this.observability.recordRefundSettlement('reused');
      this.observability.recordRefund({
        outcome:
          claim.refund.status === RefundStatus.FAILED ? 'failure' : 'success',
      });
      return claim.refund;
    }

    const refund = claim.refund;
    const transactionReference =
      refund.transactionReference ?? refund.payment?.providerRef;
    if (!transactionReference) {
      throw new BadRequestException(
        'Refund reservation is missing a payment transaction reference',
      );
    }

    try {
      const reservedAmount = money(refund.amount);
      const providerResult = await this.paystackRefundClient.createRefund({
        transactionReference,
        amountKobo: Math.round(reservedAmount * 100),
        customerNote: reason,
        merchantNote: reason,
        idempotencyKey: refund.idempotencyKey ?? refund.id,
      });

      const nextStatus = providerStatusToRefundStatus(
        providerResult.providerStatus,
      );
      const drivingGuard = {
        status: RefundStatus.INITIATED,
        providerRef: `driving:${refund.id}`,
      };
      const updated = await this.updateRefundOrFlagConflict({
        refund,
        providerRef: providerResult.providerRefundId,
        guard: drivingGuard,
        data: {
          providerRef: providerResult.providerRefundId,
          transactionReference: providerResult.transactionReference,
          status:
            nextStatus === RefundStatus.SUCCEEDED
              ? RefundStatus.PROCESSING
              : nextStatus === RefundStatus.FAILED
                ? RefundStatus.FAILED
                : nextStatus,
        },
        // Release the in-flight placeholder; an operator resolves the refund.
        onConflictData: { providerRef: null },
        actorUserId,
      });
      if (updated.conflict) {
        this.observability.recordRefund({ outcome: 'failure' });
        this.observability.recordRefundSettlement('rejected');
        return this.prisma.refund.findUniqueOrThrow({
          where: { id: refund.id },
        });
      }
      if (updated.count !== 1) {
        // A webhook without the id moved the status during the call: keep the id.
        await this.updateRefundOrFlagConflict({
          refund,
          providerRef: providerResult.providerRefundId,
          guard: {
            providerRef: drivingGuard.providerRef,
            status: { in: [...IN_FLIGHT] },
          },
          data: { providerRef: providerResult.providerRefundId },
          onConflictData: { providerRef: null },
          actorUserId,
        });
        return this.prisma.refund.findUniqueOrThrow({
          where: { id: refund.id },
        });
      }

      const current = await this.prisma.refund.findUniqueOrThrow({
        where: { id: refund.id },
      });

      await this.audit.log({
        eventName: 'admin.order.refund.initiated',
        action: AuditAction.REFUND,
        entityType: 'Refund',
        entityId: refund.id,
        actorUserId: actorUserId ?? null,
        before: { status: RefundStatus.INITIATED },
        after: {
          status: current.status,
          providerRef: current.providerRef,
          amount,
        },
        note: reason ?? 'Refund initiated with provider',
      });

      if (providerResult.providerStatus.toLowerCase() === 'processed') {
        await this.settleRefundProcessed({
          event: 'refund.processed',
          data: {
            id: Number.isFinite(Number(providerResult.providerRefundId))
              ? Number(providerResult.providerRefundId)
              : undefined,
            status: 'processed',
            amount: providerResult.amountKobo,
            currency: providerResult.currency,
            transaction_reference: providerResult.transactionReference,
            refund_reference: providerResult.refundReference,
          },
        });
        return this.prisma.refund.findUniqueOrThrow({
          where: { id: refund.id },
        });
      }

      if (current.status === RefundStatus.FAILED) {
        this.observability.recordRefund({ outcome: 'failure' });
        this.observability.recordRefundSettlement('failed');
      } else {
        this.observability.recordRefund({ outcome: 'success' });
        this.observability.recordRefundSettlement('initiated');
      }

      return current;
    } catch (error) {
      if (error instanceof PaystackRefundTransientError) {
        await this.prisma.refund.updateMany({
          where: {
            id: refund.id,
            status: RefundStatus.INITIATED,
            providerRef: `driving:${refund.id}`,
          },
          data: { providerRef: null },
        });
        this.logger.warn(
          `Paystack refund outcome unknown for ${refund.id}: ${error.message}`,
        );
        this.observability.recordRefund({ outcome: 'failure' });
        this.observability.recordRefundSettlement('provider_transient');
        throw new ConflictException(
          'Paystack did not confirm this refund. It may have gone through and will not be sent again. Check the Paystack dashboard.',
        );
      }

      if (error instanceof BadRequestException) {
        await this.prisma.refund.updateMany({
          where: {
            id: refund.id,
            status: RefundStatus.INITIATED,
            providerRef: `driving:${refund.id}`,
          },
          data: { status: RefundStatus.FAILED, providerRef: null },
        });
        this.observability.recordRefund({ outcome: 'failure' });
        this.observability.recordRefundSettlement('provider_rejected');
      }
      throw error;
    }
  }

  /**
   * Apply a Paystack refund.* webhook. Financial effects run only for
   * refund.processed under an exactly-once RefundSettlementClaim.
   */
  async applyRefundWebhookEvent(
    payload: PaystackRefundWebhookPayload,
  ): Promise<boolean> {
    const event = payload.event;
    if (
      event !== 'refund.pending' &&
      event !== 'refund.processing' &&
      event !== 'refund.needs-attention' &&
      event !== 'refund.failed' &&
      event !== 'refund.processed'
    ) {
      return false;
    }

    if (event === 'refund.processed') {
      return this.settleRefundProcessed(payload);
    }
    if (event === 'refund.failed') {
      return this.markRefundFailed(payload);
    }
    return this.markRefundInFlight(payload, event);
  }

  private async findRefundForWebhook(
    data: PaystackRefundWebhookPayload['data'],
  ): Promise<RefundWithRelations | null> {
    const candidates: string[] = [];
    if (data.id != null) candidates.push(String(data.id));
    if (data.refund_reference) candidates.push(String(data.refund_reference));

    for (const providerRefundId of candidates) {
      const byRef = await this.prisma.refund.findFirst({
        where: {
          provider: PaymentProvider.PAYSTACK,
          providerRef: providerRefundId,
        },
        include: {
          order: {
            include: {
              user: { select: { id: true, email: true, firstName: true } },
            },
          },
          settlementClaim: true,
          payment: true,
        },
      });
      if (byRef) return byRef;
    }

    const txnRef = data.transaction_reference;
    if (!txnRef) return null;

    const amountMajor = providerAmountMajor(data.amount);
    const matches = await this.prisma.refund.findMany({
      where: {
        transactionReference: txnRef,
        status: {
          in: [...IN_FLIGHT, RefundStatus.FAILED],
        },
        ...(amountMajor != null ? { amount: amountMajor } : {}),
      },
      orderBy: { createdAt: 'asc' },
      include: {
        order: {
          include: {
            user: { select: { id: true, email: true, firstName: true } },
          },
        },
        settlementClaim: true,
        payment: true,
      },
    });
    if (matches.length === 1) return matches[0];
    // TTW-330: an event that carries an id no refund holds does not belong to a
    // failed one: it goes to the refund sent and still waiting for its Paystack
    // id. Without an id, or with any other mix, the match stays ambiguous.
    const notRefused = matches.filter((r) => r.status !== RefundStatus.FAILED);
    if (
      data.id != null &&
      notRefused.length === 1 &&
      isUnconfirmed(notRefused[0])
    ) {
      return notRefused[0];
    }
    if (matches.length > 1) {
      this.logger.error(
        `Ambiguous refund webhook match for txn=${txnRef} amount=${amountMajor}: ${matches.length} candidates`,
      );
      this.observability.recordRefundSettlement('unmatched');
    }
    return null;
  }

  private async markRefundInFlight(
    payload: PaystackRefundWebhookPayload,
    event: string,
  ): Promise<boolean> {
    const refund = await this.findRefundForWebhook(payload.data);
    if (!refund) {
      this.observability.recordRefundSettlement('unmatched');
      return false;
    }
    if (!IN_FLIGHT.has(refund.status)) {
      this.observability.recordRefundSettlement('stale');
      return true;
    }

    const next =
      event === 'refund.needs-attention'
        ? RefundStatus.NEEDS_ATTENTION
        : RefundStatus.PROCESSING;

    const providerRef =
      payload.data.id != null
        ? String(payload.data.id)
        : payload.data.refund_reference
          ? String(payload.data.refund_reference)
          : undefined;
    const updated = await this.updateRefundOrFlagConflict({
      refund,
      providerRef,
      guard: { status: { in: [...IN_FLIGHT] } },
      data: {
        status: next,
        providerRef,
        // Paystack knows this refund, so it must never be sent (TTW-330).
        providerRequestedAt: refund.providerRequestedAt ?? new Date(),
        transactionReference: payload.data.transaction_reference ?? undefined,
      },
      source: AuditSource.WEBHOOK,
    });
    this.observability.recordRefundSettlement(
      updated.conflict
        ? 'rejected'
        : updated.count === 1
          ? 'status_updated'
          : 'stale',
    );
    return true;
  }

  private async markRefundFailed(
    payload: PaystackRefundWebhookPayload,
  ): Promise<boolean> {
    const refund = await this.findRefundForWebhook(payload.data);
    if (!refund) {
      this.observability.recordRefundSettlement('unmatched');
      return false;
    }
    if (refund.status === RefundStatus.SUCCEEDED || refund.settlementClaim) {
      this.logger.error(
        `refund.failed received after SUCCEEDED for refund ${refund.id}; leaving settled`,
      );
      this.observability.recordRefundSettlement('stale');
      return true;
    }
    if (refund.status === RefundStatus.FAILED) {
      this.observability.recordRefundSettlement('duplicate');
      return true;
    }

    const providerRef =
      payload.data.id != null
        ? String(payload.data.id)
        : (refund.providerRef ?? undefined);
    const updated = await this.updateRefundOrFlagConflict({
      refund,
      providerRef,
      guard: { status: { in: [...IN_FLIGHT] } },
      data: { status: RefundStatus.FAILED, providerRef },
      source: AuditSource.WEBHOOK,
    });
    this.observability.recordRefundSettlement(
      updated.conflict ? 'rejected' : updated.count === 1 ? 'failed' : 'stale',
    );
    return true;
  }

  /**
   * Exactly-once financial settlement for refund.processed.
   */
  private async settleRefundProcessed(
    payload: PaystackRefundWebhookPayload,
  ): Promise<boolean> {
    const refund = await this.findRefundForWebhook(payload.data);
    if (!refund) {
      this.observability.recordRefundSettlement('unmatched');
      return false;
    }
    if (refund.settlementClaim || refund.status === RefundStatus.SUCCEEDED) {
      this.observability.recordRefundSettlement('duplicate');
      return true;
    }

    const providerRef =
      payload.data.id != null
        ? String(payload.data.id)
        : payload.data.refund_reference
          ? String(payload.data.refund_reference)
          : (refund.providerRef ?? refund.id);
    const businessKey = `refund.processed:${refund.id}:${providerRef}`;
    const amount = money(refund.amount);
    const currency = (refund.order.currency as 'NGN') ?? DEFAULT_CURRENCY;
    const order = refund.order;
    const captured = money(refund.payment?.amount ?? order.totalAmount);

    const providerMajor = providerAmountMajor(payload.data.amount);
    if (providerMajor != null && Math.abs(providerMajor - amount) > 0.009) {
      this.logger.error(
        `refund.processed amount mismatch for ${refund.id}: local=${amount} providerMajor=${providerMajor}`,
      );
      await this.updateRefundOrFlagConflict({
        refund,
        providerRef,
        guard: { status: { in: [...IN_FLIGHT, RefundStatus.FAILED] } },
        data: { status: RefundStatus.NEEDS_ATTENTION, providerRef },
        source: AuditSource.WEBHOOK,
      });
      this.observability.recordRefundSettlement('rejected');
      await this.adminNotify.emit(ADMIN_NOTIF_REFUND_COMPLETED, {
        orderId: order.id,
        amount,
        currency,
        reason: `Provider/local amount mismatch: provider=${providerMajor} local=${amount}`,
        refundId: refund.id,
      });
      return true;
    }
    if (
      payload.data.currency != null &&
      payload.data.currency !== order.currency
    ) {
      this.logger.error(
        `refund.processed currency mismatch for ${refund.id}: local=${order.currency} provider=${payload.data.currency}`,
      );
      await this.updateRefundOrFlagConflict({
        refund,
        providerRef,
        guard: { status: { in: [...IN_FLIGHT, RefundStatus.FAILED] } },
        data: { status: RefundStatus.NEEDS_ATTENTION, providerRef },
        source: AuditSource.WEBHOOK,
      });
      this.observability.recordRefundSettlement('rejected');
      return true;
    }

    let notificationId: string | undefined;

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          SELECT id FROM "orders" WHERE id = ${order.id} FOR UPDATE
        `;
        const lockedOrder = await tx.order.findUniqueOrThrow({
          where: { id: order.id },
        });

        await tx.refundSettlementClaim.create({
          data: {
            provider: refund.provider ?? PaymentProvider.PAYSTACK,
            businessKey,
            refundId: refund.id,
            orderId: order.id,
          },
        });

        // Provider-confirmed success may reconcile a prior local FAILED.
        const statusUpdate = await tx.refund.updateMany({
          where: {
            id: refund.id,
            status: {
              in: [
                RefundStatus.INITIATED,
                RefundStatus.PROCESSING,
                RefundStatus.NEEDS_ATTENTION,
                RefundStatus.FAILED,
              ],
            },
          },
          data: {
            status: RefundStatus.SUCCEEDED,
            providerRef,
            transactionReference:
              payload.data.transaction_reference ?? refund.transactionReference,
          },
        });
        if (statusUpdate.count !== 1) {
          const current = await tx.refund.findUnique({
            where: { id: refund.id },
            include: { settlementClaim: true },
          });
          if (
            current?.status === RefundStatus.SUCCEEDED ||
            current?.settlementClaim
          ) {
            return;
          }
          throw new Error(
            `refund.processed claim won but refund ${refund.id} could not transition`,
          );
        }

        const succeeded = await tx.refund.findMany({
          where: { orderId: order.id, status: RefundStatus.SUCCEEDED },
          select: { amount: true },
        });
        const succeededSum = succeeded.reduce(
          (sum, r) => sum + money(r.amount),
          0,
        );
        const nextOrderStatus = deriveOrderStatusAfterRefund(
          lockedOrder.status,
          succeededSum,
          captured,
        );

        await tx.order.update({
          where: { id: order.id },
          data: { status: nextOrderStatus },
        });

        // TTW-088: a late payment on a CANCELLED order never reached the
        // campaign (no currentAmount increment, no PAYMENT_SETTLED entry), so
        // there is nothing to reverse.
        if (order.campaignId && lockedOrder.status !== OrderStatus.CANCELLED) {
          await tx.campaign.update({
            where: { id: order.campaignId },
            data: { currentAmount: { decrement: amount } },
          });
          await this.campaignLedger.createRefundApplied(
            order.campaignId,
            order.id,
            refund.id,
            amount,
            currency,
            { reason: refund.reason ?? undefined },
            tx,
          );
        }

        await this.audit.log(
          {
            eventName: 'webhook.refund.processed',
            action: AuditAction.REFUND,
            entityType: 'Order',
            entityId: order.id,
            before: { status: order.status, refundStatus: refund.status },
            after: {
              status: nextOrderStatus,
              refundId: refund.id,
              amount,
              settlementBusinessKey: businessKey,
            },
            metadata: payload as unknown as object,
            note: 'Paystack refund.processed settled refund',
            source: AuditSource.WEBHOOK,
          },
          tx,
        );

        const buyer = order.user;
        if (buyer?.email) {
          const dedupeKey = `RefundCompleted:${refund.id}`;
          const notification = await tx.notificationOutbox.create({
            data: {
              eventName: OUTBOX_EVENT_REFUND_COMPLETED,
              channel: NotificationChannel.EMAIL,
              recipient: buyer.email,
              recipientUserId: buyer.id,
              dedupeKey,
              payload: {
                orderId: order.id,
                amount,
                currency,
                reason: refund.reason ?? '',
                firstName: buyer.firstName,
                orderStatus: nextOrderStatus,
              },
            },
          });
          notificationId = notification.id;
        }
      });
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const claim = await this.prisma.refundSettlementClaim.findUnique({
          where: { refundId: refund.id },
        });
        if (claim) {
          this.observability.recordRefundSettlement('duplicate');
          return true;
        }
        // The transaction rolled back, so no ledger entry or order change exists.
        const owner = await this.findOtherProviderRefOwner(refund, providerRef);
        if (owner) {
          await this.flagProviderRefConflict({
            refund,
            providerRef,
            ownerId: owner.id,
            guard: { status: { in: [...IN_FLIGHT, RefundStatus.FAILED] } },
            source: AuditSource.WEBHOOK,
          });
          this.observability.recordRefundSettlement('rejected');
          return true;
        }
        this.logger.error(
          `Unique constraint during refund settlement for ${refund.id} without local claim`,
        );
        this.observability.recordRefundSettlement('rejected');
        return true;
      }
      throw error;
    }

    if (notificationId) {
      await this.notificationOutboxDelivery.enqueueDelivery(notificationId);
    }

    await this.adminNotify.emit(ADMIN_NOTIF_REFUND_COMPLETED, {
      orderId: order.id,
      amount,
      currency,
      reason: refund.reason ?? '',
      refundId: refund.id,
    });

    this.observability.recordRefund({ outcome: 'success' });
    this.observability.recordRefundSettlement('settled');
    return true;
  }

  /**
   * Conditional refund write that may set a provider refund id. The only unique
   * key such a write can break is `(provider, providerRef)` (TTW-081), so a
   * unique violation means another refund already owns that id: flag this
   * refund instead of throwing, and never touch the owner.
   */
  private async updateRefundOrFlagConflict(input: {
    refund: { id: string; provider: PaymentProvider | null };
    providerRef: string | undefined;
    guard: Prisma.RefundWhereInput;
    data: Prisma.RefundUpdateManyMutationInput;
    onConflictData?: Prisma.RefundUpdateManyMutationInput;
    actorUserId?: string | null;
    source?: AuditSource;
  }): Promise<{ count: number; conflict: boolean }> {
    try {
      const { count } = await this.prisma.refund.updateMany({
        where: { id: input.refund.id, ...input.guard },
        data: input.data,
      });
      return { count, conflict: false };
    } catch (error) {
      if (!isUniqueConstraintError(error) || input.providerRef == null) {
        throw error;
      }
      await this.flagProviderRefConflict({
        ...input,
        providerRef: input.providerRef,
      });
      return { count: 0, conflict: true };
    }
  }

  private findOtherProviderRefOwner(
    refund: { id: string; provider: PaymentProvider | null },
    providerRef: string,
  ): Promise<{ id: string } | null> {
    return this.prisma.refund.findFirst({
      where: {
        provider: refund.provider ?? PaymentProvider.PAYSTACK,
        providerRef,
        NOT: { id: refund.id },
      },
      select: { id: true },
    });
  }

  /**
   * Provider anomaly (TTW-081): the provider id belongs to another refund. Move
   * this refund to NEEDS_ATTENTION (it still counts toward the captured-value
   * cap) for an operator. Nothing is settled and the owner is left untouched.
   */
  private async flagProviderRefConflict(input: {
    refund: { id: string; provider: PaymentProvider | null };
    providerRef: string;
    ownerId?: string | null;
    guard: Prisma.RefundWhereInput;
    onConflictData?: Prisma.RefundUpdateManyMutationInput;
    actorUserId?: string | null;
    source?: AuditSource;
  }): Promise<void> {
    const ownerId =
      input.ownerId !== undefined
        ? input.ownerId
        : ((
            await this.findOtherProviderRefOwner(
              input.refund,
              input.providerRef,
            )
          )?.id ?? null);
    const flagged = await this.prisma.refund.updateMany({
      where: { id: input.refund.id, ...input.guard },
      data: { status: RefundStatus.NEEDS_ATTENTION, ...input.onConflictData },
    });
    this.logger.error(
      `Paystack refund id ${input.providerRef} already belongs to refund ${ownerId ?? 'unknown'}; refund ${input.refund.id} ${
        flagged.count === 1
          ? 'moved to NEEDS_ATTENTION'
          : 'left unchanged (status moved on)'
      }; nothing settled`,
    );
    if (flagged.count !== 1) return;

    await this.audit.log({
      eventName: PROVIDER_REF_CONFLICT_EVENT,
      action: AuditAction.REFUND,
      outcome: AuditOutcome.FAILURE,
      entityType: 'Refund',
      entityId: input.refund.id,
      targetType: 'Refund',
      targetId: ownerId,
      actorUserId: input.actorUserId ?? null,
      after: {
        status: RefundStatus.NEEDS_ATTENTION,
        conflictingProviderRef: input.providerRef,
      },
      note: 'Provider refund id already belongs to another refund; operator review required',
      ...(input.source ? { source: input.source } : {}),
    });
  }

  /**
   * Clear stale driving: claims without releasing the captured-value cap.
   * Ambiguous INITIATED (null providerRef) rows escalate to NEEDS_ATTENTION and
   * remain in-flight for the cap until an operator or provider webhook resolves
   * them (TTW-013 review 2).
   */
  async clearStaleDriveClaims(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - STALE_INITIATED_MS);
    const result = await this.prisma.refund.updateMany({
      where: {
        status: RefundStatus.INITIATED,
        providerRef: { startsWith: 'driving:' },
        updatedAt: { lt: cutoff },
      },
      data: { providerRef: null },
    });
    if (result.count > 0) {
      this.observability.recordRefundSettlement('stale');
      this.logger.warn(`Cleared ${result.count} stale refund drive claims`);
    }
    return result.count;
  }

  /**
   * Escalate long-lived ambiguous INITIATED rows to NEEDS_ATTENTION without
   * releasing the cumulative captured-value reservation.
   */
  async failStaleInitiatedRefunds(now = new Date()): Promise<number> {
    const cleared = await this.clearStaleDriveClaims(now);
    const cutoff = new Date(now.getTime() - STALE_INITIATED_MS);
    const result = await this.prisma.refund.updateMany({
      where: {
        status: RefundStatus.INITIATED,
        providerRef: null,
        updatedAt: { lt: cutoff },
      },
      data: { status: RefundStatus.NEEDS_ATTENTION },
    });
    if (result.count > 0) {
      this.observability.recordRefundSettlement('status_updated');
      this.logger.warn(
        `Escalated ${result.count} stale INITIATED refunds to NEEDS_ATTENTION`,
      );
    }
    return cleared + result.count;
  }
}
