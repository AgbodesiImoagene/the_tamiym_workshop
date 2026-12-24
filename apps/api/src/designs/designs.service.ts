import {
  ADMIN_OPTIONS_LIMIT,
  warnIfOptionsTruncated,
  paginate,
  type PageQueryDto,
} from '../common/pagination';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { ModerationService } from '../moderation/moderation.service';
import {
  aiScreeningOffResult,
  isAiScreeningEnabled,
} from '../moderation/ai-screening';
import { ModerationDecisionService } from '../moderation/moderation-decision.service';
import {
  MediaAssetStatus,
  ModerationActorKind,
  ModerationStatus,
  ModerationSubjectType,
  UserRole,
  UserStatus,
} from '../generated/prisma/enums';
import {
  aiReasonCodesForOutcome,
  hashRevision,
  isAdverseOutcome,
  MODERATION_REASON,
  normalizeOwnerReason,
  OWNER_REASON_MAX_CHARS,
} from '../moderation/moderation.constants';
import { S3Service } from '../storage/s3.service';
import {
  isLocalEnvironment,
  LOCAL_API_PUBLIC_URL,
} from '../config/env-validation';
import {
  DESIGN_CONTENT_ERROR,
  inspectDesignContent,
} from './design-content.validator';
import { printableTextsOf } from '../orders/order-item-design-snapshot';
import { sameDocument } from './design-content-compare';
import {
  decisionAfterSave,
  stricterStatus,
  type Screening,
} from './design-review-decision';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import { identifyImageBuffer } from '../media/image-identify';
import {
  faceFingerprintOf,
  hasFaceArtwork,
} from '../orders/order-item-design-snapshot';
import {
  PRINT_FILE_CONTENT_TYPE,
  PRINT_FILE_MAX_SIDE,
  PRINT_FILE_VIEW_KEY,
  printFileKey,
} from './design-print-file';
import { MEDIA_SHARP_LIMIT_INPUT_PIXELS } from '../media/media.constants';
import {
  DESIGN_THUMBNAIL_CONTENT_TYPE,
  designThumbnailKey,
  designThumbnailPath,
} from './design-thumbnail';
import { CreateDesignDto } from './dto/create-design.dto';
import { UpdateDesignDto } from './dto/update-design.dto';
import { AdminNotifyService } from '../admin-notifications/admin-notify.service';
import {
  ADMIN_NOTIF_DESIGN_MODERATION_UPDATED,
  ADMIN_NOTIF_DESIGN_SUBMITTED,
} from '../admin-notifications/admin-notification-events';
import {
  DESIGN_SHARE_ALLOWED_TTL_DAYS,
  DESIGN_SHARE_DEFAULT_TTL_DAYS,
  DESIGN_SHARE_POLICY_VERSION,
  DESIGN_SHARE_PUBLIC_ORIGIN_ENV,
} from './design-share.constants';
import {
  hashDesignShareToken,
  mintDesignShareToken,
} from './design-share.crypto';
import { isShareLinkOpen, isShareTokenShape } from './design-share.policy';

type DesignDataViews = Record<
  string,
  {
    productViewId?: string;
    fabricJson?: { objects?: unknown[] };
    isUsed?: boolean;
    layerCount?: number;
  }
>;

/** The save found the document changed by someone else since it was read. */
const CHANGED_DURING_SAVE: Screening = {
  moderationStatus: ModerationStatus.PENDING,
  moderationNotes: 'The design changed while it was being saved',
  maxScore: 0,
};

@Injectable()
export class DesignsService {
  private readonly logger = new Logger(DesignsService.name);

  constructor(
    private prisma: PrismaService,
    private moderationService: ModerationService,
    private moderationDecisions: ModerationDecisionService,
    private s3: S3Service,
    private adminNotify: AdminNotifyService,
    private config: ConfigService,
  ) {}

  /**
   * Validate designData is a non-null object (optional: version, views).
   * Also enforces a maximum serialised size to prevent oversized JSON from
   * reaching the database or processing pipeline.
   */
  private validateDesignData(
    designData: unknown,
  ): designData is Record<string, unknown> {
    if (
      designData === null ||
      typeof designData !== 'object' ||
      Array.isArray(designData)
    ) {
      return false;
    }
    // Guard against excessively large payloads (>= 2 MB serialised)
    const serialised = JSON.stringify(designData);
    if (serialised.length > 2_000_000) {
      throw new BadRequestException({
        statusCode: 400,
        code: DESIGN_CONTENT_ERROR.TOO_LARGE,
        message: 'designData exceeds the maximum allowed size (2 MB)',
      });
    }
    return true;
  }

  /**
   * Public base URL of this API. Deployments must set it (`validateEnv`); only a developer
   * machine or a test run falls back to the local address the app uses by default.
   */
  private apiPublicUrl(): string | undefined {
    const configured = this.config.get<string>('API_PUBLIC_URL');
    if (configured) return configured;
    return isLocalEnvironment() ? LOCAL_API_PUBLIC_URL : undefined;
  }

  /**
   * Refuse a design whose content is not what the editor produces (TTW-100): see
   * `design-content.validator.ts` for the allowlist. Every image must be a READY upload of
   * the design owner. An asset of someone else and an unknown one get the same answer, so
   * the endpoint cannot be used to probe which ids exist.
   */
  private async assertDesignContent(
    ownerUserId: string,
    designData: Record<string, unknown>,
  ): Promise<void> {
    const result = inspectDesignContent(designData, {
      apiPublicUrl: this.apiPublicUrl(),
    });
    if (!result.ok) {
      throw new BadRequestException({
        statusCode: 400,
        code: result.code,
        message: result.message,
      });
    }
    if (result.assetIds.size === 0) return;

    const ids = [...result.assetIds];
    const assets = await this.prisma.designAsset.findMany({
      where: { id: { in: ids }, ownerUserId },
      select: {
        id: true,
        mediaAsset: { select: { status: true, moderationStatus: true } },
      },
    });
    const byId = new Map(assets.map((a) => [a.id, a.mediaAsset]));
    if (ids.some((id) => !byId.has(id))) {
      throw new BadRequestException({
        statusCode: 400,
        code: DESIGN_CONTENT_ERROR.ASSET_NOT_FOUND,
        message: 'An image of this design is not one of your uploads',
      });
    }
    if (ids.some((id) => byId.get(id)?.status !== MediaAssetStatus.READY)) {
      throw new BadRequestException({
        statusCode: 400,
        code: DESIGN_CONTENT_ERROR.ASSET_NOT_READY,
        message: 'An image of this design is not ready yet, try again shortly',
      });
    }
    // A READY image can still be waiting for, or have failed, a human decision. PENDING is
    // allowed: it is what a moderation outage leaves, and the design is moderated itself.
    const blocked: ModerationStatus[] = [
      ModerationStatus.FLAGGED,
      ModerationStatus.REJECTED,
    ];
    if (
      ids.some((id) => {
        const moderation = byId.get(id)?.moderationStatus;
        return moderation !== undefined && blocked.includes(moderation);
      })
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: DESIGN_CONTENT_ERROR.ASSET_NOT_APPROVED,
        message: 'An image of this design is waiting for a moderation decision',
      });
    }
  }

  /**
   * Sync DesignView rows from the views map in designData. Creates or updates
   * one row per view key that has a productViewId. Called after create/update.
   * Validates that each productViewId belongs to the design's product to
   * prevent cross-product IDOR / integrity issues.
   */
  async upsertDesignViews(
    designId: string,
    designData: Record<string, unknown>,
  ): Promise<void> {
    const views = designData['views'] as DesignDataViews | undefined;
    if (!views || typeof views !== 'object') return;

    const design = await this.prisma.design.findUnique({
      where: { id: designId },
      select: { productId: true },
    });
    if (!design) return;

    // Pre-load all valid view IDs for this product to avoid N queries
    const validViews = await this.prisma.productView.findMany({
      where: { productId: design.productId },
      select: { id: true },
    });
    const validViewIds = new Set(validViews.map((v) => v.id));

    for (const [, view] of Object.entries(views)) {
      const productViewId = view?.productViewId;
      if (!productViewId) continue;

      if (!validViewIds.has(productViewId)) {
        this.logger.warn(
          `Skipping DesignView upsert: productViewId=${productViewId} does not belong to product=${design.productId} (designId=${designId})`,
        );
        continue;
      }

      const isUsed = view.isUsed ?? false;
      const layerCount =
        view.layerCount ??
        (Array.isArray(view.fabricJson?.objects)
          ? view.fabricJson.objects.length
          : 0);

      await this.prisma.designView.upsert({
        where: { designId_productViewId: { designId, productViewId } },
        create: { designId, productViewId, isUsed, layerCount },
        update: { isUsed, layerCount },
      });
    }
  }

  /**
   * Run AI moderation on a design's printable texts and, when given, its thumbnail.
   * The picture is sent inline as a data URL: no link, public or signed, leaves the
   * system (TTW-099, TTW-237). Returns the status and notes to store on the Design.
   */
  private async moderateDesign(
    designData: Record<string, unknown>,
    thumbnail?: Buffer | null,
  ): Promise<{
    moderationStatus: ModerationStatus;
    moderationNotes: string;
    maxScore: number;
  }> {
    // TTW-252: while the AI screening is off, nothing leaves the system and the design
    // waits for an admin, as when the AI is unavailable.
    if (!isAiScreeningEnabled(this.config)) {
      this.logger.debug(
        'Design moderation skipped: AI screening is turned off',
      );
      const off = aiScreeningOffResult();
      return {
        moderationStatus: off.status,
        moderationNotes: off.notes,
        maxScore: off.maxScore,
      };
    }

    // TTW-287: exactly the texts the print copy of an order keeps.
    const text = printableTextsOf(designData).join(' | ') || undefined;
    const imageUrl = thumbnail
      ? `data:${DESIGN_THUMBNAIL_CONTENT_TYPE};base64,${thumbnail.toString('base64')}`
      : undefined;

    if (!text && !imageUrl) {
      // Nothing to screen — leave at PENDING for human review.
      return {
        moderationStatus: ModerationStatus.PENDING,
        moderationNotes: 'No screenable content (no text layers, no thumbnail)',
        maxScore: 0,
      };
    }

    const result = await this.moderationService.moderate({ text, imageUrl });
    this.logger.log(
      `Design moderation: status=${result.status} score=${result.maxScore.toFixed(3)}`,
    );
    return {
      moderationStatus: result.status,
      moderationNotes: result.notes,
      maxScore: result.maxScore,
    };
  }

  /**
   * Owner/customer API view: keep moderationStatus, never expose moderationNotes.
   */
  private toOwnerDesign<T extends { moderationNotes?: string | null }>(
    design: T,
  ): Omit<T, 'moderationNotes'> {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- strip internal notes
    const { moderationNotes, ...rest } = design;
    return rest;
  }

  /**
   * Create a design for the current user. Runs AI moderation immediately;
   * result is stored but does not block the save.
   */
  async create(userId: string, dto: CreateDesignDto) {
    if (!this.validateDesignData(dto.designData)) {
      throw new BadRequestException('designData must be a valid object');
    }
    await this.assertDesignContent(userId, dto.designData);
    const product = await this.prisma.product.findUnique({
      where: { id: dto.productId },
    });
    if (!product) {
      throw new BadRequestException('Product not found');
    }
    if (product.status !== 'ACTIVE') {
      throw new BadRequestException(
        'Designs can only be created for active products',
      );
    }

    const { moderationStatus, moderationNotes, maxScore } =
      await this.moderateDesign(dto.designData);

    const productInclude = {
      product: { select: { id: true, name: true, slug: true } },
    } as const;

    const created = await this.prisma.$transaction(async (tx) => {
      const design = await tx.design.create({
        data: {
          userId,
          productId: dto.productId,
          name: dto.name,
          designData: dto.designData as object,
          moderationStatus,
        },
        include: productInclude,
      });

      await this.moderationDecisions.recordAiDecisionInTx(tx, {
        subjectType: ModerationSubjectType.DESIGN,
        subjectId: design.id,
        outcome: moderationStatus,
        notes: moderationNotes,
        maxScore,
        revisionHash: hashRevision({
          designData: dto.designData,
          thumbnailUrl: null,
        }),
        reasonCodes: aiReasonCodesForOutcome(moderationStatus, moderationNotes),
        withdrawPendingAppeals: false,
      });

      return tx.design.findUniqueOrThrow({
        where: { id: design.id },
        include: productInclude,
      });
    });

    await this.upsertDesignViews(created.id, dto.designData);

    await this.adminNotify.emit(ADMIN_NOTIF_DESIGN_SUBMITTED, {
      designId: created.id,
      designName: created.name,
      productName: created.product?.name ?? '',
      userId,
      moderationStatus: created.moderationStatus,
    });

    return this.toOwnerDesign(created);
  }

  /**
   * List designs for the current user (customer).
   */
  async findAll(userId: string, query?: PageQueryDto) {
    const where = { userId };
    const page = await paginate(query, {
      count: () => this.prisma.design.count({ where }),
      findMany: ({ skip, take }) =>
        this.prisma.design.findMany({
          where,
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          skip,
          take,
          include: {
            product: { select: { id: true, name: true, slug: true } },
          },
        }),
    });
    const views = await this.moderationDecisions.ownerDesignViews(
      userId,
      page.items.map((d) => d.id),
    );
    return {
      ...page,
      items: page.items.map((d) => ({
        ...this.toOwnerDesign(d),
        moderation: views.get(d.id) ?? null,
      })),
    };
  }

  /** TTW-356: every design of the customer (capped), id and name only, for pickers. */
  async optionsFor(userId: string) {
    const rows = await this.prisma.design.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: ADMIN_OPTIONS_LIMIT,
      select: {
        id: true,
        name: true,
        productId: true,
        moderationStatus: true,
        thumbnailUrl: true,
      },
    });
    warnIfOptionsTruncated(this.logger, 'GET /designs/options', rows);
    return rows;
  }

  /**
   * Get a single design by ID (customer, own only).
   */
  async findOne(userId: string, id: string) {
    const design = await this.prisma.design.findUnique({
      where: { id },
      include: {
        product: { select: { id: true, name: true, slug: true } },
      },
    });
    if (!design) {
      throw new NotFoundException('Design not found');
    }
    if (design.userId !== userId) {
      throw new ForbiddenException('Access denied');
    }
    return this.toOwnerDesign(design);
  }

  /** TTW-393: `findOne` for the owner's own screens, with the verdict and appeal state. */
  async findOneWithModeration(userId: string, id: string) {
    const design = await this.findOne(userId, id);
    const views = await this.moderationDecisions.ownerDesignViews(userId, [id]);
    return { ...design, moderation: views.get(id) ?? null };
  }

  /**
   * Get a single design for admin review — no ownership check.
   * Includes owner, product, and all design views.
   */
  async adminFindOne(id: string) {
    const design = await this.prisma.design.findUnique({
      where: { id },
      include: {
        user: {
          select: { id: true, email: true, firstName: true, lastName: true },
        },
        product: { select: { id: true, name: true, slug: true } },
        views: {
          select: {
            id: true,
            productViewId: true,
            isUsed: true,
            layerCount: true,
          },
        },
      },
    });
    if (!design) {
      throw new NotFoundException('Design not found');
    }
    return design;
  }

  /**
   * Update a design (customer, own only). Re-runs AI moderation if designData
   * changes. The thumbnail is never set here: only `uploadThumbnail` writes it (TTW-237).
   */
  async update(userId: string, id: string, dto: UpdateDesignDto) {
    const existing = await this.findOne(userId, id);
    if (
      dto.designData !== undefined &&
      !this.validateDesignData(dto.designData)
    ) {
      throw new BadRequestException('designData must be a valid object');
    }
    if (dto.designData !== undefined) {
      await this.assertDesignContent(userId, dto.designData);
    }

    const contentChanged = dto.designData !== undefined;

    const productInclude = {
      product: { select: { id: true, name: true, slug: true } },
    } as const;

    if (contentChanged) {
      const newData = dto.designData as Record<string, unknown>;
      // TTW-286: screening happens outside the transaction (it calls the AI), the decision
      // inside it, against the design as it is by then.
      const asRead = {
        status: existing.moderationStatus,
        humanDecisionId:
          await this.moderationDecisions.latestHumanDesignDecisionId(id),
      };
      const screening = sameDocument(existing.designData, newData)
        ? null
        : await this.moderateDesign(newData);

      const updated = await this.prisma.$transaction(async (tx) => {
        const current = await this.moderationDecisions.lockDesignReviewInTx(
          tx,
          id,
        );
        if (!current) throw new NotFoundException('Design not found');

        await tx.design.update({
          where: { id },
          data: {
            ...(dto.name && { name: dto.name }),
            designData: newData as object,
          },
        });

        const decision = decisionAfterSave(
          asRead,
          current,
          newData,
          screening ?? CHANGED_DURING_SAVE,
        );
        if (decision) {
          await this.moderationDecisions.recordAiDecisionInTx(tx, {
            subjectType: ModerationSubjectType.DESIGN,
            subjectId: id,
            ...decision,
            revisionHash: hashRevision({
              designData: newData,
              thumbnailUrl: current.thumbnailUrl,
            }),
            withdrawPendingAppeals: true,
          });
        }

        return tx.design.findUniqueOrThrow({
          where: { id },
          include: productInclude,
        });
      });

      if (dto.designData !== undefined) {
        await this.upsertDesignViews(id, dto.designData);
      }

      return this.toOwnerDesign(updated);
    }

    const updated = await this.prisma.design.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
      },
      include: productInclude,
    });

    return this.toOwnerDesign(updated);
  }

  /**
   * Delete a design (customer, own only).
   */
  async remove(userId: string, id: string) {
    await this.findOne(userId, id);
    return this.prisma.design.delete({ where: { id } });
  }

  /**
   * List designs by moderation status (admin). Includes user and product info.
   */
  async findAllByModerationStatus(query: {
    page?: number;
    limit?: number;
    status?: ModerationStatus;
  }) {
    const where = query.status ? { moderationStatus: query.status } : {};
    return paginate(query, {
      count: () => this.prisma.design.count({ where }),
      findMany: ({ skip, take }) =>
        this.prisma.design.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip,
          take,
          include: {
            user: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
              },
            },
            product: { select: { id: true, name: true, slug: true } },
          },
        }),
    });
  }

  /**
   * Update moderation status (admin). Accepts APPROVED, REJECTED, or FLAGGED.
   * Notes are stored for audit purposes.
   */
  async updateModeration(
    id: string,
    status: ModerationStatus,
    notes?: string | null,
    actorUserId?: string,
    reasonForOwner?: string,
  ) {
    const design = await this.prisma.design.findUnique({ where: { id } });
    if (!design) {
      throw new NotFoundException('Design not found');
    }
    if (
      status !== ModerationStatus.APPROVED &&
      status !== ModerationStatus.REJECTED &&
      status !== ModerationStatus.FLAGGED
    ) {
      throw new BadRequestException(
        'status must be APPROVED, REJECTED, or FLAGGED',
      );
    }

    // TTW-394: the reason the owner reads. Only a rejection has one; text that is blank or not
    // safe to show a customer is refused, never replaced silently.
    let customerExplanation: string | undefined;
    if (reasonForOwner !== undefined) {
      if (status !== ModerationStatus.REJECTED) {
        throw new BadRequestException(
          'reasonForOwner can only be sent when rejecting a design',
        );
      }
      const normalized = normalizeOwnerReason(reasonForOwner);
      if (!normalized) {
        throw new BadRequestException(
          `reasonForOwner must be plain wording for the owner (at most ${OWNER_REASON_MAX_CHARS} characters, no scores, decimal numbers or category labels)`,
        );
      }
      customerExplanation = normalized;
    }

    await this.moderationDecisions.recordAdminDecision({
      subjectType: ModerationSubjectType.DESIGN,
      subjectId: id,
      outcome: status,
      actorUserId: actorUserId ?? null,
      customerExplanation,
      notes, // undefined keeps the stored notes (TTW-391)
      revisionHash: hashRevision({
        designData: design.designData,
        thumbnailUrl: design.thumbnailUrl,
      }),
      withdrawPendingAppeals: true,
    });

    const updated = await this.prisma.design.findUniqueOrThrow({
      where: { id },
      include: {
        user: { select: { id: true, email: true } },
        product: { select: { id: true, name: true, slug: true } },
      },
    });

    await this.adminNotify.emit(ADMIN_NOTIF_DESIGN_MODERATION_UPDATED, {
      designId: id,
      status,
      designName: updated.name,
      productName: updated.product?.name ?? '',
      ownerEmail: updated.user?.email ?? '',
      notes: notes ?? '',
    });

    return updated;
  }

  /**
   * Which faces of a design hold artwork, and whether each already has a print file drawn from
   * exactly what is saved (TTW-387). The customer app reads it before an order, to draw and
   * send only the files that are missing or out of date.
   */
  async printFileStatus(
    userId: string,
    id: string,
  ): Promise<{ faces: Array<{ viewKey: string; current: boolean }> }> {
    const design = await this.findOne(userId, id);
    const [views, files] = await Promise.all([
      this.prisma.productView.findMany({
        where: { productId: design.productId },
        orderBy: { sortOrder: 'asc' },
        select: {
          key: true,
          printAreas: {
            select: { x: true, y: true, width: true, height: true },
            take: 1,
          },
        },
      }),
      this.prisma.designPrintFile.findMany({
        where: { designId: id },
        select: { viewKey: true, fingerprint: true },
      }),
    ]);
    const stored = new Map(files.map((file) => [file.viewKey, file]));
    return {
      faces: views
        // A face with no print area has no print file: the app cannot crop one.
        .filter(
          (view) =>
            view.printAreas.length > 0 &&
            hasFaceArtwork(design.designData, view.key),
        )
        .map((view) => ({
          viewKey: view.key,
          current:
            !!stored.get(view.key)?.fingerprint &&
            stored.get(view.key)?.fingerprint ===
              faceFingerprintOf(
                design.designData,
                view.key,
                view.printAreas[0] ?? null,
              ),
        })),
    };
  }

  /**
   * Store the print file of one face of a design (TTW-384): only the design, cropped to the
   * print area, on a transparent PNG. The bytes decide what it is (the client's content type
   * is a hint), it is re-encoded (which drops any metadata) and written to the PRIVATE bucket
   * under its own hash, then the row of the face points to it. The object is written first,
   * so no row ever points to a missing file.
   *
   * - `designUpdatedAt` is the save of the design the picture was drawn from. A newer save
   *   answers 409, so a picture is never filed under a design it does not show.
   * - The picture is moderated from its bytes, like a thumbnail: it can only tighten the
   *   status of the design, never lift it, and a rejected picture is not stored.
   * - The row records a fingerprint of the face (layers and print area): an order freezes the
   *   file only while it still matches.
   */
  async uploadPrintFile(
    userId: string,
    id: string,
    viewKey: string,
    file: { buffer: Buffer; mimetype: string },
    designUpdatedAt: string,
  ): Promise<{ viewKey: string; width: number; height: number }> {
    const design = await this.findOne(userId, id);

    if (!PRINT_FILE_VIEW_KEY.test(viewKey)) {
      throw new BadRequestException('Unknown face');
    }
    if (!designUpdatedAt) {
      throw new BadRequestException('designUpdatedAt is required');
    }
    if (new Date(designUpdatedAt).getTime() !== design.updatedAt.getTime()) {
      throw new ConflictException(
        'The design was saved again since this file was drawn',
      );
    }
    const faces = await this.prisma.productView.findMany({
      where: { productId: design.productId, key: viewKey },
      select: {
        id: true,
        printAreas: {
          select: { x: true, y: true, width: true, height: true },
          take: 1,
        },
      },
      take: 1,
    });
    if (faces.length === 0) {
      throw new BadRequestException('Unknown face');
    }
    const fingerprint = faceFingerprintOf(
      design.designData,
      viewKey,
      faces[0].printAreas[0] ?? null,
    );

    let png: Buffer;
    let width: number;
    let height: number;
    try {
      const identified = await identifyImageBuffer(file.buffer);
      if (identified.mimeType !== PRINT_FILE_CONTENT_TYPE) {
        throw new Error('not a png');
      }
      const out = await sharp(file.buffer, {
        failOn: 'error',
        limitInputPixels: MEDIA_SHARP_LIMIT_INPUT_PIXELS,
      })
        .rotate()
        .png()
        .toBuffer({ resolveWithObject: true });
      png = out.data;
      width = out.info.width;
      height = out.info.height;
      if (Math.max(width, height) > PRINT_FILE_MAX_SIDE) {
        throw new Error('too large');
      }
    } catch {
      throw new BadRequestException('Print file must be a PNG image');
    }

    const sha256 = createHash('sha256').update(png).digest('hex');
    const data = { sha256, width, height, bytes: png.length, fingerprint };

    // The same picture again (the page drew the same save twice): nothing to screen or store,
    // only the fingerprint, which may have moved with the print area.
    const existing = await this.prisma.designPrintFile.findUnique({
      where: { designId_viewKey: { designId: id, viewKey } },
      select: { sha256: true },
    });
    if (existing?.sha256 === sha256) {
      await this.prisma.designPrintFile.update({
        where: { designId_viewKey: { designId: id, viewKey } },
        data: { fingerprint },
      });
      return { viewKey, width, height };
    }

    // TTW-384: what the print shop prints is screened like the thumbnail, from its bytes. A
    // smaller, flat WebP stands in for the file (the AI needs no more, and a data URL stays
    // small); no link leaves the system.
    const preview = await sharp(png)
      .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .webp({ quality: 80 })
      .toBuffer();
    const ai = await this.moderateDesign(
      design.designData as Record<string, unknown>,
      preview,
    );
    const outcome = await this.recordPictureModeration(
      id,
      ai,
      `sha256:${sha256}`,
    );
    if (outcome === ModerationStatus.REJECTED) {
      // Nothing is stored for a picture the screening rejected: the face has no print file.
      throw new BadRequestException('This print file cannot be accepted');
    }

    await this.s3.uploadPrivateObject({
      key: printFileKey(sha256),
      buffer: png,
      contentType: PRINT_FILE_CONTENT_TYPE,
    });
    await this.prisma.designPrintFile.upsert({
      where: { designId_viewKey: { designId: id, viewKey } },
      create: { designId: id, viewKey, ...data },
      update: data,
    });
    return { viewKey, width, height };
  }

  /**
   * Record what the AI made of a new picture of a design (thumbnail or print file). The status
   * is committed under the row lock BEFORE the picture is stored, and can only get stricter:
   * an admin's REJECTED or a pending/flagged review is never undone by the AI scoring a
   * replacement. Returns the status the design has afterwards.
   */
  private async recordPictureModeration(
    id: string,
    ai: {
      moderationStatus: ModerationStatus;
      moderationNotes: string;
      maxScore: number;
    },
    pictureRevision: string,
  ): Promise<ModerationStatus> {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.moderationDecisions.lockDesignReviewInTx(
        tx,
        id,
      );
      if (!current) throw new NotFoundException('Design not found');
      const outcome = stricterStatus(current.status, ai.moderationStatus);
      if (outcome === current.status) return current.status;
      await this.moderationDecisions.recordAiDecisionInTx(tx, {
        subjectType: ModerationSubjectType.DESIGN,
        subjectId: id,
        outcome,
        notes: ai.moderationNotes,
        maxScore: ai.maxScore,
        revisionHash: hashRevision({
          designData: current.designData,
          thumbnailUrl: pictureRevision,
        }),
        reasonCodes: aiReasonCodesForOutcome(outcome, ai.moderationNotes),
        withdrawPendingAppeals: true,
      });
      return outcome;
    });
  }

  /**
   * Upload the thumbnail of a design (TTW-237). The picture is verified from its bytes,
   * re-encoded as WebP (which also drops any metadata) and written to the PRIVATE bucket
   * under one fixed key per design: a new upload replaces the old one. The design keeps
   * only the stable API path. The new picture is moderated from its bytes together with
   * the text of the design, and the decision is recorded, so a replaced picture can never
   * inherit an earlier APPROVED.
   */
  async uploadThumbnail(
    userId: string,
    id: string,
    file: { buffer: Buffer; mimetype: string },
  ): Promise<{ thumbnailUrl: string }> {
    const design = await this.findOne(userId, id);

    const allowed = ['image/webp', 'image/png', 'image/jpeg'];
    if (!allowed.includes(file.mimetype)) {
      throw new BadRequestException(
        'Thumbnail must be a PNG, JPEG, or WebP image',
      );
    }

    // The client's content type is only a hint: the bytes decide.
    let webp: Buffer;
    try {
      const identified = await identifyImageBuffer(file.buffer);
      if (!allowed.includes(identified.mimeType)) {
        throw new Error('unsupported');
      }
      webp = await sharp(file.buffer, {
        failOn: 'error',
        limitInputPixels: MEDIA_SHARP_LIMIT_INPUT_PIXELS,
      })
        .rotate()
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new BadRequestException(
        'Thumbnail must be a PNG, JPEG, or WebP image',
      );
    }

    const ai = await this.moderateDesign(
      design.designData as Record<string, unknown>,
      webp,
    );
    const thumbnailUrl = designThumbnailPath(id);
    // The status is committed BEFORE the picture replaces the old object, so a visitor can
    // never read a new, unscreened picture of a design that still shows as APPROVED.
    await this.recordPictureModeration(
      id,
      ai,
      `sha256:${createHash('sha256').update(webp).digest('hex')}`,
    );

    await this.s3.uploadPrivateObject({
      key: designThumbnailKey(id),
      buffer: webp,
      contentType: DESIGN_THUMBNAIL_CONTENT_TYPE,
    });
    // The path is written only once the picture exists: if the storage write fails, no
    // path points to a missing object (the admin and owner lists would request it).
    await this.prisma.design.update({ where: { id }, data: { thumbnailUrl } });

    return { thumbnailUrl };
  }

  /**
   * Bytes of a design thumbnail (TTW-237). The owner and admins always read it; anyone
   * else, signed in or not, only while the design is APPROVED. The rule runs on every
   * request, so rejecting a design closes its picture at once. Every denial is the same
   * 404 (unknown design, no thumbnail, not allowed, storage failure): nothing to enumerate.
   */
  async openThumbnail(
    actor: { id: string; role: UserRole } | null,
    id: string,
  ): Promise<{
    stream: Readable;
    contentLength?: number;
    contentType: string;
  }> {
    const design = await this.prisma.design.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        moderationStatus: true,
        thumbnailUrl: true,
      },
    });
    const privileged =
      actor !== null &&
      (actor.role === UserRole.ADMIN || actor.id === design?.userId);
    if (
      !design ||
      !design.thumbnailUrl ||
      (!privileged && design.moderationStatus !== ModerationStatus.APPROVED)
    ) {
      throw new NotFoundException('Thumbnail not found');
    }
    try {
      const { stream, contentLength } = await this.s3.getPrivateObjectStream(
        designThumbnailKey(id),
      );
      return {
        stream,
        contentLength,
        contentType: DESIGN_THUMBNAIL_CONTENT_TYPE,
      };
    } catch {
      this.logger.warn(`Thumbnail object unavailable for design ${id}`);
      throw new NotFoundException('Thumbnail not found');
    }
  }

  /**
   * Clone a design (own only). The new design shares the same designData and a
   * copy of the thumbnail picture; all DesignView rows are cloned; moderation resets to PENDING.
   * DesignAsset refs inside fabricJson are shared — no re-upload needed.
   */
  async duplicate(userId: string, id: string) {
    const original = await this.prisma.design.findUnique({
      where: { id },
      include: { views: true },
    });
    if (!original) throw new NotFoundException('Design not found');
    if (original.userId !== userId)
      throw new ForbiddenException('Access denied');

    const productInclude = {
      product: { select: { id: true, name: true, slug: true } },
    } as const;

    const cloned = await this.prisma.$transaction(async (tx) => {
      // TTW-286: the copy keeps a verdict against the original. A copy of a design that is
      // waiting for a person after such a verdict cannot be approved automatically either.
      const current = await this.moderationDecisions.lockDesignReviewInTx(
        tx,
        id,
      );
      if (!current) throw new NotFoundException('Design not found');
      const adverse = isAdverseOutcome(current.status);
      const status = adverse ? current.status : ModerationStatus.PENDING;

      const design = await tx.design.create({
        data: {
          userId,
          productId: original.productId,
          name: `Copy of ${original.name}`,
          designData: current.designData as object,
          moderationStatus: status,
        },
        include: productInclude,
      });

      await this.moderationDecisions.recordDecisionInTx(tx, {
        subjectType: ModerationSubjectType.DESIGN,
        subjectId: design.id,
        outcome: status,
        actorKind: ModerationActorKind.SYSTEM,
        reasonCodes: [
          MODERATION_REASON.SYSTEM_RESUBMIT,
          ...(current.underReview && !adverse
            ? [MODERATION_REASON.SYSTEM_REVIEW_REQUIRED]
            : []),
          // A copy has no rejection in its own history: this mark keeps it unorderable.
          ...(current.rejectionUnlifted && status !== ModerationStatus.REJECTED
            ? [MODERATION_REASON.SYSTEM_REJECTION_HELD]
            : []),
        ],
        revisionHash: hashRevision({
          designData: current.designData,
          thumbnailUrl: original.thumbnailUrl,
          duplicatedFrom: id,
        }),
        internalEvidence: {
          notes: `Duplicated from design ${id}`,
        },
        withdrawPendingAppeals: false,
      });

      if (original.views.length > 0) {
        await tx.designView.createMany({
          data: original.views.map((v) => ({
            designId: design.id,
            productViewId: v.productViewId,
            isUsed: v.isUsed,
            layerCount: v.layerCount,
          })),
        });
      }

      return tx.design.findUniqueOrThrow({
        where: { id: design.id },
        include: productInclude,
      });
    });

    // The copy gets its own picture and its own path (the key is per design).
    if (original.thumbnailUrl) {
      try {
        const bytes = await this.s3.getPrivateObjectBuffer(
          designThumbnailKey(id),
        );
        await this.s3.uploadPrivateObject({
          key: designThumbnailKey(cloned.id),
          buffer: bytes,
          contentType: DESIGN_THUMBNAIL_CONTENT_TYPE,
        });
        const withThumbnail = await this.prisma.design.update({
          where: { id: cloned.id },
          data: { thumbnailUrl: designThumbnailPath(cloned.id) },
          include: {
            product: { select: { id: true, name: true, slug: true } },
          },
        });
        return this.toOwnerDesign(withThumbnail);
      } catch (error) {
        // A missing picture never blocks the copy: the editor uploads a new one at save.
        this.logger.warn(
          `Thumbnail of design ${id} not copied to ${cloned.id}: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
      }
    }

    return this.toOwnerDesign(cloned);
  }

  /**
   * Create a digested, expiring share link for an owned APPROVED design.
   * Plaintext bearer is returned once; URL uses configured public origin.
   */
  async createShareLink(
    userId: string,
    designId: string,
    ttlDays: number = DESIGN_SHARE_DEFAULT_TTL_DAYS,
  ): Promise<{
    id: string;
    shareToken: string;
    shareUrl: string;
    expiresAt: Date;
    policyVersion: string;
  }> {
    const design = await this.findOne(userId, designId);
    if (design.moderationStatus !== ModerationStatus.APPROVED) {
      throw new BadRequestException(
        'Only APPROVED designs can be shared publicly',
      );
    }
    if (
      !(DESIGN_SHARE_ALLOWED_TTL_DAYS as readonly number[]).includes(ttlDays)
    ) {
      throw new BadRequestException(
        `ttlDays must be one of: ${DESIGN_SHARE_ALLOWED_TTL_DAYS.join(', ')}`,
      );
    }

    const shareToken = mintDesignShareToken();
    const tokenHash = hashDesignShareToken(shareToken);
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
    const link = await this.prisma.$transaction(async (tx) => {
      const created = await tx.designShareLink.create({
        data: {
          designId,
          tokenHash,
          policyVersion: DESIGN_SHARE_POLICY_VERSION,
          expiresAt,
        },
      });
      // Clear any legacy plaintext Design.shareToken left from pre-TTW-026.
      await tx.design.update({
        where: { id: designId },
        data: { shareToken: null, shareTokenExpiresAt: null },
      });
      return created;
    });

    return {
      id: link.id,
      shareToken,
      shareUrl: `${this.resolveSharePublicOrigin()}/design/shared/${shareToken}`,
      expiresAt: link.expiresAt,
      policyVersion: link.policyVersion,
    };
  }

  /** @deprecated Use createShareLink — kept name for call-site migration. */
  async generateShareToken(
    userId: string,
    id: string,
  ): Promise<{ shareToken: string; shareUrl: string }> {
    const created = await this.createShareLink(
      userId,
      id,
      DESIGN_SHARE_DEFAULT_TTL_DAYS,
    );
    return { shareToken: created.shareToken, shareUrl: created.shareUrl };
  }

  listShareLinks(userId: string, designId: string) {
    return this.findOne(userId, designId).then(() =>
      this.prisma.designShareLink.findMany({
        where: { designId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          policyVersion: true,
          expiresAt: true,
          revokedAt: true,
          lastAccessedAt: true,
          createdAt: true,
        },
      }),
    );
  }

  async revokeShareLink(
    userId: string,
    designId: string,
    linkId: string,
  ): Promise<{ id: string; revokedAt: Date }> {
    await this.findOne(userId, designId);
    const existing = await this.prisma.designShareLink.findFirst({
      where: { id: linkId, designId },
    });
    if (!existing) throw new NotFoundException('Share link not found');
    if (existing.revokedAt) {
      return { id: existing.id, revokedAt: existing.revokedAt };
    }
    const updated = await this.prisma.designShareLink.update({
      where: { id: linkId },
      data: { revokedAt: new Date() },
    });
    return { id: updated.id, revokedAt: updated.revokedAt! };
  }

  /**
   * Public share lookup by bearer token. Uniform NotFound for every deny path.
   * Does not return the bearer, owner id, or moderation notes.
   */
  async findByShareToken(token: string) {
    if (!isShareTokenShape(token)) {
      throw new NotFoundException('Shared design not found');
    }
    const tokenHash = hashDesignShareToken(token);
    const link = await this.prisma.designShareLink.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        expiresAt: true,
        revokedAt: true,
        design: {
          select: {
            id: true,
            name: true,
            designData: true,
            thumbnailUrl: true,
            moderationStatus: true,
            user: { select: { status: true } },
            createdAt: true,
            product: { select: { id: true, name: true, slug: true } },
            views: {
              select: {
                id: true,
                productViewId: true,
                isUsed: true,
                layerCount: true,
              },
            },
          },
        },
      },
    });

    // TTW-342: the links of a deleted account are closed until it is restored.
    if (
      !link ||
      !isShareLinkOpen(link) ||
      link.design.user?.status === UserStatus.DELETED
    ) {
      throw new NotFoundException('Shared design not found');
    }

    await this.prisma.designShareLink.update({
      where: { id: link.id },
      data: { lastAccessedAt: new Date() },
    });

    const { moderationStatus: _status, user: _owner, ...safe } = link.design;
    void _status;
    void _owner;
    return safe;
  }

  private resolveSharePublicOrigin(): string {
    const configured = this.config
      .get<string>(DESIGN_SHARE_PUBLIC_ORIGIN_ENV)
      ?.trim();
    if (configured) {
      try {
        return new URL(configured).origin;
      } catch {
        throw new BadRequestException(
          `${DESIGN_SHARE_PUBLIC_ORIGIN_ENV} must be a valid absolute origin URL`,
        );
      }
    }
    if (process.env.NODE_ENV === 'production') {
      throw new BadRequestException(
        `${DESIGN_SHARE_PUBLIC_ORIGIN_ENV} must be configured in production`,
      );
    }
    return 'http://localhost:3002';
  }
}
