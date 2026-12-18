import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { PaystackWebhookService } from './paystack-webhook.service';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { PayoutsService } from '../payouts/payouts.service';
import { CampaignLedgerService } from '../payouts/campaign-ledger.service';
import { AuditService } from '../audit/audit.service';
import { PaymentStatus, OrderStatus } from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';
import * as crypto from 'node:crypto';
import { ObservabilityService } from '../observability/observability.service';
import { NotificationOutboxDeliveryService } from '../mail/notification-outbox-delivery.service';
import { AdminNotifyService } from '../admin-notifications/admin-notify.service';
import { ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER } from '../admin-notifications/admin-notification-events';
import { RefundsService } from './refunds.service';
import { InventoryLifecycleService } from '../inventory/inventory-lifecycle.service';
import { InventoryLowStockNotifier } from '../admin-notifications/inventory-low-stock.notifier';

// TTW-248: spy on the real timingSafeEqual without changing what it returns.
jest.mock('node:crypto', () => {
  const actual =
    jest.requireActual<typeof import('node:crypto')>('node:crypto');
  return { ...actual, timingSafeEqual: jest.fn(actual.timingSafeEqual) };
});

describe('PaystackWebhookService', () => {
  let service: PaystackWebhookService;
  let prisma: jest.Mocked<PrismaService>;
  let config: ConfigService;
  let adminNotify: { emit: jest.Mock };
  let observability: {
    recordChargeSettlement: jest.Mock;
    recordWebhook: jest.Mock;
    startSpan: jest.Mock;
  };

  const secret = 'sk_test_secret';
  const rawBody = JSON.stringify({
    event: 'charge.success',
    data: { reference: 'ref-123' },
  });

  const mockTx = {
    chargeSettlementClaim: { create: jest.fn().mockResolvedValue({}) },
    payment: { update: jest.fn().mockResolvedValue({}) },
    order: {
      update: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    orderDiscount: { findMany: jest.fn().mockResolvedValue([]) },
    campaign: { update: jest.fn().mockResolvedValue({}) },
    campaignBalanceLedgerEntry: { create: jest.fn().mockResolvedValue({}) },
    notificationOutbox: {
      create: jest.fn().mockResolvedValue({ id: 'outbox-pay-1' }),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockTx.chargeSettlementClaim.create.mockResolvedValue({});
    mockTx.order.updateMany.mockResolvedValue({ count: 1 });

    const mockPrisma = {
      payment: { findFirst: jest.fn(), update: jest.fn() },
      order: { findFirst: jest.fn(), update: jest.fn() },
      inventoryItem: {
        findUnique: jest.fn().mockResolvedValue({
          trackInventory: true,
          stockOnHand: 10,
          reserved: 0,
        }),
      },
      notificationOutbox: {
        create: jest.fn().mockResolvedValue({ id: 'outbox-pay-1' }),
      },
      $transaction: jest.fn((fn: (tx: typeof mockTx) => Promise<unknown>) =>
        fn(mockTx),
      ),
    };

    const mockConfig = {
      get: jest.fn((key: string) =>
        key === 'PAYSTACK_SECRET_KEY' ? secret : undefined,
      ),
    };

    const mockPayoutsService = {
      updatePayoutStatusByReference: jest.fn().mockResolvedValue(undefined),
    };

    const mockCampaignLedger = {
      getSettlementHoldDays: jest.fn().mockResolvedValue(7),
      createPaymentSettled: jest.fn().mockResolvedValue(undefined),
    };
    const mockAudit = {
      log: jest.fn().mockResolvedValue(undefined),
    };
    observability = {
      startSpan: jest.fn(
        async (
          _name: string,
          _attributes: Record<string, unknown>,
          callback: () => Promise<unknown>,
        ) => callback(),
      ),
      recordWebhook: jest.fn(),
      recordChargeSettlement: jest.fn(),
    };

    const mockNotificationOutboxDelivery = {
      enqueueDelivery: jest.fn().mockResolvedValue(undefined),
    };

    const mockAdminNotify = {
      emit: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaystackWebhookService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
        { provide: PayoutsService, useValue: mockPayoutsService },
        { provide: CampaignLedgerService, useValue: mockCampaignLedger },
        { provide: AuditService, useValue: mockAudit },
        { provide: ObservabilityService, useValue: observability },
        {
          provide: NotificationOutboxDeliveryService,
          useValue: mockNotificationOutboxDelivery,
        },
        { provide: AdminNotifyService, useValue: mockAdminNotify },
        {
          provide: RefundsService,
          useValue: {
            applyRefundWebhookEvent: jest.fn().mockResolvedValue(true),
          },
        },
        {
          provide: InventoryLifecycleService,
          useValue: {
            consumeOrderItems: jest.fn().mockResolvedValue(undefined),
            releaseOrderItems: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: InventoryLowStockNotifier,
          useValue: {
            afterInventoryChange: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<PaystackWebhookService>(PaystackWebhookService);
    prisma = module.get(PrismaService);
    config = module.get(ConfigService);
    adminNotify = module.get(AdminNotifyService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('verifySignature', () => {
    it('should return true for valid signature', () => {
      const signature = crypto
        .createHmac('sha512', secret)
        .update(rawBody)
        .digest('hex');
      expect(service.verifySignature(rawBody, signature)).toBe(true);
    });

    it('should return false for invalid signature', () => {
      expect(service.verifySignature(rawBody, 'invalid')).toBe(false);
    });

    describe('constant-time comparison (TTW-248)', () => {
      const validSignature = () =>
        crypto.createHmac('sha512', secret).update(rawBody).digest('hex');

      it('compares the two digests with crypto.timingSafeEqual on equal-length buffers', () => {
        const spy = crypto.timingSafeEqual as jest.Mock;
        spy.mockClear();

        expect(service.verifySignature(rawBody, validSignature())).toBe(true);

        expect(spy).toHaveBeenCalledTimes(1);
        const [a, b] = spy.mock.calls[0] as [Buffer, Buffer];
        expect(a.length).toBe(b.length);
        expect(a.length).toBeGreaterThan(0);
      });

      it('rejects a different-length signature without throwing', () => {
        expect(() =>
          service.verifySignature(rawBody, validSignature().slice(0, -2)),
        ).not.toThrow();
        expect(
          service.verifySignature(rawBody, validSignature().slice(0, -2)),
        ).toBe(false);
        expect(service.verifySignature(rawBody, validSignature() + 'ab')).toBe(
          false,
        );
      });

      it('rejects a non-hex value of the right length', () => {
        const nonHex = 'z'.repeat(validSignature().length);
        expect(service.verifySignature(rawBody, nonHex)).toBe(false);
      });

      it('rejects a signature with multi-byte characters', () => {
        const odd = 'é'.repeat(validSignature().length / 2);
        expect(service.verifySignature(rawBody, odd)).toBe(false);
      });

      it('rejects an empty or missing value without throwing', () => {
        expect(service.verifySignature(rawBody, '')).toBe(false);
        expect(
          service.verifySignature(rawBody, undefined as unknown as string),
        ).toBe(false);
      });

      it('rejects an upper-case copy of a valid signature (Paystack sends lower case)', () => {
        const upper = validSignature().toUpperCase();
        expect(upper).not.toBe(validSignature());
        expect(service.verifySignature(rawBody, upper)).toBe(false);
      });

      it.each([
        ['a leading space', (v: string) => ` ${v}`],
        ['a trailing space', (v: string) => `${v} `],
        ['a trailing newline', (v: string) => `${v}\n`],
        ['spaces replacing the end', (v: string) => v.slice(0, -2) + '  '],
      ])('rejects a valid signature with %s', (_label, mutate) => {
        expect(service.verifySignature(rawBody, mutate(validSignature()))).toBe(
          false,
        );
      });

      it('rejects a signature computed for another body', () => {
        const other = crypto
          .createHmac('sha512', secret)
          .update('{"other":true}')
          .digest('hex');
        expect(service.verifySignature(rawBody, other)).toBe(false);
      });
    });

    it('should return false when secret is not set', () => {
      (config.get as jest.Mock).mockReturnValue(undefined);
      const signature = crypto
        .createHmac('sha512', secret)
        .update(rawBody)
        .digest('hex');
      const mockPayouts = { updatePayoutStatusByReference: jest.fn() };
      const mockLedger = {
        getSettlementHoldDays: jest.fn(),
        createPaymentSettled: jest.fn(),
      };
      const mockAudit = { log: jest.fn() };
      const mockObservability = {
        startSpan: jest.fn(
          async (
            _name: string,
            _attributes: Record<string, unknown>,
            callback: () => Promise<unknown>,
          ) => callback(),
        ),
        recordWebhook: jest.fn(),
        recordChargeSettlement: jest.fn(),
      };
      const mockDelivery = {
        enqueueDelivery: jest.fn(),
      };
      const mockAdminNotify = { emit: jest.fn() };
      const mockRefunds = { applyRefundWebhookEvent: jest.fn() };
      const svc = new PaystackWebhookService(
        prisma,
        config,
        mockPayouts as never,
        mockLedger as never,
        mockAudit as never,
        mockObservability as never,
        mockDelivery as never,
        mockAdminNotify as never,
        mockRefunds as never,
        {
          consumeOrderItems: jest.fn().mockResolvedValue(undefined),
          releaseOrderItems: jest.fn().mockResolvedValue(undefined),
        } as never,
        {
          afterInventoryChange: jest.fn().mockResolvedValue(undefined),
        } as never,
      );
      expect(svc.verifySignature(rawBody, signature)).toBe(false);
    });
  });

  describe('processChargeSuccess', () => {
    it('should be idempotent: skip when payment already SUCCEEDED', async () => {
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
        id: 'pay-1',
        providerRef: 'ref-123',
        status: PaymentStatus.SUCCEEDED,
        settlementClaim: { id: 'claim-1' },
        order: { id: 'order-1', status: OrderStatus.PENDING_PAYMENT },
      });

      await service.processChargeSuccess({
        event: 'charge.success',
        data: { reference: 'ref-123' },
      });

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
        'duplicate',
      );
    });

    it('should skip when payment not found for reference', async () => {
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue(null);

      await service.processChargeSuccess({
        event: 'charge.success',
        data: { reference: 'ref-123' },
      });

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    describe('extra capture on an order that is not awaiting payment (TTW-189)', () => {
      const orderIn = (status: OrderStatus) => ({
        id: 'order-1',
        status,
        totalAmount: 100,
        currency: 'NGN',
        campaignId: 'camp-1',
        items: [{ id: 'oi-1', variantId: 'var-1', quantity: 1 }],
      });
      const event = {
        event: 'charge.success',
        data: { reference: 'ref-123', amount: 10000, currency: 'NGN' },
      };

      it.each([
        OrderStatus.PAID,
        OrderStatus.PROCESSING,
        OrderStatus.FULFILLED,
      ])(
        'records the capture, counts it and notifies an admin when the order is %s',
        async (status) => {
          (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
            id: 'pay-2',
            providerRef: 'ref-123',
            status: PaymentStatus.INITIATED,
            settlementClaim: null,
            order: orderIn(status),
          });

          await service.processChargeSuccess(event);

          expect(mockTx.chargeSettlementClaim.create).toHaveBeenCalledTimes(1);
          expect(mockTx.chargeSettlementClaim.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
              businessKey: 'charge.success:ref-123',
              paymentId: 'pay-2',
              orderId: 'order-1',
            }),
          });
          // The order and the settling payment are untouched.
          expect(mockTx.order.updateMany).not.toHaveBeenCalled();
          expect(mockTx.order.update).not.toHaveBeenCalled();
          expect(mockTx.campaign.update).not.toHaveBeenCalled();
          // The extra capture must never look like the settling payment.
          expect(mockTx.payment.update).not.toHaveBeenCalledWith(
            expect.objectContaining({
              data: expect.objectContaining({
                status: PaymentStatus.SUCCEEDED,
              }),
            }),
          );
          expect(observability.recordWebhook).toHaveBeenCalledWith(
            'charge.success.extra_capture',
            'denied',
          );
          expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
            'extra_capture',
          );
          expect(adminNotify.emit).toHaveBeenCalledTimes(1);
          expect(adminNotify.emit).toHaveBeenCalledWith(
            ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER,
            expect.objectContaining({
              orderId: 'order-1',
              reference: 'ref-123',
              amount: 10000,
              reason: expect.stringContaining('refund'),
            }),
          );
        },
      );

      it('still records and reports a capture whose amount differs from the order total', async () => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
          id: 'pay-2',
          providerRef: 'ref-123',
          status: PaymentStatus.INITIATED,
          settlementClaim: null,
          order: orderIn(OrderStatus.PAID),
        });

        await service.processChargeSuccess({
          event: 'charge.success',
          data: { reference: 'ref-123', amount: 5000, currency: 'NGN' },
        });

        expect(mockTx.chargeSettlementClaim.create).toHaveBeenCalledTimes(1);
        expect(adminNotify.emit).toHaveBeenCalledTimes(1);
      });

      it('treats a lost claim race as a duplicate: no second notification', async () => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
          id: 'pay-2',
          providerRef: 'ref-123',
          status: PaymentStatus.INITIATED,
          settlementClaim: null,
          order: orderIn(OrderStatus.PAID),
        });
        mockTx.chargeSettlementClaim.create.mockRejectedValueOnce(
          new Prisma.PrismaClientKnownRequestError('Unique constraint', {
            code: 'P2002',
            clientVersion: 'test',
          }),
        );

        await expect(
          service.processChargeSuccess(event),
        ).resolves.toBeUndefined();

        expect(adminNotify.emit).not.toHaveBeenCalled();
        expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
          'duplicate',
        );
        expect(observability.recordChargeSettlement).not.toHaveBeenCalledWith(
          'extra_capture',
        );
      });

      it('ignores a redelivery once the extra capture is recorded', async () => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
          id: 'pay-2',
          providerRef: 'ref-123',
          status: PaymentStatus.INITIATED,
          settlementClaim: { id: 'claim-2' },
          order: orderIn(OrderStatus.PAID),
        });

        await service.processChargeSuccess(event);

        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(adminNotify.emit).not.toHaveBeenCalled();
        expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
          'duplicate',
        );
      });

      it('does not record a charge that Paystack did not report as successful', async () => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
          id: 'pay-2',
          providerRef: 'ref-123',
          status: PaymentStatus.INITIATED,
          settlementClaim: null,
          order: orderIn(OrderStatus.PAID),
        });

        await service.processChargeSuccess({
          event: 'charge.success',
          data: { reference: 'ref-123', status: 'failed' },
        });

        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(adminNotify.emit).not.toHaveBeenCalled();
      });

      it('never opens a transaction while notifying (no network call inside a transaction)', async () => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
          id: 'pay-2',
          providerRef: 'ref-123',
          status: PaymentStatus.INITIATED,
          settlementClaim: null,
          order: orderIn(OrderStatus.PAID),
        });
        let open = false;
        (prisma.$transaction as jest.Mock).mockImplementation(
          async (fn: (tx: typeof mockTx) => Promise<unknown>) => {
            open = true;
            try {
              return await fn(mockTx);
            } finally {
              open = false;
            }
          },
        );
        adminNotify.emit.mockImplementation(() => {
          expect(open).toBe(false);
          return Promise.resolve();
        });

        await service.processChargeSuccess(event);

        expect(adminNotify.emit).toHaveBeenCalledTimes(1);
      });
    });

    it('should skip when order is CANCELLED', async () => {
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
        id: 'pay-1',
        providerRef: 'ref-123',
        status: PaymentStatus.INITIATED,
        settlementClaim: null,
        order: { id: 'order-1', status: OrderStatus.CANCELLED },
      });

      await service.processChargeSuccess({
        event: 'charge.success',
        data: { reference: 'ref-123', amount: 5000, currency: 'NGN' },
      });

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
        'rejected',
      );
    });

    describe('late payment captured after cancellation (TTW-088)', () => {
      const cancelledOrder = {
        id: 'order-1',
        status: OrderStatus.CANCELLED,
        totalAmount: 100,
        currency: 'NGN',
        campaignId: 'camp-1',
        items: [{ id: 'oi-1', variantId: 'var-1', quantity: 1 }],
      };

      beforeEach(() => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
          id: 'pay-1',
          providerRef: 'ref-123',
          status: PaymentStatus.INITIATED,
          settlementClaim: null,
          order: cancelledOrder,
        });
      });

      it('records the capture exactly once without paying the order or touching stock and campaign', async () => {
        await service.processChargeSuccess({
          event: 'charge.success',
          data: { reference: 'ref-123', amount: 10000, currency: 'NGN' },
        });

        expect(mockTx.chargeSettlementClaim.create).toHaveBeenCalledTimes(1);
        expect(mockTx.payment.update).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: 'pay-1' },
            data: expect.objectContaining({
              status: PaymentStatus.SUCCEEDED,
            }),
          }),
        );
        expect(mockTx.order.updateMany).not.toHaveBeenCalled();
        expect(mockTx.order.update).not.toHaveBeenCalled();
        expect(mockTx.campaign.update).not.toHaveBeenCalled();
        expect(mockTx.campaignBalanceLedgerEntry.create).not.toHaveBeenCalled();
      });

      it('does not record anything when the amount differs from the order total', async () => {
        await service.processChargeSuccess({
          event: 'charge.success',
          data: { reference: 'ref-123', amount: 5000, currency: 'NGN' },
        });

        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(mockTx.payment.update).not.toHaveBeenCalled();
      });

      it('does not record anything when the currency differs', async () => {
        await service.processChargeSuccess({
          event: 'charge.success',
          data: { reference: 'ref-123', amount: 10000, currency: 'USD' },
        });

        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(mockTx.payment.update).not.toHaveBeenCalled();
      });

      it('treats a lost claim race as a duplicate and does not throw', async () => {
        mockTx.chargeSettlementClaim.create.mockRejectedValueOnce(
          new Prisma.PrismaClientKnownRequestError('Unique constraint', {
            code: 'P2002',
            clientVersion: 'test',
          }),
        );

        await expect(
          service.processChargeSuccess({
            event: 'charge.success',
            data: { reference: 'ref-123', amount: 10000, currency: 'NGN' },
          }),
        ).resolves.toBeUndefined();

        expect(mockTx.payment.update).not.toHaveBeenCalled();
        expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
          'duplicate',
        );
      });

      it('ignores a redelivery once the claim exists', async () => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
          id: 'pay-1',
          providerRef: 'ref-123',
          status: PaymentStatus.SUCCEEDED,
          settlementClaim: { id: 'claim-1' },
          order: cancelledOrder,
        });

        await service.processChargeSuccess({
          event: 'charge.success',
          data: { reference: 'ref-123', amount: 10000, currency: 'NGN' },
        });

        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
          'duplicate',
        );
      });
    });

    describe('charge.success without amount or currency fails closed (TTW-248)', () => {
      const pendingOrder = {
        id: 'order-1',
        status: OrderStatus.PENDING_PAYMENT,
        expiresAt: new Date(Date.now() + 3600000),
        currency: 'NGN',
        totalAmount: 100,
        campaignId: null,
        items: [{ id: 'oi-1', variantId: 'var-1', quantity: 1 }],
      };

      beforeEach(() => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
          id: 'pay-1',
          providerRef: 'ref-123',
          status: PaymentStatus.INITIATED,
          settlementClaim: null,
          provider: 'PAYSTACK',
          order: pendingOrder,
        });
      });

      it.each([
        ['no amount', { reference: 'ref-123', currency: 'NGN' }],
        ['no currency', { reference: 'ref-123', amount: 10000 }],
        ['neither', { reference: 'ref-123' }],
        [
          'a null amount',
          { reference: 'ref-123', amount: null, currency: 'NGN' },
        ],
      ])(
        'leaves the order awaiting payment and tells an admin (%s)',
        async (_label, data) => {
          await service.processChargeSuccess({
            event: 'charge.success',
            data: data as never,
          });

          // No settlement, no cancellation, no stock release, no claim.
          expect(prisma.$transaction).not.toHaveBeenCalled();
          expect(mockTx.chargeSettlementClaim.create).not.toHaveBeenCalled();
          expect(mockTx.order.updateMany).not.toHaveBeenCalled();
          expect(mockTx.payment.update).not.toHaveBeenCalled();
          expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
            'malformed',
          );
          expect(observability.recordChargeSettlement).not.toHaveBeenCalledWith(
            'settled',
          );
          expect(observability.recordWebhook).toHaveBeenCalledWith(
            'charge.success.missing_amount_or_currency',
            'denied',
          );
          expect(adminNotify.emit).toHaveBeenCalledTimes(1);
          expect(adminNotify.emit).toHaveBeenCalledWith(
            ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER,
            expect.objectContaining({
              orderId: 'order-1',
              reference: 'ref-123',
              reason: expect.stringMatching(/amount or currency/i),
            }),
          );
        },
      );

      it('still settles when amount and currency are both present', async () => {
        await service.processChargeSuccess({
          event: 'charge.success',
          data: { reference: 'ref-123', amount: 10000, currency: 'NGN' },
        });
        expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
          'settled',
        );
        expect(observability.recordChargeSettlement).not.toHaveBeenCalledWith(
          'malformed',
        );
      });

      it('cancels an expired order and releases its stock for an incomplete event, without recording a capture (TTW-248 decision)', async () => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
          id: 'pay-1',
          providerRef: 'ref-123',
          status: PaymentStatus.INITIATED,
          settlementClaim: null,
          provider: 'PAYSTACK',
          order: { ...pendingOrder, expiresAt: new Date(Date.now() - 1000) },
        });

        await service.processChargeSuccess({
          event: 'charge.success',
          data: { reference: 'ref-123' },
        });

        // The only write is the cancellation of the expired order.
        expect(mockTx.order.updateMany).toHaveBeenCalledTimes(1);
        expect(mockTx.order.updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: 'order-1', status: OrderStatus.PENDING_PAYMENT },
            data: expect.objectContaining({ status: OrderStatus.CANCELLED }),
          }),
        );
        expect(mockTx.chargeSettlementClaim.create).not.toHaveBeenCalled();
        expect(mockTx.payment.update).not.toHaveBeenCalled();
        expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
          'malformed',
        );
        expect(adminNotify.emit).toHaveBeenCalledTimes(1);
        expect(adminNotify.emit).toHaveBeenCalledWith(
          ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER,
          expect.objectContaining({
            reason: expect.stringMatching(
              /already expired.*amount or currency/i,
            ),
          }),
        );
      });

      it('reports a distinct reason when a cancelled order gets an event without amount or currency', async () => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
          id: 'pay-1',
          providerRef: 'ref-123',
          status: PaymentStatus.INITIATED,
          settlementClaim: null,
          provider: 'PAYSTACK',
          order: { ...pendingOrder, status: OrderStatus.CANCELLED },
        });

        await service.processChargeSuccess({
          event: 'charge.success',
          data: { reference: 'ref-123', currency: 'NGN' },
        });

        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
          'malformed',
        );
        expect(adminNotify.emit).toHaveBeenCalledWith(
          ADMIN_NOTIF_PAYMENT_CAPTURED_CANCELLED_ORDER,
          expect.objectContaining({
            reason: expect.stringMatching(/amount or currency/i),
          }),
        );
      });
    });

    it('should reject expired orders', async () => {
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
        id: 'pay-1',
        providerRef: 'ref-123',
        status: PaymentStatus.INITIATED,
        settlementClaim: null,
        order: {
          id: 'order-1',
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date(Date.now() - 1000),
          items: [{ id: 'oi-1', variantId: 'var-1', quantity: 1 }],
        },
      });

      await service.processChargeSuccess({
        event: 'charge.success',
        data: { reference: 'ref-123', amount: 5000, currency: 'NGN' },
      });

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
        'rejected',
      );
    });

    describe('discount uses on a rejected charge (TTW-096)', () => {
      const expiredPayment = () => ({
        id: 'pay-1',
        providerRef: 'ref-123',
        status: PaymentStatus.INITIATED,
        settlementClaim: null,
        order: {
          id: 'order-1',
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date(Date.now() - 1000),
          items: [{ id: 'oi-1', variantId: 'var-1', quantity: 1 }],
        },
      });
      const event = {
        event: 'charge.success',
        data: { reference: 'ref-123', amount: 5000, currency: 'NGN' },
      };

      it('gives the discount uses back when it cancels the pending order', async () => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue(
          expiredPayment(),
        );

        await service.processChargeSuccess(event);

        expect(mockTx.orderDiscount.findMany).toHaveBeenCalled();
      });

      it('gives nothing back when the order was no longer pending payment', async () => {
        (prisma.payment.findFirst as jest.Mock).mockResolvedValue(
          expiredPayment(),
        );
        mockTx.order.updateMany.mockResolvedValueOnce({ count: 0 });

        await service.processChargeSuccess(event);

        expect(mockTx.orderDiscount.findMany).not.toHaveBeenCalled();
      });
    });

    it('should reject amount mismatches', async () => {
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
        id: 'pay-1',
        providerRef: 'ref-123',
        status: PaymentStatus.INITIATED,
        settlementClaim: null,
        order: {
          id: 'order-1',
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date(Date.now() + 3600000),
          currency: 'NGN',
          totalAmount: 100,
          items: [{ id: 'oi-1', variantId: 'var-1', quantity: 1 }],
        },
      });

      await service.processChargeSuccess({
        event: 'charge.success',
        data: { reference: 'ref-123', amount: 999, currency: 'NGN' },
      });

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
        'rejected',
      );
    });

    it('should reject currency mismatches', async () => {
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
        id: 'pay-1',
        providerRef: 'ref-123',
        status: PaymentStatus.INITIATED,
        settlementClaim: null,
        order: {
          id: 'order-1',
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date(Date.now() + 3600000),
          currency: 'NGN',
          totalAmount: 100,
          items: [{ id: 'oi-1', variantId: 'var-1', quantity: 1 }],
        },
      });

      await service.processChargeSuccess({
        event: 'charge.success',
        data: { reference: 'ref-123', amount: 10000, currency: 'USD' },
      });

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
        'rejected',
      );
    });

    it('should treat unique claim conflict as duplicate no-op', async () => {
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
        id: 'pay-1',
        providerRef: 'ref-123',
        status: PaymentStatus.INITIATED,
        settlementClaim: null,
        provider: 'PAYSTACK',
        order: {
          id: 'order-1',
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date(Date.now() + 3600000),
          currency: 'NGN',
          totalAmount: 100,
          items: [],
        },
      });
      (prisma.$transaction as jest.Mock).mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await service.processChargeSuccess({
        event: 'charge.success',
        data: { reference: 'ref-123', amount: 10000, currency: 'NGN' },
      });

      expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
        'duplicate',
      );
    });

    it('should update payment and order when not yet processed', async () => {
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
        id: 'pay-1',
        providerRef: 'ref-123',
        status: PaymentStatus.INITIATED,
        settlementClaim: null,
        provider: 'PAYSTACK',
        order: {
          id: 'order-1',
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date(Date.now() + 3600000),
          currency: 'NGN',
          totalAmount: 100,
          items: [],
        },
      });

      await service.processChargeSuccess({
        event: 'charge.success',
        data: { reference: 'ref-123', amount: 10000, currency: 'NGN' },
      });

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(mockTx.chargeSettlementClaim.create).toHaveBeenCalled();
      expect(mockTx.payment.update).toHaveBeenCalledWith({
        where: { id: 'pay-1' },
        data: expect.objectContaining({
          status: PaymentStatus.SUCCEEDED,
        }),
      });
      expect(mockTx.order.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'order-1',
          status: OrderStatus.PENDING_PAYMENT,
        },
        data: {
          status: OrderStatus.PAID,
          paymentStatus: PaymentStatus.SUCCEEDED,
        },
      });
      expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
        'settled',
      );
    });

    it('should settle campaign orders with ledger credit and customer email', async () => {
      const mockCampaignLedger = {
        getSettlementHoldDays: jest.fn().mockResolvedValue(7),
        createPaymentSettled: jest.fn().mockResolvedValue(undefined),
      };
      const mockAudit = { log: jest.fn().mockResolvedValue(undefined) };
      const mockDelivery = {
        enqueueDelivery: jest.fn().mockResolvedValue(undefined),
      };
      const mockAdminNotify = { emit: jest.fn().mockResolvedValue(undefined) };
      const mockRefunds = { applyRefundWebhookEvent: jest.fn() };
      const svc = new PaystackWebhookService(
        prisma,
        config,
        { updatePayoutStatusByReference: jest.fn() } as never,
        mockCampaignLedger as never,
        mockAudit as never,
        observability as never,
        mockDelivery as never,
        mockAdminNotify as never,
        mockRefunds as never,
        {
          consumeOrderItems: jest.fn().mockResolvedValue(undefined),
          releaseOrderItems: jest.fn().mockResolvedValue(undefined),
        } as never,
        {
          afterInventoryChange: jest.fn().mockResolvedValue(undefined),
        } as never,
      );

      (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
        id: 'pay-1',
        providerRef: 'ref-camp',
        status: PaymentStatus.INITIATED,
        settlementClaim: null,
        provider: 'PAYSTACK',
        order: {
          id: 'order-camp',
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date(Date.now() + 3600000),
          currency: 'NGN',
          totalAmount: 250,
          campaignId: 'camp-1',
          user: { id: 'user-1', email: 'buyer@example.com' },
          items: [{ id: 'oi-1', variantId: 'var-1', quantity: 1 }],
        },
      });

      await svc.processChargeSuccess({
        event: 'charge.success',
        data: {
          reference: 'ref-camp',
          amount: 25000,
          currency: 'NGN',
          status: 'success',
        },
      });

      expect(mockTx.campaign.update).toHaveBeenCalled();
      expect(mockCampaignLedger.createPaymentSettled).toHaveBeenCalled();
      expect(mockTx.notificationOutbox.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            dedupeKey: 'PaymentConfirmed:order-camp',
            recipient: 'buyer@example.com',
          }),
        }),
      );
      expect(mockDelivery.enqueueDelivery).toHaveBeenCalledWith('outbox-pay-1');
      expect(mockAdminNotify.emit).toHaveBeenCalled();
      expect(observability.recordChargeSettlement).toHaveBeenCalledWith(
        'settled',
      );
    });

    it('should rethrow non-unique transaction failures', async () => {
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
        id: 'pay-1',
        providerRef: 'ref-123',
        status: PaymentStatus.INITIATED,
        settlementClaim: null,
        provider: 'PAYSTACK',
        order: {
          id: 'order-1',
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date(Date.now() + 3600000),
          currency: 'NGN',
          totalAmount: 100,
          items: [],
        },
      });
      (prisma.$transaction as jest.Mock).mockRejectedValue(
        new Error('db down'),
      );

      await expect(
        service.processChargeSuccess({
          event: 'charge.success',
          data: { reference: 'ref-123', amount: 10000, currency: 'NGN' },
        }),
      ).rejects.toThrow('db down');
    });

    it('should fail the transaction when order is no longer PENDING_PAYMENT', async () => {
      mockTx.order.updateMany.mockResolvedValue({ count: 0 });
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
        id: 'pay-1',
        providerRef: 'ref-123',
        status: PaymentStatus.INITIATED,
        settlementClaim: null,
        provider: 'PAYSTACK',
        order: {
          id: 'order-1',
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date(Date.now() + 3600000),
          currency: 'NGN',
          totalAmount: 100,
          items: [],
        },
      });

      await expect(
        service.processChargeSuccess({
          event: 'charge.success',
          data: { reference: 'ref-123', amount: 10000, currency: 'NGN' },
        }),
      ).rejects.toThrow(/was not PENDING_PAYMENT/);
    });
  });

  describe('handleWebhook', () => {
    it('should throw UnauthorizedException when signature invalid', async () => {
      await expect(
        service.handleWebhook(rawBody, 'invalid-signature'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should process charge.success and return true', async () => {
      const signature = crypto
        .createHmac('sha512', secret)
        .update(rawBody)
        .digest('hex');
      (prisma.payment.findFirst as jest.Mock).mockResolvedValue({
        id: 'pay-1',
        providerRef: 'ref-123',
        status: 'INITIATED',
        settlementClaim: null,
        provider: 'PAYSTACK',
        order: {
          id: 'order-1',
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date(Date.now() + 3600000),
          currency: 'NGN',
          totalAmount: 100,
          items: [],
        },
      });

      const result = await service.handleWebhook(rawBody, signature);

      expect(result).toBe(true);
    });

    it('should route refund.processed to RefundsService', async () => {
      const body = JSON.stringify({
        event: 'refund.processed',
        data: { id: 991, status: 'processed' },
      });
      const signature = crypto
        .createHmac('sha512', secret)
        .update(body)
        .digest('hex');
      const refunds = {
        applyRefundWebhookEvent: jest.fn().mockResolvedValue(true),
      };
      const svc = new PaystackWebhookService(
        prisma,
        config,
        { updatePayoutStatusByReference: jest.fn() } as never,
        {
          getSettlementHoldDays: jest.fn(),
          createPaymentSettled: jest.fn(),
        } as never,
        { log: jest.fn() } as never,
        observability as never,
        { enqueueDelivery: jest.fn() } as never,
        { emit: jest.fn() } as never,
        refunds as never,
        {
          consumeOrderItems: jest.fn().mockResolvedValue(undefined),
          releaseOrderItems: jest.fn().mockResolvedValue(undefined),
        } as never,
        {
          afterInventoryChange: jest.fn().mockResolvedValue(undefined),
        } as never,
      );

      const result = await svc.handleWebhook(body, signature);
      expect(result).toBe(true);
      expect(refunds.applyRefundWebhookEvent).toHaveBeenCalledWith(
        expect.objectContaining({ event: 'refund.processed' }),
      );
    });
  });
});
