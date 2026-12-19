import { ApiProperty } from '@nestjs/swagger';

class CampaignOrderProductDto {
  @ApiProperty({ example: 'prod-1' })
  id!: string;

  @ApiProperty({ example: 'Classic Tee' })
  name!: string;

  @ApiProperty({ example: 'classic-tee' })
  slug!: string;
}

class CampaignOrderVariantDto {
  @ApiProperty({ example: 'var-1' })
  id!: string;

  @ApiProperty({ example: 'Black / L' })
  name!: string;

  @ApiProperty({ example: 'TEE-BLK-L' })
  sku!: string;
}

export class CampaignOrderItemDto {
  @ApiProperty({ example: 'item-1' })
  id!: string;

  @ApiProperty({ example: 'prod-1' })
  productId!: string;

  @ApiProperty({ example: 'var-1' })
  variantId!: string;

  @ApiProperty({ nullable: true, type: String })
  designId!: string | null;

  @ApiProperty({ example: 2 })
  quantity!: number;

  @ApiProperty({
    type: String,
    description: 'Decimal amount as a string, without trailing zeros',
    example: '8000',
  })
  unitFinalPrice!: string;

  @ApiProperty({ type: String, example: '7500' })
  unitBasePrice!: string;

  @ApiProperty({ type: String, example: '500' })
  unitViewSurcharge!: string;

  @ApiProperty({ type: String, example: '0' })
  unitDiscountAmount!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What the order cost the organiser to produce, per unit',
  })
  organizerCostBasis!: string | null;

  @ApiProperty({ type: CampaignOrderProductDto })
  product!: CampaignOrderProductDto;

  @ApiProperty({ type: CampaignOrderVariantDto })
  variant!: CampaignOrderVariantDto;
}

/**
 * One order of the organiser's own campaign. Redacted on purpose: no buyer identity or contact
 * details, no delivery area and no pricing or variant snapshots (TTW-139).
 */
export class CampaignOrderResponseDto {
  @ApiProperty({ example: 'order-1' })
  id!: string;

  @ApiProperty({ example: 'PAID' })
  status!: string;

  @ApiProperty({ example: 'SUCCEEDED' })
  paymentStatus!: string;

  @ApiProperty({ example: 'NGN' })
  currency!: string;

  @ApiProperty({ type: String, example: '16000' })
  subtotalAmount!: string;

  @ApiProperty({ type: String, example: '1500' })
  shippingFee!: string;

  @ApiProperty({ type: String, example: '0' })
  discountAmount!: string;

  @ApiProperty({ type: String, example: '17500' })
  totalAmount!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expiresAt!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  cancelledAt!: Date | null;

  @ApiProperty({ type: [CampaignOrderItemDto] })
  items!: CampaignOrderItemDto[];
}

/** Sales figures of the whole campaign, whatever page is shown. Paid orders only. */
export class CampaignOrdersSummaryDto {
  @ApiProperty({
    example: 30,
    description: 'Paid orders, refunded and cancelled ones left out',
  })
  paidOrders!: number;

  @ApiProperty({ example: 77 })
  itemsSold!: number;

  @ApiProperty({ type: String, example: '480000' })
  paidTotal!: string;

  @ApiProperty({ example: 'NGN' })
  currency!: string;
}

export class CampaignOrdersPageResponseDto {
  @ApiProperty({ type: [CampaignOrderResponseDto] })
  items!: CampaignOrderResponseDto[];

  @ApiProperty({ example: 45, description: 'All orders of the campaign' })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  limit!: number;

  @ApiProperty({ example: 3 })
  totalPages!: number;

  @ApiProperty({ type: CampaignOrdersSummaryDto })
  summary!: CampaignOrdersSummaryDto;
}
