import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ADMIN_OPTIONS_LIMIT,
  paginate,
  warnIfOptionsTruncated,
} from '../common/pagination';
import {
  changeMetadata,
  lockForAudit,
  money,
  snapshotChanged,
} from '../audit/audited-change';
import {
  assertColorMetadata,
  isColorOptionCode,
  normalizeOptionCode,
} from './color-option';
import { MediaService } from '../media/media.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { UpdateVariantDto } from './dto/update-variant.dto';
import { EnableVariantsDto } from './dto/enable-variants.dto';
import { ProductsQueryDto, ProductSort } from './dto/products-query.dto';
import { CreateOptionDto } from './dto/create-option.dto';
import { UpdateOptionDto } from './dto/update-option.dto';
import { CreateOptionValueDto } from './dto/create-option-value.dto';
import { UpdateOptionValueDto } from './dto/update-option-value.dto';
import { CreateProductImageDto } from './dto/create-product-image.dto';
import { UpdateProductImageDto } from './dto/update-product-image.dto';
import { CreateProductImageUploadDto } from './dto/create-product-image-upload.dto';
import { CreateProductImageRoleDto } from './dto/create-product-image-role.dto';
import { UpdateProductImageRoleDto } from './dto/update-product-image-role.dto';
import { CreateProductViewDto } from './dto/create-product-view.dto';
import { UpdateProductViewDto } from './dto/update-product-view.dto';
import { CreatePrintAreaDto } from './dto/create-print-area.dto';
import { UpdatePrintAreaDto } from './dto/update-print-area.dto';
import { CreateTemplateLayerDto } from './dto/create-template-layer.dto';
import { UpdateTemplateLayerDto } from './dto/update-template-layer.dto';
import { CreateTemplateEffectDto } from './dto/create-template-effect.dto';
import { UpdateTemplateEffectDto } from './dto/update-template-effect.dto';
import { CreateProductPriceDto } from './dto/create-product-price.dto';
import { UpdateProductPriceDto } from './dto/update-product-price.dto';
import { CreateVariantPriceDto } from './dto/create-variant-price.dto';
import { UpdateVariantPriceDto } from './dto/update-variant-price.dto';
import {
  DEFAULT_CURRENCY,
  MAX_OPTIONS_PER_PRODUCT,
  MAX_VARIANTS_PER_PRODUCT,
} from '../constants';
import {
  AuditAction,
  BlendMode,
  ImageRole,
  MediaDerivativeType,
  ProductStatus,
  TemplateEffectType,
} from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';
import { summarizeProductCard } from './product-card-summary';
import { BULK_TIER_SELECT, toBulkTiers } from './bulk-tiers';
import { AuditService } from '../audit/audit.service';
import {
  assertCanBeActivated,
  keepingSellable,
  productNotPriced,
} from './sellable';
import {
  buildPlanFingerprint,
  hashFingerprint,
  normaliseAmount,
  planNeedsConfirmation,
  planVariantChanges,
  type OptionLevelData,
  type PlanVariant,
  type VariantDataSnapshot,
  type VariantPlan,
} from './variant-regeneration';
import { resolveDerivativeUrl } from './derivative-url';

type UploadedImageFile = {
  buffer: Buffer;
  mimetype: string;
  originalname?: string;
};

/** TTW-331: the business values of a price, as written in the journal (amounts as strings). */
function priceSnapshot(row: {
  currency: string;
  amount: Prisma.Decimal;
  compareAt: Prisma.Decimal | null;
}) {
  return {
    currency: row.currency,
    amount: money(row.amount),
    compareAt: money(row.compareAt),
  };
}

/** TTW-331: what a deleted variant took with it, as written in the journal. */
type VariantCascade = {
  sku: string;
  name: string;
  isAvailable: boolean;
  prices: ReturnType<typeof priceSnapshot>[];
  bulkTiers: Array<{
    minQuantity: number;
    maxQuantity: number | null;
    currency: string;
    pricePerUnit: string | null;
  }>;
  stock: {
    stockOnHand: number;
    reserved: number;
    lowStockThreshold: number;
    trackInventory: boolean;
  } | null;
  discountIds: string[];
  viewPrices: Array<{
    productViewId: string;
    currency: string;
    surchargeAmount: string | null;
  }>;
  organizerPricingRules: number;
};

const SECOND_COLOR_OPTION = 'This product already has a color option';

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    private prisma: PrismaService,
    private mediaService: MediaService,
    private audit: AuditService,
  ) {}

  /**
   * Generate URL-safe slug from name
   */
  private slugify(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^\w-]+/g, '');
  }

  private attachImageUrl<
    T extends {
      mediaAsset?: {
        derivatives: { type: MediaDerivativeType; url: string | null }[];
      } | null;
    },
  >(image: T, preferred: MediaDerivativeType) {
    const url = this.resolveImageUrl(image.mediaAsset?.derivatives, preferred);
    const { mediaAsset, mediaAssetId, ...rest } = image as T & {
      mediaAssetId?: string;
    };
    void mediaAsset;
    void mediaAssetId;
    return {
      ...rest,
      url,
    };
  }

  private resolveImageUrl(
    derivatives:
      | { type: MediaDerivativeType; url: string | null }[]
      | undefined,
    preferred: MediaDerivativeType,
  ): string | null {
    return resolveDerivativeUrl(derivatives, preferred);
  }

  /**
   * List products (public). Slim response for catalogue: category, base price (NGN), thumbnail.
   * Filter by category (id or slug), availability, search, price range, on-sale; sort and paginate.
   */
  async findAll(query?: ProductsQueryDto) {
    const where: Prisma.ProductWhereInput = {
      status: ProductStatus.ACTIVE,
    };
    let categoryId: string | undefined = query?.categoryId;
    if (!categoryId && query?.categorySlug) {
      const category = await this.prisma.category.findUnique({
        where: { slug: query.categorySlug },
        select: { id: true },
      });
      if (category) categoryId = category.id;
      // If slug not found, categoryId stays undefined and we don't filter by category
    }

    if (categoryId) {
      where.categoryId = categoryId;
    }
    if (query?.available === true) {
      where.variants = { some: { isAvailable: true } };
    }
    const searchTerm =
      typeof query?.search === 'string' ? query.search.trim() : '';
    if (searchTerm) {
      // Format for PostgreSQL FTS: split into words, join with | (OR). Only allow word chars to avoid tsquery injection.
      const words = searchTerm
        .split(/\s+/)
        .map((w) => w.replace(/[^\w-]/g, ''))
        .filter(Boolean);
      if (words.length > 0) {
        const ftsQuery = words.join(' | ');
        where.OR = [
          { name: { search: ftsQuery } },
          { description: { search: ftsQuery } },
        ];
      }
    }

    const nameContains =
      typeof query?.nameContains === 'string' ? query.nameContains.trim() : '';
    if (nameContains) {
      where.name = { contains: nameContains, mode: 'insensitive' };
    }

    const minPrice = query?.minPrice;
    const maxPrice = query?.maxPrice;
    const needPriceFilter =
      minPrice != null || maxPrice != null || query?.onSale === true;
    if (needPriceFilter) {
      const priceConditions: Prisma.ProductPriceWhereInput = {
        currency: DEFAULT_CURRENCY,
      };
      if (minPrice != null && maxPrice != null) {
        priceConditions.amount = { gte: minPrice, lte: maxPrice };
      } else if (minPrice != null) {
        priceConditions.amount = { gte: minPrice };
      } else if (maxPrice != null) {
        priceConditions.amount = { lte: maxPrice };
      }
      if (query?.onSale === true) {
        priceConditions.compareAt = { not: null };
      }
      where.prices = { some: priceConditions };
    }

    const sort: ProductSort = query?.sort ?? ProductSort.NEWEST;
    const primaryOrder: Prisma.ProductOrderByWithRelationInput =
      sort === ProductSort.OLDEST
        ? { createdAt: 'asc' }
        : sort === ProductSort.NAME_ASC
          ? { name: 'asc' }
          : sort === ProductSort.NAME_DESC
            ? { name: 'desc' }
            : { createdAt: 'desc' };
    // `id` makes the order total: rows sharing a createdAt or name keep a fixed
    // position, so limit/offset pages never repeat or skip a product.
    const orderBy: Prisma.ProductOrderByWithRelationInput[] = [
      primaryOrder,
      { id: 'asc' },
    ];

    return paginate(query, {
      count: () => this.prisma.product.count({ where }),
      findMany: async ({ skip, take }) => {
        const products = await this.prisma.product.findMany({
          where,
          orderBy,
          take,
          skip,
          include: {
            category: { select: { id: true, name: true, slug: true } },
            prices: {
              where: { currency: DEFAULT_CURRENCY },
              select: { amount: true, currency: true, compareAt: true },
            },
            productImageRoles: {
              where: { role: ImageRole.THUMBNAIL },
              take: 1,
              orderBy: { sortOrder: 'asc' },
              select: {
                image: {
                  select: {
                    id: true,
                    mediaAssetId: true,
                    altText: true,
                    mediaAsset: {
                      select: {
                        status: true,
                        derivatives: { select: { type: true, url: true } },
                      },
                    },
                  },
                },
              },
            },
            // TTW-336: picture of the card when no THUMBNAIL role is set; never returned as such.
            images: {
              where: { variantId: null },
              take: 1,
              orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                mediaAssetId: true,
                altText: true,
                mediaAsset: {
                  select: {
                    status: true,
                    derivatives: { select: { type: true, url: true } },
                  },
                },
              },
            },
            // TTW-204: only to derive the card summary; never returned as such.
            variants: {
              where: { isAvailable: true },
              select: {
                optionValues: {
                  select: {
                    option: { select: { code: true } },
                    optionValue: {
                      select: {
                        valueCode: true,
                        displayName: true,
                        sortOrder: true,
                        metadata: true,
                      },
                    },
                  },
                },
              },
            },
            bulkPricingTiers: {
              where: { variantId: null, currency: DEFAULT_CURRENCY },
              select: { minQuantity: true, pricePerUnit: true },
            },
          },
        });
        return products.map(
          ({ variants, bulkPricingTiers, images, ...product }) => {
            const thumbnails = product.productImageRoles.map((role) => ({
              ...role,
              image: role.image
                ? this.attachImageUrl(role.image, MediaDerivativeType.THUMB)
                : null,
            }));
            // TTW-336: the THUMBNAIL role wins; else the first product image, same shape.
            const fallback = images[0]
              ? [
                  {
                    image: this.attachImageUrl(
                      images[0],
                      MediaDerivativeType.THUMB,
                    ),
                  },
                ]
              : [];
            return {
              ...product,
              ...summarizeProductCard({ variants, bulkPricingTiers }),
              productImageRoles: thumbnails.length > 0 ? thumbnails : fallback,
            };
          },
        );
      },
    });
  }

  /**
   * Get a single product by ID (public). Includes variants and prices.
   * Only returns ACTIVE products; inactive/draft products are not visible to
   * public callers. Admin callers should use the admin findOne variant.
   */
  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id, status: ProductStatus.ACTIVE },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        _count: { select: { likes: true } },
        bulkPricingTiers: {
          where: { variantId: null, currency: DEFAULT_CURRENCY },
          select: BULK_TIER_SELECT,
          orderBy: { minQuantity: 'asc' },
        },
        options: {
          select: {
            id: true,
            code: true,
            name: true,
            sortOrder: true,
            values: {
              select: {
                id: true,
                valueCode: true,
                displayName: true,
                metadata: true,
                sortOrder: true,
                upcharges: {
                  select: { currency: true, amount: true },
                },
              },
              orderBy: { sortOrder: 'asc' },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
        variants: {
          select: {
            id: true,
            name: true,
            sku: true,
            isAvailable: true,
            inventory: {
              select: {
                stockOnHand: true,
                reserved: true,
                trackInventory: true,
              },
            },
            optionValues: {
              select: {
                option: { select: { code: true, name: true } },
                optionValue: {
                  select: {
                    valueCode: true,
                    displayName: true,
                    metadata: true,
                  },
                },
              },
            },
            prices: {
              select: { currency: true, amount: true, compareAt: true },
            },
            bulkPricing: {
              where: { currency: DEFAULT_CURRENCY },
              select: BULK_TIER_SELECT,
              orderBy: { minQuantity: 'asc' },
            },
          },
        },
        prices: { select: { currency: true, amount: true, compareAt: true } },
        images: {
          select: {
            id: true,
            mediaAssetId: true,
            sortOrder: true,
            altText: true,
            variantId: true,
            mediaAsset: {
              select: {
                status: true,
                derivatives: { select: { type: true, url: true } },
              },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
        productImageRoles: {
          select: {
            id: true,
            role: true,
            sortOrder: true,
            productViewId: true,
            image: {
              select: {
                id: true,
                mediaAssetId: true,
                sortOrder: true,
                altText: true,
                mediaAsset: {
                  select: {
                    status: true,
                    derivatives: { select: { type: true, url: true } },
                  },
                },
              },
            },
          },
        },
        views: {
          select: {
            id: true,
            key: true,
            displayName: true,
            sortOrder: true,
            isDesignable: true,
            isDefault: true,
            printAreas: true,
            templateLayers: {
              select: {
                id: true,
                key: true,
                displayName: true,
                layerType: true,
                blendMode: true,
                opacity: true,
                zIndex: true,
                meta: true,
                image: {
                  select: {
                    id: true,
                    mediaAssetId: true,
                    altText: true,
                    mediaAsset: {
                      select: {
                        status: true,
                        derivatives: { select: { type: true, url: true } },
                      },
                    },
                  },
                },
              },
              orderBy: { zIndex: 'asc' },
            },
            templateEffects: {
              select: {
                id: true,
                optionId: true,
                optionValueId: true,
                templateLayerId: true,
                effectType: true,
                tintHex: true,
                replacementImageId: true,
                meta: true,
              },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    const currency = DEFAULT_CURRENCY;
    const basePrice =
      product.prices.find((price) => price.currency === currency) ?? null;
    const variants = product.variants.map((variant) => {
      const { inventory, bulkPricing, ...variantData } = variant;
      const tracked = inventory?.trackInventory === true;
      let availableQuantity: number | null = null;
      let inStock = true;
      if (tracked) {
        availableQuantity = Math.max(
          0,
          inventory.stockOnHand - inventory.reserved,
        );
        inStock = availableQuantity > 0;
      }
      const variantPrice =
        variant.prices.find((price) => price.currency === currency) ?? null;
      const resolved = variantPrice ?? basePrice;
      return {
        ...variantData,
        resolvedPrice: resolved?.amount ?? null,
        resolvedCompareAt: resolved?.compareAt ?? null,
        resolvedCurrency: resolved?.currency ?? currency,
        inStock,
        availableQuantity,
        bulkPricingTiers: toBulkTiers(bulkPricing),
      };
    });
    const images = product.images.map((image) =>
      this.attachImageUrl(image, MediaDerivativeType.DISPLAY),
    );
    const productImageRoles = product.productImageRoles.map((role) => ({
      ...role,
      image: role.image
        ? this.attachImageUrl(
            role.image,
            role.role === ImageRole.THUMBNAIL
              ? MediaDerivativeType.THUMB
              : MediaDerivativeType.DISPLAY,
          )
        : null,
    }));
    const views = product.views.map((view) => ({
      ...view,
      templateLayers: view.templateLayers.map((layer) => ({
        ...layer,
        image: layer.image
          ? this.attachImageUrl(layer.image, MediaDerivativeType.DISPLAY)
          : null,
      })),
    }));
    const { _count, bulkPricingTiers, ...productData } = product;
    return {
      ...productData,
      likeCount: _count.likes,
      bulkPricingTiers: toBulkTiers(bulkPricingTiers),
      resolvedBasePrice: basePrice?.amount ?? null,
      resolvedBaseCompareAt: basePrice?.compareAt ?? null,
      resolvedCurrency: basePrice?.currency ?? currency,
      variants,
      images,
      productImageRoles,
      views,
    };
  }

  /** One page of products for admin, any status, with basic catalogue info. */
  async adminFindAll(query: {
    page?: number;
    limit?: number;
    status?: ProductStatus;
    categoryId?: string;
    q?: string;
  }) {
    const text = query.q?.trim();
    const where: Prisma.ProductWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(text
        ? {
            OR: [
              { name: { contains: text, mode: 'insensitive' } },
              { slug: { contains: text, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const page = await paginate(query, {
      count: () => this.prisma.product.count({ where }),
      findMany: ({ skip, take }) =>
        this.prisma.product.findMany({
          where,
          skip,
          take,
          // `id` last: rows sharing one updatedAt never repeat or skip between pages.
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            description: true,
            isBestSeller: true,
            expressProduction: true,
            updatedAt: true,
            category: { select: { id: true, name: true, slug: true } },
            prices: { select: { currency: true, amount: true } },
            productImageRoles: {
              where: { role: 'THUMBNAIL' },
              take: 1,
              select: {
                image: {
                  select: {
                    mediaAsset: {
                      select: {
                        derivatives: { select: { type: true, url: true } },
                      },
                    },
                  },
                },
              },
            },
            _count: { select: { views: true, variants: true } },
          },
        }),
    });
    return {
      ...page,
      items: page.items.map((p) => {
        const thumb =
          p.productImageRoles[0]?.image?.mediaAsset?.derivatives?.find(
            (d) => d.type === MediaDerivativeType.THUMB,
          )?.url ??
          p.productImageRoles[0]?.image?.mediaAsset?.derivatives?.[0]?.url ??
          null;
        return { ...p, thumbnailUrl: thumb };
      }),
    };
  }

  /** Id, name, slug and status of every product, for dropdowns (not paged, capped, no relations). */
  async adminOptions() {
    const rows = await this.prisma.product.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: ADMIN_OPTIONS_LIMIT,
      select: { id: true, name: true, slug: true, status: true },
    });
    warnIfOptionsTruncated(this.logger, 'GET /admin/products/options', rows);
    return rows;
  }

  /**
   * Get full product detail for admin — no status filter, includes views,
   * template layers with their ProductImage IDs, print areas, and images.
   */
  async adminFindOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        options: {
          select: {
            id: true,
            code: true,
            name: true,
            sortOrder: true,
            values: {
              select: {
                id: true,
                valueCode: true,
                displayName: true,
                sortOrder: true,
                metadata: true,
              },
              orderBy: { sortOrder: 'asc' },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
        prices: {
          select: { id: true, currency: true, amount: true, compareAt: true },
        },
        productImageRoles: {
          select: {
            id: true,
            role: true,
            sortOrder: true,
            productViewId: true,
            image: {
              select: {
                id: true,
                altText: true,
                sortOrder: true,
                mediaAsset: {
                  select: {
                    status: true,
                    originalUrl: true,
                    derivatives: { select: { type: true, url: true } },
                  },
                },
              },
            },
          },
        },
        images: {
          select: {
            id: true,
            altText: true,
            sortOrder: true,
            variantId: true,
            mediaAsset: {
              select: {
                status: true,
                originalUrl: true,
                derivatives: { select: { type: true, url: true } },
              },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
        views: {
          select: {
            id: true,
            key: true,
            displayName: true,
            sortOrder: true,
            isDesignable: true,
            isDefault: true,
            printAreas: true,
            templateLayers: {
              select: {
                id: true,
                key: true,
                displayName: true,
                layerType: true,
                blendMode: true,
                opacity: true,
                zIndex: true,
                meta: true,
                imageId: true,
                image: {
                  select: {
                    id: true,
                    altText: true,
                    mediaAsset: {
                      select: {
                        originalUrl: true,
                        derivatives: { select: { type: true, url: true } },
                      },
                    },
                  },
                },
              },
              orderBy: { zIndex: 'asc' },
            },
            templateEffects: {
              select: {
                id: true,
                optionId: true,
                optionValueId: true,
                templateLayerId: true,
                effectType: true,
                tintHex: true,
                replacementImageId: true,
                meta: true,
              },
            },
          },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    return {
      ...product,
      views: product.views.map((view) => ({
        ...view,
        templateLayers: view.templateLayers.map((layer) => ({
          ...layer,
          imageUrl:
            layer.image?.mediaAsset?.derivatives?.find(
              (d) => d.type === MediaDerivativeType.DISPLAY,
            )?.url ??
            layer.image?.mediaAsset?.derivatives?.[0]?.url ??
            layer.image?.mediaAsset?.originalUrl ??
            null,
        })),
      })),
    };
  }

  /**
   * Create a product (admin)
   */
  async create(dto: CreateProductDto) {
    // TTW-362: a new product has no price yet.
    if (dto.status === ProductStatus.ACTIVE) {
      throw productNotPriced(
        'Create the product as Draft, add a price, then set it to Active.',
      );
    }
    const category = await this.prisma.category.findUnique({
      where: { id: dto.categoryId },
    });
    if (!category) {
      throw new BadRequestException('Category not found');
    }
    const slug = dto.slug ?? this.slugify(dto.name);
    const existing = await this.prisma.product.findUnique({
      where: { slug },
    });
    if (existing) {
      throw new ConflictException(`Product with slug "${slug}" already exists`);
    }
    return this.prisma.product.create({
      data: {
        categoryId: dto.categoryId,
        name: dto.name,
        slug,
        description: dto.description,
        status: dto.status ?? ProductStatus.DRAFT,
        weightGrams: dto.weightGrams,
        packageLengthMm: dto.packageLengthMm,
        packageWidthMm: dto.packageWidthMm,
        packageHeightMm: dto.packageHeightMm,
        heightMm: dto.heightMm,
        widthMm: dto.widthMm,
        isBestSeller: dto.isBestSeller,
        expressProduction: dto.expressProduction,
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
      },
    });
  }

  /**
   * Update a product (admin)
   */
  async update(id: string, dto: UpdateProductDto) {
    const product = await this.prisma.product.findUnique({
      where: { id },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (dto.categoryId) {
      const cat = await this.prisma.category.findUnique({
        where: { id: dto.categoryId },
        select: { id: true },
      });
      if (!cat) {
        throw new NotFoundException(
          `Category with id "${dto.categoryId}" not found`,
        );
      }
    }
    const slug = dto.slug ?? (dto.name ? this.slugify(dto.name) : undefined);
    if (slug) {
      const existing = await this.prisma.product.findFirst({
        where: { slug, id: { not: id } },
      });
      if (existing) {
        throw new ConflictException(
          `Product with slug "${slug}" already exists`,
        );
      }
    }
    const args = {
      where: { id },
      data: {
        ...(dto.categoryId && { categoryId: dto.categoryId }),
        ...(dto.name && { name: dto.name }),
        ...(slug && { slug }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.weightGrams !== undefined && { weightGrams: dto.weightGrams }),
        ...(dto.packageLengthMm !== undefined && {
          packageLengthMm: dto.packageLengthMm,
        }),
        ...(dto.packageWidthMm !== undefined && {
          packageWidthMm: dto.packageWidthMm,
        }),
        ...(dto.packageHeightMm !== undefined && {
          packageHeightMm: dto.packageHeightMm,
        }),
        ...(dto.heightMm !== undefined && { heightMm: dto.heightMm }),
        ...(dto.widthMm !== undefined && { widthMm: dto.widthMm }),
        ...(dto.isBestSeller !== undefined && {
          isBestSeller: dto.isBestSeller,
        }),
        ...(dto.expressProduction !== undefined && {
          expressProduction: dto.expressProduction,
        }),
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
      },
    };
    // The status read above may be stale: the check reads it again under a lock.
    if (dto.status !== ProductStatus.ACTIVE) {
      return this.prisma.product.update(args);
    }
    return this.prisma.$transaction(async (tx) => {
      await assertCanBeActivated(tx, id);
      return tx.product.update(args);
    });
  }

  /**
   * Delete a product (admin)
   */
  async remove(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    // Guard: block hard-delete if the product has order items or designs that
    // reference it. Prefer setting status to ARCHIVED instead.
    const [orderItemCount, designCount] = await Promise.all([
      this.prisma.orderItem.count({ where: { productId: id } }),
      this.prisma.design.count({ where: { productId: id } }),
    ]);
    if (orderItemCount > 0 || designCount > 0) {
      throw new BadRequestException(
        `Cannot delete product: it is referenced by ${orderItemCount} order item(s) and ${designCount} design(s). ` +
          'Set product status to ARCHIVED instead.',
      );
    }

    // TTW-331: the deletion and its journal entry (the product, its prices, tiers, surcharges and
    // every variant with its own data) are one transaction.
    return this.prisma.$transaction(async (tx) => {
      await lockForAudit(tx, 'bulk_pricing', id);
      await lockForAudit(tx, 'product_price', id);
      const [prices, tiers, upcharges, viewSurcharges, variants] =
        await Promise.all([
          tx.productPrice.findMany({
            where: { productId: id },
            orderBy: { currency: 'asc' },
          }),
          tx.bulkPricing.findMany({
            where: { productId: id, variantId: null },
            orderBy: [{ currency: 'asc' }, { minQuantity: 'asc' }],
          }),
          tx.optionValueUpcharge.findMany({
            where: { optionValue: { option: { productId: id } } },
            orderBy: [{ optionValueId: 'asc' }, { currency: 'asc' }],
          }),
          tx.productViewPricing.findMany({
            where: { productId: id, variantId: null },
          }),
          tx.productVariant.findMany({
            where: { productId: id },
            select: { id: true },
            orderBy: { sku: 'asc' },
          }),
        ]);
      const cascades = await this.loadVariantCascade(
        tx,
        variants.map((v) => v.id),
      );
      const deleted = await tx.product.delete({ where: { id } });
      await this.logCascadeDelete(tx, {
        entityType: 'Product',
        entityId: id,
        productId: null,
        before: {
          name: product.name,
          slug: product.slug,
          prices: prices.map((p) => priceSnapshot(p)),
          bulkTiers: tiers.map((t) => ({
            minQuantity: t.minQuantity,
            maxQuantity: t.maxQuantity,
            currency: t.currency,
            pricePerUnit: money(t.pricePerUnit),
          })),
          upcharges: upcharges.map((u) => ({
            optionValueId: u.optionValueId,
            currency: u.currency,
            amount: money(u.amount),
          })),
          viewSurcharges: viewSurcharges.map((v) => ({
            productViewId: v.productViewId,
            currency: v.currency,
            surchargeAmount: money(v.surchargeAmount),
          })),
          variants: variants.map((v) => ({
            id: v.id,
            ...(cascades.get(v.id) as VariantCascade),
          })),
        },
        metadata: { cause: 'product deleted' },
      });
      return deleted;
    });
  }

  /**
   * List variants for a product (admin)
   */
  async listVariants(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    return this.prisma.productVariant.findMany({
      where: { productId },
      include: {
        optionValues: {
          select: {
            option: { select: { code: true, name: true } },
            optionValue: {
              select: { valueCode: true, displayName: true, metadata: true },
            },
          },
        },
        prices: {
          select: { id: true, currency: true, amount: true, compareAt: true },
        },
        inventory: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Update a variant (admin)
   */
  async updateVariant(variantId: string, dto: UpdateVariantDto) {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
    });
    if (!variant) {
      throw new NotFoundException('Variant not found');
    }
    if (dto.isAvailable === true) {
      await this.assertNotRetired(variantId);
    }
    if (dto.sku) {
      const existing = await this.prisma.productVariant.findFirst({
        where: { sku: dto.sku, id: { not: variantId } },
      });
      if (existing) {
        throw new ConflictException(
          `Variant with SKU "${dto.sku}" already exists`,
        );
      }
    }
    // TTW-331: showing or hiding a variant is a journal entry, written in the same transaction,
    // under the same lock as the stock form (key = the variant), so the chain has no hole.
    return this.prisma.$transaction(async (tx) => {
      await lockForAudit(tx, 'inventory', variantId);
      const current = await tx.productVariant.findUnique({
        where: { id: variantId },
        select: { isAvailable: true },
      });
      const write = () =>
        tx.productVariant.update({
          where: { id: variantId },
          data: {
            ...(dto.name && { name: dto.name }),
            ...(dto.sku && { sku: dto.sku }),
            ...(dto.isAvailable !== undefined && {
              isAvailable: dto.isAvailable,
            }),
            ...(dto.weightGrams !== undefined && {
              weightGrams: dto.weightGrams,
            }),
            ...(dto.packageLengthMm !== undefined && {
              packageLengthMm: dto.packageLengthMm,
            }),
            ...(dto.packageWidthMm !== undefined && {
              packageWidthMm: dto.packageWidthMm,
            }),
            ...(dto.packageHeightMm !== undefined && {
              packageHeightMm: dto.packageHeightMm,
            }),
          },
        });
      const updated =
        dto.isAvailable === true
          ? await keepingSellable(tx, variant.productId, write)
          : await write();
      if (current && current.isAvailable !== updated.isAvailable) {
        await this.audit.logStrict(
          {
            eventName: 'catalog.variant.availability',
            action: AuditAction.UPDATE,
            entityType: 'ProductVariant',
            entityId: variantId,
            targetType: 'Product',
            targetId: updated.productId,
            before: { isAvailable: current.isAvailable },
            after: { isAvailable: updated.isAvailable },
            metadata: changeMetadata(
              { isAvailable: current.isAvailable },
              { isAvailable: updated.isAvailable },
              { sku: updated.sku },
            ),
          },
          tx,
        );
      }
      return updated;
    });
  }

  /**
   * A retired variant (TTW-332) has no option rows: it is kept only for order
   * history and must not become sellable again.
   */
  async assertNotRetired(variantId: string) {
    const rows = await this.prisma.variantOptionValue.count({
      where: { variantId },
    });
    if (rows === 0) {
      throw new BadRequestException(
        'This variant is retired (kept for order history) and cannot be enabled',
      );
    }
  }

  /**
   * Enable several variants at once (admin, TTW-332). Meant for the variants a
   * regeneration just created unavailable. The ids are revalidated here: each
   * must belong to the product, be unavailable, have no order or stock history
   * and still have option rows. Without `acknowledgeUnpriced`, variants that
   * have no own price or no tracked stock row are not enabled: the request is
   * refused with 409 VARIANTS_NOT_READY and nothing is written.
   */
  async enableVariants(productId: string, dto: EnableVariantsDto) {
    return this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM products WHERE id = ${productId} FOR UPDATE`;
        if (locked.length === 0) {
          throw new NotFoundException('Product not found');
        }
        const variants = await tx.productVariant.findMany({
          where: { id: { in: dto.variantIds }, productId },
          select: {
            id: true,
            name: true,
            isAvailable: true,
            _count: { select: { optionValues: true } },
          },
        });
        const found = new Map(variants.map((v) => [v.id, v]));
        const [orders, movements, reserved] = await Promise.all([
          tx.orderItem.findMany({
            where: { variantId: { in: dto.variantIds } },
            select: { variantId: true },
            distinct: ['variantId'],
          }),
          tx.inventoryMovement.findMany({
            where: { variantId: { in: dto.variantIds } },
            select: { variantId: true },
            distinct: ['variantId'],
          }),
          tx.inventoryItem.findMany({
            where: { variantId: { in: dto.variantIds }, reserved: { gt: 0 } },
            select: { variantId: true },
          }),
        ]);
        const withHistory = new Set([
          ...orders.map((r) => r.variantId),
          ...movements.map((r) => r.variantId),
          ...reserved.map((r) => r.variantId),
        ]);
        const invalid = dto.variantIds.filter((id) => {
          const v = found.get(id);
          return (
            !v ||
            v.isAvailable ||
            v._count.optionValues === 0 ||
            withHistory.has(id)
          );
        });
        if (invalid.length > 0) {
          throw new BadRequestException({
            code: 'VARIANTS_NOT_ELIGIBLE',
            message:
              'Some variants cannot be enabled here: unknown, already available, retired, or with an order or stock history.',
            variantIds: invalid,
          });
        }

        const [prices, inventory] = await Promise.all([
          tx.variantPrice.findMany({
            where: { variantId: { in: dto.variantIds } },
            select: { variantId: true },
            distinct: ['variantId'],
          }),
          tx.inventoryItem.findMany({
            where: { variantId: { in: dto.variantIds } },
            select: { variantId: true, trackInventory: true },
          }),
        ]);
        const hasPrice = new Set(prices.map((p) => p.variantId));
        const hasTrackedStock = new Set(
          inventory.filter((i) => i.trackInventory).map((i) => i.variantId),
        );
        const status = dto.variantIds.map((id) => ({
          id,
          name: found.get(id)?.name ?? '',
          hasPrice: hasPrice.has(id),
          hasTrackedStock: hasTrackedStock.has(id),
        }));
        const notReady = status.filter(
          (v) => !v.hasPrice || !v.hasTrackedStock,
        );
        if (notReady.length > 0 && dto.acknowledgeUnpriced !== true) {
          throw new ConflictException({
            statusCode: 409,
            code: 'VARIANTS_NOT_READY',
            message:
              'Some variants have no own price (they would sell at the base price) or no tracked stock (unlimited). Enable only the ready ones, or acknowledge to enable them all.',
            readyIds: status
              .filter((v) => v.hasPrice && v.hasTrackedStock)
              .map((v) => v.id),
            notReady,
          });
        }

        // TTW-362: acknowledging covers a base price, never no price at all.
        await keepingSellable(tx, productId, () =>
          tx.productVariant.updateMany({
            where: { id: { in: dto.variantIds }, productId },
            data: { isAvailable: true },
          }),
        );
        await this.audit.log(
          {
            eventName: 'catalog.variants.bulk-enabled',
            action: AuditAction.ENABLE,
            entityType: 'Product',
            entityId: productId,
            targetType: 'Product',
            targetId: productId,
            metadata: {
              variantIds: dto.variantIds,
              count: dto.variantIds.length,
              acknowledgedUnpriced:
                notReady.length > 0 && dto.acknowledgeUnpriced === true,
              withoutPrice: notReady.filter((v) => !v.hasPrice).length,
              withoutTrackedStock: notReady.filter((v) => !v.hasTrackedStock)
                .length,
            },
          },
          tx,
        );
        return { enabled: dto.variantIds.length, variantIds: dto.variantIds };
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
  }

  /**
   * Remove a variant (admin)
   */
  async removeVariant(variantId: string) {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
      include: { orderItems: { select: { id: true } } },
    });
    if (!variant) {
      throw new NotFoundException('Variant not found');
    }
    if (variant.orderItems.length > 0) {
      throw new BadRequestException('Variant has orders and cannot be deleted');
    }
    // TTW-331: the deletion and its journal entry (with what went with the variant) are one
    // transaction, under the locks of the variant's prices and stock.
    return this.prisma.$transaction(async (tx) => {
      await lockForAudit(tx, 'inventory', variantId);
      await lockForAudit(tx, 'variant_price', variantId);
      const cascade = (await this.loadVariantCascade(tx, [variantId])).get(
        variantId,
      );
      const deleted = await tx.productVariant.delete({
        where: { id: variantId },
      });
      if (cascade) {
        await this.logCascadeDelete(tx, {
          entityType: 'ProductVariant',
          entityId: variantId,
          productId: deleted.productId,
          before: { ...cascade },
          metadata: { cause: 'variant deleted' },
        });
      }
      return deleted;
    });
  }

  /**
   * Create a product option (admin)
   */
  async createOption(
    productId: string,
    dto: CreateOptionDto,
    confirmPlanHash?: string,
  ) {
    return this.runOptionChange({
      productId,
      operation: 'createOption',
      body: dto,
      confirmPlanHash,
      mutate: async (tx) => {
        const product = await tx.product.findUnique({
          where: { id: productId },
          include: { options: { select: { id: true, code: true } } },
        });
        if (!product) {
          throw new NotFoundException('Product not found');
        }
        const options = product.options;
        if (options.length >= MAX_OPTIONS_PER_PRODUCT) {
          throw new BadRequestException(
            `Product cannot have more than ${MAX_OPTIONS_PER_PRODUCT} options`,
          );
        }
        const code = normalizeOptionCode(dto.code);
        if (
          isColorOptionCode(code) &&
          options.some((other) => isColorOptionCode(other.code))
        ) {
          throw new ConflictException(SECOND_COLOR_OPTION);
        }
        return this.writeOption(() =>
          tx.productOption.create({
            data: {
              productId,
              code,
              name: dto.name,
              sortOrder: dto.sortOrder ?? 0,
            },
          }),
        );
      },
    });
  }

  /**
   * Update a product option (admin)
   */
  async updateOption(
    productId: string,
    optionId: string,
    dto: UpdateOptionDto,
    confirmPlanHash?: string,
  ) {
    return this.runOptionChange({
      productId,
      operation: `updateOption:${optionId}`,
      body: dto,
      confirmPlanHash,
      mutate: async (tx) => {
        const option = await tx.productOption.findUnique({
          where: { id: optionId },
        });
        if (!option || option.productId !== productId) {
          throw new NotFoundException('Option not found');
        }
        let code = dto.code ? normalizeOptionCode(dto.code) : undefined;
        if (
          code &&
          isColorOptionCode(code) &&
          (await this.hasOtherColorOption(productId, optionId, tx))
        ) {
          if (!isColorOptionCode(option.code)) {
            throw new ConflictException(SECOND_COLOR_OPTION);
          }
          // Old data may hold two color options. Each keeps its stored code, so that
          // its other fields can still be saved.
          code = undefined;
        }
        return this.writeOption(() =>
          tx.productOption.update({
            where: { id: optionId },
            data: {
              ...(code && { code }),
              ...(dto.name && { name: dto.name }),
              ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
            },
          }),
        );
      },
    });
  }

  /**
   * Delete a product option (admin)
   */
  async deleteOption(
    productId: string,
    optionId: string,
    confirmPlanHash?: string,
  ) {
    await this.runOptionChange({
      productId,
      operation: `deleteOption:${optionId}`,
      body: null,
      confirmPlanHash,
      optionLevel: async (tx) => {
        const option = await tx.productOption.findUnique({
          where: { id: optionId },
        });
        if (!option || option.productId !== productId) {
          throw new NotFoundException('Option not found');
        }
        return this.loadOptionLevelData(tx, { optionId });
      },
      mutate: async (tx) => {
        const option = await tx.productOption.findUniqueOrThrow({
          where: { id: optionId },
        });
        const lost = await this.loadOptionLevelData(tx, { optionId });
        await tx.productOption.delete({ where: { id: optionId } });
        if (lost.upcharges.length > 0 || lost.templateEffectIds.length > 0) {
          await this.logCascadeDelete(tx, {
            entityType: 'ProductOption',
            entityId: optionId,
            productId,
            before: {
              code: option.code,
              name: option.name,
              upcharges: lost.upcharges.map((u) => ({
                ...u,
                amount: money(u.amount),
              })),
              templateEffects: lost.templateEffectIds.length,
            },
            metadata: { cause: 'option deleted' },
          });
        }
      },
    });
  }

  /**
   * Create an option value (admin)
   */
  async createOptionValue(
    productId: string,
    optionId: string,
    dto: CreateOptionValueDto,
    confirmPlanHash?: string,
  ) {
    return this.runOptionChange({
      productId,
      operation: `createOptionValue:${optionId}`,
      body: dto,
      confirmPlanHash,
      mutate: async (tx) => {
        const option = await tx.productOption.findUnique({
          where: { id: optionId },
        });
        if (!option || option.productId !== productId) {
          throw new NotFoundException('Option not found');
        }
        if (dto.metadata !== undefined && isColorOptionCode(option.code)) {
          assertColorMetadata(dto.metadata);
        }
        return tx.productOptionValue.create({
          data: {
            optionId,
            valueCode: dto.valueCode,
            displayName: dto.displayName,
            metadata: dto.metadata as Prisma.InputJsonValue | undefined,
            sortOrder: dto.sortOrder ?? 0,
          },
        });
      },
    });
  }

  /**
   * Update an option value (admin)
   */
  async updateOptionValue(
    productId: string,
    valueId: string,
    dto: UpdateOptionValueDto,
    confirmPlanHash?: string,
  ) {
    return this.runOptionChange({
      productId,
      operation: `updateOptionValue:${valueId}`,
      body: dto,
      confirmPlanHash,
      mutate: async (tx) => {
        const value = await tx.productOptionValue.findUnique({
          where: { id: valueId },
          include: { option: true },
        });
        if (!value || value.option.productId !== productId) {
          throw new NotFoundException('Option value not found');
        }
        if (
          dto.metadata !== undefined &&
          isColorOptionCode(value.option.code)
        ) {
          assertColorMetadata(dto.metadata);
        }
        return tx.productOptionValue.update({
          where: { id: valueId },
          data: {
            ...(dto.valueCode && { valueCode: dto.valueCode }),
            ...(dto.displayName && { displayName: dto.displayName }),
            ...(dto.metadata !== undefined && {
              metadata: dto.metadata as Prisma.InputJsonValue,
            }),
            ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
          },
        });
      },
    });
  }

  /**
   * Delete an option value (admin)
   */
  async deleteOptionValue(
    productId: string,
    valueId: string,
    confirmPlanHash?: string,
  ) {
    await this.runOptionChange({
      productId,
      operation: `deleteOptionValue:${valueId}`,
      body: null,
      confirmPlanHash,
      optionLevel: async (tx) => {
        const value = await tx.productOptionValue.findUnique({
          where: { id: valueId },
          include: { option: true },
        });
        if (!value || value.option.productId !== productId) {
          throw new NotFoundException('Option value not found');
        }
        return this.loadOptionLevelData(tx, { valueId });
      },
      mutate: async (tx) => {
        const value = await tx.productOptionValue.findUniqueOrThrow({
          where: { id: valueId },
        });
        const lost = await this.loadOptionLevelData(tx, { valueId });
        await tx.productOptionValue.delete({ where: { id: valueId } });
        if (lost.upcharges.length > 0 || lost.templateEffectIds.length > 0) {
          await this.logCascadeDelete(tx, {
            entityType: 'ProductOptionValue',
            entityId: valueId,
            productId,
            before: {
              valueCode: value.valueCode,
              displayName: value.displayName,
              upcharges: lost.upcharges.map((u) => ({
                ...u,
                amount: money(u.amount),
              })),
              templateEffects: lost.templateEffectIds.length,
            },
            metadata: { cause: 'option value deleted' },
          });
        }
      },
    });
  }

  /**
   * Create a product image from a URL (admin). Enqueues async ingestion.
   */
  async createProductImage(productId: string, dto: CreateProductImageDto) {
    await this.assertProductExists(productId);
    if (dto.variantId) {
      const variant = await this.prisma.productVariant.findUnique({
        where: { id: dto.variantId },
        select: { id: true, productId: true },
      });
      if (!variant || variant.productId !== productId) {
        throw new BadRequestException('Variant does not belong to product');
      }
    }
    const mediaAsset = await this.mediaService.createAssetFromUrl(
      dto.sourceUrl,
    );
    return this.prisma.productImage.create({
      data: {
        productId,
        variantId: dto.variantId,
        mediaAssetId: mediaAsset.id,
        sortOrder: dto.sortOrder ?? 0,
        altText: dto.altText,
      },
    });
  }

  /**
   * Upload a product image (admin). Stores original and enqueues async derivatives.
   */
  async uploadProductImage(
    productId: string,
    file: UploadedImageFile,
    dto: CreateProductImageUploadDto,
  ) {
    await this.assertProductExists(productId);
    if (dto.variantId) {
      const variant = await this.prisma.productVariant.findUnique({
        where: { id: dto.variantId },
        select: { id: true, productId: true },
      });
      if (!variant || variant.productId !== productId) {
        throw new BadRequestException('Variant does not belong to product');
      }
    }

    const mediaAsset = await this.mediaService.createAssetFromUpload(file);
    return this.prisma.productImage.create({
      data: {
        productId,
        variantId: dto.variantId,
        mediaAssetId: mediaAsset.id,
        sortOrder: dto.sortOrder ?? 0,
        altText: dto.altText,
      },
    });
  }

  /**
   * Update a product image (admin)
   */
  async updateProductImage(imageId: string, dto: UpdateProductImageDto) {
    const image = await this.prisma.productImage.findUnique({
      where: { id: imageId },
    });
    if (!image) {
      throw new NotFoundException('Image not found');
    }
    if (dto.variantId) {
      const variant = await this.prisma.productVariant.findUnique({
        where: { id: dto.variantId },
        select: { id: true, productId: true },
      });
      if (!variant || variant.productId !== image.productId) {
        throw new BadRequestException('Variant does not belong to product');
      }
    }
    if (dto.mediaAssetId) {
      const asset = await this.prisma.mediaAsset.findUnique({
        where: { id: dto.mediaAssetId },
        select: { id: true },
      });
      if (!asset) {
        throw new BadRequestException('Media asset not found');
      }
      // Ensure the asset is already linked to this product via a ProductImage row
      // to prevent cross-product IDOR.
      const linkedToProduct = await this.prisma.productImage.findFirst({
        where: { productId: image.productId, mediaAssetId: dto.mediaAssetId },
        select: { id: true },
      });
      if (!linkedToProduct) {
        throw new BadRequestException(
          'Media asset does not belong to this product',
        );
      }
    }
    return this.prisma.productImage.update({
      where: { id: imageId },
      data: {
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
        ...(dto.altText !== undefined && { altText: dto.altText }),
        ...(dto.variantId !== undefined && { variantId: dto.variantId }),
        ...(dto.mediaAssetId !== undefined && {
          mediaAssetId: dto.mediaAssetId,
        }),
      },
    });
  }

  /**
   * Delete a product image (admin).
   * Removes the ProductImage row. The linked MediaAsset and its S3 objects
   * are cleaned up by the media-asset cleanup job when the asset becomes
   * unreferenced (no other ProductImage rows reference it).
   */
  async deleteProductImage(imageId: string) {
    const image = await this.prisma.productImage.findUnique({
      where: { id: imageId },
      select: { id: true, mediaAssetId: true },
    });
    if (!image) {
      throw new NotFoundException('Image not found');
    }
    await this.prisma.productImage.delete({ where: { id: imageId } });
    // Remove the MediaAsset if it is now orphaned (no other ProductImage references it)
    if (image.mediaAssetId) {
      const still = await this.prisma.productImage.count({
        where: { mediaAssetId: image.mediaAssetId },
      });
      if (still === 0) {
        await this.prisma.mediaAsset
          .delete({
            where: { id: image.mediaAssetId },
          })
          .catch(() => {
            /* tolerate concurrent deletes */
          });
      }
    }
  }

  /**
   * Create an image role (admin)
   */
  async createProductImageRole(
    productId: string,
    imageId: string,
    dto: CreateProductImageRoleDto,
  ) {
    await this.assertProductExists(productId);
    const image = await this.prisma.productImage.findUnique({
      where: { id: imageId },
    });
    if (!image || image.productId !== productId) {
      throw new BadRequestException('Image does not belong to product');
    }
    if (dto.role === ImageRole.WORKSHOP_TEMPLATE && !dto.productViewId) {
      throw new BadRequestException('productViewId is required for templates');
    }
    if (dto.productViewId) {
      await this.assertProductView(productId, dto.productViewId);
    }
    return this.prisma.productImageRole.create({
      data: {
        productId,
        imageId,
        role: dto.role,
        sortOrder: dto.sortOrder,
        productViewId: dto.productViewId,
      },
    });
  }

  /**
   * Update an image role (admin)
   */
  async updateProductImageRole(roleId: string, dto: UpdateProductImageRoleDto) {
    const role = await this.prisma.productImageRole.findUnique({
      where: { id: roleId },
    });
    if (!role) {
      throw new NotFoundException('Image role not found');
    }
    if (dto.role === ImageRole.WORKSHOP_TEMPLATE && !dto.productViewId) {
      throw new BadRequestException('productViewId is required for templates');
    }
    if (dto.productViewId) {
      await this.assertProductView(role.productId, dto.productViewId);
    }
    return this.prisma.productImageRole.update({
      where: { id: roleId },
      data: {
        ...(dto.role && { role: dto.role }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
        ...(dto.productViewId !== undefined && {
          productViewId: dto.productViewId,
        }),
      },
    });
  }

  /**
   * Delete an image role (admin)
   */
  async deleteProductImageRole(roleId: string) {
    const role = await this.prisma.productImageRole.findUnique({
      where: { id: roleId },
    });
    if (!role) {
      throw new NotFoundException('Image role not found');
    }
    await this.prisma.productImageRole.delete({ where: { id: roleId } });
  }

  /**
   * Create a product view (admin)
   */
  async createProductView(productId: string, dto: CreateProductViewDto) {
    await this.assertProductExists(productId);
    const created = await this.prisma.productView.create({
      data: {
        productId,
        key: dto.key,
        displayName: dto.displayName,
        sortOrder: dto.sortOrder ?? 0,
        isDesignable: dto.isDesignable ?? true,
        isDefault: dto.isDefault ?? false,
      },
    });
    if (dto.isDefault) {
      await this.prisma.productView.updateMany({
        where: { productId, id: { not: created.id } },
        data: { isDefault: false },
      });
    }
    return created;
  }

  /**
   * Update a product view (admin)
   */
  async updateProductView(viewId: string, dto: UpdateProductViewDto) {
    const view = await this.prisma.productView.findUnique({
      where: { id: viewId },
    });
    if (!view) {
      throw new NotFoundException('Product view not found');
    }
    const updated = await this.prisma.productView.update({
      where: { id: viewId },
      data: {
        ...(dto.key && { key: dto.key }),
        ...(dto.displayName && { displayName: dto.displayName }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
        ...(dto.isDesignable !== undefined && {
          isDesignable: dto.isDesignable,
        }),
        ...(dto.isDefault !== undefined && { isDefault: dto.isDefault }),
      },
    });
    if (dto.isDefault === true) {
      await this.prisma.productView.updateMany({
        where: { productId: view.productId, id: { not: viewId } },
        data: { isDefault: false },
      });
    }
    return updated;
  }

  /**
   * Delete a product view (admin)
   */
  async deleteProductView(viewId: string) {
    const view = await this.prisma.productView.findUnique({
      where: { id: viewId },
    });
    if (!view) {
      throw new NotFoundException('Product view not found');
    }
    await this.prisma.productView.delete({ where: { id: viewId } });
  }

  /**
   * Upsert print area for a view (admin)
   */
  async upsertPrintArea(
    productId: string,
    productViewId: string,
    dto: CreatePrintAreaDto | UpdatePrintAreaDto,
  ) {
    await this.assertProductView(productId, productViewId);
    return this.prisma.printArea.upsert({
      where: { productId_productViewId: { productId, productViewId } },
      create: {
        productId,
        productViewId,
        x: dto.x ?? 0,
        y: dto.y ?? 0,
        width: dto.width ?? 0,
        height: dto.height ?? 0,
        rotationAllowed: dto.rotationAllowed ?? false,
        maxLayers: dto.maxLayers,
        maxColors: dto.maxColors,
      },
      update: {
        ...(dto.x !== undefined && { x: dto.x }),
        ...(dto.y !== undefined && { y: dto.y }),
        ...(dto.width !== undefined && { width: dto.width }),
        ...(dto.height !== undefined && { height: dto.height }),
        ...(dto.rotationAllowed !== undefined && {
          rotationAllowed: dto.rotationAllowed,
        }),
        ...(dto.maxLayers !== undefined && { maxLayers: dto.maxLayers }),
        ...(dto.maxColors !== undefined && { maxColors: dto.maxColors }),
      },
    });
  }

  /**
   * Create a template layer (admin)
   */
  async createTemplateLayer(
    productId: string,
    productViewId: string,
    dto: CreateTemplateLayerDto,
  ) {
    await this.assertProductView(productId, productViewId);
    await this.assertProductImage(productId, dto.imageId);
    return this.prisma.workshopTemplateLayer.create({
      data: {
        productId,
        productViewId,
        key: dto.key,
        displayName: dto.displayName,
        layerType: dto.layerType,
        imageId: dto.imageId,
        blendMode: dto.blendMode ?? BlendMode.NORMAL,
        opacity: dto.opacity ?? 1.0,
        zIndex: dto.zIndex ?? 0,
        meta: dto.meta as Prisma.InputJsonValue | undefined,
      },
    });
  }

  /**
   * Update a template layer (admin)
   */
  async updateTemplateLayer(layerId: string, dto: UpdateTemplateLayerDto) {
    const layer = await this.prisma.workshopTemplateLayer.findUnique({
      where: { id: layerId },
    });
    if (!layer) {
      throw new NotFoundException('Template layer not found');
    }
    if (dto.imageId) {
      await this.assertProductImage(layer.productId, dto.imageId);
    }
    return this.prisma.workshopTemplateLayer.update({
      where: { id: layerId },
      data: {
        ...(dto.key && { key: dto.key }),
        ...(dto.displayName !== undefined && { displayName: dto.displayName }),
        ...(dto.layerType && { layerType: dto.layerType }),
        ...(dto.imageId && { image: { connect: { id: dto.imageId } } }),
        ...(dto.blendMode && { blendMode: dto.blendMode }),
        ...(dto.opacity !== undefined && { opacity: dto.opacity }),
        ...(dto.zIndex !== undefined && { zIndex: dto.zIndex }),
        ...(dto.meta !== undefined && {
          meta: dto.meta as Prisma.InputJsonValue,
        }),
      },
    });
  }

  /**
   * Delete a template layer (admin)
   */
  async deleteTemplateLayer(layerId: string) {
    const layer = await this.prisma.workshopTemplateLayer.findUnique({
      where: { id: layerId },
    });
    if (!layer) {
      throw new NotFoundException('Template layer not found');
    }
    await this.prisma.workshopTemplateLayer.delete({ where: { id: layerId } });
  }

  /**
   * Create a template effect (admin)
   */
  async createTemplateEffect(
    productId: string,
    productViewId: string,
    dto: CreateTemplateEffectDto,
  ) {
    await this.assertProductView(productId, productViewId);
    await this.assertOption(productId, dto.optionId);
    await this.assertOptionValue(dto.optionValueId, dto.optionId);
    await this.assertTemplateLayer(productViewId, dto.templateLayerId);
    if (
      dto.effectType === TemplateEffectType.REPLACE_IMAGE &&
      !dto.replacementImageId
    ) {
      throw new BadRequestException('replacementImageId is required');
    }
    if (dto.replacementImageId) {
      await this.assertProductImage(productId, dto.replacementImageId);
    }
    return this.prisma.optionValueTemplateEffect.create({
      data: {
        productId,
        productViewId,
        optionId: dto.optionId,
        optionValueId: dto.optionValueId,
        templateLayerId: dto.templateLayerId,
        effectType: dto.effectType,
        tintHex: dto.tintHex,
        replacementImageId: dto.replacementImageId,
        meta: dto.meta as Prisma.InputJsonValue | undefined,
      } as Prisma.OptionValueTemplateEffectUncheckedCreateInput,
    });
  }

  /**
   * Update a template effect (admin)
   */
  async updateTemplateEffect(effectId: string, dto: UpdateTemplateEffectDto) {
    const effect = await this.prisma.optionValueTemplateEffect.findUnique({
      where: { id: effectId },
    });
    if (!effect) {
      throw new NotFoundException('Template effect not found');
    }
    if (dto.optionId) {
      await this.assertOption(effect.productId, dto.optionId);
    }
    if (dto.optionValueId) {
      const optionId = dto.optionId ?? effect.optionId;
      await this.assertOptionValue(dto.optionValueId, optionId);
    }
    if (dto.templateLayerId) {
      await this.assertTemplateLayer(effect.productViewId, dto.templateLayerId);
    }
    if (dto.replacementImageId) {
      await this.assertProductImage(effect.productId, dto.replacementImageId);
    }
    return this.prisma.optionValueTemplateEffect.update({
      where: { id: effectId },
      data: {
        ...(dto.optionId && { optionId: dto.optionId }),
        ...(dto.optionValueId && { optionValueId: dto.optionValueId }),
        ...(dto.templateLayerId && { templateLayerId: dto.templateLayerId }),
        ...(dto.effectType && { effectType: dto.effectType }),
        ...(dto.tintHex !== undefined && { tintHex: dto.tintHex }),
        ...(dto.replacementImageId !== undefined && {
          replacementImageId: dto.replacementImageId,
        }),
        ...(dto.meta !== undefined && {
          meta: dto.meta as Prisma.InputJsonValue,
        }),
      } as Prisma.OptionValueTemplateEffectUncheckedUpdateInput,
    });
  }

  /**
   * Delete a template effect (admin)
   */
  async deleteTemplateEffect(effectId: string) {
    const effect = await this.prisma.optionValueTemplateEffect.findUnique({
      where: { id: effectId },
    });
    if (!effect) {
      throw new NotFoundException('Template effect not found');
    }
    await this.prisma.optionValueTemplateEffect.delete({
      where: { id: effectId },
    });
  }

  /**
   * Create or update product price (admin).
   *
   * TTW-331: one journal entry per real change, in the same transaction, under a lock on the
   * product's prices so the entries form a chain. A save that changes nothing writes nothing.
   */
  async upsertProductPrice(productId: string, dto: CreateProductPriceDto) {
    await this.assertProductExists(productId);
    return this.runPriceWrite(async () =>
      this.prisma.$transaction(async (tx) => {
        await lockForAudit(tx, 'product_price', productId);
        return keepingSellable(tx, productId, async () => {
          const existing = await tx.productPrice.findUnique({
            where: {
              productId_currency: { productId, currency: dto.currency },
            },
          });
          const before = existing ? priceSnapshot(existing) : null;
          if (
            existing &&
            before &&
            !snapshotChanged(before, {
              currency: dto.currency,
              amount: money(dto.amount),
              compareAt:
                dto.compareAt === undefined
                  ? before.compareAt
                  : money(dto.compareAt),
            })
          ) {
            return existing;
          }
          const row = await tx.productPrice.upsert({
            where: {
              productId_currency: { productId, currency: dto.currency },
            },
            create: {
              productId,
              currency: dto.currency,
              amount: dto.amount,
              compareAt: dto.compareAt,
            },
            update: { amount: dto.amount, compareAt: dto.compareAt },
          });
          await this.audit.logStrict(
            {
              eventName: 'catalog.product_price.set',
              action: existing ? AuditAction.UPDATE : AuditAction.CREATE,
              entityType: 'ProductPrice',
              entityId: row.id,
              targetType: 'Product',
              targetId: productId,
              before,
              after: priceSnapshot(row),
              metadata: changeMetadata(before, priceSnapshot(row)),
            },
            tx,
          );
          return row;
        });
      }),
    );
  }

  /**
   * Update product price (admin). TTW-331: journal entry in the same transaction.
   */
  async updateProductPrice(priceId: string, dto: UpdateProductPriceDto) {
    const found = await this.prisma.productPrice.findUnique({
      where: { id: priceId },
      select: { productId: true },
    });
    if (!found) {
      throw new NotFoundException('Product price not found');
    }
    return this.runPriceWrite(async () =>
      this.prisma.$transaction(async (tx) => {
        await lockForAudit(tx, 'product_price', found.productId);
        return keepingSellable(tx, found.productId, async () => {
          const price = await tx.productPrice.findUnique({
            where: { id: priceId },
          });
          if (!price) {
            throw new NotFoundException('Product price not found');
          }
          const before = priceSnapshot(price);
          const target = {
            currency: dto.currency ?? price.currency,
            amount:
              dto.amount !== undefined ? money(dto.amount) : before.amount,
            compareAt:
              dto.compareAt !== undefined
                ? money(dto.compareAt)
                : before.compareAt,
          };
          if (!snapshotChanged(before, target)) {
            return price;
          }
          const row = await tx.productPrice.update({
            where: { id: priceId },
            data: {
              ...(dto.currency && { currency: dto.currency }),
              ...(dto.amount !== undefined && { amount: dto.amount }),
              ...(dto.compareAt !== undefined && { compareAt: dto.compareAt }),
            },
          });
          await this.audit.logStrict(
            {
              eventName: 'catalog.product_price.update',
              action: AuditAction.UPDATE,
              entityType: 'ProductPrice',
              entityId: row.id,
              targetType: 'Product',
              targetId: found.productId,
              before,
              after: priceSnapshot(row),
              metadata: changeMetadata(before, priceSnapshot(row)),
            },
            tx,
          );
          return row;
        });
      }),
    );
  }

  /**
   * Delete product price (admin). TTW-331: journal entry in the same transaction.
   */
  async deleteProductPrice(priceId: string) {
    const found = await this.prisma.productPrice.findUnique({
      where: { id: priceId },
      select: { productId: true },
    });
    if (!found) {
      throw new NotFoundException('Product price not found');
    }
    await this.prisma.$transaction(async (tx) => {
      await lockForAudit(tx, 'product_price', found.productId);
      return keepingSellable(tx, found.productId, async () => {
        const price = await tx.productPrice.findUnique({
          where: { id: priceId },
        });
        if (!price) {
          throw new NotFoundException('Product price not found');
        }
        await tx.productPrice.delete({ where: { id: priceId } });
        await this.audit.logStrict(
          {
            eventName: 'catalog.product_price.delete',
            action: AuditAction.DELETE,
            entityType: 'ProductPrice',
            entityId: price.id,
            targetType: 'Product',
            targetId: found.productId,
            before: priceSnapshot(price),
            after: null,
            metadata: changeMetadata(priceSnapshot(price), null),
          },
          tx,
        );
      });
    });
  }

  /**
   * Create or update variant price (admin). TTW-331: journal entry in the same transaction.
   */
  async upsertVariantPrice(variantId: string, dto: CreateVariantPriceDto) {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: variantId },
    });
    if (!variant) {
      throw new NotFoundException('Variant not found');
    }
    return this.runPriceWrite(async () =>
      this.prisma.$transaction(async (tx) => {
        await lockForAudit(tx, 'variant_price', variantId);
        return keepingSellable(tx, variant.productId, async () => {
          const existing = await tx.variantPrice.findUnique({
            where: {
              variantId_currency: { variantId, currency: dto.currency },
            },
          });
          const before = existing ? priceSnapshot(existing) : null;
          if (
            existing &&
            before &&
            !snapshotChanged(before, {
              currency: dto.currency,
              amount: money(dto.amount),
              compareAt:
                dto.compareAt === undefined
                  ? before.compareAt
                  : money(dto.compareAt),
            })
          ) {
            return existing;
          }
          const row = await tx.variantPrice.upsert({
            where: {
              variantId_currency: { variantId, currency: dto.currency },
            },
            create: {
              variantId,
              currency: dto.currency,
              amount: dto.amount,
              compareAt: dto.compareAt,
            },
            update: { amount: dto.amount, compareAt: dto.compareAt },
          });
          await this.audit.logStrict(
            {
              eventName: 'catalog.variant_price.set',
              action: existing ? AuditAction.UPDATE : AuditAction.CREATE,
              entityType: 'VariantPrice',
              entityId: row.id,
              targetType: 'ProductVariant',
              targetId: variantId,
              before,
              after: priceSnapshot(row),
              metadata: changeMetadata(before, priceSnapshot(row), {
                productId: variant.productId,
                sku: variant.sku,
              }),
            },
            tx,
          );
          return row;
        });
      }),
    );
  }

  /**
   * Update variant price (admin). TTW-331: journal entry in the same transaction.
   */
  async updateVariantPrice(priceId: string, dto: UpdateVariantPriceDto) {
    const found = await this.prisma.variantPrice.findUnique({
      where: { id: priceId },
      select: {
        variantId: true,
        variant: { select: { productId: true, sku: true } },
      },
    });
    if (!found) {
      throw new NotFoundException('Variant price not found');
    }
    return this.runPriceWrite(async () =>
      this.prisma.$transaction(async (tx) => {
        await lockForAudit(tx, 'variant_price', found.variantId);
        return keepingSellable(tx, found.variant.productId, async () => {
          const price = await tx.variantPrice.findUnique({
            where: { id: priceId },
          });
          if (!price) {
            throw new NotFoundException('Variant price not found');
          }
          const before = priceSnapshot(price);
          const target = {
            currency: dto.currency ?? price.currency,
            amount:
              dto.amount !== undefined ? money(dto.amount) : before.amount,
            compareAt:
              dto.compareAt !== undefined
                ? money(dto.compareAt)
                : before.compareAt,
          };
          if (!snapshotChanged(before, target)) {
            return price;
          }
          const row = await tx.variantPrice.update({
            where: { id: priceId },
            data: {
              ...(dto.currency && { currency: dto.currency }),
              ...(dto.amount !== undefined && { amount: dto.amount }),
              ...(dto.compareAt !== undefined && { compareAt: dto.compareAt }),
            },
          });
          await this.audit.logStrict(
            {
              eventName: 'catalog.variant_price.update',
              action: AuditAction.UPDATE,
              entityType: 'VariantPrice',
              entityId: row.id,
              targetType: 'ProductVariant',
              targetId: found.variantId,
              before,
              after: priceSnapshot(row),
              metadata: changeMetadata(before, priceSnapshot(row), {
                productId: found.variant.productId,
                sku: found.variant.sku,
              }),
            },
            tx,
          );
          return row;
        });
      }),
    );
  }

  /**
   * Delete variant price (admin). TTW-331: journal entry in the same transaction.
   */
  async deleteVariantPrice(priceId: string) {
    const found = await this.prisma.variantPrice.findUnique({
      where: { id: priceId },
      select: {
        variantId: true,
        variant: { select: { productId: true, sku: true } },
      },
    });
    if (!found) {
      throw new NotFoundException('Variant price not found');
    }
    await this.prisma.$transaction(async (tx) => {
      await lockForAudit(tx, 'variant_price', found.variantId);
      return keepingSellable(tx, found.variant.productId, async () => {
        const price = await tx.variantPrice.findUnique({
          where: { id: priceId },
        });
        if (!price) {
          throw new NotFoundException('Variant price not found');
        }
        await tx.variantPrice.delete({ where: { id: priceId } });
        await this.audit.logStrict(
          {
            eventName: 'catalog.variant_price.delete',
            action: AuditAction.DELETE,
            entityType: 'VariantPrice',
            entityId: price.id,
            targetType: 'ProductVariant',
            targetId: found.variantId,
            before: priceSnapshot(price),
            after: null,
            metadata: changeMetadata(priceSnapshot(price), null, {
              productId: found.variant.productId,
              sku: found.variant.sku,
            }),
          },
          tx,
        );
      });
    });
  }

  /** TTW-331: a price edited to a currency the product already has answers 409, not 500. */
  private async runPriceWrite<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ConflictException(
          'A price in this currency already exists here',
        );
      }
      throw err;
    }
  }

  // ─── Variant regeneration (TTW-332) ─────────────────────────────────

  /**
   * Run an option or value change and the variant regeneration as ONE
   * transaction, under a lock on the product row.
   *
   * If the change would lose data (prices, stock, tiers, discounts, images,
   * upcharges, template effects, or disable ordered variants) and the caller
   * has not confirmed the exact plan with `confirmPlanHash`, everything is
   * rolled back and a 409 VARIANT_DATA_LOSS carries the plan and its hash.
   */
  private async runOptionChange<T>(args: {
    productId: string;
    operation: string;
    body: unknown;
    confirmPlanHash?: string;
    optionLevel?: (tx: Prisma.TransactionClient) => Promise<OptionLevelData>;
    mutate: (tx: Prisma.TransactionClient) => Promise<T>;
  }): Promise<T & { variantsCreated: { count: number; ids: string[] } }> {
    return this.prisma.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM products WHERE id = ${args.productId} FOR UPDATE`;
        if (locked.length === 0) {
          throw new NotFoundException('Product not found');
        }
        const optionLevel: OptionLevelData = args.optionLevel
          ? await args.optionLevel(tx)
          : { upcharges: [], templateEffectIds: [] };
        const result = await args.mutate(tx);
        const created = await this.regenerateVariants(tx, args.productId, {
          operation: args.operation,
          body: args.body,
          confirmPlanHash: args.confirmPlanHash,
          optionLevel,
        });
        return { ...(result ?? ({} as T)), variantsCreated: created } as T & {
          variantsCreated: { count: number; ids: string[] };
        };
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
  }

  /** What deleting an option or an option value also deletes by cascade. */
  private async loadOptionLevelData(
    tx: Prisma.TransactionClient,
    target: { optionId?: string; valueId?: string },
  ): Promise<OptionLevelData> {
    const valueFilter = target.optionId
      ? { optionValue: { optionId: target.optionId } }
      : { optionValueId: target.valueId };
    const effectFilter = target.optionId
      ? { optionId: target.optionId }
      : { optionValueId: target.valueId };
    const [upcharges, effects] = await Promise.all([
      tx.optionValueUpcharge.findMany({
        where: valueFilter,
        select: { optionValueId: true, currency: true, amount: true },
      }),
      tx.optionValueTemplateEffect.findMany({
        where: effectFilter,
        select: { id: true },
      }),
    ]);
    return {
      upcharges: upcharges.map((u) => ({
        optionValueId: u.optionValueId,
        currency: u.currency,
        amount: normaliseAmount(u.amount),
      })),
      templateEffectIds: effects.map((e) => e.id),
    };
  }

  /**
   * TTW-331: what a variant takes with it when it is deleted, as written in the journal: its
   * prices, quantity tiers, stock row, discount links, view prices and organiser pricing rules.
   */
  private async loadVariantCascade(
    tx: Prisma.TransactionClient,
    variantIds: string[],
  ): Promise<Map<string, VariantCascade>> {
    const [variants, prices, tiers, stock, discounts, views, policies] =
      await Promise.all([
        tx.productVariant.findMany({
          where: { id: { in: variantIds } },
          select: { id: true, sku: true, name: true, isAvailable: true },
        }),
        tx.variantPrice.findMany({
          where: { variantId: { in: variantIds } },
          orderBy: { currency: 'asc' },
        }),
        tx.bulkPricing.findMany({
          where: { variantId: { in: variantIds } },
          orderBy: [{ currency: 'asc' }, { minQuantity: 'asc' }],
        }),
        tx.inventoryItem.findMany({ where: { variantId: { in: variantIds } } }),
        tx.discountVariant.findMany({
          where: { variantId: { in: variantIds } },
        }),
        tx.productViewPricing.findMany({
          where: { variantId: { in: variantIds } },
        }),
        tx.organizerPricingPolicy.findMany({
          where: { variantId: { in: variantIds } },
          select: { variantId: true },
        }),
      ]);
    const result = new Map<string, VariantCascade>();
    for (const v of variants) {
      const item = stock.find((i) => i.variantId === v.id);
      result.set(v.id, {
        sku: v.sku,
        name: v.name,
        isAvailable: v.isAvailable,
        prices: prices
          .filter((p) => p.variantId === v.id)
          .map((p) => priceSnapshot(p)),
        bulkTiers: tiers
          .filter((t) => t.variantId === v.id)
          .map((t) => ({
            minQuantity: t.minQuantity,
            maxQuantity: t.maxQuantity,
            currency: t.currency,
            pricePerUnit: money(t.pricePerUnit),
          })),
        stock: item
          ? {
              stockOnHand: item.stockOnHand,
              reserved: item.reserved,
              lowStockThreshold: item.lowStockThreshold,
              trackInventory: item.trackInventory,
            }
          : null,
        discountIds: discounts
          .filter((d) => d.variantId === v.id)
          .map((d) => d.discountId)
          .sort(),
        viewPrices: views
          .filter((p) => p.variantId === v.id)
          .map((p) => ({
            productViewId: p.productViewId,
            currency: p.currency,
            surchargeAmount: money(p.surchargeAmount),
          })),
        organizerPricingRules: policies.filter((p) => p.variantId === v.id)
          .length,
      });
    }
    return result;
  }

  /** TTW-331: does a deleted variant carry anything worth a journal entry on its own? */
  private variantCascadeHasData(c: VariantCascade): boolean {
    return (
      c.prices.length > 0 ||
      c.bulkTiers.length > 0 ||
      c.stock !== null ||
      c.discountIds.length > 0 ||
      c.viewPrices.length > 0 ||
      c.organizerPricingRules > 0
    );
  }

  /** TTW-331: one entry for one deletion and everything that went with it (in its transaction). */
  private async logCascadeDelete(
    tx: Prisma.TransactionClient,
    input: {
      entityType:
        | 'ProductVariant'
        | 'Product'
        | 'ProductOption'
        | 'ProductOptionValue';
      entityId: string;
      productId: string | null;
      before: Record<string, unknown>;
      metadata?: Record<string, unknown>;
    },
  ): Promise<void> {
    await this.audit.logStrict(
      {
        eventName: 'catalog.variant.delete_cascade',
        action: AuditAction.DELETE,
        entityType: input.entityType,
        entityId: input.entityId,
        targetType: input.productId ? 'Product' : null,
        targetId: input.productId,
        before: input.before,
        after: null,
        metadata: input.metadata ?? {},
      },
      tx,
    );
  }

  /** Everything a variant holds that the plan would remove. */
  private async loadVariantSnapshots(
    tx: Prisma.TransactionClient,
    variants: PlanVariant[],
    ids: string[],
  ): Promise<Map<string, VariantDataSnapshot>> {
    const byId = new Map(variants.map((v) => [v.id, v]));
    const [
      prices,
      inventory,
      tiers,
      discounts,
      images,
      viewPricings,
      policies,
    ] = await Promise.all([
      tx.variantPrice.findMany({ where: { variantId: { in: ids } } }),
      tx.inventoryItem.findMany({ where: { variantId: { in: ids } } }),
      tx.bulkPricing.findMany({
        where: { variantId: { in: ids } },
        select: { id: true, variantId: true },
      }),
      tx.discountVariant.findMany({ where: { variantId: { in: ids } } }),
      tx.productImage.findMany({
        where: { variantId: { in: ids } },
        select: { id: true, variantId: true },
      }),
      tx.productViewPricing.findMany({
        where: { variantId: { in: ids } },
        select: { id: true, variantId: true },
      }),
      tx.organizerPricingPolicy.findMany({
        where: { variantId: { in: ids } },
        select: { id: true, variantId: true },
      }),
    ]);
    const snapshots = new Map<string, VariantDataSnapshot>();
    for (const id of ids) {
      const v = byId.get(id);
      const inv = inventory.find((i) => i.variantId === id);
      snapshots.set(id, {
        variantId: id,
        name: v?.name ?? '',
        sku: v?.sku ?? '',
        isAvailable: v?.isAvailable ?? false,
        prices: prices
          .filter((p) => p.variantId === id)
          .map((p) => ({
            currency: p.currency,
            amount: normaliseAmount(p.amount),
          })),
        stockOnHand: inv ? inv.stockOnHand : null,
        reserved: inv ? inv.reserved : null,
        bulkTierIds: tiers.filter((t) => t.variantId === id).map((t) => t.id),
        discountIds: discounts
          .filter((d) => d.variantId === id)
          .map((d) => d.discountId),
        imageIds: images.filter((i) => i.variantId === id).map((i) => i.id),
        viewPricingIds: viewPricings
          .filter((p) => p.variantId === id)
          .map((p) => p.id),
        organizerPolicyIds: policies
          .filter((p) => p.variantId === id)
          .map((p) => p.id),
        hasOrderOrHistory: v?.hasOrderOrHistory ?? false,
      });
    }
    return snapshots;
  }

  /**
   * Bring the variants in line with the option x value matrix. Runs inside
   * the caller's transaction. Returns the variants it created.
   *
   * - Matching, survivor choice and stale handling come from the pure
   *   `planVariantChanges`.
   * - Variants with an order or stock history are never deleted: they are
   *   retired (disabled, detached from the options).
   * - New variants start unavailable: nothing is sold before the admin has
   *   set a price and stock.
   */
  private async regenerateVariants(
    tx: Prisma.TransactionClient,
    productId: string,
    ctx: {
      operation: string;
      body: unknown;
      confirmPlanHash?: string;
      optionLevel: OptionLevelData;
    },
  ): Promise<{ count: number; ids: string[] }> {
    const product = await tx.product.findUnique({
      where: { id: productId },
      include: {
        options: {
          include: {
            values: {
              orderBy: [
                { sortOrder: 'asc' },
                { valueCode: 'asc' },
                { id: 'asc' },
              ],
            },
          },
          orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }, { id: 'asc' }],
        },
        variants: {
          include: {
            optionValues: {
              select: { optionId: true, optionValueId: true },
            },
          },
        },
      },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const totalCombos = product.options.length
      ? product.options.reduce((acc, o) => acc * o.values.length, 1)
      : 0;
    if (totalCombos > MAX_VARIANTS_PER_PRODUCT) {
      throw new BadRequestException(
        `Variant combination count would exceed ${MAX_VARIANTS_PER_PRODUCT}. Reduce option values.`,
      );
    }

    const variantIds = product.variants.map((v) => v.id);
    const [orderRows, movementRows, priceRows, inventoryRows] =
      variantIds.length === 0
        ? [[], [], [], []]
        : await Promise.all([
            tx.orderItem.findMany({
              where: { variantId: { in: variantIds } },
              select: { variantId: true },
              distinct: ['variantId'],
            }),
            tx.inventoryMovement.findMany({
              where: { variantId: { in: variantIds } },
              select: { variantId: true },
              distinct: ['variantId'],
            }),
            tx.variantPrice.findMany({
              where: { variantId: { in: variantIds } },
              select: { variantId: true },
              distinct: ['variantId'],
            }),
            tx.inventoryItem.findMany({
              where: { variantId: { in: variantIds } },
              select: { variantId: true, stockOnHand: true, reserved: true },
            }),
          ]);
    const withHistory = new Set([
      ...orderRows.map((r) => r.variantId),
      ...movementRows.map((r) => r.variantId),
    ]);
    const withPrice = new Set(priceRows.map((r) => r.variantId));
    const withStock = new Set(
      inventoryRows
        .filter((r) => r.stockOnHand > 0 || r.reserved > 0)
        .map((r) => r.variantId),
    );
    // A hand-edited reservation has no order behind it: still never delete it.
    const withReservation = new Set(
      inventoryRows.filter((r) => r.reserved > 0).map((r) => r.variantId),
    );

    const planVariants: PlanVariant[] = product.variants.map((v) => ({
      id: v.id,
      name: v.name,
      sku: v.sku,
      isAvailable: v.isAvailable,
      createdAt: v.createdAt,
      hasOrderOrHistory: withHistory.has(v.id) || withReservation.has(v.id),
      hasData: withPrice.has(v.id) || withStock.has(v.id),
      optionValues: v.optionValues,
    }));

    const plan = planVariantChanges({
      slug: product.slug,
      options: product.options.map((o) => ({
        id: o.id,
        values: o.values.map((val) => ({
          id: val.id,
          valueCode: val.valueCode,
          displayName: val.displayName,
        })),
      })),
      variants: planVariants,
    });

    // ── Confirmation gate ───────────────────────────────────────────
    const affected = [...plan.delete, ...plan.retire];
    const snapshots = await this.loadVariantSnapshots(
      tx,
      planVariants,
      affected,
    );
    const needsConfirmation = planNeedsConfirmation({
      plan,
      snapshots,
      optionLevel: ctx.optionLevel,
    });
    if (needsConfirmation) {
      const planHash = hashFingerprint(
        buildPlanFingerprint({
          operation: `${productId}:${ctx.operation}`,
          body: ctx.body,
          plan,
          snapshots,
          optionLevel: ctx.optionLevel,
        }),
      );
      if (ctx.confirmPlanHash !== planHash) {
        throw new ConflictException(
          this.buildDataLossResponse(
            plan,
            snapshots,
            ctx.optionLevel,
            planHash,
          ),
        );
      }
    }

    // ── Write ────────────────────────────────────────────────────────
    for (const { id, name } of plan.rename) {
      await tx.productVariant.update({ where: { id }, data: { name } });
    }

    const createdIds: string[] = [];
    if (plan.create.length > 0) {
      const created = await tx.productVariant.createManyAndReturn({
        data: plan.create.map((spec) => ({
          productId: product.id,
          name: spec.name,
          sku: spec.sku,
          isAvailable: false,
        })),
        select: { id: true, sku: true },
      });
      const pairsBySku = new Map(plan.create.map((c) => [c.sku, c.pairs]));
      await tx.variantOptionValue.createMany({
        data: created.flatMap((variant) =>
          (pairsBySku.get(variant.sku) ?? []).map((pair) => ({
            variantId: variant.id,
            optionId: pair.optionId,
            optionValueId: pair.optionValueId,
          })),
        ),
      });
      createdIds.push(...created.map((c) => c.id));
    }

    // TTW-331: what disappears or is hidden here is read before it goes, and written to the
    // journal in this same transaction (a retired variant that was on sale is a change of its
    // availability; a deleted variant that held data is a cascade deletion).
    const retiringAvailable =
      plan.retire.length > 0
        ? await tx.productVariant.findMany({
            where: { id: { in: plan.retire }, isAvailable: true },
            select: { id: true, sku: true },
          })
        : [];
    const deletingCascade =
      plan.delete.length > 0
        ? await this.loadVariantCascade(tx, plan.delete)
        : new Map<string, VariantCascade>();
    if (plan.retire.length > 0) {
      await tx.variantOptionValue.deleteMany({
        where: { variantId: { in: plan.retire } },
      });
      await tx.productVariant.updateMany({
        where: { id: { in: plan.retire } },
        data: { isAvailable: false },
      });
      for (const retired of retiringAvailable) {
        await this.audit.logStrict(
          {
            eventName: 'catalog.variant.availability',
            action: AuditAction.UPDATE,
            entityType: 'ProductVariant',
            entityId: retired.id,
            targetType: 'Product',
            targetId: productId,
            before: { isAvailable: true },
            after: { isAvailable: false },
            metadata: changeMetadata(
              { isAvailable: true },
              { isAvailable: false },
              { sku: retired.sku, cause: ctx.operation },
            ),
          },
          tx,
        );
      }
    }
    if (plan.delete.length > 0) {
      await tx.productVariant.deleteMany({
        where: { id: { in: plan.delete } },
      });
      for (const [variantId, cascade] of deletingCascade) {
        if (!this.variantCascadeHasData(cascade)) continue;
        await this.logCascadeDelete(tx, {
          entityType: 'ProductVariant',
          entityId: variantId,
          productId,
          before: { ...cascade },
          metadata: { cause: ctx.operation },
        });
      }
    }

    if (needsConfirmation) {
      await this.audit.log(
        {
          eventName: 'catalog.variants.regenerated',
          action: AuditAction.UPDATE,
          entityType: 'Product',
          entityId: productId,
          targetType: 'Product',
          targetId: productId,
          metadata: {
            operation: ctx.operation,
            deletedVariantIds: plan.delete,
            retiredVariantIds: plan.retire,
            createdCount: createdIds.length,
            upchargesLost: ctx.optionLevel.upcharges.length,
            templateEffectsLost: ctx.optionLevel.templateEffectIds.length,
          },
        },
        tx,
      );
    }
    this.logger.log(
      `variants regenerated product=${productId} op=${ctx.operation.split(':')[0]} created=${createdIds.length} deleted=${plan.delete.length} retired=${plan.retire.length} renamed=${plan.rename.length} confirmed=${needsConfirmation}`,
    );
    return { count: createdIds.length, ids: createdIds };
  }

  /** Body of the 409: what would be lost, and the hash to send to confirm. */
  private buildDataLossResponse(
    plan: VariantPlan,
    snapshots: Map<string, VariantDataSnapshot>,
    optionLevel: OptionLevelData,
    planHash: string,
  ) {
    const MAX_DETAIL = 200;
    const toDetail = (id: string, action: 'delete' | 'retire') => ({
      action,
      ...(snapshots.get(id) ?? { variantId: id }),
    });
    const details = [
      ...plan.delete.map((id) => toDetail(id, 'delete')),
      ...plan.retire.map((id) => toDetail(id, 'retire')),
    ];
    return {
      statusCode: 409,
      code: 'VARIANT_DATA_LOSS',
      message:
        'This change would delete or disable variants that hold data. Review the plan and confirm with planHash.',
      planHash,
      totals: {
        variantsDeleted: plan.delete.length,
        variantsRetired: plan.retire.length,
        variantsCreated: plan.create.length,
        upchargesLost: optionLevel.upcharges.length,
        templateEffectsLost: optionLevel.templateEffectIds.length,
        detailCap: MAX_DETAIL,
      },
      plan: {
        variants: details.slice(0, MAX_DETAIL),
        collisions: plan.collisions,
        optionLevel,
      },
    };
  }

  private async assertProductExists(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
  }

  private async assertProductView(productId: string, viewId: string) {
    const view = await this.prisma.productView.findUnique({
      where: { id: viewId },
      select: { id: true, productId: true },
    });
    if (!view || view.productId !== productId) {
      throw new BadRequestException('Product view does not belong to product');
    }
  }

  private async assertProductImage(productId: string, imageId: string) {
    const image = await this.prisma.productImage.findUnique({
      where: { id: imageId },
      select: { id: true, productId: true },
    });
    if (!image || image.productId !== productId) {
      throw new BadRequestException('Image does not belong to product');
    }
  }

  private async hasOtherColorOption(
    productId: string,
    optionId: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const product = await db.product.findUnique({
      where: { id: productId },
      select: { options: { select: { id: true, code: true } } },
    });
    return (
      product?.options.some(
        (other) => other.id !== optionId && isColorOptionCode(other.code),
      ) ?? false
    );
  }

  /** A product has each option code once: a second one is a conflict, not a server error. */
  private async writeOption<T>(write: () => PromiseLike<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'This product already has an option with this code',
        );
      }
      throw error;
    }
  }

  private async assertOption(productId: string, optionId: string) {
    const option = await this.prisma.productOption.findUnique({
      where: { id: optionId },
      select: { id: true, productId: true },
    });
    if (!option || option.productId !== productId) {
      throw new BadRequestException('Option does not belong to product');
    }
  }

  private async assertOptionValue(optionValueId: string, optionId: string) {
    const value = await this.prisma.productOptionValue.findUnique({
      where: { id: optionValueId },
      select: { id: true, optionId: true },
    });
    if (!value || value.optionId !== optionId) {
      throw new BadRequestException('Option value does not belong to option');
    }
  }

  private async assertTemplateLayer(productViewId: string, layerId: string) {
    const layer = await this.prisma.workshopTemplateLayer.findUnique({
      where: { id: layerId },
      select: { id: true, productViewId: true },
    });
    if (!layer || layer.productViewId !== productViewId) {
      throw new BadRequestException('Template layer does not belong to view');
    }
  }

  /**
   * Return everything the Design Workshop editor needs to initialise for a product,
   * in a single request: product metadata, options, views with print areas,
   * template layers (with resolved image URLs), and option-value effects.
   */
  async getWorkshopContext(productId: string) {
    // Public read: a draft or archived product stays hidden, as in `findOne`.
    const product = await this.prisma.product.findUnique({
      where: { id: productId, status: ProductStatus.ACTIVE },
      include: {
        options: {
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            name: true,
            sortOrder: true,
            values: {
              orderBy: { sortOrder: 'asc' },
              select: {
                id: true,
                displayName: true,
                valueCode: true,
                metadata: true,
                sortOrder: true,
              },
            },
          },
        },
        views: {
          orderBy: { sortOrder: 'asc' },
          select: {
            id: true,
            key: true,
            displayName: true,
            sortOrder: true,
            isDesignable: true,
            isDefault: true,
            printAreas: {
              select: {
                id: true,
                x: true,
                y: true,
                width: true,
                height: true,
                rotationAllowed: true,
                maxLayers: true,
                maxColors: true,
              },
            },
            templateLayers: {
              orderBy: { zIndex: 'asc' },
              select: {
                id: true,
                key: true,
                displayName: true,
                layerType: true,
                blendMode: true,
                opacity: true,
                zIndex: true,
                meta: true,
                image: {
                  select: {
                    mediaAsset: {
                      select: {
                        derivatives: {
                          select: { type: true, url: true },
                        },
                      },
                    },
                  },
                },
              },
            },
            templateEffects: {
              select: {
                id: true,
                optionValueId: true,
                templateLayerId: true,
                effectType: true,
                tintHex: true,
                meta: true,
                replacementImage: {
                  select: {
                    mediaAsset: {
                      select: {
                        derivatives: {
                          select: { type: true, url: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const views = product.views.map((view) => ({
      id: view.id,
      key: view.key,
      displayName: view.displayName,
      sortOrder: view.sortOrder,
      isDesignable: view.isDesignable,
      isDefault: view.isDefault,
      printArea: view.printAreas[0] ?? null,
      templateLayers: view.templateLayers.map((layer) => ({
        id: layer.id,
        key: layer.key,
        displayName: layer.displayName,
        layerType: layer.layerType,
        blendMode: layer.blendMode,
        opacity: layer.opacity,
        zIndex: layer.zIndex,
        meta: layer.meta,
        imageUrl: this.resolveImageUrl(
          layer.image?.mediaAsset?.derivatives,
          MediaDerivativeType.DISPLAY,
        ),
      })),
      effects: view.templateEffects.map((effect) => ({
        id: effect.id,
        optionValueId: effect.optionValueId,
        templateLayerId: effect.templateLayerId,
        effectType: effect.effectType,
        tintHex: effect.tintHex,
        meta: effect.meta,
        replacementImageUrl: this.resolveImageUrl(
          effect.replacementImage?.mediaAsset?.derivatives,
          MediaDerivativeType.DISPLAY,
        ),
      })),
    }));

    return {
      product: {
        id: product.id,
        name: product.name,
        slug: product.slug,
        options: product.options,
      },
      views,
    };
  }
}
