import { Injectable } from '@nestjs/common';
import { InternalZoneRateProvider } from './internal-zone-rate-provider.service';
import { DEFAULT_SERVICE_LEVEL, normalizeServiceLevel } from './quotable-rate';
import { shippingServiceLevelNotOffered } from './shipping.errors';
import type {
  ShippingOption,
  ShippingQuoteBreakdown,
  ShippingQuoteRequest,
  ShippingQuoteWithOptions,
} from './shipping.types';

/** Code-point order, so the choice never depends on the process locale. */
function compareNames(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function byPriceThenName(
  a: ShippingQuoteBreakdown,
  b: ShippingQuoteBreakdown,
): number {
  return (
    a.appliedFee - b.appliedFee || compareNames(a.serviceLevel, b.serviceLevel)
  );
}

@Injectable()
export class ShippingRateEngine {
  constructor(
    private readonly internalZoneRateProvider: InternalZoneRateProvider,
  ) {}

  /**
   * TTW-153: the quote for the service level the customer chose, with every
   * option of the zone. With no choice, STANDARD if the zone offers it, else the
   * cheapest offer. A level that is not offered is refused (409); a level whose
   * fee cannot be computed is refused when it is the one in use and left out of
   * the options otherwise. Null when the zone has nothing to quote.
   */
  async quoteWithOptions(
    request: ShippingQuoteRequest,
  ): Promise<ShippingQuoteWithOptions | null> {
    if (
      !(await Promise.resolve(this.internalZoneRateProvider.supports(request)))
    ) {
      return null;
    }
    const { offers, failures } =
      await this.internalZoneRateProvider.listOffers(request);

    const asked = normalizeServiceLevel(request.serviceLevel);
    let selected: ShippingQuoteBreakdown | undefined;
    if (asked) {
      selected = offers.find((offer) => offer.serviceLevel === asked);
      if (!selected) {
        const failure = failures.get(asked);
        if (failure) throw failure;
        throw shippingServiceLevelNotOffered();
      }
    } else {
      // STANDARD when the zone offers it, else the cheapest offer that can be priced.
      selected =
        offers.find((offer) => offer.serviceLevel === DEFAULT_SERVICE_LEVEL) ??
        [...offers].sort(byPriceThenName)[0];
    }
    if (!selected) {
      const failure = failures.values().next().value;
      if (failure) throw failure;
      return null;
    }

    const chosen = selected;
    const options: ShippingOption[] = [...offers]
      .sort(
        (a, b) =>
          Number(b.serviceLevel === DEFAULT_SERVICE_LEVEL) -
            Number(a.serviceLevel === DEFAULT_SERVICE_LEVEL) ||
          byPriceThenName(a, b),
      )
      .map((offer) => ({
        serviceLevel: offer.serviceLevel,
        fee: offer.appliedFee,
        currency: offer.currency,
        minDeliveryDays: offer.estimatedDeliveryMinDays,
        maxDeliveryDays: offer.estimatedDeliveryMaxDays,
        isSelected: offer === chosen,
      }));
    return { selected: chosen, options };
  }
}
