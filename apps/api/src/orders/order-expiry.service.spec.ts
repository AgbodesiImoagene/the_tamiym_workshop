import { Test, TestingModule } from '@nestjs/testing';
import { OrderExpiryService } from './order-expiry.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrderStatus } from '../generated/prisma/enums';
import { ObservabilityService } from '../observability/observability.service';
import { AdminNotifyService } from '../admin-notifications/admin-notify.service';
import { RefundsService } from './refunds.service';
import { InventoryLifecycleService } from '../inventory/inventory-lifecycle.service';

describe('OrderExpiryService', () => {
  let service: OrderExpiryService;
  let prisma: jest.Mocked<PrismaService>;

  beforeEach(async () => {
    const mockPrisma = {
      order: {
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn().mockResolvedValue({}),
      },
      payment: { findFirst: jest.fn().mockResolvedValue(null) },
      inventoryItem: {
        findUnique: jest.fn().mockResolvedValue({
          variantId: 'var-1',
          trackInventory: true,
          reserved: 2,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          orderDiscount: { findMany: jest.fn().mockResolvedValue([]) },
          order: {
            update: jest.fn().mockResolvedValue({}),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
          inventoryItem: {
            findUnique: jest.fn().mockResolvedValue({
              variantId: 'var-1',
              trackInventory: true,
            }),
            update: jest.fn().mockResolvedValue({}),
          },
        };
        return cb(tx);
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrderExpiryService,
        {
          provide: ObservabilityService,
          useValue: {
            startSpan: jest.fn(
              async (
                _name: string,
                _attributes: Record<string, unknown>,
                callback: () => Promise<unknown>,
              ) => callback(),
            ),
          },
        },
        { provide: PrismaService, useValue: mockPrisma },
        {
          provide: AdminNotifyService,
          useValue: { emit: jest.fn().mockResolvedValue(undefined) },
        },
        {
          provide: RefundsService,
          useValue: {
            failStaleInitiatedRefunds: jest.fn().mockResolvedValue(0),
          },
        },
        {
          provide: InventoryLifecycleService,
          useValue: {
            releaseOrderItems: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<OrderExpiryService>(OrderExpiryService);
    prisma = module.get(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('expirePendingOrders', () => {
    it('should find PENDING_PAYMENT orders with expiresAt in the past', async () => {
      await service.expirePendingOrders();

      expect(prisma.order.findMany).toHaveBeenCalledWith({
        where: {
          status: OrderStatus.PENDING_PAYMENT,
          expiresAt: { lt: expect.any(Date), not: null },
        },
        select: {
          id: true,
          items: {
            select: { id: true, variantId: true, quantity: true },
          },
        },
      });
    });

    it('should not run transaction when no expired orders', async () => {
      (prisma.order.findMany as jest.Mock).mockResolvedValue([]);
      await service.expirePendingOrders();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('cancels expired orders and releases inventory', async () => {
      const release = jest.fn().mockResolvedValue(undefined);
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          OrderExpiryService,
          {
            provide: ObservabilityService,
            useValue: {
              startSpan: jest.fn(
                async (
                  _name: string,
                  _attributes: Record<string, unknown>,
                  callback: () => Promise<unknown>,
                ) => callback(),
              ),
            },
          },
          {
            provide: PrismaService,
            useValue: {
              order: {
                findMany: jest.fn().mockResolvedValue([
                  {
                    id: 'ord-exp',
                    items: [{ id: 'oi-1', variantId: 'var-1', quantity: 2 }],
                  },
                ]),
              },
              payment: { findFirst: jest.fn().mockResolvedValue(null) },
              $transaction: jest.fn(
                async (cb: (tx: unknown) => Promise<unknown>) => {
                  const tx = {
                    orderDiscount: {
                      findMany: jest.fn().mockResolvedValue([]),
                    },
                    order: {
                      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
                    },
                  };
                  return cb(tx);
                },
              ),
            },
          },
          {
            provide: AdminNotifyService,
            useValue: { emit: jest.fn().mockResolvedValue(undefined) },
          },
          {
            provide: RefundsService,
            useValue: {
              failStaleInitiatedRefunds: jest.fn().mockResolvedValue(0),
            },
          },
          {
            provide: InventoryLifecycleService,
            useValue: { releaseOrderItems: release },
          },
        ],
      }).compile();

      const expiry = module.get(OrderExpiryService);
      const notify = module.get(AdminNotifyService);
      await expiry.expirePendingOrders();
      expect(release).toHaveBeenCalledWith(
        'ord-exp',
        [{ id: 'oi-1', variantId: 'var-1', quantity: 2 }],
        expect.anything(),
        { reason: 'order_expiry' },
      );
      expect(notify.emit).toHaveBeenCalled();
    });
  });
});
