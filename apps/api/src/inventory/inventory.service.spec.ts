import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryLowStockNotifier } from '../admin-notifications/inventory-low-stock.notifier';
import { ObservabilityService } from '../observability/observability.service';

const mockVariant = {
  id: 'var-1',
  productId: 'prod-1',
  name: 'Small / Red',
  sku: 'SKU-S-RED',
  isAvailable: true,
  // TTW-279: the read looks at the product status.
  product: { id: 'prod-1', name: 'Tee', slug: 'tee', status: 'ACTIVE' },
  inventory: {
    id: 'inv-1',
    variantId: 'var-1',
    stockOnHand: 50,
    reserved: 2,
    trackInventory: true,
    lowStockThreshold: 10,
    updatedAt: new Date(),
    createdAt: new Date(),
  },
};

describe('InventoryService', () => {
  const observability = { recordInventoryAdminWrite: jest.fn() };
  let service: InventoryService;
  let prisma: jest.Mocked<PrismaService>;

  beforeEach(async () => {
    const mockPrisma = {
      productVariant: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      inventoryItem: {
        findUnique: jest.fn(),
        createMany: jest.fn(),
        updateMany: jest.fn(),
      },
      variantOptionValue: { count: jest.fn() },
      $queryRaw: jest.fn(),
      $transaction: jest.fn(),
    };
    // TTW-328: the admin save runs in one transaction; the mock client is its own tx.
    mockPrisma.$transaction.mockImplementation(
      (callback: (tx: unknown) => unknown) => callback(mockPrisma),
    );

    observability.recordInventoryAdminWrite.mockClear();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InventoryService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ObservabilityService, useValue: observability },
        {
          provide: InventoryLowStockNotifier,
          useValue: {
            afterInventoryChange: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<InventoryService>(InventoryService);
    prisma = module.get(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getByVariantId', () => {
    it.each(['DRAFT', 'ARCHIVED'])(
      'should answer not found for a %s product',
      async (status) => {
        (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue({
          ...mockVariant,
          product: { ...mockVariant.product, status },
        });

        await expect(service.getByVariantId('var-1')).rejects.toThrow(
          NotFoundException,
        );
      },
    );

    it('should return variant with inventory', async () => {
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue(
        mockVariant,
      );

      const result = await service.getByVariantId('var-1');

      expect(prisma.productVariant.findUnique).toHaveBeenCalledWith({
        where: { id: 'var-1' },
        include: expect.any(Object),
      });
      expect(result.variantId).toBe('var-1');
      expect(result.inventory.stockOnHand).toBe(50);
    });

    it('should return synthetic inventory when variant has no InventoryItem', async () => {
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue({
        ...mockVariant,
        inventory: null,
        updatedAt: new Date(),
        createdAt: new Date(),
      });

      const result = await service.getByVariantId('var-1');

      expect(result.inventory).toBeDefined();
      expect(result.inventory.stockOnHand).toBe(0);
      expect(result.inventory.reserved).toBe(0);
    });

    it('should throw NotFoundException when variant not found', async () => {
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.getByVariantId('invalid')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('updateVariantInventory', () => {
    /** The row as the transaction reads it under the lock. */
    const lockRow = (stockOnHand: number, reserved: number) =>
      (prisma.$queryRaw as unknown as jest.Mock).mockResolvedValue([
        { stockOnHand, reserved },
      ]);

    beforeEach(() => {
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue(
        mockVariant,
      );
      (prisma.inventoryItem.createMany as jest.Mock).mockResolvedValue({
        count: 0,
      });
      (prisma.inventoryItem.updateMany as jest.Mock).mockResolvedValue({
        count: 1,
      });
      lockRow(50, 2);
    });

    it('should update existing inventory item, conditional on what it read under the lock', async () => {
      const result = await service.updateVariantInventory('var-1', {
        stockOnHand: 100,
        expectedStockOnHand: 50,
      });

      expect(prisma.inventoryItem.updateMany).toHaveBeenCalledWith({
        where: { variantId: 'var-1', stockOnHand: 50, reserved: { lte: 100 } },
        data: { stockOnHand: 100 },
      });
      expect(result).toBeDefined();
    });

    it('should create an empty inventory row when the variant has none', async () => {
      (prisma.inventoryItem.createMany as jest.Mock).mockResolvedValue({
        count: 1,
      });
      lockRow(0, 0);

      await service.updateVariantInventory('var-1', {
        stockOnHand: 20,
        expectedStockOnHand: 0,
      });

      expect(prisma.inventoryItem.createMany).toHaveBeenCalledWith({
        data: [{ variantId: 'var-1', stockOnHand: 0, reserved: 0 }],
        skipDuplicates: true,
      });
      expect(prisma.inventoryItem.updateMany).toHaveBeenCalledWith({
        where: { variantId: 'var-1', stockOnHand: 0, reserved: { lte: 20 } },
        data: { stockOnHand: 20 },
      });
    });

    it('should update variant isAvailable when provided', async () => {
      await service.updateVariantInventory('var-1', { isAvailable: false });

      expect(prisma.productVariant.update).toHaveBeenCalledWith({
        where: { id: 'var-1' },
        data: { isAvailable: false },
      });
      expect(prisma.inventoryItem.updateMany).not.toHaveBeenCalled();
    });

    it('should throw NotFoundException when variant not found', async () => {
      (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(
        service.updateVariantInventory('invalid', {
          stockOnHand: 10,
          expectedStockOnHand: 0,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('refuses a stock figure without the figure the admin saw', async () => {
      await expect(
        service.updateVariantInventory('var-1', { stockOnHand: 10 }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.inventoryItem.updateMany).not.toHaveBeenCalled();
    });

    it('answers 409 and writes nothing when the stock moved', async () => {
      lockRow(47, 2);

      await expect(
        service.updateVariantInventory('var-1', {
          stockOnHand: 100,
          expectedStockOnHand: 50,
        }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.inventoryItem.updateMany).not.toHaveBeenCalled();
    });

    it('answers 400 and writes nothing when the stock is below the reserved units', async () => {
      lockRow(50, 8);

      await expect(
        service.updateVariantInventory('var-1', {
          stockOnHand: 5,
          expectedStockOnHand: 50,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.inventoryItem.updateMany).not.toHaveBeenCalled();
    });

    it('does not touch stock or reserved when only the threshold is saved', async () => {
      await service.updateVariantInventory('var-1', { lowStockThreshold: 6 });

      expect(prisma.inventoryItem.updateMany).toHaveBeenCalledWith({
        where: { variantId: 'var-1', stockOnHand: 50, reserved: { lte: 50 } },
        data: { lowStockThreshold: 6 },
      });
    });
    describe('metric on admin stock writes (TTW-328)', () => {
      it('counts an applied save', async () => {
        await service.updateVariantInventory('var-1', {
          stockOnHand: 60,
          expectedStockOnHand: 50,
        });
        expect(observability.recordInventoryAdminWrite).toHaveBeenCalledWith(
          'applied',
        );
      });

      it('counts a stale page', async () => {
        lockRow(47, 2);
        await expect(
          service.updateVariantInventory('var-1', {
            stockOnHand: 100,
            expectedStockOnHand: 50,
          }),
        ).rejects.toThrow(ConflictException);
        expect(observability.recordInventoryAdminWrite).toHaveBeenCalledWith(
          'stale',
        );
      });

      it('counts a stock below the reserved units', async () => {
        lockRow(50, 8);
        await expect(
          service.updateVariantInventory('var-1', {
            stockOnHand: 5,
            expectedStockOnHand: 50,
          }),
        ).rejects.toThrow(BadRequestException);
        expect(observability.recordInventoryAdminWrite).toHaveBeenCalledWith(
          'below_reserved',
        );
      });

      it('counts a request without the expected stock', async () => {
        await expect(
          service.updateVariantInventory('var-1', { stockOnHand: 10 }),
        ).rejects.toThrow(BadRequestException);
        expect(observability.recordInventoryAdminWrite).toHaveBeenCalledWith(
          'expected_stock_missing',
        );
      });

      it('does not count an unknown variant as a refused write', async () => {
        (prisma.productVariant.findUnique as jest.Mock).mockResolvedValue(null);
        await expect(
          service.updateVariantInventory('invalid', {
            stockOnHand: 10,
            expectedStockOnHand: 0,
          }),
        ).rejects.toThrow(NotFoundException);
        expect(observability.recordInventoryAdminWrite).not.toHaveBeenCalled();
      });
    });
  });
});
