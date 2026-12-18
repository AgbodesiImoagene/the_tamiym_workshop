import { ApiProperty } from '@nestjs/swagger';
import { ShippingOptionDto } from '../../shipping/dto/shipping-option.dto';

/**
 * Response of POST /v1/orders/quote and POST /v1/campaigns/:campaignId/orders/quote.
 * Only the fields the clients rely on are described here; the quote also
 * carries the pricing snapshots the order stores.
 */
export class QuoteResponseDto {
  @ApiProperty({ example: 'NGN' })
  currency!: string;

  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description:
      'One entry per quoted line, with the server unit price and the line total.',
  })
  items!: Array<Record<string, unknown>>;

  @ApiProperty({ example: 5000 })
  subtotalAmount!: number;

  @ApiProperty({ example: 0 })
  discountAmount!: number;

  @ApiProperty({
    description:
      'Every discount applied (TTW-096), in cascade order (variant, product, order), with the amount each took off. Empty when none applied.',
    example: [{ discountId: 'clx0discount', amountApplied: 500 }],
    type: 'array',
    items: {
      type: 'object',
      properties: {
        discountId: { type: 'string' },
        amountApplied: { type: 'number' },
      },
      required: ['discountId', 'amountApplied'],
    },
  })
  appliedDiscounts!: Array<{ discountId: string; amountApplied: number }>;

  @ApiProperty({
    example: 1500,
    description: 'Delivery fee of the selected delivery option.',
  })
  shippingFee!: number;

  @ApiProperty({ example: 0 })
  vatAmount!: number;

  @ApiProperty({ example: 6500 })
  totalAmount!: number;

  @ApiProperty({
    nullable: true,
    type: 'object',
    additionalProperties: true,
    description:
      'How the selected delivery option was priced (rate, bracket, destination); frozen on the order.',
  })
  shippingBreakdown!: Record<string, unknown> | null;

  @ApiProperty({
    type: [ShippingOptionDto],
    description:
      'Every delivery option of the zone, one per service level (TTW-153).',
  })
  shippingOptions!: ShippingOptionDto[];
}
