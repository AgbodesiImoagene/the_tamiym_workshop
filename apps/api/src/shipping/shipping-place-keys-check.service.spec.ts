import { Logger } from '@nestjs/common';
import { ShippingPlaceKeysCheck } from './shipping-place-keys-check.service';

describe('ShippingPlaceKeysCheck (TTW-242)', () => {
  const make = (rules: number, zones: number) => {
    const prisma = {
      shippingZoneRule: { count: jest.fn().mockResolvedValue(rules) },
      shippingZone: { count: jest.fn().mockResolvedValue(zones) },
    };
    return {
      prisma,
      check: new ShippingPlaceKeysCheck(prisma as never),
    };
  };

  afterEach(() => jest.restoreAllMocks());

  it('logs an error naming the backfill command when rows have no key', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    await make(2, 1).check.onApplicationBootstrap();
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('shipping:backfill-place-keys'),
    );
  });

  it('stays silent when every row has its key', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    await make(0, 0).check.onApplicationBootstrap();
    expect(error).not.toHaveBeenCalled();
  });

  it('never stops the application when the check itself fails', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { prisma, check } = make(0, 0);
    prisma.shippingZone.count.mockRejectedValue(new Error('db down'));
    await expect(check.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
