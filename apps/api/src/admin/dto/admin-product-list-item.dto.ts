import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProductStatus } from '../../generated/prisma/enums';

/** One row of `GET /admin/products`. */
export class AdminProductListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ enum: ProductStatus, enumName: 'ProductStatus' })
  status!: ProductStatus;
  @ApiPropertyOptional({ nullable: true, type: String })
  description?: string | null;
  @ApiProperty() isBestSeller!: boolean;
  @ApiProperty() expressProduction!: boolean;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiPropertyOptional({ nullable: true, type: String })
  thumbnailUrl?: string | null;
  @ApiPropertyOptional({
    nullable: true,
    type: 'object',
    additionalProperties: true,
    description: 'Category: id, name, slug',
  })
  category?: Record<string, unknown> | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Counts: views, variants',
  })
  _count!: Record<string, number>;
}
