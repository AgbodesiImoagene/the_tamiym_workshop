import {
  consumeDiscountRedemptions,
  releaseDiscountRedemptions,
} from '../discounts/discount-redemptions';
import { assertOrderNotFrozen } from '../suspensions/account-locks';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import { PricingService } from '../pricing/pricing.service';
import {
  assertDesignsNotRejected,
  assertDesignsOrderableBy,
} from '../pricing/design-order-eligibility';
import { lockOrderableProducts } from '../pricing/product-orderability';
import { CreateOrderDto } from './dto/create-order.dto';
import {
  normalizePageQuery,
  paginate,
  type PageQueryDto,
} from '../common/pagination';
import {
  OrderStatus,
  PaymentStatus,
  AuditAction,
  NotificationChannel,
  OrderItemSnapshotSource,
  RefundStatus,
} from '../generated/prisma/enums';
import { ORDER_PENDING_EXPIRY_MINUTES } from '../constants';
import { NotificationOutboxDeliveryService } from '../mail/notification-outbox-delivery.service';
import {
  OUTBOX_EVENT_ORDER_CANCELLED_CUSTOMER,
  OUTBOX_EVENT_ORDER_DELIVERED,
  OUTBOX_EVENT_ORDER_FULFILLED,
  OUTBOX_EVENT_ORDER_PROCESSING,
} from '../mail/mail-outbox-templates';
import { AdminNotifyService } from '../admin-notifications/admin-notify.service';
import {
  ADMIN_NOTIF_ORDER_PLACED,
  ADMIN_NOTIF_ORDER_STATUS_CHANGED,
} from '../admin-notifications/admin-notification-events';
import { InventoryLowStockNotifier } from '../admin-notifications/inventory-low-stock.notifier';
import { InventoryLifecycleService } from '../inventory/inventory-lifecycle.service';
import { AccountPolicyService } from '../auth/account-policy.service';
import {
  CUSTOMER_ORDER_DETAIL_POLICY_VERSION,
  ORDER_ITEM_DISPLAY_SNAPSHOT_VERSION,
} from './order-item-snapshot';
import { CUSTOMER_SHIPMENT_ABSENT_MESSAGE } from '../shipments/shipments.constants';
import { ShipmentsService } from '../shipments/shipments.service';
import { isPaymentRetryEligible as computePaymentRetryEligible } from './payment-eligibility';
import {
  evaluateCancellationEligibility,
  evaluateResolutionEligibility,
  listRefundReasonOptions,
} from './resolution-policy';
import { assertResolutionAllowed } from './resolution-policy.assert';
import type { CustomerOrderDetailDto } from './dto/customer-order-detail.dto';
import type { PricingLineItemOutput } from '../pricing/pricing.types';
import type { OrderItemDisplaySnapshots } from './order-item-snapshot';
import {
  buildDesignSnapshot,
  designAssetIdsOf,
  viewIdsOf,
  toAdminPrintFiles,
  type DesignSnapshot,
  type PrintFileFacts,
} from './order-item-design-snapshot';
import {
  MediaDerivativeType,
  ShipmentDirection,
  ShipmentStatus,
} from '../generated/prisma/enums';
import { isColorOptionCode } from '../products/color-option';
import { resolveDerivativeUrl } from '../products/derivative-url';
import {
  buildProductPreview,
  pickProductPhoto,
  type AdminProductPreview,
} from './order-item-product-preview';

import {
  IDEMPOTENCY_KEY_PAYLOAD_MISMATCH,
  IDEMPOTENCY_KEY_REUSED,
  computeOrderRequestFingerprint,
  type FingerprintAddress,
} from './order-idempotency';
import {
  assertAddressDeliverable,
  DELIVERABILITY_GEO_STATE_SELECT,
} from '../shipping/address-deliverability';
import { shippingAddressNotCovered } from '../shipping/shipping.errors';

type QuoteLineForCreate = PricingLineItemOutput & OrderItemDisplaySnapshots;

const ORDER_INCLUDE = {
  items: {
    // The frozen design is for the print shop only (TTW-101): never in a customer response.
    omit: { designSnapshot: true },
    include: {
      product: { select: { id: true, name: true, slug: true } },
      variant: { select: { id: true, name: true, sku: true } },
    },
  },
  shippingAddress: {
    select: { id: true, city: true, state: true, country: true },
  },
} as const;

type OrderWithItems = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private pricingService: PricingService,
    private config: ConfigService,
    private notificationOutboxDelivery: NotificationOutboxDeliveryService,
    private adminNotify: AdminNotifyService,
    private inventoryLowStockNotifier: InventoryLowStockNotifier,
    private inventoryLifecycle: InventoryLifecycleService,
    private accountPolicy: AccountPolicyService,
    private shipments: ShipmentsService,
  ) {}

  /**
   * Create a standard order (no campaign) in PENDING_PAYMENT. Uses PricingService for totals and breakdowns; reserves inventory; supports idempotency.
   */
  async create(userId: string, dto: CreateOrderDto) {
    await this.assertEmailVerifiedForOrder(userId);

    // One read: the fingerprint and the order snapshot describe the same address.
    const address = await this.prisma.address.findUnique({
      where: { id: dto.shippingAddressId },
      // TTW-217: the snapshot is checked too, not only the quote's own read.
      include: {
        geoState: { select: DELIVERABILITY_GEO_STATE_SELECT },
        lga: { select: { isActive: true } },
      },
    });
    const fingerprint = this.requestFingerprint(userId, dto, null, address);
    if (dto.idempotencyKey) {
      const existing = await this.prisma.order.findUnique({
        where: {
          userId_idempotencyKey: {
            userId,
            idempotencyKey: dto.idempotencyKey,
          },
        },
        include: this.orderInclude(),
      });
      if (existing) {
        this.assertIdempotentReplay(existing, null, fingerprint);
        return existing;
      }
    }

    const { order, replayed } = await this.createOrReplay(
      userId,
      dto.idempotencyKey,
      null,
      fingerprint,
      async () => {
        await assertDesignsOrderableBy(this.prisma, userId, dto.items);

        const quoteDto = {
          shippingAddressId: dto.shippingAddressId,
          items: dto.items.map((i) => ({
            variantId: i.variantId,
            designId: i.designId,
            quantity: i.quantity,
          })),
          // TTW-153: the delivery option the customer chose; priced again here.
          serviceLevel: dto.serviceLevel,
          discountCode: dto.discountCode,
        };
        const quote = await this.pricingService.quoteStandard(userId, quoteDto);
        this.assertShippingResolved(
          quote.shippingBreakdown as Prisma.JsonValue | null,
        );

        await this.assertInventoryAvailable(
          quote.items.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
          })),
        );

        if (!address || address.userId !== userId) {
          throw new ForbiddenException('Access denied to shipping address');
        }
        assertAddressDeliverable(address);

        const expiresAt = new Date(
          Date.now() + ORDER_PENDING_EXPIRY_MINUTES * 60 * 1000,
        );

        return this.prisma.$transaction(async (tx) => {
          // TTW-275: before any write; the products stay ACTIVE until the commit.
          await lockOrderableProducts(
            tx,
            quote.items.map((item) => item.variantId),
          );
          // TTW-101: the copy must not outlive a check made before the quote. A design
          // rejected, or no longer the buyer's, since then is refused here with the same
          // codes as the first check. Campaign orders have their own design rule.
          await assertDesignsOrderableBy(tx, userId, quote.items);
          const designSnapshots = await this.snapshotDesigns(
            tx,
            quote.items.map((item) => item.designId),
          );
          const created = await tx.order.create({
            data: {
              userId,
              shippingAddressId: dto.shippingAddressId,
              status: OrderStatus.PENDING_PAYMENT,
              paymentStatus: PaymentStatus.PENDING,
              currency: quote.currency as 'NGN',
              subtotalAmount: quote.subtotalAmount,
              shippingFee: quote.shippingFee,
              discountAmount: quote.discountAmount,
              vatAmount: quote.vatAmount,
              roundingAdjustment: quote.roundingAdjustment,
              vatRateSnapshot: quote.vatRate,
              pricesIncludeVatSnapshot: quote.pricesIncludeVat,
              vatAppliesToShippingSnapshot: quote.vatAppliesToShipping,
              pricingPolicyVersion: quote.pricingPolicyVersion,
              totalAmount: quote.totalAmount,
              shipRecipientName: address.recipientName,
              shipPhone: address.phone,
              shipLine1: address.addressLine1,
              shipLine2: address.addressLine2,
              shipCity: address.city,
              shipState: address.state ?? '',
              shipPostalCode: address.postalCode,
              shipCountry: address.country ?? 'Nigeria',
              shipLandmark: address.landmark,
              shipInstructions: address.instructions,
              customerNote: dto.customerNote ?? null,
              shippingBreakdown: quote.shippingBreakdown as object,
              expiresAt,
              idempotencyKey: dto.idempotencyKey ?? null,
              idempotencyFingerprint: fingerprint,
              items: {
                create: quote.items.map((item) =>
                  this.toOrderItemCreateData(
                    item as QuoteLineForCreate,
                    undefined,
                    designSnapshots,
                  ),
                ),
              },
            },
            include: this.orderInclude(),
          });
          await this.inventoryLifecycle.reserveOrderItems(
            created.id,
            created.items.map((i) => ({
              id: i.id,
              variantId: i.variantId,
              quantity: i.quantity,
            })),
            tx,
          );
          await this.recordAppliedDiscounts(tx, created.id, quote);
          return created;
        });
      },
    );
    if (replayed) {
      return order;
    }

    const orderNotificationRecipient = this.config.get<string>(
      'ORDER_PLACE_NOTIFICATION_EMAIL',
    );
    if (orderNotificationRecipient) {
      const notification = await this.prisma.notificationOutbox.create({
        data: {
          eventName: 'OrderPlaced',
          channel: NotificationChannel.EMAIL,
          recipient: orderNotificationRecipient,
          recipientUserId: userId,
          payload: {
            orderId: order.id,
            totalAmount: Number(order.totalAmount),
            currency: order.currency,
          },
        },
      });
      await this.notificationOutboxDelivery.enqueueDelivery(notification.id);
    }

    await this.adminNotify.emit(ADMIN_NOTIF_ORDER_PLACED, {
      orderId: order.id,
      userId,
      totalAmount: Number(order.totalAmount),
      currency: order.currency,
      campaignId: '',
    });

    await this.notifyLowStockForOrderItems(order.items);

    return order;
  }

  /**
   * Create a campaign order. All items are for the given campaign. Uses PricingService; reserves inventory; supports idempotency.
   */
  async createCampaignOrder(
    campaignId: string,
    userId: string,
    dto: CreateOrderDto,
  ) {
    await this.assertEmailVerifiedForOrder(userId);

    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { id: true },
    });
    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    // One read: the fingerprint and the order snapshot describe the same address.
    const address = await this.prisma.address.findUnique({
      where: { id: dto.shippingAddressId },
      // TTW-217: the snapshot is checked too, not only the quote's own read.
      include: {
        geoState: { select: DELIVERABILITY_GEO_STATE_SELECT },
        lga: { select: { isActive: true } },
      },
    });
    const fingerprint = this.requestFingerprint(
      userId,
      dto,
      campaignId,
      address,
    );
    if (dto.idempotencyKey) {
      const existing = await this.prisma.order.findUnique({
        where: {
          userId_idempotencyKey: {
            userId,
            idempotencyKey: dto.idempotencyKey,
          },
        },
        include: this.orderInclude(),
      });
      if (existing) {
        this.assertIdempotentReplay(existing, campaignId, fingerprint);
        return existing;
      }
    }

    const { order, replayed } = await this.createOrReplay(
      userId,
      dto.idempotencyKey,
      campaignId,
      fingerprint,
      async () => {
        const quoteDto = {
          shippingAddressId: dto.shippingAddressId,
          items: dto.items.map((i) => ({
            variantId: i.variantId,
            designId: i.designId,
            quantity: i.quantity,
          })),
          // TTW-153: the delivery option the customer chose; priced again here.
          serviceLevel: dto.serviceLevel,
          discountCode: dto.discountCode,
        };
        const quote = await this.pricingService.quoteCampaign(
          userId,
          campaignId,
          quoteDto,
        );
        this.assertShippingResolved(
          quote.shippingBreakdown as Prisma.JsonValue | null,
        );

        await this.assertInventoryAvailable(
          quote.items.map((i) => ({
            variantId: i.variantId,
            quantity: i.quantity,
          })),
        );

        if (!address || address.userId !== userId) {
          throw new ForbiddenException('Access denied to shipping address');
        }
        assertAddressDeliverable(address);

        const expiresAt = new Date(
          Date.now() + ORDER_PENDING_EXPIRY_MINUTES * 60 * 1000,
        );

        return this.prisma.$transaction(async (tx) => {
          // TTW-275: before any write; the products stay ACTIVE until the commit.
          await lockOrderableProducts(
            tx,
            quote.items.map((item) => item.variantId),
          );
          // TTW-286: the copy must not outlive the check made by the quote.
          await assertDesignsNotRejected(
            tx,
            quote.items.map((item) => item.designId),
          );
          const designSnapshots = await this.snapshotDesigns(
            tx,
            quote.items.map((item) => item.designId),
          );
          const created = await tx.order.create({
            data: {
              userId,
              shippingAddressId: dto.shippingAddressId,
              status: OrderStatus.PENDING_PAYMENT,
              paymentStatus: PaymentStatus.PENDING,
              campaignId,
              currency: quote.currency as 'NGN',
              subtotalAmount: quote.subtotalAmount,
              shippingFee: quote.shippingFee,
              discountAmount: quote.discountAmount,
              vatAmount: quote.vatAmount,
              roundingAdjustment: quote.roundingAdjustment,
              vatRateSnapshot: quote.vatRate,
              pricesIncludeVatSnapshot: quote.pricesIncludeVat,
              vatAppliesToShippingSnapshot: quote.vatAppliesToShipping,
              pricingPolicyVersion: quote.pricingPolicyVersion,
              totalAmount: quote.totalAmount,
              shipRecipientName: address.recipientName,
              shipPhone: address.phone,
              shipLine1: address.addressLine1,
              shipLine2: address.addressLine2,
              shipCity: address.city,
              shipState: address.state ?? '',
              shipPostalCode: address.postalCode,
              shipCountry: address.country ?? 'Nigeria',
              shipLandmark: address.landmark,
              shipInstructions: address.instructions,
              customerNote: dto.customerNote ?? null,
              shippingBreakdown: quote.shippingBreakdown as object,
              expiresAt,
              idempotencyKey: dto.idempotencyKey ?? null,
              idempotencyFingerprint: fingerprint,
              items: {
                create: quote.items.map((item) =>
                  this.toOrderItemCreateData(
                    item as QuoteLineForCreate,
                    campaignId,
                    designSnapshots,
                  ),
                ),
              },
            },
            include: this.orderInclude(),
          });
          await this.inventoryLifecycle.reserveOrderItems(
            created.id,
            created.items.map((i) => ({
              id: i.id,
              variantId: i.variantId,
              quantity: i.quantity,
            })),
            tx,
          );
          await this.recordAppliedDiscounts(tx, created.id, quote);
          return created;
        });
      },
    );
    if (replayed) {
      return order;
    }

    await this.adminNotify.emit(ADMIN_NOTIF_ORDER_PLACED, {
      orderId: order.id,
      userId,
      totalAmount: Number(order.totalAmount),
      currency: order.currency,
      campaignId,
    });

    await this.notifyLowStockForOrderItems(order.items);

    return order;
  }

  /**
   * TTW-096: one OrderDiscount per discount the quote applied, and one counted
   * use of each, refused when a limit was reached since the quote.
   */
  private async recordAppliedDiscounts(
    tx: Prisma.TransactionClient,
    orderId: string,
    quote: {
      currency: string;
      appliedDiscounts: Array<{ discountId: string; amountApplied: number }>;
    },
  ): Promise<void> {
    if (quote.appliedDiscounts.length === 0) return;
    await consumeDiscountRedemptions(
      tx,
      quote.appliedDiscounts.map((d) => d.discountId),
    );
    for (const applied of quote.appliedDiscounts) {
      await tx.orderDiscount.create({
        data: {
          orderId,
          discountId: applied.discountId,
          currency: quote.currency as 'NGN',
          amountApplied: applied.amountApplied,
        },
      });
    }
  }

  private async notifyLowStockForOrderItems(
    items: Array<{ variantId: string; quantity: number }>,
  ): Promise<void> {
    const byVariant = new Map<string, number>();
    for (const line of items) {
      byVariant.set(
        line.variantId,
        (byVariant.get(line.variantId) ?? 0) + line.quantity,
      );
    }
    await Promise.all(
      [...byVariant.entries()].map(async ([variantId, qty]) => {
        const inv = await this.prisma.inventoryItem.findUnique({
          where: { variantId },
        });
        if (!inv?.trackInventory) return;
        const afterAvailable = inv.stockOnHand - inv.reserved;
        const previousAvailable = afterAvailable + qty;
        await this.inventoryLowStockNotifier.afterInventoryChange(
          variantId,
          previousAvailable,
        );
      }),
    );
  }

  private async assertEmailVerifiedForOrder(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { emailVerifiedAt: true },
    });
    if (!user) {
      throw new ForbiddenException('Access denied');
    }
    this.accountPolicy.assertVerifiedForAction(user, 'CREATE_ORDER');
  }

  /**
   * Fingerprint of this create request (lines, saved delivery address, campaign),
   * or null when the request carries no idempotency key.
   */
  private requestFingerprint(
    userId: string,
    dto: CreateOrderDto,
    campaignId: string | null,
    address: (FingerprintAddress & { userId: string }) | null,
  ): string | null {
    if (!dto.idempotencyKey) {
      return null;
    }
    return computeOrderRequestFingerprint({
      campaignId,
      address: address && address.userId === userId ? address : null,
      items: dto.items,
      customerNote: dto.customerNote,
      serviceLevel: dto.serviceLevel,
      discountCode: dto.discountCode,
    });
  }

  /**
   * A key replays its order only for the same kind (standard, or one campaign) and
   * the same request content. An order without a fingerprint never replays.
   */
  private assertIdempotentReplay(
    existing: {
      id: string;
      campaignId: string | null;
      idempotencyFingerprint: string | null;
    },
    campaignId: string | null,
    fingerprint: string | null,
  ): void {
    if ((existing.campaignId ?? null) !== campaignId) {
      throw new ConflictException({
        code: IDEMPOTENCY_KEY_REUSED,
        message: 'This idempotency key was already used for a different order',
      });
    }
    if (
      existing.idempotencyFingerprint == null ||
      existing.idempotencyFingerprint !== fingerprint
    ) {
      throw new ConflictException({
        code: IDEMPOTENCY_KEY_PAYLOAD_MISMATCH,
        message:
          'This idempotency key was already used with different order content',
      });
    }
    // Order id only: no key, cart content or address in logs.
    this.logger.log(`Idempotent create replayed existing order ${existing.id}`);
  }

  /**
   * Run an order create and, if it fails while a concurrent request with the same
   * key has committed its order, return that order instead (TTW-037). Covers the
   * lost race on `@@unique([userId, idempotencyKey])` (our reservation rolls back
   * with the transaction) and checks that ran before the winner committed, such
   * as the stock pre-check. Without such an order the original error is rethrown.
   */
  private async createOrReplay(
    userId: string,
    idempotencyKey: string | undefined,
    campaignId: string | null,
    fingerprint: string | null,
    create: () => Promise<OrderWithItems>,
  ): Promise<{ order: OrderWithItems; replayed: boolean }> {
    try {
      return { order: await create(), replayed: false };
    } catch (error) {
      if (!idempotencyKey) {
        throw error;
      }
      const existing = await this.prisma.order.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
        include: this.orderInclude(),
      });
      if (!existing) {
        throw error;
      }
      this.assertIdempotentReplay(existing, campaignId, fingerprint);
      return { order: existing, replayed: true };
    }
  }

  private orderInclude() {
    return ORDER_INCLUDE;
  }

  /**
   * Persist PURCHASE display snapshots from the pricing quote (TTW-033).
   */
  private toOrderItemCreateData(
    item: QuoteLineForCreate,
    campaignIdOverride?: string,
    designSnapshots?: ReadonlyMap<string, DesignSnapshot>,
  ) {
    return {
      designSnapshot: (item.designId
        ? (designSnapshots?.get(item.designId) ?? undefined)
        : undefined) as Prisma.InputJsonValue | undefined,
      productId: item.productId,
      variantId: item.variantId,
      designId: item.designId,
      campaignId: campaignIdOverride ?? item.campaignId,
      quantity: item.quantity,
      unitBasePrice: item.unitBasePrice,
      unitViewSurcharge: item.unitViewSurcharge,
      unitDiscountAmount: item.unitDiscountAmount,
      unitFinalPrice: item.unitFinalPrice,
      variantSnapshot: item.variantSnapshot as object,
      productNameSnapshot: item.productNameSnapshot,
      variantDisplaySnapshot: item.variantDisplaySnapshot,
      optionPresentationSnapshot: item.optionPresentationSnapshot as object,
      snapshotSource: OrderItemSnapshotSource.PURCHASE,
      snapshotVersion: ORDER_ITEM_DISPLAY_SNAPSHOT_VERSION,
      pricingBreakdown: item.pricingBreakdown as object,
      organizerCostBasis: item.organizerCostBasis,
    };
  }

  /**
   * Freeze the designs of an order (TTW-101). Read with the order's own transaction so a
   * save racing with checkout gives the old or the new design of that row, never a mix.
   * One read per design and one per product's views, however many items share them.
   */
  private async snapshotDesigns(
    tx: Prisma.TransactionClient,
    designIds: Array<string | null | undefined>,
  ): Promise<Map<string, DesignSnapshot>> {
    const ids = [...new Set(designIds.filter((id): id is string => !!id))];
    const snapshots = new Map<string, DesignSnapshot>();
    if (ids.length === 0) return snapshots;

    const designs = await tx.design.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
        productId: true,
        designData: true,
        // TTW-384: the print file of each face, frozen by its hash in the same read.
        printFiles: {
          select: {
            viewKey: true,
            sha256: true,
            width: true,
            height: true,
            fingerprint: true,
          },
        },
        product: {
          select: {
            views: {
              select: {
                id: true,
                key: true,
                displayName: true,
                sortOrder: true,
                printAreas: {
                  select: { x: true, y: true, width: true, height: true },
                },
              },
            },
          },
        },
      },
    });
    const now = new Date();
    for (const design of designs) {
      snapshots.set(
        design.id,
        buildDesignSnapshot(
          design,
          design.product.views.map((view) => ({
            id: view.id,
            key: view.key,
            displayName: view.displayName,
            sortOrder: view.sortOrder,
            printArea: view.printAreas[0] ?? null,
          })),
          now,
          new Map(
            (design.printFiles ?? []).map((file) => [
              file.viewKey,
              {
                sha256: file.sha256,
                width: file.width,
                height: file.height,
                fingerprint: file.fingerprint,
              },
            ]),
          ),
        ),
      );
    }
    return snapshots;
  }

  private decimalToNumber(value: unknown): number {
    if (value == null) return 0;
    return Number(value);
  }

  private toIso(value: Date | string | null | undefined): string | null {
    if (value == null) return null;
    return value instanceof Date ? value.toISOString() : String(value);
  }

  /**
   * Payment retry is allowed only for an owned, unexpired PENDING_PAYMENT order
   * with no active (PENDING|INITIATED) payment attempt (TTW-033 interim).
   */
  isPaymentRetryEligible(input: {
    status: OrderStatus;
    expiresAt: Date | string | null;
    payments: Array<{
      status: PaymentStatus;
      expiresAt?: Date | string | null;
    }>;
    now?: Date;
  }): boolean {
    return computePaymentRetryEligible(input);
  }

  private async assertInventoryAvailable(
    lines: Array<{ variantId: string; quantity: number }>,
  ): Promise<void> {
    for (const { variantId, quantity } of lines) {
      const inv = await this.prisma.inventoryItem.findUnique({
        where: { variantId },
      });
      if (!inv?.trackInventory) continue;
      const available = inv.stockOnHand - inv.reserved;
      if (quantity > available) {
        throw new BadRequestException(
          `Insufficient stock for variant ${variantId}`,
        );
      }
    }
  }

  private assertShippingResolved(
    shippingBreakdown: Prisma.JsonValue | null,
  ): asserts shippingBreakdown is Prisma.JsonObject {
    if (!shippingBreakdown) {
      // Defence in depth: PricingService already refuses (TTW-086).
      throw shippingAddressNotCovered(
        'Shipping destination could not be resolved for this address',
      );
    }
  }

  /**
   * List campaign orders for the campaign organizer. Redacted: no buyer PII; includes status, dates, line items, and organizer economics (e.g. organizerCostBasis).
   */
  async findOrdersByCampaignForOrganizer(
    campaignId: string,
    organizerId: string,
    query?: PageQueryDto,
  ) {
    const { page, limit, skip } = normalizePageQuery(query);
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { id: true, organizerId: true, currency: true },
    });
    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }
    if (campaign.organizerId !== organizerId) {
      throw new ForbiddenException('Access denied to this campaign');
    }

    // Money raised counts paid orders only: a refunded or cancelled order is not.
    const paidWhere = {
      campaignId,
      paymentStatus: PaymentStatus.SUCCEEDED,
      status: { notIn: [OrderStatus.REFUNDED, OrderStatus.CANCELLED] },
    };
    const [items, total, paidOrders, paidTotal, itemsSold] = await Promise.all([
      this.prisma.order.findMany({
        where: { campaignId },
        // The id breaks ties so that no order is skipped or repeated across pages.
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          currency: true,
          subtotalAmount: true,
          shippingFee: true,
          discountAmount: true,
          totalAmount: true,
          createdAt: true,
          updatedAt: true,
          expiresAt: true,
          cancelledAt: true,
          items: {
            select: {
              id: true,
              productId: true,
              variantId: true,
              designId: true,
              quantity: true,
              unitFinalPrice: true,
              unitBasePrice: true,
              unitViewSurcharge: true,
              unitDiscountAmount: true,
              organizerCostBasis: true,
              product: { select: { id: true, name: true, slug: true } },
              variant: { select: { id: true, name: true, sku: true } },
            },
          },
        },
      }),
      this.prisma.order.count({ where: { campaignId } }),
      this.prisma.order.count({ where: paidWhere }),
      this.prisma.order.aggregate({
        where: paidWhere,
        _sum: { totalAmount: true },
      }),
      this.prisma.orderItem.aggregate({
        where: { order: paidWhere },
        _sum: { quantity: true },
      }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(Math.ceil(total / limit), 1),
      summary: {
        paidOrders,
        itemsSold: itemsSold._sum.quantity ?? 0,
        paidTotal: String(paidTotal._sum.totalAmount ?? 0),
        currency: campaign.currency,
      },
    };
  }

  /**
   * List orders for current user (customer-safe list projection).
   */
  async findAll(userId: string, query?: PageQueryDto) {
    const where: Prisma.OrderWhereInput = { userId };
    return paginate(query, {
      count: () => this.prisma.order.count({ where }),
      findMany: ({ skip, take }) => this.customerOrderCards(where, skip, take),
    });
  }

  /**
   * TTW-356: the Home page figures over every order of the customer, so they do not depend on
   * the page being shown. "Placed" = paid, in progress, shipped or delivered.
   */
  async summaryForCustomer(userId: string) {
    const placed: OrderStatus[] = [
      OrderStatus.PAID,
      OrderStatus.PROCESSING,
      OrderStatus.FULFILLED,
      OrderStatus.DELIVERED,
    ];
    const [grouped, latest] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['status'],
        where: { userId, status: { in: placed } },
        _count: { _all: true },
      }),
      this.customerOrderCards({ userId, status: { in: placed } }, 0, 1),
    ]);
    const placedCount = grouped.reduce((n, g) => n + g._count._all, 0);
    const deliveredCount =
      grouped.find((g) => g.status === OrderStatus.DELIVERED)?._count._all ?? 0;
    return {
      placedCount,
      deliveredCount,
      pendingCount: placedCount - deliveredCount,
      latestPlaced: latest[0] ?? null,
    };
  }

  private async customerOrderCards(
    where: Prisma.OrderWhereInput,
    skip: number,
    take: number,
  ) {
    const orders = await this.prisma.order.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip,
      take,
      select: {
        id: true,
        status: true,
        paymentStatus: true,
        currency: true,
        totalAmount: true,
        createdAt: true,
        expiresAt: true,
        items: {
          select: {
            id: true,
            productId: true,
            variantId: true,
            quantity: true,
            productNameSnapshot: true,
            variantDisplaySnapshot: true,
            snapshotSource: true,
            unitFinalPrice: true,
          },
        },
      },
    });
    // TTW-308: one photo pass for every item of every order in the list.
    const photos = await this.productPhotosFor(
      orders.flatMap((order) => order.items),
    );
    return orders.map((order) => ({
      id: order.id,
      status: order.status,
      paymentStatus: order.paymentStatus,
      currency: order.currency,
      totalAmount: this.decimalToNumber(order.totalAmount),
      createdAt: this.toIso(order.createdAt)!,
      expiresAt: this.toIso(order.expiresAt),
      items: order.items.map((item) => ({
        id: item.id,
        quantity: item.quantity,
        productNameSnapshot: item.productNameSnapshot,
        variantDisplaySnapshot: item.variantDisplaySnapshot,
        snapshotSource: item.snapshotSource,
        unitFinalPrice: this.decimalToNumber(item.unitFinalPrice),
        imageUrl: photos.get(item.id) ?? null,
      })),
    }));
  }

  /**
   * Get a single owned order as an explicit customer-safe detail DTO (TTW-033).
   * Unauthorized and missing ids both return NotFoundException.
   */
  async findOne(userId: string, id: string): Promise<CustomerOrderDetailDto> {
    const order = await this.prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        status: true,
        paymentStatus: true,
        currency: true,
        subtotalAmount: true,
        shippingFee: true,
        discountAmount: true,
        vatAmount: true,
        totalAmount: true,
        createdAt: true,
        updatedAt: true,
        expiresAt: true,
        cancelledAt: true,
        paymentReference: true,
        shipRecipientName: true,
        shipPhone: true,
        shipLine1: true,
        shipLine2: true,
        shipCity: true,
        shipState: true,
        shipPostalCode: true,
        shipCountry: true,
        shipLandmark: true,
        customerNote: true,
        shipInstructions: true,
        campaignId: true,
        campaign: {
          select: { id: true, title: true, slug: true },
        },
        items: {
          select: {
            id: true,
            productId: true,
            variantId: true,
            designId: true,
            campaignId: true,
            quantity: true,
            unitFinalPrice: true,
            productNameSnapshot: true,
            variantDisplaySnapshot: true,
            optionPresentationSnapshot: true,
            snapshotSource: true,
            snapshotVersion: true,
          },
        },
        payments: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            status: true,
            amount: true,
            currency: true,
            providerRef: true,
            createdAt: true,
            expiresAt: true,
          },
        },
        refunds: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            status: true,
            amount: true,
            currency: true,
            reason: true,
            createdAt: true,
          },
        },
      },
    });

    if (!order || order.userId !== userId) {
      throw new NotFoundException('Order not found');
    }

    const refundedAmountConfirmed = order.refunds
      .filter((refund) => refund.status === RefundStatus.SUCCEEDED)
      .reduce((sum, refund) => sum + this.decimalToNumber(refund.amount), 0);

    const paymentRetryEligible = this.isPaymentRetryEligible({
      status: order.status,
      expiresAt: order.expiresAt,
      payments: order.payments,
    });

    const photos = await this.productPhotosFor(order.items);
    const shipment = await this.shipments.getCustomerSummaryForOrder(order.id);

    const activeShipment = await this.prisma.shipment.findFirst({
      where: {
        orderId: order.id,
        direction: ShipmentDirection.OUTBOUND,
        status: { not: ShipmentStatus.CANCELLED },
      },
      select: { status: true, deliveredAt: true },
      orderBy: { createdAt: 'desc' },
    });

    const resolution = evaluateResolutionEligibility({
      orderStatus: order.status,
      hasCustomizedLine: order.items.some((item) => item.designId != null),
      activeOutboundShipmentStatus: activeShipment?.status ?? null,
      deliveredAt: activeShipment?.deliveredAt ?? null,
    });

    return {
      policyVersion: CUSTOMER_ORDER_DETAIL_POLICY_VERSION,
      id: order.id,
      status: order.status,
      paymentStatus: order.paymentStatus,
      currency: order.currency,
      subtotalAmount: this.decimalToNumber(order.subtotalAmount),
      shippingFee: this.decimalToNumber(order.shippingFee),
      discountAmount: this.decimalToNumber(order.discountAmount),
      vatAmount:
        order.vatAmount == null ? null : this.decimalToNumber(order.vatAmount),
      totalAmount: this.decimalToNumber(order.totalAmount),
      createdAt: this.toIso(order.createdAt)!,
      updatedAt: this.toIso(order.updatedAt)!,
      expiresAt: this.toIso(order.expiresAt),
      cancelledAt: this.toIso(order.cancelledAt),
      paymentReference: order.paymentReference,
      items: order.items.map((item) => {
        const unitFinalPrice = this.decimalToNumber(item.unitFinalPrice);
        return {
          id: item.id,
          productId: item.productId,
          variantId: item.variantId,
          designId: item.designId,
          campaignId: item.campaignId,
          quantity: item.quantity,
          unitFinalPrice,
          lineTotal: unitFinalPrice * item.quantity,
          productNameSnapshot: item.productNameSnapshot,
          variantDisplaySnapshot: item.variantDisplaySnapshot,
          optionPresentationSnapshot: Array.isArray(
            item.optionPresentationSnapshot,
          )
            ? (item.optionPresentationSnapshot as unknown as CustomerOrderDetailDto['items'][number]['optionPresentationSnapshot'])
            : null,
          imageUrl: photos.get(item.id) ?? null,
          snapshotSource: item.snapshotSource,
          snapshotVersion: item.snapshotVersion,
          legacySnapshotDisclosure:
            item.snapshotSource ===
            OrderItemSnapshotSource.BACKFILLED_CURRENT_CATALOG,
        };
      }),
      shipping: {
        recipientName: order.shipRecipientName,
        phone: order.shipPhone,
        line1: order.shipLine1,
        line2: order.shipLine2,
        city: order.shipCity,
        state: order.shipState,
        postalCode: order.shipPostalCode,
        country: order.shipCountry,
        landmark: order.shipLandmark,
        instructions: order.shipInstructions,
      },
      customerNote: order.customerNote,
      payments: order.payments.map((payment) => ({
        id: payment.id,
        status: payment.status,
        amount: this.decimalToNumber(payment.amount),
        currency: payment.currency,
        providerRef: payment.providerRef,
        createdAt: this.toIso(payment.createdAt)!,
        expiresAt: this.toIso(payment.expiresAt),
      })),
      refunds: order.refunds.map((refund) => ({
        id: refund.id,
        status: refund.status,
        amount: this.decimalToNumber(refund.amount),
        currency: refund.currency,
        reason: refund.reason,
        createdAt: this.toIso(refund.createdAt)!,
      })),
      refundedAmountConfirmed,
      campaignId: order.campaignId,
      campaign: order.campaign
        ? {
            id: order.campaign.id,
            title: order.campaign.title,
            slug: order.campaign.slug,
          }
        : null,
      paymentRetryEligible,
      shipment,
      shipmentPlaceholder: shipment ? null : CUSTOMER_SHIPMENT_ABSENT_MESSAGE,
      resolution,
    };
  }

  /**
   * List all orders (admin). Optional status filter.
   */
  async findAllForAdmin(query: {
    page?: number;
    limit?: number;
    status?: OrderStatus;
    payment?: string;
    intervention?: boolean;
    q?: string;
  }) {
    const text = query.q?.trim();
    const and: Prisma.OrderWhereInput[] = [];
    if (query.payment === 'attention') {
      and.push({ paymentStatus: { not: PaymentStatus.SUCCEEDED } });
    } else if (query.payment) {
      and.push({ paymentStatus: query.payment as PaymentStatus });
    }
    if (query.intervention) {
      and.push({
        OR: [
          { paymentStatus: { not: PaymentStatus.SUCCEEDED } },
          {
            status: {
              in: [OrderStatus.PENDING_PAYMENT, OrderStatus.CANCELLED],
            },
          },
        ],
      });
    }
    if (text) {
      const contains = { contains: text, mode: 'insensitive' as const };
      and.push({
        OR: [
          { id: contains },
          { user: { email: contains } },
          { user: { firstName: contains } },
          { user: { lastName: contains } },
        ],
      });
    }
    const where: Prisma.OrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(and.length ? { AND: and } : {}),
    };
    return paginate(query, {
      count: () => this.prisma.order.count({ where }),
      findMany: ({ skip, take }) =>
        this.prisma.order.findMany({
          where,
          // `id` last: rows sharing one createdAt never repeat or skip between pages.
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip,
          take,
          include: {
            user: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
              },
            },
            items: {
              // The list does not need the frozen design: the detail returns it as `printFiles`.
              omit: { designSnapshot: true },
              include: {
                product: { select: { id: true, name: true, slug: true } },
                variant: { select: { id: true, name: true, sku: true } },
              },
            },
          },
        }),
    });
  }

  /**
   * Get any order by ID (admin)
   */
  async findOneForAdmin(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        user: {
          select: { id: true, email: true, firstName: true, lastName: true },
        },
        items: {
          include: {
            product: { select: { id: true, name: true, slug: true } },
            variant: { select: { id: true, name: true, sku: true } },
            design: { select: { id: true, name: true } },
          },
        },
        shippingAddress: true,
        refunds: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            amount: true,
            currency: true,
            status: true,
            reason: true,
            providerRef: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        shipments: {
          orderBy: { createdAt: 'desc' },
          include: {
            events: { orderBy: { occurredAt: 'asc' } },
          },
        },
      },
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    const previews = await this.productPreviewsFor(order.items);
    // TTW-329: same facts as RefundsService.assertRefundPolicy. Only a CANCELLED
    // order depends on whether money was captured (TTW-088). Same payment as the
    // one the refund reservation takes.
    const latePayment =
      order.status === OrderStatus.CANCELLED
        ? await this.prisma.payment.findFirst({
            where: {
              orderId: id,
              status: PaymentStatus.SUCCEEDED,
              providerRef: { not: null },
            },
            orderBy: { createdAt: 'asc' },
            select: { amount: true },
          })
        : null;
    const refundOptions = listRefundReasonOptions({
      orderStatus: order.status,
      hasCustomizedLine: order.items.some((item) => item.designId != null),
      hasCapturedPayment: latePayment != null,
    });
    // A late payment is refunded in full, once: nothing to prefill when a refund
    // already holds the money.
    const requiredAmount =
      latePayment &&
      !order.refunds.some((refund) => refund.status !== RefundStatus.FAILED)
        ? Number(latePayment.amount)
        : null;
    return {
      ...(await this.withPrintFiles(order, previews)),
      refundOptions: { ...refundOptions, requiredAmount },
    };
  }

  /**
   * Rows needed to choose the photo of an ordered variant (TTW-305, TTW-306): every photo of the
   * products and the option values of every variant, in two queries for the whole order.
   */
  private async loadPhotoRows(productIds: string[]) {
    const [images, optionValues] = await Promise.all([
      this.prisma.productImage.findMany({
        where: { productId: { in: productIds } },
        orderBy: { sortOrder: 'asc' },
        select: {
          id: true,
          productId: true,
          variantId: true,
          sortOrder: true,
          mediaAsset: {
            select: { derivatives: { select: { type: true, url: true } } },
          },
        },
      }),
      // Every variant of the products: the ordered colour is shared by its other sizes.
      this.prisma.variantOptionValue.findMany({
        where: { variant: { productId: { in: productIds } } },
        select: {
          variantId: true,
          optionValueId: true,
          option: { select: { code: true } },
        },
      }),
    ]);
    return { images, optionValues };
  }

  /** What `pickProductPhoto` and `buildProductPreview` need for one ordered variant. */
  private photoInputsFor(
    item: { productId: string; variantId: string },
    rows: Awaited<ReturnType<OrdersService['loadPhotoRows']>>,
  ) {
    const own = rows.optionValues.filter(
      (row) => row.variantId === item.variantId,
    );
    const colourValueIds = own
      .filter((row) => isColorOptionCode(row.option.code))
      .map((row) => row.optionValueId);
    const sameColourVariantIds = [
      ...new Set(
        rows.optionValues
          .filter((row) => colourValueIds.includes(row.optionValueId))
          .map((row) => row.variantId),
      ),
    ];
    return {
      variantId: item.variantId,
      sameColourVariantIds,
      optionValueIds: own.map((row) => row.optionValueId),
      images: rows.images
        .filter((image) => image.productId === item.productId)
        .map((image) => ({
          id: image.id,
          variantId: image.variantId,
          sortOrder: image.sortOrder,
          url: resolveDerivativeUrl(
            image.mediaAsset?.derivatives,
            MediaDerivativeType.DISPLAY,
          ),
        })),
    };
  }

  /**
   * TTW-306: the photo of each ordered item for the customer: its variant, else another size of
   * its colour, else a shared photo, never another colour. Read live, and not limited to ACTIVE
   * products, so an old order keeps its picture. Null when there is none.
   */
  private async productPhotosFor(
    items: Array<{ id: string; productId: string; variantId: string }>,
  ): Promise<Map<string, string | null>> {
    const photos = new Map<string, string | null>();
    if (items.length === 0) return photos;
    const rows = await this.loadPhotoRows([
      ...new Set(items.map((item) => item.productId)),
    ]);
    for (const item of items) {
      const input = this.photoInputsFor(item, rows);
      photos.set(
        item.id,
        pickProductPhoto(
          input.images,
          input.variantId,
          input.sameColourVariantIds,
        ),
      );
    }
    return photos;
  }

  /**
   * TTW-305: the product photo and, per side, the template layers of the colour that was
   * ordered, so the admin sees the design on the product as the customer's workshop does.
   * Read live from the product (the template is not frozen, unlike the design), in one
   * query per kind for the whole order, and never required to be ACTIVE: an order on an
   * archived product must still show. A missing image only leaves the preview empty.
   */
  private async productPreviewsFor(
    items: Array<{
      id: string;
      productId: string;
      variantId: string;
      designSnapshot: Prisma.JsonValue | null;
    }>,
  ): Promise<Map<string, AdminProductPreview>> {
    const previews = new Map<string, AdminProductPreview>();
    if (items.length === 0) return previews;
    const productIds = [...new Set(items.map((item) => item.productId))];
    // Only the sides of the frozen designs: an item without a design needs no template, and the
    // answer stays small.
    const viewIds = [
      ...new Set(items.flatMap((item) => viewIdsOf(item.designSnapshot))),
    ];
    const derivatives = { select: { type: true, url: true } };
    const imageOf = {
      select: { mediaAsset: { select: { derivatives } } },
    };

    const [{ images, optionValues }, views] = await Promise.all([
      this.loadPhotoRows(productIds),
      viewIds.length === 0
        ? Promise.resolve([])
        : this.prisma.productView.findMany({
            where: { productId: { in: productIds }, id: { in: viewIds } },
            orderBy: { sortOrder: 'asc' },
            select: {
              id: true,
              productId: true,
              templateLayers: {
                select: {
                  id: true,
                  blendMode: true,
                  opacity: true,
                  zIndex: true,
                  image: imageOf,
                },
              },
              templateEffects: {
                select: {
                  optionValueId: true,
                  templateLayerId: true,
                  effectType: true,
                  tintHex: true,
                  replacementImage: imageOf,
                },
              },
            },
          }),
    ]);

    const display = MediaDerivativeType.DISPLAY;
    for (const item of items) {
      const photo = this.photoInputsFor(item, { images, optionValues });
      previews.set(
        item.id,
        buildProductPreview({
          ...photo,
          onlyViewIds: viewIdsOf(item.designSnapshot),
          views: views
            .filter((view) => view.productId === item.productId)
            .map((view) => ({
              id: view.id,
              templateLayers: view.templateLayers.map((layer) => ({
                id: layer.id,
                blendMode: layer.blendMode,
                opacity: layer.opacity,
                zIndex: layer.zIndex,
                imageUrl: resolveDerivativeUrl(
                  layer.image?.mediaAsset?.derivatives,
                  display,
                ),
              })),
              effects: view.templateEffects.map((effect) => ({
                optionValueId: effect.optionValueId,
                templateLayerId: effect.templateLayerId,
                effectType: effect.effectType,
                tintHex: effect.tintHex,
                replacementImageUrl: resolveDerivativeUrl(
                  effect.replacementImage?.mediaAsset?.derivatives,
                  display,
                ),
              })),
            })),
        }),
      );
    }
    return previews;
  }

  /**
   * TTW-101: replace each item's raw frozen design with `printFiles`, built from the frozen
   * copy only (never the live design) plus the facts of the uploads it uses, read in one
   * query. Items without a copy get `printFiles: null`.
   */
  private async withPrintFiles<
    T extends {
      items: Array<{ id: string; designSnapshot: Prisma.JsonValue | null }>;
    },
  >(order: T, previews: Map<string, AdminProductPreview>) {
    const assetIds = [
      ...new Set(
        order.items.flatMap((item) => designAssetIdsOf(item.designSnapshot)),
      ),
    ];
    const facts = new Map<string, PrintFileFacts>();
    if (assetIds.length > 0) {
      const rows = await this.prisma.designAsset.findMany({
        where: { id: { in: assetIds } },
        select: {
          id: true,
          mediaAsset: {
            select: {
              status: true,
              originalMime: true,
              originalBytes: true,
              originalWidth: true,
              originalHeight: true,
            },
          },
        },
      });
      for (const row of rows) {
        facts.set(row.id, {
          mimeType: row.mediaAsset.originalMime,
          bytes: row.mediaAsset.originalBytes,
          width: row.mediaAsset.originalWidth,
          height: row.mediaAsset.originalHeight,
          status: row.mediaAsset.status,
        });
      }
    }
    return {
      ...order,
      items: order.items.map(({ designSnapshot, ...item }) => ({
        ...item,
        printFiles: toAdminPrintFiles(designSnapshot, facts, item.id),
        productPreview: previews.get(item.id) ?? null,
      })),
    };
  }

  /**
   * Allowed admin-driven order status transitions. REFUNDED is set only by refund flow.
   */
  /**
   * Admin-driven transitions that do not go through the shipment lifecycle.
   * FULFILLED and DELIVERED are derived only by ShipmentsService (TTW-040).
   */
  /**
   * Admin-driven transitions that do not go through the shipment lifecycle.
   * FULFILLED/DELIVERED are derived only by ShipmentsService (TTW-040).
   * Paid cancel is denied — use refund (TTW-041).
   */
  private static readonly ALLOWED_ADMIN_TRANSITIONS: Partial<
    Record<OrderStatus, OrderStatus[]>
  > = {
    [OrderStatus.PENDING_PAYMENT]: [OrderStatus.CANCELLED],
    [OrderStatus.PAID]: [OrderStatus.PROCESSING],
    [OrderStatus.PARTIALLY_REFUNDED]: [OrderStatus.PROCESSING],
  };

  /**
   * Update order status (admin). Enforces allowed state transitions and TTW-041
   * cancellation policy; CANCELLED from PENDING_PAYMENT releases inventory (TTW-014).
   * Writes an audit log entry for the status change.
   * FULFILLED/DELIVERED must be set via shipment APIs (TTW-040).
   */
  async updateOrderStatus(id: string, status: string, actorUserId?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: { select: { id: true, variantId: true, quantity: true } },
        user: { select: { id: true, email: true, firstName: true } },
      },
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    const currentStatus = order.status;
    const newStatus = status as OrderStatus;
    if (
      newStatus === OrderStatus.FULFILLED ||
      newStatus === OrderStatus.DELIVERED
    ) {
      throw new BadRequestException(
        'FULFILLED and DELIVERED are derived from shipment lifecycle; use shipment APIs',
      );
    }
    if (newStatus === OrderStatus.CANCELLED) {
      assertResolutionAllowed(
        evaluateCancellationEligibility({ orderStatus: currentStatus }),
      );
    }
    const allowed = OrdersService.ALLOWED_ADMIN_TRANSITIONS[currentStatus];
    if (!allowed?.includes(newStatus)) {
      throw new BadRequestException(
        `Transition from ${currentStatus} to ${newStatus} is not allowed`,
      );
    }

    let updated;

    if (
      currentStatus === OrderStatus.PENDING_PAYMENT &&
      newStatus === OrderStatus.CANCELLED
    ) {
      updated = await this.prisma.$transaction(async (tx) => {
        await this.cancelUnpaidInTransaction(tx, order, {
          reason: 'admin_cancel_unpaid',
          closePaymentAttempts: false,
        });
        return tx.order.findUniqueOrThrow({
          where: { id },
          include: {
            items: {
              // Print files are read from the order detail, not from a status change.
              omit: { designSnapshot: true },
              include: {
                product: { select: { id: true, name: true } },
                variant: { select: { id: true, name: true } },
              },
            },
          },
        });
      });
    } else {
      updated = await this.prisma.$transaction(async (tx) => {
        // TTW-111: a frozen order is not prepared.
        if (newStatus === OrderStatus.PROCESSING) {
          await assertOrderNotFrozen(tx, id);
        }
        return tx.order.update({
          where: { id },
          data: { status: newStatus },
          include: {
            items: {
              omit: { designSnapshot: true },
              include: {
                product: { select: { id: true, name: true } },
                variant: { select: { id: true, name: true } },
              },
            },
          },
        });
      });
    }

    await this.audit.log({
      eventName: 'admin.order.status.updated',
      action: AuditAction.STATUS_CHANGE,
      entityType: 'Order',
      entityId: id,
      actorUserId: actorUserId ?? null,
      before: { status: currentStatus },
      after: { status: newStatus },
      note: `Admin updated order status from ${currentStatus} to ${newStatus}`,
    });

    await this.queueCustomerOrderStatusEmail(id, order.user, newStatus);

    await this.adminNotify.emit(ADMIN_NOTIF_ORDER_STATUS_CHANGED, {
      orderId: id,
      previousStatus: currentStatus,
      newStatus,
      actorUserId: actorUserId ?? '',
    });

    return updated;
  }

  /**
   * Shared body of an unpaid cancel (admin and customer, TTW-107): conditional
   * PENDING_PAYMENT → CANCELLED, then release the reservation, in the caller's
   * transaction. The conditional update is the lock: when it matches no row the
   * order was paid or cancelled meanwhile, and nothing is written (409).
   * `releaseOrderItems` is idempotent per order item (unique effect key).
   * With `closePaymentAttempts`, open payment attempts become FAILED; a charge
   * arriving later is still recorded by the webhook (TTW-088), which finds the
   * payment by provider reference whatever its status.
   */
  private async cancelUnpaidInTransaction(
    tx: Prisma.TransactionClient,
    order: {
      id: string;
      items: Array<{ id: string; variantId: string; quantity: number }>;
    },
    opts: { reason: string; closePaymentAttempts: boolean },
  ): Promise<void> {
    if (opts.closePaymentAttempts) {
      // First, so this transaction locks payment then order, like the
      // settlement webhook does: the two cannot deadlock. If the order check
      // below fails, the thrown error rolls this update back. An attempt that
      // already has a settlement claim is money in flight and is left alone.
      await tx.payment.updateMany({
        where: {
          orderId: order.id,
          status: { in: [PaymentStatus.PENDING, PaymentStatus.INITIATED] },
          settlementClaim: null,
        },
        data: { status: PaymentStatus.FAILED },
      });
    }
    const cancelled = await tx.order.updateMany({
      where: { id: order.id, status: OrderStatus.PENDING_PAYMENT },
      data: { status: OrderStatus.CANCELLED, cancelledAt: new Date() },
    });
    if (cancelled.count !== 1) {
      throw new ConflictException(
        'Order is no longer pending payment; cancel aborted',
      );
    }
    await this.inventoryLifecycle.releaseOrderItems(
      order.id,
      order.items.map((i) => ({
        id: i.id,
        variantId: i.variantId,
        quantity: i.quantity,
      })),
      tx,
      { reason: opts.reason },
    );
    await releaseDiscountRedemptions(tx, order.id);
  }

  /**
   * Customer cancels their own unpaid order (TTW-107, policy `CANCEL_ALLOWED_UNPAID`).
   * Another customer's or a missing order is a 404, like `findOne`. Paid orders
   * and terminal ones are refused with the TTW-041 code (400); an order that
   * changes state during the call is a 409.
   */
  async cancelMyOrder(
    userId: string,
    orderId: string,
  ): Promise<CustomerOrderDetailDto> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        userId: true,
        status: true,
        items: { select: { id: true, variantId: true, quantity: true } },
        user: { select: { id: true, email: true, firstName: true } },
      },
    });
    if (!order || order.userId !== userId) {
      throw new NotFoundException('Order not found');
    }
    assertResolutionAllowed(
      evaluateCancellationEligibility({ orderStatus: order.status }),
    );

    await this.prisma.$transaction(async (tx) => {
      await this.cancelUnpaidInTransaction(tx, order, {
        reason: 'customer_cancel_unpaid',
        closePaymentAttempts: true,
      });
    });

    await this.audit.log({
      eventName: 'customer.order.cancelled',
      action: AuditAction.STATUS_CHANGE,
      entityType: 'Order',
      entityId: orderId,
      actorUserId: userId,
      before: { status: order.status },
      after: { status: OrderStatus.CANCELLED },
      note: 'Customer cancelled an unpaid order',
    });
    await this.queueCustomerOrderStatusEmail(
      orderId,
      order.user,
      OrderStatus.CANCELLED,
    );
    await this.adminNotify.emit(ADMIN_NOTIF_ORDER_STATUS_CHANGED, {
      orderId,
      previousStatus: order.status,
      newStatus: OrderStatus.CANCELLED,
      actorUserId: userId,
    });

    return this.findOne(userId, orderId);
  }

  private async queueCustomerOrderStatusEmail(
    orderId: string,
    user: { id: string; email: string; firstName: string } | null | undefined,
    newStatus: OrderStatus,
  ): Promise<void> {
    if (!user?.email) return;
    let eventName: string | null = null;
    switch (newStatus) {
      case OrderStatus.PROCESSING:
        eventName = OUTBOX_EVENT_ORDER_PROCESSING;
        break;
      case OrderStatus.FULFILLED:
        eventName = OUTBOX_EVENT_ORDER_FULFILLED;
        break;
      case OrderStatus.DELIVERED:
        eventName = OUTBOX_EVENT_ORDER_DELIVERED;
        break;
      case OrderStatus.CANCELLED:
        eventName = OUTBOX_EVENT_ORDER_CANCELLED_CUSTOMER;
        break;
      default:
        return;
    }
    const notification = await this.prisma.notificationOutbox.create({
      data: {
        eventName,
        channel: NotificationChannel.EMAIL,
        recipient: user.email,
        recipientUserId: user.id,
        payload: { orderId, firstName: user.firstName },
      },
    });
    await this.notificationOutboxDelivery.enqueueDelivery(notification.id);
  }
}
