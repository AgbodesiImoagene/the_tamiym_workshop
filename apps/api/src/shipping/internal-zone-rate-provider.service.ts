import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { ShippingRateProvider } from '../generated/prisma/enums';
import { DEFAULT_SERVICE_LEVEL, quotableRateQuery } from './quotable-rate';
import { PrismaService } from '../prisma/prisma.service';
import { shippingWeightUnknown } from './shipping.errors';
import type {
  ShipmentSummary,
  ShippingQuoteBreakdown,
  ShippingQuoteRequest,
  ShippingRateProviderContract,
} from './shipping.types';

// Prisma generates a strict enum for the currency column.
// Map from the runtime string to the correct literal type.
const SUPPORTED_CURRENCIES = ['NGN'] as const;
type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

function assertSupportedCurrency(c: string): SupportedCurrency {
  if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(c)) {
    throw new BadRequestException(
      `Unsupported shipping currency "${c}". Supported: ${SUPPORTED_CURRENCIES.join(', ')}`,
    );
  }
  return c as SupportedCurrency;
}

@Injectable()
export class InternalZoneRateProvider implements ShippingRateProviderContract {
  constructor(private readonly prisma: PrismaService) {}

  supports(request: ShippingQuoteRequest) {
    return request.destination.countryCode.length > 0;
  }

  async quote(
    request: ShippingQuoteRequest,
  ): Promise<ShippingQuoteBreakdown | null> {
    const now = request.now ?? new Date();
    const serviceLevel = request.serviceLevel ?? DEFAULT_SERVICE_LEVEL;
    const query = quotableRateQuery(
      request.destination.zoneId,
      serviceLevel,
      now,
      assertSupportedCurrency(request.currency),
    );
    const rate = await this.prisma.shippingRate.findFirst({
      ...query,
      include: { brackets: { orderBy: { minValue: 'asc' } } },
    });

    if (!rate) {
      return null;
    }

    return this.buildBreakdown(rate, request);
  }

  /**
   * TTW-153: every service level the zone offers, one rate each (the first of
   * the usual order: lowest priority, then the newest). A level whose fee cannot
   * be computed (a weight rate with an unknown product weight) is not an offer:
   * it is returned in `failures`, so the caller decides whether that matters.
   */
  async listOffers(request: ShippingQuoteRequest): Promise<{
    offers: ShippingQuoteBreakdown[];
    failures: Map<string, HttpException>;
  }> {
    const now = request.now ?? new Date();
    const query = quotableRateQuery(
      request.destination.zoneId,
      null,
      now,
      assertSupportedCurrency(request.currency),
    );
    const rates = await this.prisma.shippingRate.findMany({
      ...query,
      include: { brackets: { orderBy: { minValue: 'asc' } } },
    });

    const offers: ShippingQuoteBreakdown[] = [];
    const failures = new Map<string, HttpException>();
    const seen = new Set<string>();
    for (const rate of rates) {
      if (seen.has(rate.serviceLevel)) continue;
      seen.add(rate.serviceLevel);
      try {
        offers.push(this.buildBreakdown(rate, request));
      } catch (error) {
        if (!(error instanceof HttpException)) throw error;
        failures.set(rate.serviceLevel, error);
      }
    }
    return { offers, failures };
  }

  private buildBreakdown(
    rate: {
      id: string;
      currency: string;
      serviceLevel: string;
      priority: number;
      flatFee: unknown;
      bracketBasis: 'WEIGHT_GRAMS' | 'QUANTITY' | null;
      brackets: Array<{ minValue: number; fee: unknown }>;
      minDeliveryDays: number | null;
      maxDeliveryDays: number | null;
    },
    request: ShippingQuoteRequest,
  ): ShippingQuoteBreakdown {
    const { appliedFee, bracket } = this.resolveFee(rate, request.shipment);

    return {
      version: 2,
      provider: ShippingRateProvider.INTERNAL,
      rateSource: bracket ? 'ZONE_BRACKET_RATE' : 'ZONE_FLAT_RATE',
      ...(bracket ? { bracket } : {}),
      rateId: rate.id,
      zoneId: request.destination.zoneId,
      zoneName: request.destination.zoneName,
      appliedFee,
      currency: rate.currency,
      serviceLevel: rate.serviceLevel,
      priority: rate.priority,
      vatAppliedToShipping: request.vatAppliedToShipping,
      resolutionMethod: request.destination.resolutionMethod,
      destination: {
        countryCode: request.destination.countryCode,
        ruleId: request.destination.ruleId,
        matchType: request.destination.matchType,
        matchValue: request.destination.matchValue,
        matchContext: request.destination.matchContext,
        confidence: request.destination.confidence,
      },
      estimatedDeliveryMinDays: rate.minDeliveryDays ?? null,
      estimatedDeliveryMaxDays: rate.maxDeliveryDays ?? null,
      shipmentSummary: request.shipment,
      metadata: {
        destinationMetadata: request.destination.metadata ?? null,
      },
    };
  }

  /**
   * TTW-098: the flat fee, unless the rate has a basis and the shipment reaches
   * one of its brackets. The highest bracket whose minimum is reached wins; a
   * shipment below the first bracket pays the flat fee. A weight rate with an
   * unknown product weight is refused, never guessed.
   */
  private resolveFee(
    rate: {
      flatFee: unknown;
      bracketBasis: 'WEIGHT_GRAMS' | 'QUANTITY' | null;
      brackets: Array<{ minValue: number; fee: unknown }>;
    },
    shipment: ShipmentSummary,
  ): { appliedFee: number; bracket?: ShippingQuoteBreakdown['bracket'] } {
    const flatFee = Number(rate.flatFee);
    if (!rate.bracketBasis || rate.brackets.length === 0) {
      return { appliedFee: flatFee };
    }

    const measuredValue =
      rate.bracketBasis === 'QUANTITY'
        ? shipment.totalQuantity
        : shipment.totalWeightGrams;
    if (measuredValue == null) {
      throw shippingWeightUnknown();
    }

    let reached: { minValue: number; fee: unknown } | null = null;
    for (const candidate of rate.brackets) {
      if (
        candidate.minValue <= measuredValue &&
        (!reached || candidate.minValue > reached.minValue)
      ) {
        reached = candidate;
      }
    }
    if (!reached) {
      return { appliedFee: flatFee };
    }
    return {
      appliedFee: Number(reached.fee),
      bracket: {
        basis: rate.bracketBasis,
        minValue: reached.minValue,
        measuredValue,
      },
    };
  }
}
