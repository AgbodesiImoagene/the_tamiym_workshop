import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  changeMetadata,
  lockForAudit,
  money,
  snapshotChanged,
} from '../audit/audited-change';
import { Prisma } from '../generated/prisma/client';
import { AuditAction } from '../generated/prisma/enums';

const VARIANT_NOT_OWNED = 'Variant does not belong to this product.';

/**
 * Two quantity ranges [minA, maxA] and [minB, maxB] overlap if there exists an integer n
 * in both. Treat null max as infinity.
 */
function rangesOverlap(
  minA: number,
  maxA: number | null,
  minB: number,
  maxB: number | null,
): boolean {
  const highA = maxA ?? Number.POSITIVE_INFINITY;
  const highB = maxB ?? Number.POSITIVE_INFINITY;
  return !(highA < minB || highB < minA);
}

function mapBulkConstraintError(err: unknown): never {
  const message = err instanceof Error ? err.message : String(err);
  if (
    /bulk_pricing_quantity_no_overlap/i.test(message) ||
    /conflicting key value violates exclusion constraint/i.test(message)
  ) {
    throw new BadRequestException(
      'Quantity range overlaps an existing tier for this product/variant/currency. Tiers must not overlap.',
    );
  }
  // TTW-272: the variant left the product between the check and the write.
  if (/bulk_pricing_variantId_productId_fkey/.test(message)) {
    throw new BadRequestException(VARIANT_NOT_OWNED);
  }
  throw err;
}

/** TTW-331: the business values of a tier, as written in the journal. */
function tierSnapshot(row: {
  minQuantity: number;
  maxQuantity: number | null;
  currency: string;
  pricePerUnit: Prisma.Decimal;
  variantId: string | null;
}) {
  return {
    minQuantity: row.minQuantity,
    maxQuantity: row.maxQuantity,
    currency: row.currency,
    pricePerUnit: money(row.pricePerUnit),
    variantId: row.variantId,
  };
}

@Injectable()
export class BulkPricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Asserts that adding or updating a tier with the given scope and quantity range
   * does not overlap existing tiers. Throws BadRequestException if overlap or invalid range.
   */
  async assertNoOverlap(
    productId: string,
    variantId: string | null,
    currency: string,
    minQuantity: number,
    maxQuantity: number | null,
    excludeId?: string,
    db: Pick<PrismaService, 'bulkPricing'> = this.prisma,
  ): Promise<void> {
    if (minQuantity < 1) {
      throw new BadRequestException('minQuantity must be at least 1.');
    }
    if (maxQuantity != null && maxQuantity < minQuantity) {
      throw new BadRequestException(
        'maxQuantity must be >= minQuantity when set.',
      );
    }

    const existing = await db.bulkPricing.findMany({
      where: {
        productId,
        variantId: variantId ?? null,
        currency: currency as 'NGN',
        id: excludeId ? { not: excludeId } : undefined,
      },
    });

    for (const tier of existing) {
      const overlaps = rangesOverlap(
        minQuantity,
        maxQuantity,
        tier.minQuantity,
        tier.maxQuantity,
      );
      if (overlaps) {
        const rangeDesc =
          tier.maxQuantity != null
            ? `${tier.minQuantity}–${tier.maxQuantity}`
            : `${tier.minQuantity}+`;
        throw new BadRequestException(
          `Quantity range overlaps existing tier ${rangeDesc} for this product/variant/currency. Tiers must not overlap.`,
        );
      }
    }
  }

  /**
   * TTW-272: a variant tier must be filed under that variant's own product, or
   * the tier list shows it under a product it does not belong to. The composite
   * foreign key enforces the rule in PostgreSQL; this check gives a clear 400.
   */
  private async assertVariantOfProduct(
    productId: string,
    variantId: string,
  ): Promise<void> {
    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId },
      select: { id: true },
    });
    if (!variant) {
      throw new BadRequestException(VARIANT_NOT_OWNED);
    }
  }

  async create(data: {
    productId: string;
    variantId?: string | null;
    currency: string;
    minQuantity: number;
    maxQuantity?: number | null;
    pricePerUnit: number;
  }) {
    if (data.variantId != null) {
      await this.assertVariantOfProduct(data.productId, data.variantId);
    }
    // TTW-331: the tier and its journal entry are one transaction, under a lock on the product's
    // tiers (the overlap check and the write must not interleave with another admin's).
    return this.prisma.$transaction(async (tx) => {
      await lockForAudit(tx, 'bulk_pricing', data.productId);
      await this.assertNoOverlap(
        data.productId,
        data.variantId ?? null,
        data.currency,
        data.minQuantity,
        data.maxQuantity ?? null,
        undefined,
        tx,
      );
      try {
        const row = await tx.bulkPricing.create({
          data: {
            productId: data.productId,
            variantId: data.variantId ?? null,
            currency: data.currency as 'NGN',
            minQuantity: data.minQuantity,
            maxQuantity: data.maxQuantity ?? null,
            pricePerUnit: data.pricePerUnit,
          },
        });
        await this.audit.logStrict(
          {
            eventName: 'catalog.bulk_tier.create',
            action: AuditAction.CREATE,
            entityType: 'BulkPricing',
            entityId: row.id,
            targetType: 'Product',
            targetId: data.productId,
            before: null,
            after: tierSnapshot(row),
            metadata: changeMetadata(null, tierSnapshot(row)),
          },
          tx,
        );
        return row;
      } catch (err: unknown) {
        mapBulkConstraintError(err);
      }
    });
  }

  async update(
    id: string,
    data: {
      minQuantity?: number;
      maxQuantity?: number | null;
      pricePerUnit?: number;
    },
  ) {
    const found = await this.prisma.bulkPricing.findUnique({
      where: { id },
      select: { productId: true },
    });
    if (!found) {
      throw new NotFoundException('Bulk pricing tier not found');
    }
    return this.prisma.$transaction(async (tx) => {
      await lockForAudit(tx, 'bulk_pricing', found.productId);
      const existing = await tx.bulkPricing.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException('Bulk pricing tier not found');
      }
      const minQuantity = data.minQuantity ?? existing.minQuantity;
      const maxQuantity =
        data.maxQuantity !== undefined
          ? data.maxQuantity
          : existing.maxQuantity;
      const before = tierSnapshot(existing);
      const target = {
        ...before,
        minQuantity,
        maxQuantity,
        pricePerUnit:
          data.pricePerUnit !== undefined
            ? money(data.pricePerUnit)
            : before.pricePerUnit,
      };
      if (!snapshotChanged(before, target)) {
        return existing;
      }
      await this.assertNoOverlap(
        existing.productId,
        existing.variantId,
        existing.currency,
        minQuantity,
        maxQuantity,
        id,
        tx,
      );
      try {
        const row = await tx.bulkPricing.update({
          where: { id },
          data: {
            minQuantity: data.minQuantity,
            maxQuantity: data.maxQuantity,
            pricePerUnit: data.pricePerUnit,
          },
        });
        await this.audit.logStrict(
          {
            eventName: 'catalog.bulk_tier.update',
            action: AuditAction.UPDATE,
            entityType: 'BulkPricing',
            entityId: row.id,
            targetType: 'Product',
            targetId: row.productId,
            before,
            after: tierSnapshot(row),
            metadata: changeMetadata(before, tierSnapshot(row)),
          },
          tx,
        );
        return row;
      } catch (err: unknown) {
        mapBulkConstraintError(err);
      }
    });
  }

  async remove(id: string) {
    const found = await this.prisma.bulkPricing.findUnique({
      where: { id },
      select: { productId: true },
    });
    if (!found) {
      throw new NotFoundException('Bulk pricing tier not found');
    }
    return this.prisma.$transaction(async (tx) => {
      await lockForAudit(tx, 'bulk_pricing', found.productId);
      const existing = await tx.bulkPricing.findUnique({ where: { id } });
      if (!existing) {
        throw new NotFoundException('Bulk pricing tier not found');
      }
      const row = await tx.bulkPricing.delete({ where: { id } });
      await this.audit.logStrict(
        {
          eventName: 'catalog.bulk_tier.delete',
          action: AuditAction.DELETE,
          entityType: 'BulkPricing',
          entityId: existing.id,
          targetType: 'Product',
          targetId: existing.productId,
          before: tierSnapshot(existing),
          after: null,
          metadata: changeMetadata(tierSnapshot(existing), null),
        },
        tx,
      );
      return row;
    });
  }
}
