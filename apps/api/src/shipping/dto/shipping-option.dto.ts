import { ApiProperty } from '@nestjs/swagger';

/**
 * TTW-153: one delivery option of a quote. A zone offers one option per
 * service level; `shippingFee` and the totals of the quote are those of the
 * selected one.
 */
export class ShippingOptionDto {
  @ApiProperty({
    example: 'EXPRESS',
    description:
      'Service level name, in capitals. Send it as `serviceLevel` to choose this option.',
  })
  serviceLevel!: string;

  @ApiProperty({
    example: 4000,
    description: 'Delivery fee of this option, in the quote currency.',
  })
  fee!: number;

  @ApiProperty({ example: 'NGN' })
  currency!: string;

  @ApiProperty({ example: 1, nullable: true, type: Number })
  minDeliveryDays!: number | null;

  @ApiProperty({ example: 2, nullable: true, type: Number })
  maxDeliveryDays!: number | null;

  @ApiProperty({
    description:
      'True for the option the totals of this quote are computed with.',
  })
  isSelected!: boolean;
}
