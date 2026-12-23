import { Test, TestingModule } from '@nestjs/testing';
import {
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OrdersService } from './orders.service';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { PricingService } from '../pricing/pricing.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrderStatus } from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';
import { computeOrderRequestFingerprint } from './order-idempotency';
import { faceFingerprintOf } from './order-item-design-snapshot';
import { NotificationOutboxDeliveryService } from '../mail/notification-outbox-delivery.service';
import { AdminNotifyService } from '../admin-notifications/admin-notify.service';
import { InventoryLowStockNotifier } from '../admin-notifications/inventory-low-stock.notifier';
import { InventoryLifecycleService } from '../inventory/inventory-lifecycle.service';
import {
  AccountPolicyService,
  ACCOUNT_POLICY_CODE,
} from '../auth/account-policy.service';
import { ShipmentsService } from '../shipments/shipments.service';
import { CUSTOMER_SHIPMENT_ABSENT_MESSAGE } from '../shipments/shipments.constants';

const mockAddress = {
  id: 'addr-1',
  userId: 'user-1',
  addressLine1: '123 Main',
  addressLine2: null,
  city: 'Lagos',
  state: 'Lagos',
  postalCode: null,
  country: 'Nigeria',
  recipientName: 'John',
  phone: null,
  landmark: null,
  instructions: null,
};

const mockQuote = {
  currency: 'NGN',
  subtotalAmount: 10000,
  discountAmount: 0,
  appliedDiscounts: [],
  shippingFee: 2500,
  vatAmount: 0,
  totalAmount: 12500,
  totalBeforeDisplayRounding: 12500,
  roundingAdjustment: 0,
  vatRate: 0.075,
  pricesIncludeVat: true,
  vatAppliesToShipping: true,
  pricingPolicyVersion: 'ngn-v1-interim-2026-08',
  shippingBreakdown: {
    version: 2,
    provider: 'INTERNAL',
    rateSource: 'ZONE_FLAT_RATE',
    rateId: 'rate-1',
    zoneId: 'zone-1',
    zoneName: 'Lagos',
    appliedFee: 2500,
    currency: 'NGN',
    serviceLevel: 'STANDARD',
    priority: 100,
    vatAppliedToShipping: true,
    resolutionMethod: 'RULE_ADMIN1',
    destination: {
      countryCode: 'NG',
      ruleId: 'rule-1',
      matchType: 'ADMIN1',
      matchValue: 'LA',
      matchContext: null,
      confidence: 'medium',
    },
    estimatedDeliveryMinDays: 2,
    estimatedDeliveryMaxDays: 4,
    shipmentSummary: {
      totalQuantity: 2,
      totalWeightGrams: 600,
      packageLengthMm: 320,
      packageWidthMm: 240,
      packageHeightMm: 80,
      lineItems: [],
    },
  },
  items: [
    {
      productId: 'prod-1',
      variantId: 'var-1',
      designId: null,
      campaignId: null,
      quantity: 2,
      unitBasePrice: 5000,
      unitViewSurcharge: 0,
      unitDiscountAmount: 0,
      unitFinalPrice: 5000,
      lineTotal: 10000,
      organizerCostBasis: null,
      pricingBreakdown: {
        version: 1 as const,
        unitBasePrice: 5000,
        optionValueUpcharge: 0,
        unitViewSurcharge: 0,
        unitDiscountAmount: 0,
        unitFinalPrice: 5000,
      },
      variantSnapshot: [],
      productNameSnapshot: 'Classic Tee',
      variantDisplaySnapshot: 'Small / Red (SKU-1)',
      optionPresentationSnapshot: [],
    },
  ],
};

const mockOrder = {
  id: 'order-1',
  userId: 'user-1',
  status: OrderStatus.PENDING_PAYMENT,
  paymentStatus: 'PENDING',
  totalAmount: 10000,
  items: [],
};

describe('OrdersService', () => {
  let service: OrdersService;
  let prisma: jest.Mocked<PrismaService>;
  let pricingService: jest.Mocked<PricingService>;
  let orderCreateMock: jest.Mock;
  /** The design read made inside the order transaction (TTW-101). */
  let txDesignFindMany: jest.Mock;

  beforeEach(async () => {
    orderCreateMock = jest.fn().mockResolvedValue({
      ...mockOrder,
      items: [{ id: 'oi-1', variantId: 'var-1', quantity: 2 }],
    });
    txDesignFindMany = jest.fn().mockResolvedValue([]);

    const mockPrisma = {
      // TTW-286: no rejection in the history of the designs of these tests.
      moderationDecision: { findFirst: jest.fn().mockResolvedValue(null) },
      address: { findUnique: jest.fn() },
      campaign: { findUnique: jest.fn().mockResolvedValue({ id: 'camp-1' }) },
      design: { findUnique: jest.fn() },
      designAsset: { findMany: jest.fn().mockResolvedValue([]) },
      // TTW-305: what the admin order draws behind the frozen design.
      productView: { findMany: jest.fn().mockResolvedValue([]) },
      productImage: { findMany: jest.fn().mockResolvedValue([]) },
      variantOptionValue: { findMany: jest.fn().mockResolvedValue([]) },
      productVariant: { findUnique: jest.fn() },
      productPrice: { findFirst: jest.fn() },
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ emailVerifiedAt: new Date() }),
      },
      order: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        aggregate: jest.fn().mockResolvedValue({ _sum: { totalAmount: null } }),
      },
      orderItem: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { quantity: null } }),
      },
      shipment: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      inventoryItem: { findUnique: jest.fn(), update: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      notificationOutbox: {
        create: jest.fn().mockResolvedValue({ id: 'outbox-test-1' }),
      },
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          order: {
            create: orderCreateMock,
          },
          // The orderable check is made again inside the transaction (TTW-101): same rows.
          design: {
            findMany: txDesignFindMany,
            findUnique: (...args: unknown[]) =>
              mockPrisma.design.findUnique(...args),
          },
          productVariant: {
            findUnique: (...args: unknown[]) =>
              mockPrisma.productVariant.findUnique(...args),
          },
          orderDiscount: { create: jest.fn() },
          inventoryItem: {
            findUnique: jest.fn().mockResolvedValue({
              trackInventory: true,
              stockOnHand: 10,
              reserved: 0,
            }),
            update: jest.fn(),
          },
          $executeRaw: jest.fn().mockResolvedValue(1),
          // TTW-275: the locked status read; every ordered product is active.
          $queryRaw: jest.fn(
            (_query: TemplateStringsArray, ids: { values: string[] }) =>
              Promise.resolve(
                ids.values.map((variantId) => ({
                  variantId,
                  status: 'ACTIVE',
                })),
              ),
          ),
        };
        return cb(tx);
      }),
    };

    const mockPricingService = {
      quoteStandard: jest.fn().mockResolvedValue(mockQuote),
      quoteCampaign: jest.fn().mockResolvedValue(mockQuote),
    };

    const mockConfigService = {
      get: jest.fn().mockReturnValue(undefined),
    };

    const mockNotificationOutboxDelivery = {
      enqueueDelivery: jest.fn().mockResolvedValue(undefined),
    };

    const mockAdminNotify = {
      emit: jest.fn().mockResolvedValue(undefined),
    };

    const mockInventoryLowStock = {
      afterInventoryChange: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: AuditService, useValue: { log: jest.fn() } },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PricingService, useValue: mockPricingService },
        { provide: ConfigService, useValue: mockConfigService },
        {
          provide: NotificationOutboxDeliveryService,
          useValue: mockNotificationOutboxDelivery,
        },
        { provide: AdminNotifyService, useValue: mockAdminNotify },
        {
          provide: InventoryLowStockNotifier,
          useValue: mockInventoryLowStock,
        },
        {
          provide: InventoryLifecycleService,
          useValue: {
            reserveOrderItems: jest.fn().mockResolvedValue(undefined),
            releaseOrderItems: jest.fn().mockResolvedValue(undefined),
            consumeOrderItems: jest.fn().mockResolvedValue(undefined),
          },
        },
        AccountPolicyService,
        {
          provide: ShipmentsService,
          useValue: {
            getCustomerSummaryForOrder: jest.fn().mockResolvedValue(null),
          },
        },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
    prisma = module.get(PrismaService);
    pricingService = module.get(PricingService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create an order', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue(mockAddress);
      (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
        variantId: 'var-1',
        trackInventory: true,
        stockOnHand: 10,
        reserved: 0,
      });

      const dto: CreateOrderDto = {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
      };
      const result = await service.create('user-1', dto);

      expect(pricingService.quoteStandard).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', designId: undefined, quantity: 2 }],
        }),
      );
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(result.id).toBe(mockOrder.id);
    });

    it('writes PURCHASE display snapshots on create', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue(mockAddress);
      (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
        variantId: 'var-1',
        trackInventory: true,
        stockOnHand: 10,
        reserved: 0,
      });

      await service.create('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
      });

      expect(orderCreateMock).toHaveBeenCalled();
      const createArg = orderCreateMock.mock.calls[0][0];
      const line = createArg.data.items.create[0];
      expect(line.productNameSnapshot).toBe('Classic Tee');
      expect(line.variantDisplaySnapshot).toBe('Small / Red (SKU-1)');
      expect(line.optionPresentationSnapshot).toEqual([]);
      expect(line.snapshotSource).toBe('PURCHASE');
      expect(line.snapshotVersion).toBe(1);
    });

    it('writes PURCHASE display snapshots on campaign create', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue(mockAddress);
      (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
        variantId: 'var-1',
        trackInventory: true,
        stockOnHand: 10,
        reserved: 0,
      });

      await service.createCampaignOrder('camp-1', 'user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
      });

      const createArg = orderCreateMock.mock.calls.at(-1)?.[0];
      const line = createArg.data.items.create[0];
      expect(line.campaignId).toBe('camp-1');
      expect(line.snapshotSource).toBe('PURCHASE');
      expect(line.productNameSnapshot).toBe('Classic Tee');
    });

    describe('frozen design for the print shop (TTW-101)', () => {
      const designRow = {
        id: 'design-1',
        name: 'My shirt',
        productId: 'prod-1',
        designData: {
          views: {
            front: {
              fabricJson: {
                objects: [
                  { type: 'Textbox', text: 'Frozen text', left: 5, top: 6 },
                ],
              },
            },
          },
        },
        product: {
          views: [
            {
              id: 'pv-front',
              key: 'front',
              displayName: 'Front',
              sortOrder: 0,
              printAreas: [{ x: 0.1, y: 0.2, width: 0.5, height: 0.4 }],
            },
            {
              id: 'pv-back',
              key: 'back',
              displayName: 'Back',
              sortOrder: 1,
              printAreas: [],
            },
          ],
        },
      };
      const quoteWithDesign = (designId: string | null, count = 1) => ({
        ...mockQuote,
        items: Array.from({ length: count }, () => ({
          ...mockQuote.items[0],
          designId,
        })),
      });

      beforeEach(() => {
        (prisma.address.findUnique as jest.Mock).mockResolvedValue(mockAddress);
        (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
          variantId: 'var-1',
          trackInventory: true,
          stockOnHand: 10,
          reserved: 0,
        });
        txDesignFindMany.mockResolvedValue([designRow]);
        // The orderable check reads the design and the variant before the quote (TTW-239).
        (prisma.design.findUnique as jest.Mock).mockResolvedValue({
          id: 'design-1',
          userId: 'user-1',
          productId: 'prod-1',
          moderationStatus: 'APPROVED',
        });
        (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue({
          productId: 'prod-1',
        });
      });

      it('copies the design onto the item, with the print area of the side', async () => {
        (pricingService.quoteStandard as jest.Mock).mockResolvedValue(
          quoteWithDesign('design-1'),
        );

        await service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', designId: 'design-1', quantity: 2 }],
        });

        const line = orderCreateMock.mock.calls[0][0].data.items.create[0];
        expect(line.designSnapshot).toMatchObject({
          version: 1,
          designId: 'design-1',
          designName: 'My shirt',
          views: [
            {
              key: 'front',
              printArea: { x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
              layers: [{ kind: 'text', text: 'Frozen text' }],
            },
          ],
        });
      });

      it('freezes the print file of each face by its hash (TTW-384)', async () => {
        txDesignFindMany.mockResolvedValue([
          {
            ...designRow,
            printFiles: [
              {
                viewKey: 'front',
                sha256: 'e'.repeat(64),
                width: 90,
                height: 70,
                fingerprint: faceFingerprintOf(designRow.designData, 'front', {
                  x: 0.1,
                  y: 0.2,
                  width: 0.5,
                  height: 0.4,
                }),
              },
              {
                viewKey: 'back',
                sha256: 'f'.repeat(64),
                width: 1,
                height: 1,
                fingerprint: 'x',
              },
            ],
          },
        ]);
        (pricingService.quoteStandard as jest.Mock).mockResolvedValue(
          quoteWithDesign('design-1'),
        );

        await service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', designId: 'design-1', quantity: 1 }],
        });

        const line = orderCreateMock.mock.calls[0][0].data.items.create[0];
        // `back` holds no artwork, so it has no side in the copy and no file either.
        expect(line.designSnapshot.views).toHaveLength(1);
        expect(line.designSnapshot.views[0].printFile).toEqual({
          sha256: 'e'.repeat(64),
          width: 90,
          height: 70,
        });
      });

      it('does not freeze a print file drawn from an older version of the face (TTW-384)', async () => {
        txDesignFindMany.mockResolvedValue([
          {
            ...designRow,
            printFiles: [
              {
                viewKey: 'front',
                sha256: 'e'.repeat(64),
                width: 90,
                height: 70,
                fingerprint: faceFingerprintOf(
                  {
                    views: {
                      front: {
                        fabricJson: {
                          objects: [
                            {
                              type: 'Textbox',
                              text: 'Old text',
                              left: 5,
                              top: 6,
                            },
                          ],
                        },
                      },
                    },
                  },
                  'front',
                  { x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
                ),
              },
            ],
          },
        ]);
        (pricingService.quoteStandard as jest.Mock).mockResolvedValue(
          quoteWithDesign('design-1'),
        );

        await service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', designId: 'design-1', quantity: 1 }],
        });

        const line = orderCreateMock.mock.calls[0][0].data.items.create[0];
        expect(line.designSnapshot.views).toHaveLength(1);
        expect(line.designSnapshot.views[0]).not.toHaveProperty('printFile');
      });

      it('reads each design once, however many items share it', async () => {
        (pricingService.quoteStandard as jest.Mock).mockResolvedValue(
          quoteWithDesign('design-1', 3),
        );

        await service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', designId: 'design-1', quantity: 3 }],
        });

        expect(txDesignFindMany).toHaveBeenCalledTimes(1);
        expect(txDesignFindMany).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: { in: ['design-1'] } } }),
        );
        const lines = orderCreateMock.mock.calls[0][0].data.items.create;
        expect(lines).toHaveLength(3);
        for (const line of lines) {
          expect(line.designSnapshot).toMatchObject({ designId: 'design-1' });
        }
      });

      it('reads no design and stores no copy for an item without one', async () => {
        await service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 2 }],
        });

        expect(txDesignFindMany).not.toHaveBeenCalled();
        const line = orderCreateMock.mock.calls[0][0].data.items.create[0];
        expect(line.designSnapshot).toBeUndefined();
      });

      describe('checks again inside the transaction, so the copy never outlives the first check', () => {
        const dto = {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', designId: 'design-1', quantity: 2 }],
        };
        /** Passes the first check (before the quote), then fails the second one. */
        function changeAfterFirstCheck(row: Record<string, unknown> | null) {
          (prisma.design.findUnique as jest.Mock)
            .mockReset()
            .mockResolvedValueOnce({
              id: 'design-1',
              userId: 'user-1',
              productId: 'prod-1',
              moderationStatus: 'APPROVED',
            })
            .mockResolvedValue(row);
          (pricingService.quoteStandard as jest.Mock).mockResolvedValue(
            quoteWithDesign('design-1'),
          );
        }

        it('refuses a design rejected by a moderator between the two checks, and writes no order', async () => {
          changeAfterFirstCheck({
            id: 'design-1',
            userId: 'user-1',
            productId: 'prod-1',
            moderationStatus: 'REJECTED',
          });

          await expect(service.create('user-1', dto)).rejects.toMatchObject({
            response: { code: 'DESIGN_REJECTED' },
          });
          expect(orderCreateMock).not.toHaveBeenCalled();
          expect(txDesignFindMany).not.toHaveBeenCalled();
        });

        it('refuses a design that is no longer the buyer’s', async () => {
          changeAfterFirstCheck({
            id: 'design-1',
            userId: 'someone-else',
            productId: 'prod-1',
            moderationStatus: 'APPROVED',
          });

          await expect(service.create('user-1', dto)).rejects.toThrow(
            ForbiddenException,
          );
          expect(orderCreateMock).not.toHaveBeenCalled();
        });

        it('refuses a design that vanished', async () => {
          changeAfterFirstCheck(null);

          await expect(service.create('user-1', dto)).rejects.toThrow(
            BadRequestException,
          );
          expect(orderCreateMock).not.toHaveBeenCalled();
        });
      });

      it('stores no copy for a design row missing at the read, rather than fail the order', async () => {
        txDesignFindMany.mockResolvedValue([]);
        (pricingService.quoteStandard as jest.Mock).mockResolvedValue(
          quoteWithDesign('design-1'),
        );

        await service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', designId: 'design-1', quantity: 2 }],
        });

        const line = orderCreateMock.mock.calls[0][0].data.items.create[0];
        expect(line.designSnapshot).toBeUndefined();
      });

      it('copies the design on a campaign order too', async () => {
        (pricingService.quoteCampaign as jest.Mock).mockResolvedValue(
          quoteWithDesign('design-1'),
        );

        await service.createCampaignOrder('camp-1', 'user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', designId: 'design-1', quantity: 2 }],
        });

        const line =
          orderCreateMock.mock.calls.at(-1)?.[0].data.items.create[0];
        expect(line.campaignId).toBe('camp-1');
        expect(line.designSnapshot).toMatchObject({ designId: 'design-1' });
      });
    });

    // TTW-217 (security review): the snapshot of the address and the quote read
    // the address separately. If the address moves to an active state between
    // the two reads, the quote passes but the order would ship to the old
    // (deactivated) state. The snapshot is checked too.
    describe('snapshot of an address in a deactivated state or LGA (TTW-217)', () => {
      const dto = {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
      };

      async function expectNotDeliverable(promise: Promise<unknown>) {
        const error: unknown = await promise.then(
          () => undefined,
          (e: unknown) => e,
        );
        expect(error).toBeInstanceOf(BadRequestException);
        expect((error as BadRequestException).getResponse()).toMatchObject({
          code: 'ADDRESS_STATE_NOT_DELIVERABLE',
          message: 'We do not deliver to this area.',
        });
        expect(orderCreateMock).not.toHaveBeenCalled();
      }

      it.each([
        ['state', { stateCode: 'ZZ', geoState: { isActive: false } }],
        ['LGA', { lgaId: 'lga-1', lga: { isActive: false } }],
      ])(
        'refuses a standard and a campaign order whose snapshot has a deactivated %s even if the quote passed',
        async (_name, extra) => {
          (prisma.address.findUnique as jest.Mock).mockResolvedValue({
            ...mockAddress,
            ...extra,
          });
          (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
            variantId: 'var-1',
            trackInventory: true,
            stockOnHand: 10,
            reserved: 0,
          });

          await expectNotDeliverable(service.create('user-1', dto));
          await expectNotDeliverable(
            service.createCampaignOrder('camp-1', 'user-1', dto),
          );
        },
      );

      it('reads the address once, with its state and LGA', async () => {
        (prisma.address.findUnique as jest.Mock).mockResolvedValue(mockAddress);
        (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
          variantId: 'var-1',
          trackInventory: true,
          stockOnHand: 10,
          reserved: 0,
        });

        await service.create('user-1', dto);

        expect(prisma.address.findUnique).toHaveBeenCalledTimes(1);
        expect(prisma.address.findUnique).toHaveBeenCalledWith(
          expect.objectContaining({
            include: {
              geoState: {
                select: {
                  isActive: true,
                  lgas: {
                    where: { isActive: true },
                    select: { id: true },
                    take: 1,
                  },
                },
              },
              lga: { select: { isActive: true } },
            },
          }),
        );
      });
    });

    it('rejects unverified users with EMAIL_NOT_VERIFIED', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        emailVerifiedAt: null,
      });
      try {
        await service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        });
        fail('expected ForbiddenException');
      } catch (err) {
        expect(err).toBeInstanceOf(ForbiddenException);
        const body = (err as ForbiddenException).getResponse() as Record<
          string,
          unknown
        >;
        expect(body.code).toBe(ACCOUNT_POLICY_CODE.EMAIL_NOT_VERIFIED);
        expect(body.action).toBe('CREATE_ORDER');
      }
      expect(pricingService.quoteStandard).not.toHaveBeenCalled();
    });

    it("refuses another customer's design before quoting (TTW-239)", async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        id: 'design-1',
        userId: 'other-user',
        productId: 'prod-1',
        moderationStatus: 'APPROVED',
      });
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue({
        productId: 'prod-1',
      });
      await expect(
        service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', designId: 'design-1', quantity: 1 }],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(pricingService.quoteStandard).not.toHaveBeenCalled();
    });

    it('refuses a REJECTED design before quoting (TTW-239)', async () => {
      (prisma.design.findUnique as jest.Mock).mockResolvedValue({
        id: 'design-1',
        userId: 'user-1',
        productId: 'prod-1',
        moderationStatus: 'REJECTED',
      });
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue({
        productId: 'prod-1',
      });
      await expect(
        service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', designId: 'design-1', quantity: 1 }],
        }),
      ).rejects.toMatchObject({ response: { code: 'DESIGN_REJECTED' } });
      expect(pricingService.quoteStandard).not.toHaveBeenCalled();
    });

    it('rejects unverified campaign order create', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue({
        emailVerifiedAt: null,
      });
      try {
        await service.createCampaignOrder('camp-1', 'user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        });
        fail('expected ForbiddenException');
      } catch (err) {
        expect(err).toBeInstanceOf(ForbiddenException);
        const body = (err as ForbiddenException).getResponse() as Record<
          string,
          unknown
        >;
        expect(body.code).toBe(ACCOUNT_POLICY_CODE.EMAIL_NOT_VERIFIED);
        expect(body.action).toBe('CREATE_ORDER');
      }
    });

    it('rejects order create when the user record is missing', async () => {
      (prisma.user.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(
        service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should throw BadRequestException when stock is insufficient', async () => {
      (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
        variantId: 'var-1',
        trackInventory: true,
        stockOnHand: 1,
        reserved: 0,
      });

      const dto: CreateOrderDto = {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
      };

      await expect(service.create('user-1', dto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should allow order when inventory tracking is disabled', async () => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue(mockAddress);
      (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
        variantId: 'var-1',
        trackInventory: false,
      });

      const dto: CreateOrderDto = {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
      };
      const result = await service.create('user-1', dto);

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(result.id).toBe(mockOrder.id);
    });

    it('should throw NotFoundException when address not found', async () => {
      (pricingService.quoteStandard as jest.Mock).mockRejectedValue(
        new NotFoundException('Shipping address not found'),
      );

      const dto: CreateOrderDto = {
        shippingAddressId: 'invalid',
        items: [{ variantId: 'var-1', quantity: 1 }],
      };

      await expect(service.create('user-1', dto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException when shipping is unresolved', async () => {
      (pricingService.quoteStandard as jest.Mock).mockResolvedValue({
        ...mockQuote,
        shippingBreakdown: null,
      });

      const dto: CreateOrderDto = {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 1 }],
      };

      await expect(service.create('user-1', dto)).rejects.toThrow(
        'Shipping destination could not be resolved for this address',
      );
    });

    it('gives the stable SHIPPING_ADDRESS_NOT_COVERED code when shipping is unresolved (TTW-086)', async () => {
      (pricingService.quoteStandard as jest.Mock).mockResolvedValue({
        ...mockQuote,
        shippingBreakdown: null,
      });

      const error: unknown = await service
        .create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 1 }],
        })
        .then(
          () => undefined,
          (e: unknown) => e,
        );

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        code: 'SHIPPING_ADDRESS_NOT_COVERED',
      });
    });

    describe('saved designs (TTW-058)', () => {
      const dto: CreateOrderDto = {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', designId: 'design-1', quantity: 1 }],
      };

      function mockDesign(moderationStatus: string) {
        (prisma.design.findUnique as jest.Mock).mockResolvedValue({
          id: 'design-1',
          userId: 'user-1',
          productId: 'prod-1',
          moderationStatus,
        });
        (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue({
          productId: 'prod-1',
        });
      }

      it('refuses a design rejected by moderation, before any quote', async () => {
        mockDesign('REJECTED');

        await expect(service.create('user-1', dto)).rejects.toMatchObject({
          response: { code: 'DESIGN_REJECTED' },
        });
        expect(pricingService.quoteStandard).not.toHaveBeenCalled();
      });

      it.each(['PENDING', 'FLAGGED', 'APPROVED'])(
        'does not wait for moderation: a %s design goes on to the quote',
        async (status) => {
          mockDesign(status);
          (pricingService.quoteStandard as jest.Mock).mockRejectedValue(
            new Error('quote reached'),
          );

          await expect(service.create('user-1', dto)).rejects.toThrow(
            'quote reached',
          );
          expect(pricingService.quoteStandard).toHaveBeenCalled();
        },
      );
    });

    it('should throw ForbiddenException when address belongs to another user', async () => {
      (pricingService.quoteStandard as jest.Mock).mockRejectedValue(
        new ForbiddenException('Access denied to this address'),
      );

      const dto: CreateOrderDto = {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 1 }],
      };

      await expect(service.create('other-user', dto)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw BadRequestException when items empty', async () => {
      (pricingService.quoteStandard as jest.Mock).mockRejectedValue(
        new BadRequestException('At least one item is required'),
      );

      const dto: CreateOrderDto = {
        shippingAddressId: 'addr-1',
        items: [],
      };

      await expect(service.create('user-1', dto)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('create idempotency (TTW-037)', () => {
    const uniqueViolation = () =>
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: 'test',
      });

    // Replays now also require the same request content (review finding 6).
    const fingerprintFor = (campaignId: string | null, quantity = 2) =>
      computeOrderRequestFingerprint({
        campaignId,
        address: mockAddress,
        items: [{ variantId: 'var-1', quantity }],
      });

    const existingStandardOrder = {
      ...mockOrder,
      id: 'order-existing',
      campaignId: null,
      idempotencyKey: 'idem-1',
      idempotencyFingerprint: fingerprintFor(null),
    };

    const existingCampaignOrder = {
      ...existingStandardOrder,
      campaignId: 'camp-1',
      idempotencyFingerprint: fingerprintFor('camp-1'),
    };

    beforeEach(() => {
      (prisma.address.findUnique as jest.Mock).mockResolvedValue(mockAddress);
      (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
        variantId: 'var-1',
        trackInventory: true,
        stockOnHand: 10,
        reserved: 0,
      });
    });

    function expectConflict(err: unknown) {
      expect(err).toBeInstanceOf(ConflictException);
      const body = (err as ConflictException).getResponse() as Record<
        string,
        unknown
      >;
      expect(body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    }

    it('returns the order that won a concurrent create with the same key', async () => {
      (prisma.order.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existingStandardOrder);
      orderCreateMock.mockRejectedValueOnce(uniqueViolation());

      const result = await service.create('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
        idempotencyKey: 'idem-1',
      });

      expect(result.id).toBe('order-existing');
      expect(prisma.order.findUnique).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            userId_idempotencyKey: {
              userId: 'user-1',
              idempotencyKey: 'idem-1',
            },
          },
        }),
      );
      expect(prisma.notificationOutbox.create).not.toHaveBeenCalled();
    });

    it('returns the campaign order that won a concurrent create with the same key', async () => {
      (prisma.order.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existingCampaignOrder);
      orderCreateMock.mockRejectedValueOnce(uniqueViolation());

      const result = await service.createCampaignOrder('camp-1', 'user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
        idempotencyKey: 'idem-1',
      });

      expect(result.id).toBe('order-existing');
    });

    // Review finding 3: the winner committed between our pre-read and our stock check.
    it('returns the existing order when the stock check fails after a concurrent create', async () => {
      (prisma.order.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existingStandardOrder);
      (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
        variantId: 'var-1',
        trackInventory: true,
        stockOnHand: 2,
        reserved: 2,
      });

      const result = await service.create('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
        idempotencyKey: 'idem-1',
      });

      expect(result.id).toBe('order-existing');
      expect(orderCreateMock).not.toHaveBeenCalled();
    });

    it('returns the existing campaign order when the stock check fails after a concurrent create', async () => {
      (prisma.order.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existingCampaignOrder);
      (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
        variantId: 'var-1',
        trackInventory: true,
        stockOnHand: 2,
        reserved: 2,
      });

      const result = await service.createCampaignOrder('camp-1', 'user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
        idempotencyKey: 'idem-1',
      });

      expect(result.id).toBe('order-existing');
    });

    it('still reports insufficient stock when no order exists for the key', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.inventoryItem.findUnique as jest.Mock).mockResolvedValue({
        variantId: 'var-1',
        trackInventory: true,
        stockOnHand: 2,
        reserved: 2,
      });

      await expect(
        service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 2 }],
          idempotencyKey: 'idem-1',
        }),
      ).rejects.toThrow('Insufficient stock for variant var-1');
    });

    function expectPayloadMismatch(err: unknown) {
      expect(err).toBeInstanceOf(ConflictException);
      const body = (err as ConflictException).getResponse() as Record<
        string,
        unknown
      >;
      expect(body.code).toBe('IDEMPOTENCY_KEY_PAYLOAD_MISMATCH');
    }

    // Review finding 6: a known key replays only the same request content.
    it('stores the request fingerprint with the key', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);

      await service.create('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
        idempotencyKey: 'idem-1',
      });

      expect(orderCreateMock.mock.calls[0][0].data).toMatchObject({
        idempotencyKey: 'idem-1',
        idempotencyFingerprint: fingerprintFor(null),
      });
    });

    it('stores the campaign request fingerprint with the key', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);

      await service.createCampaignOrder('camp-1', 'user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
        idempotencyKey: 'idem-1',
      });

      expect(orderCreateMock.mock.calls[0][0].data).toMatchObject({
        idempotencyFingerprint: fingerprintFor('camp-1'),
      });
    });

    it('stores no fingerprint without a key', async () => {
      await service.create('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
      });

      expect(
        orderCreateMock.mock.calls[0][0].data.idempotencyFingerprint,
      ).toBeNull();
    });

    it('replays a known key with the same content', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(
        existingStandardOrder,
      );

      const result = await service.create('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
        idempotencyKey: 'idem-1',
      });

      expect(result.id).toBe('order-existing');
      expect(orderCreateMock).not.toHaveBeenCalled();
    });

    it('rejects a known key sent with different lines', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(
        existingStandardOrder,
      );

      const err = await service
        .create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 3 }],
          idempotencyKey: 'idem-1',
        })
        .catch((e: unknown) => e);

      expectPayloadMismatch(err);
      expect(orderCreateMock).not.toHaveBeenCalled();
    });

    it('rejects a known key after the saved delivery address changed', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(
        existingStandardOrder,
      );
      (prisma.address.findUnique as jest.Mock).mockResolvedValue({
        ...mockAddress,
        city: 'Lekki',
      });

      const err = await service
        .create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 2 }],
          idempotencyKey: 'idem-1',
        })
        .catch((e: unknown) => e);

      expectPayloadMismatch(err);
    });

    it('rejects a known key whose order has no fingerprint', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        ...existingStandardOrder,
        idempotencyFingerprint: null,
      });

      const err = await service
        .create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 2 }],
          idempotencyKey: 'idem-1',
        })
        .catch((e: unknown) => e);

      expectPayloadMismatch(err);
    });

    it('rejects a concurrent replay with different content', async () => {
      (prisma.order.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          ...existingStandardOrder,
          idempotencyFingerprint: fingerprintFor(null, 5),
        });
      orderCreateMock.mockRejectedValueOnce(uniqueViolation());

      const err = await service
        .create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 2 }],
          idempotencyKey: 'idem-1',
        })
        .catch((e: unknown) => e);

      expectPayloadMismatch(err);
    });

    // Independent review finding 3: the fingerprint and the order snapshot must come
    // from the same address row, or an edit in between splits them.
    it('reads the delivery address once for the fingerprint and the order snapshot', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);

      await service.create('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
        idempotencyKey: 'idem-1',
      });

      expect(prisma.address.findUnique).toHaveBeenCalledTimes(1);
    });

    it('reads the delivery address once for a campaign order too', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);

      await service.createCampaignOrder('camp-1', 'user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
        idempotencyKey: 'idem-1',
      });

      expect(prisma.address.findUnique).toHaveBeenCalledTimes(1);
    });

    // Independent review finding 6: replays are logged with the order id only.
    it('logs a replay with the order id and without the key', async () => {
      const logSpy = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(
        existingStandardOrder,
      );

      await service.create('user-1', {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
        idempotencyKey: 'idem-1',
      });

      const messages = logSpy.mock.calls.map(([message]) => String(message));
      logSpy.mockRestore();
      expect(messages.some((m) => m.includes('order-existing'))).toBe(true);
      expect(messages.some((m) => m.includes('idem-1'))).toBe(false);
    });

    describe('customer note (TTW-197)', () => {
      const body = {
        shippingAddressId: 'addr-1',
        items: [{ variantId: 'var-1', quantity: 2 }],
        idempotencyKey: 'idem-1',
      };

      it('stores the note on a standard order', async () => {
        (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);
        await service.create('user-1', { ...body, customerNote: 'Pack apart' });
        expect(orderCreateMock.mock.calls[0][0].data.customerNote).toBe(
          'Pack apart',
        );
      });

      it('stores the note on a campaign order', async () => {
        (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);
        await service.createCampaignOrder('camp-1', 'user-1', {
          ...body,
          customerNote: 'Logo smaller',
        });
        expect(orderCreateMock.mock.calls[0][0].data.customerNote).toBe(
          'Logo smaller',
        );
      });

      it('stores null when there is no note', async () => {
        await service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 2 }],
        });
        expect(orderCreateMock.mock.calls[0][0].data.customerNote).toBeNull();
      });

      it('puts the note in the stored fingerprint', async () => {
        (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);
        await service.create('user-1', { ...body, customerNote: 'Pack apart' });
        expect(
          orderCreateMock.mock.calls[0][0].data.idempotencyFingerprint,
        ).toBe(
          computeOrderRequestFingerprint({
            campaignId: null,
            address: mockAddress,
            items: [{ variantId: 'var-1', quantity: 2 }],
            customerNote: 'Pack apart',
          }),
        );
      });

      it('replays a known key with the same note', async () => {
        (prisma.order.findUnique as jest.Mock).mockResolvedValue({
          ...existingStandardOrder,
          idempotencyFingerprint: computeOrderRequestFingerprint({
            campaignId: null,
            address: mockAddress,
            items: [{ variantId: 'var-1', quantity: 2 }],
            customerNote: 'Pack apart',
          }),
        });
        const result = await service.create('user-1', {
          ...body,
          customerNote: 'Pack apart',
        });
        expect(result.id).toBe('order-existing');
        expect(orderCreateMock).not.toHaveBeenCalled();
      });

      it('rejects a known key sent with another note, or a note added', async () => {
        (prisma.order.findUnique as jest.Mock).mockResolvedValue({
          ...existingStandardOrder,
          idempotencyFingerprint: computeOrderRequestFingerprint({
            campaignId: null,
            address: mockAddress,
            items: [{ variantId: 'var-1', quantity: 2 }],
            customerNote: 'Pack apart',
          }),
        });
        const other = await service
          .create('user-1', { ...body, customerNote: 'Something else' })
          .catch((e: unknown) => e);
        expectPayloadMismatch(other);

        (prisma.order.findUnique as jest.Mock).mockResolvedValue(
          existingStandardOrder,
        );
        const added = await service
          .create('user-1', { ...body, customerNote: 'New note' })
          .catch((e: unknown) => e);
        expectPayloadMismatch(added);
        expect(orderCreateMock).not.toHaveBeenCalled();
      });

      it('writes the note to no log line', async () => {
        const spies = (
          ['log', 'warn', 'error', 'debug', 'verbose'] as const
        ).map((level) =>
          jest
            .spyOn(Logger.prototype, level)
            .mockImplementation(() => undefined),
        );
        (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);
        await service.create('user-1', {
          ...body,
          customerNote: 'PRIVATE-NOTE-TEXT',
        });
        const printed = JSON.stringify(spies.flatMap((s) => s.mock.calls));
        spies.forEach((s) => s.mockRestore());
        expect(printed).not.toContain('PRIVATE-NOTE-TEXT');
      });
    });

    it('rethrows a unique violation that is not an idempotency replay', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);
      orderCreateMock.mockRejectedValueOnce(uniqueViolation());

      await expect(
        service.create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 2 }],
          idempotencyKey: 'idem-1',
        }),
      ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    });

    it('rejects a standard create whose key belongs to a campaign order', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        ...existingStandardOrder,
        campaignId: 'camp-1',
      });

      const err = await service
        .create('user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 2 }],
          idempotencyKey: 'idem-1',
        })
        .catch((e: unknown) => e);

      expectConflict(err);
      expect(orderCreateMock).not.toHaveBeenCalled();
    });

    it('rejects a campaign create whose key belongs to another order kind', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(
        existingStandardOrder,
      );

      const err = await service
        .createCampaignOrder('camp-1', 'user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 2 }],
          idempotencyKey: 'idem-1',
        })
        .catch((e: unknown) => e);

      expectConflict(err);
      expect(orderCreateMock).not.toHaveBeenCalled();
    });

    it('rejects a concurrent replay that resolves to another order kind', async () => {
      (prisma.order.findUnique as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          ...existingStandardOrder,
          campaignId: 'camp-other',
        });
      orderCreateMock.mockRejectedValueOnce(uniqueViolation());

      const err = await service
        .createCampaignOrder('camp-1', 'user-1', {
          shippingAddressId: 'addr-1',
          items: [{ variantId: 'var-1', quantity: 2 }],
          idempotencyKey: 'idem-1',
        })
        .catch((e: unknown) => e);

      expectConflict(err);
    });
  });

  describe('print files on the admin order (TTW-101)', () => {
    const frozen = {
      version: 1,
      capturedAt: '2026-11-21T10:00:00.000Z',
      designId: 'design-1',
      designName: 'Frozen name',
      productId: 'prod-1',
      views: [
        {
          key: 'front',
          displayName: 'Front',
          sortOrder: 0,
          productViewId: 'pv-front',
          printArea: null,
          layers: [
            { kind: 'image', designAssetId: 'da-1', left: 1, top: 2 },
            { kind: 'text', text: 'Hello' },
          ],
        },
      ],
    };

    it('builds printFiles from the frozen copy and the facts of its uploads, in one query', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        id: 'order-1',
        items: [
          { id: 'oi-1', designSnapshot: frozen },
          { id: 'oi-2', designSnapshot: frozen },
          { id: 'oi-3', designSnapshot: null },
        ],
      });
      (prisma.designAsset.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'da-1',
          mediaAsset: {
            status: 'READY',
            originalMime: 'image/png',
            originalBytes: 1234,
            originalWidth: 3000,
            originalHeight: 2000,
          },
        },
      ]);

      const order = await service.findOneForAdmin('order-1');

      expect(prisma.designAsset.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.designAsset.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: ['da-1'] } } }),
      );
      expect(order.items[0].printFiles).toMatchObject({
        designName: 'Frozen name',
        views: [
          {
            layers: [
              {
                kind: 'image',
                previewPath: '/design-assets/da-1/file?variant=display',
                file: {
                  mimeType: 'image/png',
                  bytes: 1234,
                  width: 3000,
                  height: 2000,
                  status: 'READY',
                },
              },
              { kind: 'text', text: 'Hello' },
            ],
          },
        ],
      });
      expect(order.items[2].printFiles).toBeNull();
      // The raw copy is replaced by the built view, never sent next to it.
      expect(order.items[0]).not.toHaveProperty('designSnapshot');
    });

    it('reads no upload when no item has a frozen design', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        id: 'order-1',
        items: [{ id: 'oi-1', designSnapshot: null }],
      });

      const order = await service.findOneForAdmin('order-1');

      expect(prisma.designAsset.findMany).not.toHaveBeenCalled();
      expect(order.items[0].printFiles).toBeNull();
    });

    it('marks a file as gone instead of failing when its row no longer exists', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        id: 'order-1',
        items: [{ id: 'oi-1', designSnapshot: frozen }],
      });
      (prisma.designAsset.findMany as jest.Mock).mockResolvedValue([]);

      const order = await service.findOneForAdmin('order-1');

      expect(order.items[0].printFiles?.views[0].layers[0]).toMatchObject({
        kind: 'image',
        file: null,
      });
    });

    it('adds the product photo and the template of the ordered colour to each item (TTW-305)', async () => {
      const withFront = {
        version: 1,
        capturedAt: '2026-11-21T10:00:00.000Z',
        designId: 'd1',
        designName: 'Frozen',
        productId: 'p1',
        views: [
          {
            key: 'front',
            displayName: 'Front',
            sortOrder: 0,
            productViewId: 'view-front',
            printArea: null,
            layers: [{ kind: 'text', text: 'Hi' }],
          },
        ],
      };
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        id: 'order-1',
        items: [
          {
            id: 'oi-1',
            productId: 'p1',
            variantId: 'v1',
            designSnapshot: withFront,
          },
          {
            id: 'oi-2',
            productId: 'p1',
            variantId: 'v2',
            designSnapshot: withFront,
          },
          {
            id: 'oi-3',
            productId: 'p1',
            variantId: 'v3',
            designSnapshot: withFront,
          },
        ],
      });
      const display = (url: string) => ({
        derivatives: [{ type: 'DISPLAY', url }],
      });
      // v1 and v3 are black (S and M), v2 is white. Only v1 has its own photo.
      (prisma.productImage.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'i1',
          productId: 'p1',
          variantId: 'v1',
          sortOrder: 0,
          mediaAsset: display('/black.webp'),
        },
      ]);
      (prisma.variantOptionValue.findMany as jest.Mock).mockResolvedValue([
        { variantId: 'v1', optionValueId: 'black', option: { code: 'color' } },
        { variantId: 'v1', optionValueId: 's', option: { code: 'size' } },
        { variantId: 'v2', optionValueId: 'white', option: { code: 'color' } },
        { variantId: 'v3', optionValueId: 'black', option: { code: 'color' } },
        { variantId: 'v3', optionValueId: 'm', option: { code: 'size' } },
      ]);
      (prisma.productView.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'view-front',
          productId: 'p1',
          templateLayers: [
            {
              id: 'base',
              blendMode: 'NORMAL',
              opacity: 1,
              zIndex: 1,
              image: { mediaAsset: display('/shirt.webp') },
            },
          ],
          templateEffects: [
            {
              optionValueId: 'black',
              templateLayerId: 'base',
              effectType: 'TINT',
              tintHex: '#111111',
              replacementImage: null,
            },
          ],
        },
      ]);

      const order = await service.findOneForAdmin('order-1');

      expect(order.items[0].productPreview).toEqual({
        photoUrl: '/black.webp',
        views: [
          {
            productViewId: 'view-front',
            templateLayers: [
              {
                id: 'base',
                blendMode: 'NORMAL',
                opacity: 1,
                imageUrl: '/shirt.webp',
                tintHex: '#111111',
              },
            ],
          },
        ],
      });
      // The white one gets neither the black photo nor the black tint.
      expect(order.items[1].productPreview).toMatchObject({
        photoUrl: null,
        views: [{ templateLayers: [{ tintHex: null }] }],
      });
      // Another size of the ordered colour shows the photo uploaded on its sibling.
      expect(order.items[2].productPreview?.photoUrl).toBe('/black.webp');
      // One query per kind for the whole order, not one per item, and only the sides of the design.
      expect(prisma.productView.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.productView.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { productId: { in: ['p1'] }, id: { in: ['view-front'] } },
        }),
      );
      expect(prisma.productImage.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.variantOptionValue.findMany).toHaveBeenCalledTimes(1);
    });

    it('reads no template for an order without a frozen design, but still gives the photo (TTW-305)', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        id: 'order-1',
        items: [
          {
            id: 'oi-1',
            productId: 'p1',
            variantId: 'v1',
            designSnapshot: null,
          },
        ],
      });
      (prisma.productImage.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'i2',
          productId: 'p1',
          variantId: null,
          sortOrder: 0,
          mediaAsset: {
            derivatives: [{ type: 'DISPLAY', url: '/shared.webp' }],
          },
        },
      ]);

      const order = await service.findOneForAdmin('order-1');

      expect(prisma.productView.findMany).not.toHaveBeenCalled();
      expect(order.items[0].productPreview).toEqual({
        photoUrl: '/shared.webp',
        views: [],
      });
    });

    it('still answers when a product has no photo and no template (TTW-305)', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        id: 'order-1',
        items: [
          {
            id: 'oi-1',
            productId: 'p1',
            variantId: 'v1',
            designSnapshot: null,
          },
        ],
      });

      const order = await service.findOneForAdmin('order-1');

      expect(order.items[0].productPreview).toEqual({
        photoUrl: null,
        views: [],
      });
    });

    it('is a 404 for an unknown order', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.findOneForAdmin('nope')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('refund options on the admin order (TTW-329)', () => {
    const payment = { findFirst: jest.fn() };

    beforeEach(() => {
      payment.findFirst.mockReset();
      Object.assign(prisma, { payment });
    });

    it('does not offer change of mind on a customized order in production', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        id: 'order-1',
        status: 'PROCESSING',
        items: [{ id: 'oi-1', designId: 'design-1', designSnapshot: null }],
        refunds: [],
      });

      const order = await service.findOneForAdmin('order-1');

      expect(order.refundOptions.allowedReasonCodes).not.toContain(
        'CHANGE_OF_MIND',
      );
      expect(order.refundOptions.requiredAmount).toBeNull();
    });

    it.each([
      ['no refund yet', [], 8500],
      ['only a failed refund', [{ status: 'FAILED' }], 8500],
      ['a refund in progress', [{ status: 'PROCESSING' }], null],
    ])(
      'gives the amount of a late payment with %s',
      async (_label, refunds, requiredAmount) => {
        (prisma.order.findUnique as jest.Mock).mockResolvedValue({
          id: 'order-1',
          status: 'CANCELLED',
          items: [],
          refunds,
        });
        payment.findFirst.mockResolvedValue({ amount: 8500 });

        const order = await service.findOneForAdmin('order-1');

        expect(order.refundOptions.requiredAmount).toBe(requiredAmount);
      },
    );
  });

  describe('findOrdersByCampaignForOrganizer (TTW-139)', () => {
    it("returns the organiser's orders without any buyer personal data", async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        id: 'camp-1',
        organizerId: 'org-1',
      });
      (prisma.order.findMany as jest.Mock).mockResolvedValue([
        { id: 'order-1' },
      ]);

      await expect(
        service.findOrdersByCampaignForOrganizer('camp-1', 'org-1'),
      ).resolves.toMatchObject({
        items: [{ id: 'order-1' }],
        page: 1,
        limit: 10,
      });

      const select = (prisma.order.findMany as jest.Mock).mock.calls[0][0]
        .select;
      expect(JSON.stringify(select)).not.toMatch(
        /email|phone|firstName|lastName|address|userId|customerNote/i,
      );
      // The shipping quote holds the buyer's delivery area, and the snapshots are not needed to list
      // sales: none of them leaves the API (review of TTW-139).
      for (const key of [
        'shippingBreakdown',
        'variantSnapshot',
        'pricingBreakdown',
      ]) {
        expect(JSON.stringify(select)).not.toContain(key);
      }
    });

    it('returns one page with the total, and a summary that covers every page', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        id: 'camp-1',
        organizerId: 'org-1',
        currency: 'NGN',
      });
      (prisma.order.findMany as jest.Mock).mockResolvedValue([{ id: 'o-21' }]);
      (prisma.order.count as jest.Mock)
        .mockResolvedValueOnce(45) // all orders
        .mockResolvedValueOnce(30); // paid orders
      (prisma.order.aggregate as jest.Mock).mockResolvedValue({
        _sum: { totalAmount: 480000 },
      });
      (prisma.orderItem.aggregate as jest.Mock).mockResolvedValue({
        _sum: { quantity: 77 },
      });

      const result = await service.findOrdersByCampaignForOrganizer(
        'camp-1',
        'org-1',
        { page: 2, limit: 20 },
      );

      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { campaignId: 'camp-1' },
          skip: 20,
          take: 20,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        }),
      );
      expect(result).toMatchObject({
        total: 45,
        page: 2,
        limit: 20,
        totalPages: 3,
        summary: {
          paidOrders: 30,
          itemsSold: 77,
          paidTotal: '480000',
          currency: 'NGN',
        },
      });
      // The summary counts paid orders only, refunded and cancelled ones left out.
      const paidWhere = (prisma.order.count as jest.Mock).mock.calls[1][0]
        .where;
      expect(paidWhere).toMatchObject({
        campaignId: 'camp-1',
        paymentStatus: 'SUCCEEDED',
        status: { notIn: ['REFUNDED', 'CANCELLED'] },
      });
    });

    it('summarises an empty campaign as zero', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        id: 'camp-1',
        organizerId: 'org-1',
        currency: 'NGN',
      });
      (prisma.order.findMany as jest.Mock).mockResolvedValue([]);
      const result = await service.findOrdersByCampaignForOrganizer(
        'camp-1',
        'org-1',
      );
      expect(result.total).toBe(0);
      expect(result.summary).toEqual({
        paidOrders: 0,
        itemsSold: 0,
        paidTotal: '0',
        currency: 'NGN',
      });
    });

    it("refuses another organiser's campaign and reads no orders", async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue({
        id: 'camp-1',
        organizerId: 'org-1',
      });
      await expect(
        service.findOrdersByCampaignForOrganizer('camp-1', 'org-2'),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.order.findMany).not.toHaveBeenCalled();
    });

    it('answers 404 for an unknown campaign', async () => {
      (prisma.campaign.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(
        service.findOrdersByCampaignForOrganizer('nope', 'org-1'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('summaryForCustomer', () => {
    const groupBy = jest.fn();
    beforeEach(() => {
      (prisma.order as unknown as { groupBy: jest.Mock }).groupBy = groupBy;
      (prisma.order.findMany as jest.Mock).mockResolvedValue([]);
    });

    it('counts only paid or more advanced orders, delivered ones, and the rest as pending', async () => {
      groupBy.mockResolvedValue([
        { status: OrderStatus.PAID, _count: { _all: 1 } },
        { status: OrderStatus.PROCESSING, _count: { _all: 1 } },
        { status: OrderStatus.FULFILLED, _count: { _all: 1 } },
        { status: OrderStatus.DELIVERED, _count: { _all: 2 } },
      ]);
      const summary = await service.summaryForCustomer('user-1');
      expect(summary).toMatchObject({
        placedCount: 5,
        deliveredCount: 2,
        pendingCount: 3,
      });
      // Drafts, unpaid, cancelled and refunded orders are never asked for.
      const asked = groupBy.mock.calls[0][0].where.status.in;
      expect(asked).toEqual([
        OrderStatus.PAID,
        OrderStatus.PROCESSING,
        OrderStatus.FULFILLED,
        OrderStatus.DELIVERED,
      ]);
      expect(groupBy.mock.calls[0][0].where.userId).toBe('user-1');
    });

    it('is empty with no latest order when nothing was placed', async () => {
      groupBy.mockResolvedValue([]);
      await expect(service.summaryForCustomer('user-1')).resolves.toEqual({
        placedCount: 0,
        deliveredCount: 0,
        pendingCount: 0,
        latestPlaced: null,
      });
    });
  });

  describe('findAll', () => {
    it('should return customer-safe list projection for user', async () => {
      (prisma.order.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'order-1',
          status: OrderStatus.PENDING_PAYMENT,
          paymentStatus: 'PENDING',
          currency: 'NGN',
          totalAmount: 10000,
          createdAt: new Date('2026-08-21T00:00:00.000Z'),
          expiresAt: null,
          items: [
            {
              id: 'oi-1',
              quantity: 2,
              productNameSnapshot: 'Classic Tee',
              variantDisplaySnapshot: 'Small (SKU-1)',
              snapshotSource: 'PURCHASE',
              unitFinalPrice: 5000,
            },
          ],
        },
      ]);

      (prisma.order.count as jest.Mock).mockResolvedValue(1);

      const { items: result, total } = await service.findAll('user-1');

      expect(total).toBe(1);
      expect(prisma.order.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: 0,
        take: 10,
        select: expect.any(Object),
      });
      expect(result[0].items[0].productNameSnapshot).toBe('Classic Tee');
      expect(result[0].totalAmount).toBe(10000);
    });

    it('gives each item the photo of the ordered product and colour (TTW-308)', async () => {
      (prisma.order.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'order-1',
          status: OrderStatus.PAID,
          paymentStatus: 'PAID',
          currency: 'NGN',
          totalAmount: 10000,
          createdAt: new Date('2026-08-21T00:00:00.000Z'),
          expiresAt: null,
          items: [
            {
              id: 'oi-1',
              productId: 'prod-1',
              variantId: 'var-1',
              quantity: 1,
              productNameSnapshot: 'Classic Tee',
              variantDisplaySnapshot: 'Black / S',
              snapshotSource: 'PURCHASE',
              unitFinalPrice: 5000,
            },
            {
              id: 'oi-2',
              productId: 'prod-2',
              variantId: 'var-9',
              quantity: 1,
              productNameSnapshot: 'No photo',
              variantDisplaySnapshot: 'Red / S',
              snapshotSource: 'PURCHASE',
              unitFinalPrice: 5000,
            },
          ],
        },
      ]);
      // var-1 is black; its photo sits on a sibling size (var-2) of the same colour.
      (prisma.variantOptionValue.findMany as jest.Mock).mockResolvedValue([
        {
          variantId: 'var-1',
          optionValueId: 'black',
          option: { code: 'color' },
        },
        {
          variantId: 'var-2',
          optionValueId: 'black',
          option: { code: 'color' },
        },
      ]);
      (prisma.productImage.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'i1',
          productId: 'prod-1',
          variantId: 'var-2',
          sortOrder: 0,
          mediaAsset: {
            derivatives: [{ type: 'DISPLAY', url: '/black.webp' }],
          },
        },
      ]);

      (prisma.order.count as jest.Mock).mockResolvedValue(1);
      const { items: result } = await service.findAll('user-1');

      expect(result[0].items[0].imageUrl).toBe('/black.webp');
      expect(result[0].items[1].imageUrl).toBeNull();
      expect(prisma.productImage.findMany).toHaveBeenCalledTimes(1);
      // Only the photo address leaves the service, not the internal ids.
      expect(result[0].items[0]).not.toHaveProperty('productId');
      expect(result[0].items[0]).not.toHaveProperty('variantId');
    });
  });

  describe('findOne', () => {
    const ownedDetailRow = {
      id: 'order-1',
      userId: 'user-1',
      status: OrderStatus.PENDING_PAYMENT,
      paymentStatus: 'PENDING',
      currency: 'NGN',
      subtotalAmount: 10000,
      shippingFee: 2500,
      discountAmount: 0,
      vatAmount: null,
      totalAmount: 12500,
      createdAt: new Date('2026-08-21T00:00:00.000Z'),
      updatedAt: new Date('2026-08-21T00:00:00.000Z'),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      cancelledAt: null,
      paymentReference: null,
      shipRecipientName: 'John',
      shipPhone: null,
      shipLine1: '123 Main',
      shipLine2: null,
      shipCity: 'Lagos',
      shipState: 'Lagos',
      shipPostalCode: null,
      shipCountry: 'Nigeria',
      shipLandmark: null,
      campaignId: null,
      campaign: null,
      items: [
        {
          id: 'oi-1',
          productId: 'prod-1',
          variantId: 'var-1',
          designId: null,
          campaignId: null,
          quantity: 2,
          unitFinalPrice: 5000,
          productNameSnapshot: 'Classic Tee',
          variantDisplaySnapshot: 'Small (SKU-1)',
          optionPresentationSnapshot: [
            {
              option: 'Size',
              optionCode: 'size',
              value: 'Small',
              valueCode: 'S',
            },
          ],
          snapshotSource: 'PURCHASE',
          snapshotVersion: 1,
        },
      ],
      payments: [],
      refunds: [],
    };

    it('should return customer-safe DTO when user owns it', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(ownedDetailRow);

      const result = await service.findOne('user-1', 'order-1');

      expect(result.id).toBe('order-1');
      expect(result.policyVersion).toContain('customer-order-detail');
      expect(result.shipping.line1).toBe('123 Main');
      expect(result.items[0].productNameSnapshot).toBe('Classic Tee');
      expect(result.paymentRetryEligible).toBe(true);
      expect(result.shipment).toBeNull();
      expect(result.shipmentPlaceholder).toBe(CUSTOMER_SHIPMENT_ABSENT_MESSAGE);
      expect(result).not.toHaveProperty('shippingAddress');
      expect(result).not.toHaveProperty('idempotencyKey');
      expect(result).not.toHaveProperty('userId');
      expect(JSON.stringify(result)).not.toMatch(
        /rawEvent|authorizationUrl|accessCode|organizerCostBasis/,
      );
    });

    it('gives each item the photo of the ordered product and colour (TTW-306)', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(ownedDetailRow);
      // var-1 is black; its photo sits on a sibling size (var-2) of the same colour.
      (prisma.variantOptionValue.findMany as jest.Mock).mockResolvedValue([
        {
          variantId: 'var-1',
          optionValueId: 'black',
          option: { code: 'color' },
        },
        {
          variantId: 'var-2',
          optionValueId: 'black',
          option: { code: 'color' },
        },
      ]);
      (prisma.productImage.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'i1',
          productId: 'prod-1',
          variantId: 'var-2',
          sortOrder: 0,
          mediaAsset: {
            derivatives: [{ type: 'DISPLAY', url: '/black.webp' }],
          },
        },
      ]);

      const result = await service.findOne('user-1', 'order-1');

      expect(result.items[0].imageUrl).toBe('/black.webp');
      // The customer answer carries no template or admin preview.
      expect(JSON.stringify(result)).not.toContain('productPreview');
      expect(prisma.productView.findMany).not.toHaveBeenCalled();
    });

    it('gives a null image when the product has no photo (TTW-306)', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(ownedDetailRow);

      const result = await service.findOne('user-1', 'order-1');

      expect(result.items[0].imageUrl).toBeNull();
    });

    it('includes customer-safe shipment timeline when present', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(ownedDetailRow);
      const shipments = (service as unknown as { shipments: ShipmentsService })
        .shipments;
      (shipments.getCustomerSummaryForOrder as jest.Mock).mockResolvedValue({
        policyVersion: 'shipment-lifecycle/v1-interim-2026-08-21',
        id: 'ship-1',
        status: 'DISPATCHED',
        carrierName: 'Manual dispatch',
        trackingNumber: 'TRK1',
        trackingUrl: null,
        estimatedDeliveryAt: null,
        exceptionCode: null,
        exceptionMessage: null,
        events: [
          {
            id: 'evt-1',
            type: 'READY',
            occurredAt: '2026-08-21T00:00:00.000Z',
            customerMessage: 'Ready',
            exceptionCode: null,
          },
        ],
      });

      const result = await service.findOne('user-1', 'order-1');

      expect(result.shipment?.id).toBe('ship-1');
      expect(result.shipment?.trackingNumber).toBe('TRK1');
      expect(result.shipmentPlaceholder).toBeNull();
      expect(JSON.stringify(result.shipment)).not.toMatch(
        /privateNotes|actorUserId/,
      );
    });

    it('redacts provider fields and marks legacy snapshot disclosure', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        ...ownedDetailRow,
        items: [
          {
            ...ownedDetailRow.items[0],
            snapshotSource: 'BACKFILLED_CURRENT_CATALOG',
          },
        ],
        payments: [
          {
            id: 'pay-1',
            status: 'SUCCEEDED',
            amount: 12500,
            currency: 'NGN',
            providerRef: 'ref-1',
            createdAt: new Date('2026-08-21T00:00:00.000Z'),
            expiresAt: null,
            rawEvent: { secret: true },
            idempotencyKey: 'idem-1',
            authorizationUrl: 'https://checkout.paystack.com/x',
          },
        ],
        refunds: [
          {
            id: 'ref-1',
            status: 'SUCCEEDED',
            amount: 2500,
            currency: 'NGN',
            reason: 'partial',
            createdAt: new Date('2026-08-21T01:00:00.000Z'),
            idempotencyKey: 'refund-idem',
          },
        ],
      });

      const result = await service.findOne('user-1', 'order-1');

      expect(result.items[0].legacySnapshotDisclosure).toBe(true);
      expect(result.refundedAmountConfirmed).toBe(2500);
      expect(result.payments[0]).toEqual(
        expect.objectContaining({
          id: 'pay-1',
          providerRef: 'ref-1',
        }),
      );
      expect(result.payments[0]).not.toHaveProperty('rawEvent');
      expect(result.payments[0]).not.toHaveProperty('idempotencyKey');
      expect(result.payments[0]).not.toHaveProperty('authorizationUrl');
      expect(result.refunds[0]).not.toHaveProperty('idempotencyKey');
    });

    it('reads the customer note and returns it as text (TTW-197)', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        ...ownedDetailRow,
        customerNote: '<b>Pack apart</b>',
      });

      const result = await service.findOne('user-1', 'order-1');

      expect(result.customerNote).toBe('<b>Pack apart</b>');
      expect(prisma.order.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({ customerNote: true }),
        }),
      );
    });

    it('returns a null note when the order has none (TTW-197)', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        ...ownedDetailRow,
        customerNote: null,
      });
      expect(
        (await service.findOne('user-1', 'order-1')).customerNote,
      ).toBeNull();
    });

    // TTW-198: the customer sees the instructions saved on the order, not the live address.
    it('returns the delivery instructions from the order snapshot', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        ...ownedDetailRow,
        shipInstructions: 'Ring twice\nLeave with the guard',
      });

      const result = await service.findOne('user-1', 'order-1');

      expect(result.shipping.instructions).toBe(
        'Ring twice\nLeave with the guard',
      );
      expect(prisma.order.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({ shipInstructions: true }),
        }),
      );
    });

    it('returns null instructions when the order has none (older orders)', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        ...ownedDetailRow,
        shipInstructions: null,
      });

      const result = await service.findOne('user-1', 'order-1');

      expect(result.shipping.instructions).toBeNull();
    });

    it('should throw NotFoundException when order not found', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.findOne('user-1', 'invalid')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException when user does not own order', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(ownedDetailRow);

      await expect(service.findOne('other-user', 'order-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('isPaymentRetryEligible', () => {
    const now = new Date('2026-08-21T12:00:00.000Z');

    it('returns true for unexpired PENDING_PAYMENT with no active attempt', () => {
      expect(
        service.isPaymentRetryEligible({
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date('2026-08-22T00:00:00.000Z'),
          payments: [],
          now,
        }),
      ).toBe(true);
    });

    it('returns false when an active attempt has no expiry', () => {
      expect(
        service.isPaymentRetryEligible({
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date('2026-08-22T00:00:00.000Z'),
          payments: [
            {
              status: 'PENDING' as never,
              expiresAt: null,
            },
          ],
          now,
        }),
      ).toBe(false);
    });

    it('returns false when an active attempt exists', () => {
      expect(
        service.isPaymentRetryEligible({
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date('2026-08-22T00:00:00.000Z'),
          payments: [
            {
              status: 'INITIATED' as never,
              expiresAt: new Date('2026-08-21T13:00:00.000Z'),
            },
          ],
          now,
        }),
      ).toBe(false);
    });

    it('returns false when order is expired', () => {
      expect(
        service.isPaymentRetryEligible({
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: new Date('2026-08-21T11:00:00.000Z'),
          payments: [],
          now,
        }),
      ).toBe(false);
    });

    it('returns false when order is not PENDING_PAYMENT', () => {
      expect(
        service.isPaymentRetryEligible({
          status: OrderStatus.PAID,
          expiresAt: null,
          payments: [],
          now,
        }),
      ).toBe(false);
    });
  });

  describe('cancelMyOrder (TTW-107)', () => {
    const pendingOrder = {
      id: 'order-1',
      userId: 'user-1',
      status: OrderStatus.PENDING_PAYMENT,
      items: [{ id: 'oi-1', variantId: 'var-1', quantity: 2 }],
      user: { id: 'user-1', email: 'a@b.com', firstName: 'A' },
    };
    let tx: {
      order: { updateMany: jest.Mock };
      payment: { updateMany: jest.Mock };
      orderDiscount: { findMany: jest.Mock };
    };
    let release: jest.Mock;
    let detail: jest.SpyInstance;

    beforeEach(() => {
      tx = {
        order: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
        payment: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
        orderDiscount: { findMany: jest.fn().mockResolvedValue([]) },
      } as typeof tx;
      (prisma.$transaction as jest.Mock).mockImplementation(
        (cb: (t: unknown) => Promise<unknown>) => cb(tx),
      );
      release = (
        service as unknown as {
          inventoryLifecycle: { releaseOrderItems: jest.Mock };
        }
      ).inventoryLifecycle.releaseOrderItems;
      detail = jest
        .spyOn(service, 'findOne')
        .mockResolvedValue({ id: 'order-1', status: 'CANCELLED' } as never);
      (prisma.order.findUnique as jest.Mock).mockResolvedValue(pendingOrder);
    });

    it('cancels, releases the reservation and closes open payment attempts in one transaction', async () => {
      const result = await service.cancelMyOrder('user-1', 'order-1');

      expect(tx.order.updateMany).toHaveBeenCalledWith({
        where: { id: 'order-1', status: OrderStatus.PENDING_PAYMENT },
        data: {
          status: OrderStatus.CANCELLED,
          cancelledAt: expect.any(Date),
        },
      });
      expect(release).toHaveBeenCalledWith(
        'order-1',
        [{ id: 'oi-1', variantId: 'var-1', quantity: 2 }],
        tx,
        { reason: 'customer_cancel_unpaid' },
      );
      expect(tx.payment.updateMany).toHaveBeenCalledWith({
        where: {
          orderId: 'order-1',
          status: { in: ['PENDING', 'INITIATED'] },
          settlementClaim: null,
        },
        data: { status: 'FAILED' },
      });
      // Same lock order as the settlement webhook (payment, then order), so
      // the two transactions cannot deadlock.
      expect(tx.payment.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
        tx.order.updateMany.mock.invocationCallOrder[0],
      );
      expect(detail).toHaveBeenCalledWith('user-1', 'order-1');
      expect(result).toEqual({ id: 'order-1', status: 'CANCELLED' });
    });

    it('answers 404 for a missing order and for another customer’s order', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValueOnce(null);
      await expect(
        service.cancelMyOrder('user-1', 'nope'),
      ).rejects.toBeInstanceOf(NotFoundException);

      (prisma.order.findUnique as jest.Mock).mockResolvedValueOnce({
        ...pendingOrder,
        userId: 'user-2',
      });
      await expect(
        service.cancelMyOrder('user-1', 'order-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each([
      [OrderStatus.PAID, 'CANCEL_NOT_ALLOWED_USE_REFUND'],
      [OrderStatus.PROCESSING, 'CANCEL_NOT_ALLOWED_USE_REFUND'],
      [OrderStatus.FULFILLED, 'CANCEL_NOT_ALLOWED_SHIPPED_OR_FULFILLED'],
      [OrderStatus.DELIVERED, 'CANCEL_NOT_ALLOWED_DELIVERED'],
      [OrderStatus.CANCELLED, 'CANCEL_NOT_ALLOWED_TERMINAL'],
    ])(
      'refuses a %s order with %s and writes nothing',
      async (status, code) => {
        (prisma.order.findUnique as jest.Mock).mockResolvedValue({
          ...pendingOrder,
          status,
        });

        await expect(
          service.cancelMyOrder('user-1', 'order-1'),
        ).rejects.toMatchObject({ response: { code } });
        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(release).not.toHaveBeenCalled();
      },
    );

    it('answers 409 and writes nothing when the order moved under us', async () => {
      tx.order.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.cancelMyOrder('user-1', 'order-1'),
      ).rejects.toBeInstanceOf(ConflictException);
      // The thrown error rolls the whole transaction back, payment update included.
      expect(release).not.toHaveBeenCalled();
    });
  });

  describe('updateOrderStatus', () => {
    it('releases inventory when cancelling unpaid orders', async () => {
      const release = jest.fn().mockResolvedValue(undefined);
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          OrdersService,
          { provide: AuditService, useValue: { log: jest.fn() } },
          {
            provide: PrismaService,
            useValue: {
              order: {
                findUnique: jest.fn().mockResolvedValue({
                  id: 'order-1',
                  status: OrderStatus.PENDING_PAYMENT,
                  items: [{ id: 'oi-1', variantId: 'var-1', quantity: 2 }],
                  user: { id: 'user-1', email: 'a@b.com', firstName: 'A' },
                }),
                findUniqueOrThrow: jest.fn().mockResolvedValue({
                  id: 'order-1',
                  status: OrderStatus.CANCELLED,
                  items: [],
                }),
              },
              notificationOutbox: {
                create: jest.fn().mockResolvedValue({ id: 'outbox-1' }),
              },
              $transaction: jest.fn(
                async (cb: (tx: unknown) => Promise<unknown>) => {
                  const tx = {
                    orderDiscount: {
                      findMany: jest.fn().mockResolvedValue([]),
                    },
                    order: {
                      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
                      findUniqueOrThrow: jest.fn().mockResolvedValue({
                        id: 'order-1',
                        status: OrderStatus.CANCELLED,
                        items: [],
                      }),
                    },
                  };
                  return cb(tx);
                },
              ),
            },
          },
          {
            provide: PricingService,
            useValue: { quoteStandard: jest.fn(), quoteCampaign: jest.fn() },
          },
          { provide: ConfigService, useValue: { get: jest.fn() } },
          {
            provide: NotificationOutboxDeliveryService,
            useValue: { enqueueDelivery: jest.fn() },
          },
          {
            provide: AdminNotifyService,
            useValue: { emit: jest.fn().mockResolvedValue(undefined) },
          },
          {
            provide: InventoryLowStockNotifier,
            useValue: { afterInventoryChange: jest.fn() },
          },
          {
            provide: InventoryLifecycleService,
            useValue: { releaseOrderItems: release },
          },
          AccountPolicyService,
          {
            provide: ShipmentsService,
            useValue: {
              getCustomerSummaryForOrder: jest.fn().mockResolvedValue(null),
            },
          },
        ],
      }).compile();

      const orders = module.get(OrdersService);
      await orders.updateOrderStatus('order-1', OrderStatus.CANCELLED);
      expect(release).toHaveBeenCalledWith(
        'order-1',
        [{ id: 'oi-1', variantId: 'var-1', quantity: 2 }],
        expect.anything(),
        { reason: 'admin_cancel_unpaid' },
      );
    });

    it('rejects paid PROCESSING cancel with stable TTW-041 code', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        id: 'order-1',
        status: OrderStatus.PROCESSING,
        items: [{ id: 'oi-1', variantId: 'var-1', quantity: 2 }],
        user: { id: 'user-1', email: 'a@b.com', firstName: 'A' },
      });

      await expect(
        service.updateOrderStatus('order-1', OrderStatus.CANCELLED),
      ).rejects.toMatchObject({
        response: {
          code: 'CANCEL_NOT_ALLOWED_USE_REFUND',
        },
      });
    });

    it('rejects direct FULFILLED and DELIVERED bypass', async () => {
      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        id: 'order-1',
        status: OrderStatus.PROCESSING,
        items: [],
        user: { id: 'user-1', email: 'a@b.com', firstName: 'A' },
      });

      await expect(
        service.updateOrderStatus('order-1', OrderStatus.FULFILLED),
      ).rejects.toThrow(BadRequestException);

      (prisma.order.findUnique as jest.Mock).mockResolvedValue({
        id: 'order-1',
        status: OrderStatus.FULFILLED,
        items: [],
        user: { id: 'user-1', email: 'a@b.com', firstName: 'A' },
      });

      await expect(
        service.updateOrderStatus('order-1', OrderStatus.DELIVERED),
      ).rejects.toThrow(/shipment lifecycle/);
    });
  });
});
