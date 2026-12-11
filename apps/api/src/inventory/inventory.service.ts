import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProductStatus } from '../generated/prisma/enums';
import { UpdateInventoryDto } from './dto/update-inventory.dto';
import { InventoryLowStockNotifier } from '../admin-notifications/inventory-low-stock.notifier';

@Injectable()
export class InventoryService {
  constructor(
    private prisma: PrismaService,
    private readonly inventoryLowStockNotifier: InventoryLowStockNotifier,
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
   * Update inventory for a variant (admin). Creates InventoryItem if not exists.
   */
  async updateVariantInventory(variantId: string, dto: UpdateInventoryDto) {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: { inventory: true },
    });
    if (!variant) {
      throw new NotFoundException('Variant not found');
    }

    // TTW-332: a retired variant (no option rows) is kept for order history only.
    if (dto.isAvailable === true) {
      const optionRows = await this.prisma.variantOptionValue.count({
        where: { variantId },
      });
      if (optionRows === 0) {
        throw new BadRequestException(
          'This variant is retired (kept for order history) and cannot be enabled',
        );
      }
    }

    const effectiveStock =
      dto.stockOnHand ?? variant.inventory?.stockOnHand ?? 0;
    const effectiveReserved = dto.reserved ?? variant.inventory?.reserved ?? 0;
    if (effectiveReserved > effectiveStock) {
      throw new BadRequestException('reserved must not exceed stockOnHand');
    }

    const previousAvailable =
      variant.inventory != null
        ? (variant.inventory.stockOnHand ?? 0) -
          (variant.inventory.reserved ?? 0)
        : Number.MAX_SAFE_INTEGER;

    const updateData: {
      stockOnHand?: number;
      reserved?: number;
      lowStockThreshold?: number;
      trackInventory?: boolean;
    } = {};
    if (dto.stockOnHand !== undefined) updateData.stockOnHand = dto.stockOnHand;
    if (dto.reserved !== undefined) updateData.reserved = dto.reserved;
    if (dto.lowStockThreshold !== undefined)
      updateData.lowStockThreshold = dto.lowStockThreshold;
    if (dto.trackInventory !== undefined)
      updateData.trackInventory = dto.trackInventory;

    if (variant.inventory) {
      await this.prisma.inventoryItem.update({
        where: { id: variant.inventory.id },
        data: updateData,
      });
    } else {
      await this.prisma.inventoryItem.create({
        data: {
          variantId,
          stockOnHand: dto.stockOnHand ?? 0,
          reserved: dto.reserved ?? 0,
          lowStockThreshold: dto.lowStockThreshold ?? 0,
          trackInventory: dto.trackInventory ?? true,
        },
      });
    }

    if (dto.isAvailable !== undefined) {
      await this.prisma.productVariant.update({
        where: { id: variantId },
        data: { isAvailable: dto.isAvailable },
      });
    }

    await this.inventoryLowStockNotifier.afterInventoryChange(
      variantId,
      previousAvailable,
    );

    return this.readVariant(variantId, { publishedOnly: false });
  }
}
