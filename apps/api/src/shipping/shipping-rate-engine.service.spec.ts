import { ShippingRateEngine } from './shipping-rate-engine.service';
import type { InternalZoneRateProvider } from './internal-zone-rate-provider.service';
import type {
  ShippingQuoteBreakdown,
  ShippingQuoteRequest,
} from './shipping.types';

/**
 * The offers themselves are covered in `shipping-offers.spec.ts`; this spec
 * covers what the engine does with a provider that does not support a request
 * or has nothing to offer.
 */
describe('ShippingRateEngine', () => {
  const request = {
    destination: { countryCode: 'NG' },
  } as ShippingQuoteRequest;

  const breakdown = (serviceLevel: string, appliedFee: number) =>
    ({
      serviceLevel,
      appliedFee,
      currency: 'NGN',
      estimatedDeliveryMinDays: null,
      estimatedDeliveryMaxDays: null,
    }) as ShippingQuoteBreakdown;

  it('returns null when no provider supports the request', async () => {
    const provider = {
      supports: jest.fn().mockReturnValue(false),
      listOffers: jest.fn(),
    } as unknown as InternalZoneRateProvider;

    const engine = new ShippingRateEngine(provider);
    await expect(engine.quoteWithOptions(request)).resolves.toBeNull();
    expect(provider.listOffers).not.toHaveBeenCalled();
  });

  it('returns the selected offer and every option from a supporting provider', async () => {
    const provider = {
      supports: jest.fn().mockResolvedValue(true),
      listOffers: jest.fn().mockResolvedValue({
        offers: [breakdown('STANDARD', 1500), breakdown('EXPRESS', 4000)],
        failures: new Map(),
      }),
    } as unknown as InternalZoneRateProvider;

    const engine = new ShippingRateEngine(provider);
    const result = await engine.quoteWithOptions(request);
    expect(result?.selected.serviceLevel).toBe('STANDARD');
    expect(result?.options.map((o) => o.serviceLevel)).toEqual([
      'STANDARD',
      'EXPRESS',
    ]);
  });

  it('returns null when the provider has nothing to offer', async () => {
    const provider = {
      supports: jest.fn().mockReturnValue(true),
      listOffers: jest
        .fn()
        .mockResolvedValue({ offers: [], failures: new Map() }),
    } as unknown as InternalZoneRateProvider;

    const engine = new ShippingRateEngine(provider);
    await expect(engine.quoteWithOptions(request)).resolves.toBeNull();
  });
});
