import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';
import { ProductStatus } from '../../generated/prisma/enums';

/** TTW-357: query of `GET /admin/products`. */
export class ListAdminProductsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ProductStatus, enumName: 'ProductStatus' })
  @IsOptional()
  @IsIn(Object.values(ProductStatus))
  status?: ProductStatus;

  @ApiPropertyOptional({ description: 'Only products of this category' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  categoryId?: string;

  @ApiPropertyOptional({ description: 'Name or slug substring' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

/** TTW-357: query of `GET /admin/categories`, `GET /admin/roles` and the other name-searched lists. */
export class ListAdminNamedQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Name substring' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

/** TTW-357: query of `GET /admin/bulk-pricing`. */
export class ListAdminBulkPricingQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Only tiers of this product' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  productId?: string;
}
