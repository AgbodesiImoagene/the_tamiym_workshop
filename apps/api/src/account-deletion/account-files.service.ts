import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import {
  MediaAssetStatus,
  MediaVisibility,
  OrderStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { S3Service } from '../storage/s3.service';
import { designThumbnailKey } from '../designs/design-thumbnail';

/** An order that was paid at some point, refunded or not. */
const PAID_ONCE: OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.PROCESSING,
  OrderStatus.FULFILLED,
  OrderStatus.DELIVERED,
  OrderStatus.PARTIALLY_REFUNDED,
  OrderStatus.REFUNDED,
];

/**
 * TTW-342: removes the stored files of an erased account that nothing else needs. Kept: designs
 * named by an order or by a campaign that sold, and uploads named by an order's frozen design,
 * by a design that stays, or used as a product picture.
 *
 * Safe to run again: the list is read from the database each time, a key already gone counts
 * as deleted, and a row changes only after its storage delete succeeded.
 */
@Injectable()
export class AccountFilesService {
  private readonly logger = new Logger(AccountFilesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3Service,
  ) {}

  /** @returns how many deletions failed; zero means no purgeable file is left. */
  async purge(userId: string, avatarKey: string | null): Promise<number> {
    let failed = 0;
    const attempt = async (what: string, run: () => Promise<unknown>) => {
      try {
        await run();
      } catch {
        failed += 1;
        // Ids only: never a key or a link.
        this.logger.error(`Storage delete failed for ${what}`);
      }
    };

    if (avatarKey) {
      await attempt(`the avatar of ${userId}`, () =>
        this.s3.deletePrivateObject(avatarKey),
      );
    }

    const erasable = await this.erasableDesignIds(userId);
    for (const id of erasable) {
      await attempt(`design ${id}`, async () => {
        await this.s3.deletePrivateObject(designThumbnailKey(id));
        await this.prisma.$transaction([
          this.prisma.campaignProduct.updateMany({
            where: { designId: id },
            data: { designId: null },
          }),
          this.prisma.design.deleteMany({
            where: { id, orderItems: { none: {} } },
          }),
        ]);
      });
    }

    for (const asset of await this.erasableAssets(userId, erasable)) {
      await attempt(`asset ${asset.id}`, () => this.purgeAsset(asset));
    }
    return failed;
  }

  private async erasableDesignIds(userId: string): Promise<string[]> {
    const designs = await this.prisma.design.findMany({
      where: { userId, orderItems: { none: {} } },
      select: {
        id: true,
        campaignId: true,
        campaignProducts: { select: { campaignId: true } },
      },
    });
    const campaignsOf = (design: (typeof designs)[number]) => [
      ...(design.campaignId ? [design.campaignId] : []),
      ...design.campaignProducts.map((product) => product.campaignId),
    ];
    const sold = await this.prisma.campaign.findMany({
      where: {
        id: { in: designs.flatMap(campaignsOf) },
        OR: [
          { orders: { some: { status: { in: PAID_ONCE } } } },
          { orderItems: { some: { order: { status: { in: PAID_ONCE } } } } },
        ],
      },
      select: { id: true },
    });
    const soldIds = new Set(sold.map((campaign) => campaign.id));
    return designs
      .filter((design) => !campaignsOf(design).some((id) => soldIds.has(id)))
      .map((design) => design.id);
  }

  private async erasableAssets(userId: string, erasableDesigns: string[]) {
    // A frozen or saved design names an upload by id inside its JSON document.
    const named = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT da."id" FROM "design_assets" da
      WHERE da."ownerUserId" = ${userId}
        AND (
          EXISTS (
            SELECT 1 FROM "order_items" oi
            WHERE strpos(oi."designSnapshot"::text, da."id") > 0
          )
          OR EXISTS (
            SELECT 1 FROM "designs" d
            WHERE strpos(d."designData"::text, da."id") > 0
              ${
                erasableDesigns.length > 0
                  ? Prisma.sql`AND d."id" NOT IN (${Prisma.join(erasableDesigns)})`
                  : Prisma.empty
              }
          )
        )
    `;
    const rows = await this.prisma.mediaAsset.findMany({
      where: {
        designAssets: {
          some: { ownerUserId: userId },
          every: { ownerUserId: userId },
          none: { id: { in: named.map((row) => row.id) } },
        },
        productImages: { none: {} },
        OR: [{ originalKey: { not: null } }, { derivatives: { some: {} } }],
      },
      select: {
        id: true,
        visibility: true,
        originalKey: true,
        derivatives: { select: { key: true } },
      },
    });
    return rows;
  }

  private async purgeAsset(asset: {
    id: string;
    visibility: MediaVisibility;
    originalKey: string | null;
    derivatives: { key: string }[];
  }): Promise<void> {
    const keys = new Set(asset.derivatives.map((d) => d.key));
    if (asset.originalKey) keys.add(asset.originalKey);
    for (const key of keys) {
      if (asset.visibility === MediaVisibility.PRIVATE) {
        await this.s3.deletePrivateObject(key);
      } else {
        await this.s3.deleteObject(key);
      }
    }
    await this.prisma.$transaction([
      this.prisma.mediaDerivative.deleteMany({ where: { assetId: asset.id } }),
      this.prisma.mediaAsset.update({
        where: { id: asset.id },
        data: {
          originalKey: null,
          originalUrl: null,
          sourceUrl: null,
          status: MediaAssetStatus.FAILED,
          errorMessage: 'File deleted with the account',
        },
      }),
    ]);
  }
}
