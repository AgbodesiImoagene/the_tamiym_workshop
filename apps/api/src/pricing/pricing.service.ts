import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type {
  PricingLineItemInput,
  PricingLineItemOutput,
  PricingBreakdown,
  ShippingBreakdown,
  QuoteMode,
} from './pricing.types';
import type { QuoteRequestDto } from './dto/quote-request.dto';
import {
  roundToMinor,
  roundToDisplayGranularity,
  toMinorUnits,
} from './currency-rounding';
import { PRICING_POLICY_VERSION, type QuoteResult } from './pricing-policy';
import { applyDiscounts, type DiscountRow } from './discount-engine';
import {
  PUBLIC_CAMPAIGN_PRICE_DISCLOSURE,
  resolveCampaignLinePrice,
} from './campaign-line-price';
import { ShippingDestinationResolver } from '../shipping/shipping-destination-resolver.service';
import { ShippingRateEngine } from '../shipping/shipping-rate-engine.service';
import {
  assertAddressDeliverable,
  DELIVERABILITY_GEO_STATE_SELECT,
} from '../shipping/address-deliverability';
import { shippingAddressNotCovered } from '../shipping/shipping.errors';
import {
  CampaignStatus,
  ModerationStatus,
  ProductStatus,
} from '../generated/prisma/enums';
import type {
  CanonicalShippingAddress,
  ShipmentSummary,
  ShipmentSummaryLine,
  ShippingOption,
} from '../shipping/shipping.types';
import { formatVariantDisplaySnapshot } from '../orders/order-item-snapshot';
import {
  assertDesignsNotRejected,
  assertDesignsOrderableBy,
} from './design-order-eligibility';
import {
  isProductOrderable,
  productNotAvailable,
  variantNotAvailable,
  variantNotFound,
  variantNotPriced,
} from './product-orderability';

/** Sellable public campaign product offer (TTW-031). */
export type PublicCampaignOffer = {
  campaignProductId: string;
  productId: string;
  product: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
  };
  design: {
    id: string;
    name: string;
    thumbnailUrl: string | null;
  };
  baseAmountMinor: number;
  currency: string;
  priceDisclosure: string;
  options: Array<{
    id: string;
    code: string;
    name: string;
    sortOrder: number;
    values: Array<{
      id: string;
      valueCode: string;
      displayName: string;
      sortOrder: number;
      metadata: Record<string, unknown> | null;
    }>;
  }>;
  variants: Array<{
    id: string;
    optionValueIds: string[];
    optionValueCodes: string[];
    available: boolean;
    unitAmountMinor: number;
    currency: string;
  }>;
};

/** Owner-only DRAFT preview offer (TTW-035) — TTW-031 shape + non-purchasable watermark. */
export type OwnerDraftPreviewOffer = PublicCampaignOffer & {
  purchasable: false;
  previewWatermark: 'DRAFT';
  design: PublicCampaignOffer['design'] & {
    moderationStatus: ModerationStatus;
  };
};

type CampaignProductOfferSource = {
  id: string;
  productId: string;
  designId: string | null;
  product: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    status: ProductStatus;
    options: Array<{
      id: string;
      code: string;
      name: string;
      sortOrder: number;
      values: Array<{
        id: string;
        valueCode: string;
        displayName: string;
        sortOrder: number;
        metadata: unknown;
      }>;
    }>;
    variants: Array<{
      id: string;
      isAvailable: boolean;
      optionValues: Array<{
        optionId: string;
        optionValueId: string;
        option: { id: string; code: string; sortOrder: number };
        optionValue: {
          id: string;
          valueCode: string;
          displayName: string;
          sortOrder: number;
          upcharges: Array<{ amount: unknown }>;
        };
      }>;
      inventory: {
        trackInventory: boolean;
        stockOnHand: number;
        reserved: number;
      } | null;
    }>;
  };
  design: {
    id: string;
    name: string;
    thumbnailUrl: string | null;
    moderationStatus: ModerationStatus;
  } | null;
  prices: Array<{ amount: unknown; currency: string }>;
};

type ComputedLineItem = {
  output: PricingLineItemOutput;
  shipment: ShipmentSummaryLine;
};

/**
 * Single source of truth for standard and campaign checkout pricing.
 * Pipeline: base price → option upcharge → bulk (standard only) → view surcharge → discounts → unit/line totals → shipping → VAT → rounding.
 */
@Injectable()
export class PricingService {
  private readonly logger = new Logger(PricingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly shippingDestinationResolver: ShippingDestinationResolver,
    private readonly shippingRateEngine: ShippingRateEngine,
  ) {}

  /**
   * Get a quote for a standard order (no campaign). Uses product/variant prices, bulk pricing, view surcharges, and standard discounts.
   */
  async quoteStandard(
    userId: string,
    dto: QuoteRequestDto,
  ): Promise<QuoteResult> {
    const address = await this.validateAddressForUser(
      dto.shippingAddressId,
      userId,
    );
    // TTW-239: the same design rule as order creation, before any design is read.
    await assertDesignsOrderableBy(this.prisma, userId, dto.items);
    const items: PricingLineItemInput[] = dto.items.map((i) => ({
      variantId: i.variantId,
      designId: i.designId ?? null,
      campaignId: null,
      quantity: i.quantity,
    }));
    return this.runPipeline(
      items,
      address,
      'standard',
      null,
      dto.serviceLevel,
      dto.discountCode,
    );
  }

  /**
   * Get a quote for a campaign order. All items must belong to the same campaign. Buyer price from campaign product price; only campaign discounts; no view surcharge for buyer; organizer cost basis may include views.
   */
  async quoteCampaign(
    userId: string,
    campaignId: string,
    dto: QuoteRequestDto,
  ): Promise<QuoteResult> {
    const campaign = await this.prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { id: true, status: true, endDate: true },
    });
    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }
    if (campaign.status !== CampaignStatus.ACTIVE) {
      throw new BadRequestException('Campaign is not active');
    }
    if (campaign.endDate && campaign.endDate.getTime() <= Date.now()) {
      throw new BadRequestException('Campaign has ended');
    }
    const address = await this.validateAddressForUser(
      dto.shippingAddressId,
      userId,
    );
    const items: PricingLineItemInput[] = dto.items.map((i) => ({
      variantId: i.variantId,
      designId: i.designId ?? null,
      campaignId: campaignId,
      quantity: i.quantity,
    }));
    const quote = await this.runPipeline(
      items,
      address,
      'campaign',
      campaignId,
      dto.serviceLevel,
      dto.discountCode,
    );
    // TTW-286: after the pipeline, which refuses a design the campaign does not sell.
    await assertDesignsNotRejected(
      this.prisma,
      quote.items.map((item) => item.designId),
    );
    return quote;
  }

  private async validateAddressForUser(
    addressId: string,
    userId: string,
  ): Promise<CanonicalShippingAddress> {
    const address = await this.prisma.address.findUnique({
      where: { id: addressId },
      select: {
        id: true,
        userId: true,
        addressLine1: true,
        addressLine2: true,
        city: true,
        state: true,
        postalCode: true,
        country: true,
        countryCode: true,
        locality: true,
        dependentLocality: true,
        administrativeAreaLevel1: true,
        administrativeAreaLevel2: true,
        stateCode: true,
        lgaId: true,
        // TTW-217: read with the address, so the checks cost no extra query.
        geoState: { select: DELIVERABILITY_GEO_STATE_SELECT },
        lga: { select: { isActive: true } },
      },
    });
    if (!address) {
      throw new NotFoundException('Shipping address not found');
    }
    if (address.userId !== userId) {
      throw new ForbiddenException('Access denied to this address');
    }
    // TTW-217: one place for quotes and orders (orders call the quotes), so they
    // cannot disagree. After the ownership check, so another user's address
    // reveals nothing. An address with no state code has no state to check.
    // The same rule applies to a deactivated LGA (owner decision, TTW-217).
    assertAddressDeliverable(address);
    return address;
  }

  private async runPipeline(
    items: PricingLineItemInput[],
    address: CanonicalShippingAddress,
    mode: QuoteMode,
    campaignId: string | null,
    serviceLevel?: string,
    discountCode?: string | null,
  ): Promise<QuoteResult> {
    if (!items.length) {
      throw new BadRequestException('At least one item is required');
    }

    const siteSettings = await this.getSiteSettings();
    const currency = siteSettings.currency;

    // TTW-095: product-level bulk tiers read the product's total quantity.
    const productTotals =
      mode === 'standard'
        ? await this.sumQuantityPerProduct(items)
        : new Map<string, number>();

    const lineOutputs: PricingLineItemOutput[] = [];
    const shipmentLines: ShipmentSummaryLine[] = [];
    for (const item of items) {
      const computed = await this.computeLineItem(
        item,
        mode,
        campaignId,
        currency,
        productTotals,
      );
      lineOutputs.push(computed.output);
      shipmentLines.push(computed.shipment);
    }

    // TTW-096: discounts of every scope, applied to the unit prices as a cascade.
    const appliedDiscounts = await this.applyQuoteDiscounts(
      lineOutputs,
      mode,
      campaignId,
      currency,
      discountCode,
    );

    const subtotalAmount = roundToMinor(
      lineOutputs.reduce(
        (sum, l) =>
          sum + (l.unitFinalPrice + l.unitDiscountAmount) * l.quantity,
        0,
      ),
      currency,
    );
    const discountAmount = roundToMinor(
      lineOutputs.reduce(
        (sum, l) => sum + l.unitDiscountAmount * l.quantity,
        0,
      ),
      currency,
    );
    const shipmentSummary = this.buildShipmentSummary(shipmentLines);
    const { breakdown: shippingBreakdown, options: shippingOptions } =
      await this.computeShipping(
        address,
        currency,
        siteSettings.vatAppliesToShipping,
        shipmentSummary,
        serviceLevel,
      );
    const shippingFee = shippingBreakdown.appliedFee;
    // subtotal is pre-discount; net merchandise = subtotal - discount (= sum of lineTotals).
    const merchandiseNet = roundToMinor(
      subtotalAmount - discountAmount,
      currency,
    );
    const taxableAmount =
      merchandiseNet + (siteSettings.vatAppliesToShipping ? shippingFee : 0);
    const vatRate = Number(siteSettings.vatRate);
    // Inclusive: extract embedded VAT. Exclusive: compute add-on VAT.
    const vatAmount = roundToMinor(
      siteSettings.pricesIncludeVat
        ? vatRate === 0
          ? 0
          : (taxableAmount * vatRate) / (1 + vatRate)
        : vatRate * taxableAmount,
      currency,
    );
    const totalBeforeDisplayRounding = roundToMinor(
      merchandiseNet +
        shippingFee +
        (siteSettings.pricesIncludeVat ? 0 : vatAmount),
      currency,
    );
    const totalAmount = roundToDisplayGranularity(
      totalBeforeDisplayRounding,
      currency,
    );
    const roundingAdjustment = roundToMinor(
      totalAmount - totalBeforeDisplayRounding,
      currency,
    );

    const appliedDiscountId = appliedDiscounts[0]?.discountId;

    return {
      currency,
      items: lineOutputs,
      subtotalAmount,
      discountAmount,
      appliedDiscountId,
      appliedDiscounts,
      shippingFee,
      vatAmount,
      totalAmount,
      totalBeforeDisplayRounding,
      roundingAdjustment,
      vatRate,
      pricesIncludeVat: siteSettings.pricesIncludeVat,
      vatAppliesToShipping: siteSettings.vatAppliesToShipping,
      pricingPolicyVersion: PRICING_POLICY_VERSION,
      shippingBreakdown,
      shippingOptions,
    };
  }

  private async getSiteSettings(): Promise<{
    vatRate: number;
    pricesIncludeVat: boolean;
    vatAppliesToShipping: boolean;
    currency: string;
  }> {
    const settings = await this.prisma.siteSettings.findUnique({
      where: { id: 'default' },
    });
    if (!settings) {
      // TTW-084: never price with a VAT rate nobody set. The row is created
      // by migration; if it is missing, refuse rather than charge 0% VAT.
      this.logger.error(
        'Pricing refused: site settings row "default" is missing',
      );
      throw new ServiceUnavailableException(
        'Pricing is temporarily unavailable. Please try again later.',
      );
    }
    return {
      vatRate: Number(settings.vatRate),
      pricesIncludeVat: settings.pricesIncludeVat,
      vatAppliesToShipping: settings.vatAppliesToShipping,
      currency: settings.currency,
    };
  }

  private async computeLineItem(
    item: PricingLineItemInput,
    mode: QuoteMode,
    campaignId: string | null,
    currency: string,
    productTotals: Map<string, number> = new Map(),
  ): Promise<ComputedLineItem> {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: item.variantId },
      include: {
        product: {
          include: {
            prices: { where: { currency: currency as any }, take: 1 },
            // Product-level tiers only: every tier carries a productId, so
            // this relation would also load sibling variants' tiers (TTW-271).
            bulkPricingTiers: {
              where: { variantId: null, currency: currency as any },
              orderBy: { minQuantity: 'asc' },
            },
          },
        },
        prices: { where: { currency: currency as any }, take: 1 },
        bulkPricing: {
          where: { currency: currency as any },
          orderBy: { minQuantity: 'asc' },
        },
        optionValues: {
          include: {
            option: { select: { name: true, code: true } },
            optionValue: {
              select: {
                displayName: true,
                valueCode: true,
                upcharges: { where: { currency: currency as any }, take: 1 },
              },
            },
          },
        },
        productViewPricings: {
          include: { productView: true },
          where: { currency: currency as any },
        },
      },
    });

    if (!variant) {
      throw variantNotFound(item.variantId);
    }
    const productId = variant.productId;
    // TTW-275: first, so a non-active product gets the same answer in every state.
    if (!isProductOrderable(variant.product.status)) {
      throw productNotAvailable(item.variantId);
    }
    if (!variant.isAvailable) {
      throw variantNotAvailable(item.variantId);
    }

    const variantSnapshot = variant.optionValues.map((vov) => ({
      option: vov.option.name,
      optionCode: vov.option.code,
      value: vov.optionValue.displayName,
      valueCode: vov.optionValue.valueCode,
    }));
    const productNameSnapshot = variant.product.name;
    const variantDisplaySnapshot = formatVariantDisplaySnapshot(
      variant.name,
      variant.sku,
    );

    let unitBasePrice: number;
    let organizerCostBasis: number | null = null;

    if (mode === 'campaign' && campaignId && item.designId !== undefined) {
      const campaignProduct = await this.prisma.campaignProduct.findFirst({
        where: {
          campaignId,
          productId,
          designId: item.designId || null,
        },
        include: {
          prices: { where: { currency: currency as any }, take: 1 },
        },
      });
      if (!campaignProduct) {
        throw new BadRequestException(
          `Product ${productId} is not in campaign ${campaignId} for the given design`,
        );
      }
      const cpPrice = campaignProduct.prices[0];
      if (!cpPrice) {
        throw new BadRequestException(
          `No campaign price for product ${productId}`,
        );
      }
      unitBasePrice = Number(cpPrice.amount);
      // Organizer cost: base from product/variant + view surcharges (for payout math)
      const orgBase = this.resolveBaseUnitPrice(variant);
      const viewSurchargeForOrg = await this.computeViewSurchargeForDesign(
        variant.id,
        variant.productId,
        item.designId,
        currency,
      );
      organizerCostBasis = roundToMinor(
        orgBase + viewSurchargeForOrg,
        currency,
      );
    } else {
      unitBasePrice = this.resolveBaseUnitPrice(variant);
    }

    if (unitBasePrice <= 0) {
      // TTW-361: a coded refusal lets the checkout name the cart line.
      if (mode === 'standard') {
        throw variantNotPriced(item.variantId);
      }
      throw new BadRequestException(
        `No price found for product ${productId} / variant ${item.variantId}`,
      );
    }

    const optionUpcharge = this.sumOptionValueUpcharges(variant, currency);
    let bulkAdjustment = 0;
    if (mode === 'standard') {
      const bulkTier = this.getBulkTier(
        variant,
        item.quantity,
        productTotals.get(variant.productId) ?? item.quantity,
      );
      if (bulkTier) {
        const tierPrice = Number(bulkTier.pricePerUnit);
        // TTW-240: a product tier is worked out for the product price; the
        // variant's own difference (variant price - product price) stays on
        // top. A variant's own tiers set the price, and with no product price
        // there is nothing to compare with: the tier replaces the base price.
        const productPrice = variant.product.prices[0];
        const reference =
          !bulkTier.isVariantTier && productPrice
            ? Number(productPrice.amount)
            : unitBasePrice;
        bulkAdjustment = roundToMinor(tierPrice - reference, currency);
      }
    }

    let unitViewSurcharge = 0;
    if (mode === 'standard' && item.designId) {
      unitViewSurcharge = await this.computeViewSurchargeForDesign(
        variant.id,
        variant.productId,
        item.designId,
        currency,
      );
    }
    if (mode === 'campaign' && organizerCostBasis !== null) {
      unitViewSurcharge = 0; // buyer does not pay view surcharge
    }

    // Campaign merchandise unit (pre-discount) shares resolveCampaignLinePrice with public offers.
    const campaignLine =
      mode === 'campaign'
        ? resolveCampaignLinePrice(unitBasePrice, optionUpcharge, currency)
        : null;
    const unitBeforeDiscount = campaignLine
      ? campaignLine.unitBeforeDiscount
      : roundToMinor(
          unitBasePrice + optionUpcharge + bulkAdjustment + unitViewSurcharge,
          currency,
        );
    // Discounts are applied after every line is priced (applyQuoteDiscounts, TTW-096).
    const unitDiscountAmount = 0;
    const appliedDiscountId: string | null = null;
    if (mode === 'standard' && unitBeforeDiscount <= 0) {
      // TTW-240: a negative variant difference must not price at zero or less.
      throw new BadRequestException({
        code: 'BULK_TIER_PRICE_NOT_POSITIVE',
        message: `The bulk tier leaves no positive price for variant ${item.variantId}`,
        variantId: item.variantId,
      });
    }
    const unitFinalPrice = roundToMinor(
      Math.max(0, unitBeforeDiscount - unitDiscountAmount),
      currency,
    );
    const lineTotal = roundToMinor(unitFinalPrice * item.quantity, currency);
    const pricingBreakdown: PricingBreakdown = {
      version: 1,
      unitBasePrice,
      optionValueUpcharge: optionUpcharge,
      unitViewSurcharge,
      unitDiscountAmount,
      unitFinalPrice,
    };
    if (bulkAdjustment !== 0) {
      pricingBreakdown.bulkAdjustment = bulkAdjustment;
    }
    if (organizerCostBasis !== null) {
      pricingBreakdown.organizerCostBasis = organizerCostBasis;
    }

    return {
      output: {
        productId,
        variantId: item.variantId,
        designId: item.designId,
        campaignId: item.campaignId,
        quantity: item.quantity,
        unitBasePrice,
        unitViewSurcharge,
        unitDiscountAmount,
        unitFinalPrice,
        lineTotal,
        organizerCostBasis,
        appliedDiscountId: appliedDiscountId ?? undefined,
        pricingBreakdown,
        variantSnapshot,
        productNameSnapshot,
        variantDisplaySnapshot,
        optionPresentationSnapshot: variantSnapshot,
      },
      shipment: {
        productId,
        variantId: item.variantId,
        quantity: item.quantity,
        weightGrams: variant.weightGrams ?? variant.product.weightGrams ?? null,
        packageLengthMm:
          variant.packageLengthMm ?? variant.product.packageLengthMm ?? null,
        packageWidthMm:
          variant.packageWidthMm ?? variant.product.packageWidthMm ?? null,
        packageHeightMm:
          variant.packageHeightMm ?? variant.product.packageHeightMm ?? null,
      },
    };
  }

  private resolveBaseUnitPrice(variant: {
    prices: { amount: unknown }[];
    product: { prices: { amount: unknown }[] };
  }): number {
    const vp = variant.prices[0];
    if (vp) return Number(vp.amount);
    const pp = variant.product.prices[0];
    if (pp) return Number(pp.amount);
    return 0;
  }

  private sumOptionValueUpcharges(
    variant: {
      optionValues: { optionValue: { upcharges: { amount: unknown }[] } }[];
    },
    currency: string,
  ): number {
    let sum = 0;
    for (const vov of variant.optionValues) {
      const u = vov.optionValue.upcharges[0];
      if (u) sum += Number(u.amount);
    }
    return roundToMinor(sum, currency);
  }

  /** Total ordered quantity per product, over every line of the cart (TTW-095). */
  private async sumQuantityPerProduct(
    items: PricingLineItemInput[],
  ): Promise<Map<string, number>> {
    const variantIds = [...new Set(items.map((i) => i.variantId))];
    const rows = await this.prisma.productVariant.findMany({
      where: { id: { in: variantIds } },
      select: { id: true, productId: true },
    });
    const productOf = new Map(rows.map((r) => [r.id, r.productId]));
    const totals = new Map<string, number>();
    for (const item of items) {
      const productId = productOf.get(item.variantId);
      if (!productId) continue; // unknown variant: the line itself refuses it
      totals.set(productId, (totals.get(productId) ?? 0) + item.quantity);
    }
    return totals;
  }

  private getBulkTier(
    variant: {
      product: {
        bulkPricingTiers: {
          minQuantity: number;
          maxQuantity: number | null;
          pricePerUnit: unknown;
        }[];
      };
      bulkPricing: {
        minQuantity: number;
        maxQuantity: number | null;
        pricePerUnit: unknown;
      }[];
    },
    quantity: number,
    productQuantity: number = quantity,
  ): { pricePerUnit: unknown; isVariantTier: boolean } | null {
    // A variant's own tiers read the variant's quantity; product tiers read
    // the product's total across sizes and colours (TTW-095).
    const own = variant.bulkPricing.length > 0;
    const tiers = own ? variant.bulkPricing : variant.product.bulkPricingTiers;
    const tierQuantity = own ? quantity : productQuantity;
    for (const t of tiers) {
      if (tierQuantity < t.minQuantity) continue;
      if (t.maxQuantity != null && tierQuantity > t.maxQuantity) continue;
      return { pricePerUnit: t.pricePerUnit, isVariantTier: own };
    }
    return null;
  }

  private async computeViewSurchargeForDesign(
    variantId: string,
    productId: string,
    designId: string | null,
    currency: string,
  ): Promise<number> {
    if (!designId) return 0;
    const designViews = await this.prisma.designView.findMany({
      where: { designId },
      // Stable order is required: the first view is free (no surcharge) and
      // subsequent views each carry a surcharge. Without an explicit orderBy the
      // "first" entry is non-deterministic, making the surcharge calculation
      // inconsistent across requests.
      orderBy: { id: 'asc' },
      include: {
        productView: {
          include: {
            pricingRules: {
              where: {
                productId,
                currency: currency as any,
                OR: [{ variantId: null }, { variantId }],
              },
              // No `take`: at most two rows can match (one product-level, one
              // for this variant) and the winner is chosen below by
              // specificity, never by the order the database returns them in.
            },
          },
        },
      },
    });
    let total = 0;
    let first = true;
    for (const dv of designViews) {
      if (first) {
        first = false;
        continue;
      }
      // TTW-220: the most specific row wins. A row for this variant replaces
      // the product-level row (variantId NULL), even when its amount is 0.
      const rules = dv.productView.pricingRules ?? [];
      const rule =
        rules.find((r) => r.variantId === variantId) ??
        rules.find((r) => r.variantId === null);
      if (rule) total += Number(rule.surchargeAmount);
    }
    return roundToMinor(total, currency);
  }

  /**
   * Project sellable public campaign offers from loaded campaign products.
   * Excludes non-ACTIVE products, non-APPROVED designs, unpriced rows, and offers with no variants.
   * Prices use {@link resolveCampaignLinePrice} (base + option upcharges) in integer minor units.
   */
  buildPublicCampaignOffers(
    campaignProducts: CampaignProductOfferSource[],
    currency: string,
  ): PublicCampaignOffer[] {
    const offers: PublicCampaignOffer[] = [];
    for (const cp of campaignProducts) {
      if (cp.product.status !== ProductStatus.ACTIVE) continue;
      if (
        !cp.design ||
        cp.design.moderationStatus !== ModerationStatus.APPROVED
      ) {
        continue;
      }
      const priceRow =
        cp.prices.find((p) => p.currency === currency) ?? cp.prices[0];
      if (!priceRow) continue;
      const unitBasePrice = Number(priceRow.amount);
      if (!(unitBasePrice > 0)) continue;

      const options = [...cp.product.options]
        .sort(
          (a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code),
        )
        .map((opt) => ({
          id: opt.id,
          code: opt.code,
          name: opt.name,
          sortOrder: opt.sortOrder,
          values: [...opt.values]
            .sort(
              (a, b) =>
                a.sortOrder - b.sortOrder ||
                a.valueCode.localeCompare(b.valueCode),
            )
            .map((v) => ({
              id: v.id,
              valueCode: v.valueCode,
              displayName: v.displayName,
              sortOrder: v.sortOrder,
              metadata: this.sanitizeOptionMetadata(v.metadata),
            })),
        }));

      const variants: PublicCampaignOffer['variants'] = [];
      for (const variant of cp.product.variants) {
        const available = this.isVariantPubliclyAvailable(variant);
        const optionUpcharge = this.sumOptionValueUpcharges(variant, currency);
        const line = resolveCampaignLinePrice(
          unitBasePrice,
          optionUpcharge,
          currency,
        );
        const orderedOptionValues = [...variant.optionValues].sort(
          (a, b) =>
            a.option.sortOrder - b.option.sortOrder ||
            a.option.code.localeCompare(b.option.code),
        );
        variants.push({
          id: variant.id,
          optionValueIds: orderedOptionValues.map((ov) => ov.optionValueId),
          optionValueCodes: orderedOptionValues.map(
            (ov) => ov.optionValue.valueCode,
          ),
          available,
          unitAmountMinor: toMinorUnits(line.unitBeforeDiscount, currency),
          currency,
        });
      }

      // Offer must have at least one selectable variant.
      if (!variants.some((v) => v.available)) continue;

      offers.push({
        campaignProductId: cp.id,
        productId: cp.productId,
        product: {
          id: cp.product.id,
          name: cp.product.name,
          slug: cp.product.slug,
          description: cp.product.description,
        },
        design: {
          id: cp.design.id,
          name: cp.design.name,
          thumbnailUrl: cp.design.thumbnailUrl,
        },
        baseAmountMinor: toMinorUnits(unitBasePrice, currency),
        currency,
        priceDisclosure: PUBLIC_CAMPAIGN_PRICE_DISCLOSURE,
        options,
        variants,
      });
    }
    return offers;
  }

  /**
   * Owner DRAFT preview offers (TTW-035).
   * Reuses the TTW-031 projection but allows pending/flagged designs, never marks
   * purchasable, and watermarks DRAFT. REJECTED / missing designs are excluded.
   * Does not leak cost basis or moderation notes.
   */
  buildOwnerDraftPreviewOffers(
    campaignProducts: CampaignProductOfferSource[],
    currency: string,
  ): OwnerDraftPreviewOffer[] {
    const offers: OwnerDraftPreviewOffer[] = [];
    for (const cp of campaignProducts) {
      if (cp.product.status !== ProductStatus.ACTIVE) continue;
      if (
        !cp.design ||
        cp.design.moderationStatus === ModerationStatus.REJECTED
      ) {
        continue;
      }
      const priceRow =
        cp.prices.find((p) => p.currency === currency) ?? cp.prices[0];
      if (!priceRow) continue;
      const unitBasePrice = Number(priceRow.amount);
      if (!(unitBasePrice > 0)) continue;

      const options = [...cp.product.options]
        .sort(
          (a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code),
        )
        .map((opt) => ({
          id: opt.id,
          code: opt.code,
          name: opt.name,
          sortOrder: opt.sortOrder,
          values: [...opt.values]
            .sort(
              (a, b) =>
                a.sortOrder - b.sortOrder ||
                a.valueCode.localeCompare(b.valueCode),
            )
            .map((v) => ({
              id: v.id,
              valueCode: v.valueCode,
              displayName: v.displayName,
              sortOrder: v.sortOrder,
              metadata: this.sanitizeOptionMetadata(v.metadata),
            })),
        }));

      const variants: OwnerDraftPreviewOffer['variants'] = [];
      for (const variant of cp.product.variants) {
        const available = this.isVariantPubliclyAvailable(variant);
        const optionUpcharge = this.sumOptionValueUpcharges(variant, currency);
        const line = resolveCampaignLinePrice(
          unitBasePrice,
          optionUpcharge,
          currency,
        );
        const orderedOptionValues = [...variant.optionValues].sort(
          (a, b) =>
            a.option.sortOrder - b.option.sortOrder ||
            a.option.code.localeCompare(b.option.code),
        );
        variants.push({
          id: variant.id,
          optionValueIds: orderedOptionValues.map((ov) => ov.optionValueId),
          optionValueCodes: orderedOptionValues.map(
            (ov) => ov.optionValue.valueCode,
          ),
          available,
          unitAmountMinor: toMinorUnits(line.unitBeforeDiscount, currency),
          currency,
        });
      }

      offers.push({
        campaignProductId: cp.id,
        productId: cp.productId,
        product: {
          id: cp.product.id,
          name: cp.product.name,
          slug: cp.product.slug,
          description: cp.product.description,
        },
        design: {
          id: cp.design.id,
          name: cp.design.name,
          thumbnailUrl: cp.design.thumbnailUrl,
          moderationStatus: cp.design.moderationStatus,
        },
        baseAmountMinor: toMinorUnits(unitBasePrice, currency),
        currency,
        priceDisclosure: PUBLIC_CAMPAIGN_PRICE_DISCLOSURE,
        options,
        variants,
        purchasable: false,
        previewWatermark: 'DRAFT',
      });
    }
    return offers;
  }

  /** Boolean availability only — never expose stock counts. */
  private isVariantPubliclyAvailable(variant: {
    isAvailable: boolean;
    inventory: {
      trackInventory: boolean;
      stockOnHand: number;
      reserved: number;
    } | null;
  }): boolean {
    if (!variant.isAvailable) return false;
    const inv = variant.inventory;
    if (!inv || !inv.trackInventory) return true;
    return inv.stockOnHand - inv.reserved > 0;
  }

  private sanitizeOptionMetadata(
    metadata: unknown,
  ): Record<string, unknown> | null {
    if (metadata == null || typeof metadata !== 'object') return null;
    const raw = metadata as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    if (typeof raw.hex === 'string') out.hex = raw.hex;
    return Object.keys(out).length > 0 ? out : null;
  }

  /**
   * Max organizer cost basis for a product (and optional design) across all its variants.
   * Used to enforce minimum campaign product price: effectiveFloor = variant base price + view/design surcharge per variant; no option upcharges.
   * Returns 0 if the product has no variants or none have a resolvable base price.
   */
  async getMinCampaignProductPrice(
    productId: string,
    designId: string | null,
    currency: string,
  ): Promise<number> {
    const variants = await this.prisma.productVariant.findMany({
      where: { productId },
      include: {
        prices: { where: { currency: currency as any }, take: 1 },
        product: {
          select: {
            prices: { where: { currency: currency as any }, take: 1 },
          },
        },
      },
    });
    if (variants.length === 0) return 0;
    let maxBasis = 0;
    for (const variant of variants) {
      const base = this.resolveBaseUnitPrice(variant);
      const surcharge = await this.computeViewSurchargeForDesign(
        variant.id,
        productId,
        designId,
        currency,
      );
      const basis = roundToMinor(base + surcharge, currency);
      if (basis > maxBasis) maxBasis = basis;
    }
    return maxBasis;
  }

  /**
   * TTW-096: pick and apply the discounts of a quote, then rewrite the priced
   * lines. Campaign quotes read the one active discount of the campaign (fail
   * closed when several are in effect, TTW-024); standard quotes read the
   * variant, product and sitewide order discounts that match the cart.
   */
  private async applyQuoteDiscounts(
    lines: PricingLineItemOutput[],
    mode: QuoteMode,
    campaignId: string | null,
    currency: string,
    discountCode?: string | null,
  ): Promise<Array<{ discountId: string; amountApplied: number }>> {
    const candidates =
      mode === 'campaign' && campaignId
        ? await this.loadCampaignDiscounts(campaignId)
        : await this.loadStandardDiscounts(lines, currency);
    const { lines: results, applied } = applyDiscounts({
      candidates,
      currency,
      requestedCode: discountCode,
      lines: lines.map((l) => ({
        productId: l.productId,
        variantId: l.variantId,
        quantity: l.quantity,
        unitBefore: l.unitFinalPrice,
      })),
    });
    lines.forEach((line, i) => {
      const result = results[i];
      line.unitDiscountAmount = result.unitDiscountAmount;
      line.unitFinalPrice = result.unitFinalPrice;
      line.lineTotal = roundToMinor(
        result.unitFinalPrice * line.quantity,
        currency,
      );
      line.pricingBreakdown.unitDiscountAmount = result.unitDiscountAmount;
      line.pricingBreakdown.unitFinalPrice = result.unitFinalPrice;
      line.appliedDiscountId = applied[0]?.discountId ?? null;
    });
    return applied;
  }

  private activeWindow(now: Date) {
    return [
      { startAt: null, endAt: null },
      { startAt: { lte: now }, endAt: null },
      { startAt: null, endAt: { gte: now } },
      { startAt: { lte: now }, endAt: { gte: now } },
    ];
  }

  /**
   * Fail-closed when more than one active matching DiscountCampaign exists
   * (TTW-024): never silently pick an arbitrary row under overlap.
   */
  private async loadCampaignDiscounts(
    campaignId: string,
  ): Promise<DiscountRow[]> {
    const links = await this.prisma.discountCampaign.findMany({
      where: {
        campaignId,
        discount: {
          status: 'ACTIVE',
          scope: 'CAMPAIGN',
          OR: this.activeWindow(new Date()),
        },
      },
      include: { discount: true },
      orderBy: { discountId: 'asc' },
    });
    if (links.length > 1) {
      throw new BadRequestException(
        `Campaign ${campaignId} has ${links.length} active discounts in effect; exactly one is allowed. Resolve overlapping discounts before quoting.`,
      );
    }
    return links.map((l) => l.discount as DiscountRow);
  }

  private async loadStandardDiscounts(
    lines: PricingLineItemOutput[],
    currency: string,
  ): Promise<DiscountRow[]> {
    const variantIds = [...new Set(lines.map((l) => l.variantId))];
    const productIds = [...new Set(lines.map((l) => l.productId))];
    const rows = await this.prisma.discount.findMany({
      where: {
        status: 'ACTIVE',
        type: { not: 'BULK' },
        OR: this.activeWindow(new Date()).map((window) => ({ ...window })),
        AND: [
          {
            OR: [
              {
                scope: 'VARIANT',
                variants: { some: { variantId: { in: variantIds } } },
              },
              {
                scope: 'PRODUCT',
                products: { some: { productId: { in: productIds } } },
              },
              {
                scope: 'ORDER',
                variants: { none: {} },
                products: { none: {} },
                campaigns: { none: {} },
              },
            ],
          },
        ],
      },
      include: {
        variants: { select: { variantId: true } },
        products: { select: { productId: true } },
      },
      orderBy: { id: 'asc' },
    });
    void currency;
    return rows as DiscountRow[];
  }

  private buildShipmentSummary(lines: ShipmentSummaryLine[]): ShipmentSummary {
    const totalQuantity = lines.reduce((sum, line) => sum + line.quantity, 0);
    const totalWeightGrams = lines.every((line) => line.weightGrams != null)
      ? lines.reduce(
          (sum, line) => sum + Number(line.weightGrams ?? 0) * line.quantity,
          0,
        )
      : null;
    const packageLengthMm = this.maxDimension(
      lines.map((line) => line.packageLengthMm),
    );
    const packageWidthMm = this.maxDimension(
      lines.map((line) => line.packageWidthMm),
    );
    const packageHeightMm = lines.every((line) => line.packageHeightMm != null)
      ? lines.reduce(
          (sum, line) =>
            sum + Number(line.packageHeightMm ?? 0) * line.quantity,
          0,
        )
      : null;

    return {
      totalQuantity,
      totalWeightGrams,
      packageLengthMm,
      packageWidthMm,
      packageHeightMm,
      lineItems: lines,
    };
  }

  private maxDimension(values: Array<number | null>) {
    const filtered = values.filter((value): value is number => value != null);
    if (filtered.length !== values.length) {
      return null;
    }
    return filtered.length ? Math.max(...filtered) : null;
  }

  /**
   * TTW-086: an address outside every zone, or in a zone without an active
   * rate, is refused. Never fall back to a ₦0 fee: the workshop would pay for
   * delivery. An explicit ₦0 rate set by an admin is a real breakdown and
   * stays valid.
   */
  private async computeShipping(
    address: CanonicalShippingAddress,
    currency: string,
    vatAppliedToShipping: boolean,
    shipment: ShipmentSummary,
    serviceLevel?: string,
  ): Promise<{ breakdown: ShippingBreakdown; options: ShippingOption[] }> {
    const destination =
      await this.shippingDestinationResolver.resolveAddress(address);
    if (!destination) {
      this.logShippingNotCovered('NO_ZONE', address, null);
      throw shippingAddressNotCovered();
    }

    // TTW-153: the delivery option the customer chose (STANDARD, or the
    // cheapest offer, when none), and every option of the zone.
    const quote = await this.shippingRateEngine.quoteWithOptions({
      destination,
      currency,
      shipment,
      vatAppliedToShipping,
      ...(serviceLevel ? { serviceLevel } : {}),
    });
    if (!quote) {
      this.logShippingNotCovered('NO_RATE', address, destination.zoneId);
      throw shippingAddressNotCovered();
    }
    return { breakdown: quote.selected, options: quote.options };
  }

  /** Coarse location only (country, state code, zone): no street, city or user. */
  private logShippingNotCovered(
    reason: 'NO_ZONE' | 'NO_RATE',
    address: CanonicalShippingAddress,
    zoneId: string | null,
  ) {
    this.logger.warn(
      `Quote refused: address not covered by any shipping rate ` +
        `(reason=${reason}, country=${address.countryCode}, ` +
        `state=${address.stateCode ?? 'none'}, zone=${zoneId ?? 'none'})`,
    );
  }
}
