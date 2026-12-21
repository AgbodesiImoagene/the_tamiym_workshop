import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { keepingSellable } from '../products/sellable';
import { Prisma } from '../generated/prisma/client';
import { ObservabilityService } from '../observability/observability.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProductStatus } from '../generated/prisma/enums';
import { UpdateInventoryDto } from './dto/update-inventory.dto';
import { InventoryLowStockNotifier } from '../admin-notifications/inventory-low-stock.notifier';

// A save may wait behind a slow checkout transaction on the stock row lock.
const TX_OPTIONS = { timeout: 15_000, maxWait: 15_000 };

@Injectable()
export class InventoryService {
  private readonly logger = new Logger(InventoryService.name);

  constructor(
    private prisma: PrismaService,
    private readonly inventoryLowStockNotifier: InventoryLowStockNotifier,
    private readonly observability: ObservabilityService,
  ) {}

  /**
   * Public read of a variant's inventory. A variant of a product that is not
   * published answers like an unknown variant (TTW-279).
   */
  async getByVariantId(variantId: string) {
    return this.readVariant(variantId, { publishedOnly: true });
  }

  /**
   * If no InventoryItem row exists yet, returns a virtual zero-stock object
   * rather than creating a DB row (the caller treats it as 0 stock).
   * An InventoryItem row is only written on the first admin update via
   * updateVariantInventory().
   */
  private async readVariant(
    variantId: string,
    { publishedOnly }: { publishedOnly: boolean },
  ) {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: {
        product: {
          select: { id: true, name: true, slug: true, status: true },
        },
        inventory: true,
      },
    });
    if (
      !variant ||
      (publishedOnly && variant.product.status !== ProductStatus.ACTIVE)
    ) {
      throw new NotFoundException('Variant not found');
    }
    const { id, name, slug } = variant.product;
    // If no inventory row exists, return variant with null inventory (caller can treat as 0 stock)
    return {
      variantId: variant.id,
      variantName: variant.name,
      sku: variant.sku,
      isAvailable: variant.isAvailable,
      product: { id, name, slug },
      inventory: variant.inventory ?? {
        id: null,
        variantId: variant.id,
        stockOnHand: 0,
        reserved: 0,
        trackInventory: true,
        lowStockThreshold: 0,
        updatedAt: variant.updatedAt,
        createdAt: variant.createdAt,
      },
    };
  }

  /**
   * Update inventory for a variant (admin). Creates the InventoryItem if it does not exist.
   *
   * TTW-328: the stock row is locked for the whole save and the write is conditional on
   * the figures the admin saw, so a reservation, a payment or a cancellation committed
   * since the page was loaded is never undone. `reserved` belongs to the order lifecycle
   * and cannot be set here. Stock row and `isAvailable` are written in one transaction.
   * Lock order: stock row, then variant row (the order paths never take them the other
   * way round).
   */
  async updateVariantInventory(variantId: string, dto: UpdateInventoryDto) {
    try {
      const result = await this.saveVariantInventory(variantId, dto);
      this.observability.recordInventoryAdminWrite('applied');
      return result;
    } catch (error) {
      // Refusals that protect the counters are counted; other failures are not this metric.
      const code = (
        error as { getResponse?: () => { code?: string } }
      ).getResponse?.()?.code;
      if (code === 'STOCK_CHANGED') {
        this.observability.recordInventoryAdminWrite('stale');
      } else if (code === 'STOCK_BELOW_RESERVED') {
        this.observability.recordInventoryAdminWrite('below_reserved');
      } else if (code === 'EXPECTED_STOCK_REQUIRED') {
        this.observability.recordInventoryAdminWrite('expected_stock_missing');
      }
      throw error;
    }
  }

  private async saveVariantInventory(
    variantId: string,
    dto: UpdateInventoryDto,
  ) {
    if (
      dto.stockOnHand !== undefined &&
      dto.expectedStockOnHand === undefined
    ) {
      throw new BadRequestException({
        code: 'EXPECTED_STOCK_REQUIRED',
        message:
          'expectedStockOnHand is required with stockOnHand: send the stock the page showed',
      });
    }

    const previousAvailable = await this.prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({
        where: { id: variantId },
        select: { id: true, productId: true },
      });
      if (!variant) {
        throw new NotFoundException('Variant not found');
      }

      // TTW-332: a retired variant (no option rows) is kept for order history only.
      if (dto.isAvailable === true) {
        const optionRows = await tx.variantOptionValue.count({
          where: { variantId },
        });
        if (optionRows === 0) {
          throw new BadRequestException(
            'This variant is retired (kept for order history) and cannot be enabled',
          );
        }
      }

      const save = async () => {
        // A missing row is created empty; a row another admin just created is kept.
        const created = await tx.inventoryItem.createMany({
          data: [{ variantId, stockOnHand: 0, reserved: 0 }],
          skipDuplicates: true,
        });

        // Lock, then read the committed figures: nothing can move them until we commit.
        const [current] = await tx.$queryRaw<
          Array<{ stockOnHand: number; reserved: number }>
        >(Prisma.sql`SELECT "stockOnHand", reserved FROM inventory_items
        WHERE "variantId" = ${variantId} FOR UPDATE`);

        const data: Prisma.InventoryItemUpdateManyMutationInput = {};
        if (dto.lowStockThreshold !== undefined)
          data.lowStockThreshold = dto.lowStockThreshold;
        if (dto.trackInventory !== undefined)
          data.trackInventory = dto.trackInventory;

        if (dto.stockOnHand !== undefined) {
          if (current.stockOnHand !== dto.expectedStockOnHand) {
            throw new ConflictException({
              code: 'STOCK_CHANGED',
              message:
                'The stock changed since this page was loaded. Reload and enter it again.',
              current: {
                stockOnHand: current.stockOnHand,
                reserved: current.reserved,
              },
            });
          }
          if (dto.stockOnHand < current.reserved) {
            throw new BadRequestException({
              code: 'STOCK_BELOW_RESERVED',
              message: `Stock cannot be lower than the ${current.reserved} unit(s) reserved by open orders`,
              current: {
                stockOnHand: current.stockOnHand,
                reserved: current.reserved,
              },
            });
          }
          data.stockOnHand = dto.stockOnHand;
        }

        if (Object.keys(data).length > 0) {
          // Conditional on what we read under the lock: it cannot match nothing, but the
          // invariant then holds even if this path is ever called without the lock.
          const written = await tx.inventoryItem.updateMany({
            where: {
              variantId,
              stockOnHand: current.stockOnHand,
              reserved: { lte: dto.stockOnHand ?? current.stockOnHand },
            },
            data,
          });
          if (written.count !== 1) {
            throw new ConflictException({
              code: 'STOCK_CHANGED',
              message:
                'The stock changed since this page was loaded. Reload and enter it again.',
            });
          }
        }

        if (dto.isAvailable !== undefined) {
          await tx.productVariant.update({
            where: { id: variantId },
            data: { isAvailable: dto.isAvailable },
          });
        }

        return created.count === 1
          ? Number.MAX_SAFE_INTEGER
          : current.stockOnHand - current.reserved;
      };

      // TTW-362: enabling is refused on a product on sale without a price for the
      // variant. The product is locked before the stock row, as a checkout does.
      return dto.isAvailable === true
        ? keepingSellable(tx, variant.productId, save)
        : save();
    }, TX_OPTIONS);

    // After commit; an alert failure must not turn a saved write into an error.
    try {
      await this.inventoryLowStockNotifier.afterInventoryChange(
        variantId,
        previousAvailable,
      );
    } catch (error) {
      this.logger.warn(
        `Low-stock alert failed for variant ${variantId}: ${String(error)}`,
      );
    }

    return this.readVariant(variantId, { publishedOnly: false });
  }
}
