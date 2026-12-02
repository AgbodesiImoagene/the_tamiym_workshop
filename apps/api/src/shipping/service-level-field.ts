import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches } from 'class-validator';
import { normalizeServiceLevel, SERVICE_LEVEL_PATTERN } from './quotable-rate';

/**
 * TTW-153: the optional `serviceLevel` of a quote or an order request, the
 * delivery option the customer chose. It is written the way the admin writes
 * it (capitals, trimmed) before it is checked; a blank one counts as none.
 */
export function ServiceLevelField() {
  return applyDecorators(
    ApiPropertyOptional({
      example: 'EXPRESS',
      description:
        'Delivery option the customer chose, among the `shippingOptions` of a quote. Left out: STANDARD when the zone offers it, else its cheapest option. Refused with 409 SHIPPING_SERVICE_LEVEL_NOT_OFFERED when the zone does not offer it.',
      maxLength: 30,
    }),
    IsOptional(),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? normalizeServiceLevel(value) : value,
    ),
    IsString(),
    Matches(SERVICE_LEVEL_PATTERN, {
      message:
        'serviceLevel must be 1 to 30 letters, digits, spaces, "_" or "-"',
    }),
  );
}
