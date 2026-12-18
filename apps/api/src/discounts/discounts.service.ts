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
import {
  AuditAction,
  type DiscountScope,
  type DiscountStatus,
  type DiscountType,
  DiscountScope as ScopeEnum,
  DiscountType as TypeEnum,
} from '../generated/prisma/enums';

export interface DiscountSubject {
  kind: 'sitewide' | 'campaign' | 'product' | 'variant';
  id: string | null;
}

export interface ValidateDiscountInput {
  excludeDiscountId?: string;
  type: DiscountType;
  scope: DiscountScope;
  currency?: string | null;
  campaignIds: string[];
  productIds: string[];
  variantIds: string[];
  status: DiscountStatus;
}

/**
 * Enforces: one active discount per subject; for FIXED, one per (subject, currency);
 * FIXED requires currency; PERCENTAGE and FIXED cannot both be active for the same subject.
 */
type DiscountRow = Prisma.DiscountGetPayload<{
  include: { campaigns: true; products: true; variants: true };
}>;

/**
 * TTW-331: the business values of a discount as written in the journal. Amounts as strings, dates
 * as ISO strings, explicit nulls, scope lists sorted. `redeemedCount` is left out (orders change it).
 */
function discountSnapshot(row: DiscountRow) {
  return {
    code: row.code,
    type: row.type,
    scope: row.scope,
    status: row.status,
    valuePercent: row.valuePercent,
    valueAmount: money(row.valueAmount),
    currency: row.currency,
    minOrderAmount: money(row.minOrderAmount),
    startAt: row.startAt ? row.startAt.toISOString() : null,
    endAt: row.endAt ? row.endAt.toISOString() : null,
    maxRedemptions: row.maxRedemptions,
    campaignIds: row.campaigns.map((c) => c.campaignId).sort(),
    productIds: row.products.map((p) => p.productId).sort(),
    variantIds: row.variants.map((v) => v.variantId).sort(),
  };
}

type DiscountSnapshot = ReturnType<typeof discountSnapshot>;

@Injectable()
export class DiscountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Resolve subject identifiers from scope and link IDs. Used for validation.
   */
  getSubjects(input: {
    scope: DiscountScope;
    campaignIds: string[];
    productIds: string[];
    variantIds: string[];
  }): DiscountSubject[] {
    const { scope, campaignIds, productIds, variantIds } = input;
    if (
      scope === ScopeEnum.ORDER &&
      campaignIds.length === 0 &&
      productIds.length === 0 &&
      variantIds.length === 0
    ) {
      return [{ kind: 'sitewide', id: null }];
    }
    if (scope === ScopeEnum.CAMPAIGN) {
      return campaignIds.map((id) => ({ kind: 'campaign' as const, id }));
    }
    if (scope === ScopeEnum.PRODUCT) {
      return productIds.map((id) => ({ kind: 'product' as const, id }));
    }
    if (scope === ScopeEnum.VARIANT) {
      return variantIds.map((id) => ({ kind: 'variant' as const, id }));
    }
    return [];
  }

  /**
   * Validate discount rules before create/update. Throws BadRequestException if rules are violated.
   * Call this when status is or will be ACTIVE; when status is INACTIVE we skip conflict checks.
   */
  async validateActiveDiscountRules(
    input: ValidateDiscountInput,
  ): Promise<void> {
    const {
      excludeDiscountId,
      type,
      scope,
      currency,
      campaignIds,
      productIds,
      variantIds,
      status,
    } = input;

    if (type === TypeEnum.FIXED && (currency == null || currency === '')) {
      throw new BadRequestException(
        'Currency is required for FIXED discounts.',
      );
    }

    if (status !== 'ACTIVE') {
      return;
    }

    const subjects = this.getSubjects({
      scope,
      campaignIds,
      productIds,
      variantIds,
    });
    if (subjects.length === 0) {
      throw new BadRequestException(
        'At least one subject is required: for ORDER scope add no links (sitewide); for CAMPAIGN/PRODUCT/VARIANT add at least one link.',
      );
    }

    const now = new Date();
    const dateFilter = {
      OR: [
        { startAt: null, endAt: null },
        { startAt: { lte: now }, endAt: null },
        { startAt: null, endAt: { gte: now } },
        { startAt: { lte: now }, endAt: { gte: now } },
      ],
    };

    for (const subject of subjects) {
      if (subject.kind === 'sitewide') {
        const existing = await this.prisma.discount.findFirst({
          where: {
            id: excludeDiscountId ? { not: excludeDiscountId } : undefined,
            status: 'ACTIVE',
            scope: ScopeEnum.ORDER,
            ...dateFilter,
            campaigns: { none: {} },
            products: { none: {} },
            variants: { none: {} },
          },
        });
        if (existing) {
          throw new BadRequestException(
            `Another active discount already applies sitewide (${existing.type}). Only one active discount per subject is allowed; percentage and fixed cannot both be active for the same subject.`,
          );
        }
        continue;
      }

      const subjectId = subject.id!;
      if (subject.kind === 'campaign') {
        const existingAny = await this.prisma.discount.findFirst({
          where: {
            id: excludeDiscountId ? { not: excludeDiscountId } : undefined,
            status: 'ACTIVE',
            scope: ScopeEnum.CAMPAIGN,
            ...dateFilter,
            campaigns: { some: { campaignId: subjectId } },
          },
        });
        if (existingAny) {
          if (type === TypeEnum.PERCENTAGE) {
            throw new BadRequestException(
              `Campaign ${subjectId} already has an active discount. Only one active discount per campaign; percentage and fixed cannot both be active.`,
            );
          }
          if (
            type === TypeEnum.FIXED &&
            existingAny.type === TypeEnum.FIXED &&
            existingAny.currency === currency
          ) {
            throw new BadRequestException(
              `Campaign ${subjectId} already has an active FIXED discount for currency ${currency}. Only one active FIXED per (campaign, currency) allowed.`,
            );
          }
          if (
            type === TypeEnum.FIXED &&
            existingAny.type === TypeEnum.PERCENTAGE
          ) {
            throw new BadRequestException(
              `Campaign ${subjectId} already has an active percentage discount. Percentage and fixed cannot both be active for the same subject.`,
            );
          }
        }
      }
      if (subject.kind === 'product') {
        const existingAny = await this.prisma.discount.findFirst({
          where: {
            id: excludeDiscountId ? { not: excludeDiscountId } : undefined,
            status: 'ACTIVE',
            scope: ScopeEnum.PRODUCT,
            ...dateFilter,
            products: { some: { productId: subjectId } },
          },
        });
        if (existingAny) {
          if (type === TypeEnum.PERCENTAGE) {
            throw new BadRequestException(
              `Product ${subjectId} already has an active discount. Only one active discount per product.`,
            );
          }
          if (
            type === TypeEnum.FIXED &&
            existingAny.type === TypeEnum.FIXED &&
            existingAny.currency === currency
          ) {
            throw new BadRequestException(
              `Product ${subjectId} already has an active FIXED discount for currency ${currency}.`,
            );
          }
          if (
            type === TypeEnum.FIXED &&
            existingAny.type === TypeEnum.PERCENTAGE
          ) {
            throw new BadRequestException(
              `Product ${subjectId} already has an active percentage discount. Percentage and fixed cannot both be active.`,
            );
          }
        }
      }
      if (subject.kind === 'variant') {
        const existingAny = await this.prisma.discount.findFirst({
          where: {
            id: excludeDiscountId ? { not: excludeDiscountId } : undefined,
            status: 'ACTIVE',
            scope: ScopeEnum.VARIANT,
            ...dateFilter,
            variants: { some: { variantId: subjectId } },
          },
        });
        if (existingAny) {
          if (type === TypeEnum.PERCENTAGE) {
            throw new BadRequestException(
              `Variant ${subjectId} already has an active discount. Only one active discount per variant.`,
            );
          }
          if (
            type === TypeEnum.FIXED &&
            existingAny.type === TypeEnum.FIXED &&
            existingAny.currency === currency
          ) {
            throw new BadRequestException(
              `Variant ${subjectId} already has an active FIXED discount for currency ${currency}.`,
            );
          }
          if (
            type === TypeEnum.FIXED &&
            existingAny.type === TypeEnum.PERCENTAGE
          ) {
            throw new BadRequestException(
              `Variant ${subjectId} already has an active percentage discount. Percentage and fixed cannot both be active.`,
            );
          }
        }
      }
    }
  }

  async findAll() {
    return this.prisma.discount.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        campaigns: {
          include: {
            campaign: { select: { id: true, title: true, slug: true } },
          },
        },
        products: {
          include: {
            product: { select: { id: true, name: true, slug: true } },
          },
        },
        variants: {
          include: { variant: { select: { id: true, name: true, sku: true } } },
        },
      },
    });
  }

  /** TTW-346: one page of the admin list (same item shape as `findAll`, newest first). */
  async findPage(query: { page?: number; limit?: number }) {
    const limit = Math.min(
      Math.max(Math.trunc(query.limit ?? 10) || 10, 1),
      50,
    );
    const page = Math.max(Math.trunc(query.page ?? 1) || 1, 1);
    const [items, total] = await Promise.all([
      this.prisma.discount.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          campaigns: {
            include: {
              campaign: { select: { id: true, title: true, slug: true } },
            },
          },
          products: {
            include: {
              product: { select: { id: true, name: true, slug: true } },
            },
          },
          variants: {
            include: {
              variant: { select: { id: true, name: true, sku: true } },
            },
          },
        },
      }),
      this.prisma.discount.count(),
    ]);
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(Math.ceil(total / limit), 1),
    };
  }

  async findOne(
    id: string,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const discount = await client.discount.findUnique({
      where: { id },
      include: {
        campaigns: {
          include: {
            campaign: { select: { id: true, title: true, slug: true } },
          },
        },
        products: {
          include: {
            product: { select: { id: true, name: true, slug: true } },
          },
        },
        variants: {
          include: { variant: { select: { id: true, name: true, sku: true } } },
        },
      },
    });
    if (!discount) {
      throw new NotFoundException('Discount not found');
    }
    return discount;
  }

  async create(data: {
    code?: string;
    type: DiscountType;
    scope: DiscountScope;
    status?: DiscountStatus;
    valuePercent?: number;
    valueAmount?: number;
    currency?: string | null;
    minOrderAmount?: number;
    startAt?: Date | null;
    endAt?: Date | null;
    maxRedemptions?: number | null;
    campaignIds?: string[];
    productIds?: string[];
    variantIds?: string[];
  }) {
    const campaignIds = data.campaignIds ?? [];
    const productIds = data.productIds ?? [];
    const variantIds = data.variantIds ?? [];
    const status = (data.status as DiscountStatus) ?? 'ACTIVE';

    await this.validateActiveDiscountRules({
      type: data.type,
      scope: data.scope,
      currency: data.currency ?? null,
      campaignIds,
      productIds,
      variantIds,
      status,
    });

    return this.prisma.$transaction(async (tx) => {
      const discount = await tx.discount.create({
        data: {
          code: data.code,
          type: data.type,
          scope: data.scope,
          status: status as 'ACTIVE' | 'INACTIVE',
          valuePercent: data.valuePercent,
          valueAmount: data.valueAmount,
          currency: data.currency as 'NGN' | undefined,
          minOrderAmount: data.minOrderAmount,
          startAt: data.startAt ?? undefined,
          endAt: data.endAt ?? undefined,
          maxRedemptions: data.maxRedemptions ?? undefined,
        },
      });
      for (const campaignId of campaignIds) {
        await tx.discountCampaign.create({
          data: { discountId: discount.id, campaignId },
        });
      }
      for (const productId of productIds) {
        await tx.discountProduct.create({
          data: { discountId: discount.id, productId },
        });
      }
      for (const variantId of variantIds) {
        await tx.discountVariant.create({
          data: { discountId: discount.id, variantId },
        });
      }
      await this.syncActiveLocks(tx, {
        discountId: discount.id,
        type: data.type,
        scope: data.scope,
        status,
        currency: data.currency ?? null,
        campaignIds,
        productIds,
        variantIds,
      });
      // TTW-331: the entry is part of the creation; `after` is the row read back.
      const created = await tx.discount.findUniqueOrThrow({
        where: { id: discount.id },
        include: { campaigns: true, products: true, variants: true },
      });
      const after = discountSnapshot(created);
      await this.audit.logStrict(
        {
          eventName: 'discount.create',
          action: AuditAction.CREATE,
          entityType: 'Discount',
          entityId: discount.id,
          before: null,
          after,
          metadata: changeMetadata(null, after),
        },
        tx,
      );
      return this.findOne(discount.id, tx);
    });
  }

  async update(
    id: string,
    data: {
      code?: string | null;
      status?: DiscountStatus;
      valuePercent?: number;
      valueAmount?: number;
      currency?: string | null;
      minOrderAmount?: number | null;
      startAt?: Date | null;
      endAt?: Date | null;
      maxRedemptions?: number | null;
      campaignIds?: string[];
      productIds?: string[];
      variantIds?: string[];
    },
  ) {
    const existing = await this.prisma.discount.findUnique({
      where: { id },
      include: { campaigns: true, products: true, variants: true },
    });
    if (!existing) {
      throw new NotFoundException('Discount not found');
    }

    const campaignIds =
      data.campaignIds ?? existing.campaigns.map((c) => c.campaignId);
    const productIds =
      data.productIds ?? existing.products.map((p) => p.productId);
    const variantIds =
      data.variantIds ?? existing.variants.map((v) => v.variantId);

    const status = (data.status as DiscountStatus) ?? existing.status;
    const currency = data.currency ?? existing.currency;

    if (
      existing.type === TypeEnum.FIXED &&
      status === 'ACTIVE' &&
      (currency == null || currency === '')
    ) {
      throw new BadRequestException(
        'Currency is required for FIXED discounts.',
      );
    }

    await this.validateActiveDiscountRules({
      excludeDiscountId: id,
      type: existing.type,
      scope: existing.scope,
      currency: currency ?? null,
      campaignIds,
      productIds,
      variantIds,
      status: status,
    });

    return this.prisma.$transaction(async (tx) => {
      // TTW-331: one lock per discount, then re-read the row and its scope lists inside the
      // transaction and redo the merge there, so a concurrent edit is neither overwritten nor
      // recorded with a wrong `before`.
      await lockForAudit(tx, 'discount', id);
      const current = await tx.discount.findUnique({
        where: { id },
        include: { campaigns: true, products: true, variants: true },
      });
      if (!current) {
        throw new NotFoundException('Discount not found');
      }
      const before = discountSnapshot(current);
      const mergedCampaignIds = data.campaignIds ?? before.campaignIds;
      const mergedProductIds = data.productIds ?? before.productIds;
      const mergedVariantIds = data.variantIds ?? before.variantIds;
      const mergedStatus = (data.status as DiscountStatus) ?? current.status;
      const mergedCurrency = (data.currency ??
        current.currency) as typeof current.currency;
      const target: DiscountSnapshot = {
        code: data.code !== undefined ? data.code : before.code,
        type: before.type,
        scope: before.scope,
        status: mergedStatus,
        valuePercent:
          data.valuePercent !== undefined
            ? data.valuePercent
            : before.valuePercent,
        valueAmount:
          data.valueAmount !== undefined
            ? money(data.valueAmount)
            : before.valueAmount,
        currency: mergedCurrency,
        minOrderAmount:
          data.minOrderAmount !== undefined
            ? money(data.minOrderAmount)
            : before.minOrderAmount,
        startAt:
          data.startAt !== undefined
            ? (data.startAt?.toISOString() ?? null)
            : before.startAt,
        endAt:
          data.endAt !== undefined
            ? (data.endAt?.toISOString() ?? null)
            : before.endAt,
        maxRedemptions:
          data.maxRedemptions !== undefined
            ? data.maxRedemptions
            : before.maxRedemptions,
        campaignIds: [...mergedCampaignIds].sort(),
        productIds: [...mergedProductIds].sort(),
        variantIds: [...mergedVariantIds].sort(),
      };
      if (!snapshotChanged(before, target)) {
        // Same values re-sent by a form: no write, no entry.
        return this.findOne(id, tx);
      }

      await tx.discount.update({
        where: { id },
        data: {
          code: data.code,
          status: data.status as 'ACTIVE' | 'INACTIVE' | undefined,
          valuePercent: data.valuePercent,
          valueAmount: data.valueAmount,
          currency: data.currency as 'NGN' | undefined,
          minOrderAmount: data.minOrderAmount,
          startAt: data.startAt,
          endAt: data.endAt,
          maxRedemptions: data.maxRedemptions,
        },
      });
      await tx.discountCampaign.deleteMany({ where: { discountId: id } });
      await tx.discountProduct.deleteMany({ where: { discountId: id } });
      await tx.discountVariant.deleteMany({ where: { discountId: id } });
      for (const campaignId of mergedCampaignIds) {
        await tx.discountCampaign.create({
          data: { discountId: id, campaignId },
        });
      }
      for (const productId of mergedProductIds) {
        await tx.discountProduct.create({
          data: { discountId: id, productId },
        });
      }
      for (const variantId of mergedVariantIds) {
        await tx.discountVariant.create({
          data: { discountId: id, variantId },
        });
      }
      await this.syncActiveLocks(tx, {
        discountId: id,
        type: current.type,
        scope: current.scope,
        status: mergedStatus,
        currency: mergedCurrency ?? null,
        campaignIds: mergedCampaignIds,
        productIds: mergedProductIds,
        variantIds: mergedVariantIds,
      });
      const updated = await tx.discount.findUniqueOrThrow({
        where: { id },
        include: { campaigns: true, products: true, variants: true },
      });
      const after = discountSnapshot(updated);
      const fields = changeMetadata(before, after).changedFields as string[];
      const statusOnly = fields.length === 1 && fields[0] === 'status';
      await this.audit.logStrict(
        {
          eventName: statusOnly ? 'discount.status_change' : 'discount.update',
          action: statusOnly ? AuditAction.STATUS_CHANGE : AuditAction.UPDATE,
          entityType: 'Discount',
          entityId: id,
          before,
          after,
          metadata: changeMetadata(before, after),
        },
        tx,
      );
      return this.findOne(id, tx);
    });
  }

  private async syncActiveLocks(
    tx: Prisma.TransactionClient,
    input: {
      discountId: string;
      type: DiscountType;
      scope: DiscountScope;
      status: DiscountStatus;
      currency: string | null;
      campaignIds: string[];
      productIds: string[];
      variantIds: string[];
    },
  ): Promise<void> {
    await tx.discountActiveLock.deleteMany({
      where: { discountId: input.discountId },
    });
    if (input.status !== 'ACTIVE') {
      return;
    }
    const subjects = this.getSubjects({
      scope: input.scope,
      campaignIds: input.campaignIds,
      productIds: input.productIds,
      variantIds: input.variantIds,
    });
    const currencyKey =
      input.type === TypeEnum.PERCENTAGE
        ? '*'
        : (input.currency ?? '').toUpperCase();
    if (input.type === TypeEnum.FIXED && !currencyKey) {
      throw new BadRequestException(
        'Currency is required for FIXED discounts.',
      );
    }
    for (const subject of subjects) {
      const subjectKind =
        subject.kind === 'sitewide' ? 'SITEWIDE' : subject.kind.toUpperCase();
      const subjectId = subject.id ?? '';
      try {
        await tx.discountActiveLock.create({
          data: {
            discountId: input.discountId,
            subjectKind,
            subjectId,
            currencyKey,
          },
        });
      } catch (err: unknown) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          throw new BadRequestException(
            `Another active discount already locks subject ${subjectKind}:${subjectId || 'sitewide'} (${currencyKey}).`,
          );
        }
        const message = err instanceof Error ? err.message : String(err);
        if (/conflicts with active/i.test(message)) {
          throw new BadRequestException(message);
        }
        throw err;
      }
    }
  }
}
