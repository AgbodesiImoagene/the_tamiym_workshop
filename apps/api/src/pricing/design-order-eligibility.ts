import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ModerationStatus } from '../generated/prisma/enums';
import type { PrismaService } from '../prisma/prisma.service';
import { hasUnliftedRejection } from '../moderation/design-review';
import { variantNotFound } from './product-orderability';

type DesignReader = Pick<
  PrismaService,
  'design' | 'productVariant' | 'moderationDecision'
>;

type ModerationReader = Pick<PrismaService, 'moderationDecision'>;

/**
 * Why moderation forbids ordering a design, or null. Rejected (TTW-239), or rejected and not
 * approved by a person since, its copies included (TTW-286).
 */
async function moderationRefusal(
  status: ModerationStatus,
  unliftedRejection: () => Promise<boolean>,
) {
  if (status === ModerationStatus.REJECTED) {
    return {
      code: 'DESIGN_REJECTED',
      message: 'This design was rejected by moderation and cannot be ordered',
    };
  }
  if (status !== ModerationStatus.APPROVED && (await unliftedRejection())) {
    return {
      code: 'DESIGN_REJECTED',
      message:
        'This design was rejected by moderation. It cannot be ordered until its changes are approved',
    };
  }
  return null;
}

/**
 * TTW-286: the moderation part of the rule alone, for campaign quotes and orders, where the
 * buyer does not own the design. Call it for designs already known to be on sale to the
 * caller: its answer tells that a design was rejected.
 */
export async function assertDesignsNotRejected(
  prisma: ModerationReader & Pick<PrismaService, 'design'>,
  designIds: Array<string | null | undefined>,
): Promise<void> {
  for (const id of new Set(designIds)) {
    if (!id) continue;
    const design = await prisma.design.findUnique({
      where: { id },
      select: { moderationStatus: true },
    });
    if (!design) continue;
    const refusal = await moderationRefusal(design.moderationStatus, () =>
      hasUnliftedRejection(prisma, id),
    );
    if (refusal) throw new BadRequestException(refusal);
  }
}

/**
 * TTW-239: the one rule for "this user may quote or order this design on this variant".
 * Used by the standard quote and by order creation, so they refuse the same designs with
 * the same status and code. Per line that carries a design, in this order:
 *
 * 1. the design exists (400);
 * 2. it belongs to the caller (403), checked before anything else about it is revealed;
 * 3. the variant exists (400);
 * 4. the design is for the variant's product (400);
 * 5. a moderator did not reject it (400, code `DESIGN_REJECTED`);
 * 6. nor was it, or the design it copies, rejected without a person approving it since
 *    (same code, TTW-286).
 *
 * PENDING, FLAGGED and APPROVED designs otherwise pass: neither a quote nor an order waits
 * for moderation (client answer Q28). Campaign quotes and orders apply rules 5 and 6 through
 * `assertDesignsNotRejected`.
 */
export async function assertDesignsOrderableBy(
  prisma: DesignReader,
  userId: string,
  items: Array<{ variantId: string; designId?: string | null }>,
): Promise<void> {
  // A cart often holds the same design in several sizes: read each design and each
  // variant once per call, not once per line.
  const designs = new Map<string, ReturnType<typeof readDesign>>();
  const variants = new Map<string, ReturnType<typeof readVariant>>();
  const rejections = new Map<string, Promise<boolean>>();
  const readRejection = (id: string) => hasUnliftedRejection(prisma, id);
  const readDesign = (id: string) =>
    prisma.design.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        productId: true,
        moderationStatus: true,
      },
    });
  const readVariant = (id: string) =>
    prisma.productVariant.findUnique({
      where: { id },
      select: { productId: true },
    });
  const once = <T>(
    cache: Map<string, T>,
    id: string,
    read: (id: string) => T,
  ) => {
    let value = cache.get(id);
    if (value === undefined) {
      value = read(id);
      cache.set(id, value);
    }
    return value;
  };

  for (const item of items) {
    if (!item.designId) continue;
    const [design, variant] = await Promise.all([
      once(designs, item.designId, readDesign),
      once(variants, item.variantId, readVariant),
    ]);
    if (!design) {
      throw new BadRequestException(`Design ${item.designId} not found`);
    }
    if (design.userId !== userId) {
      throw new ForbiddenException(
        'Access denied: design does not belong to you',
      );
    }
    if (!variant) {
      throw variantNotFound(item.variantId);
    }
    if (design.productId !== variant.productId) {
      throw new BadRequestException(
        `Design does not belong to the same product as variant ${item.variantId}`,
      );
    }
    const designId = item.designId;
    const refusal = await moderationRefusal(design.moderationStatus, () =>
      once(rejections, designId, readRejection),
    );
    if (refusal) throw new BadRequestException(refusal);
  }
}
