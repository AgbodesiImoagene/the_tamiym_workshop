import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** One row of `GET /admin/categories`. */
export class AdminCategoryListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}

/** One row of `GET /admin/bulk-pricing`. */
export class AdminBulkPricingListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() productId!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) variantId?:
    | string
    | null;
  @ApiProperty() currency!: string;
  @ApiProperty() minQuantity!: number;
  @ApiPropertyOptional({ nullable: true, type: Number }) maxQuantity?:
    | number
    | null;
  @ApiProperty({ description: 'Decimal amount' }) pricePerUnit!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Product: id, name, slug',
  })
  product!: Record<string, unknown>;
  @ApiPropertyOptional({
    nullable: true,
    type: 'object',
    additionalProperties: true,
    description: 'Variant: id, name, sku',
  })
  variant?: Record<string, unknown> | null;
}
