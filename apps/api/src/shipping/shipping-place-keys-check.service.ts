import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * TTW-242: the unique keys that keep one place in one active zone are filled by
 * the service on every write, and by `pnpm --filter api shipping:backfill-place-keys`
 * for rows written before the migration. A row still without its key is not
 * protected, so say so loudly at start-up instead of staying silent. It never
 * stops the application from starting.
 */
@Injectable()
export class ShippingPlaceKeysCheck implements OnApplicationBootstrap {
  private readonly logger = new Logger(ShippingPlaceKeysCheck.name);

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap() {
    try {
      const [rules, zones] = await Promise.all([
        this.prisma.shippingZoneRule.count({
          where: {
            isActive: true,
            activePlaceKey: null,
            zone: { isActive: true },
          },
        }),
        this.prisma.shippingZone.count({ where: { nameKey: null } }),
      ]);
      if (rules > 0 || zones > 0) {
        this.logger.error(
          `${rules} active shipping rule(s) and ${zones} zone(s) have no place key or name key: they are not protected against duplicates. Run "pnpm --filter api shipping:backfill-place-keys" (see docs/runbooks/shipping-zone-coverage.md).`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Could not check the shipping place keys: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
}
