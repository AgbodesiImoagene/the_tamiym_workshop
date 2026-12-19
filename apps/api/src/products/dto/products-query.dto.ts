import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsNumber,
  IsEnum,
  Min,
  MaxLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PageQueryDto } from '../../common/pagination';
import { IsOptionalQueryBoolean } from '../../common/boolean-fields.decorator';

/** Sort order for product list. Price-based sort may be added later (e.g. raw query). */
export enum ProductSort {
  NEWEST = 'newest',
  OLDEST = 'oldest',
  NAME_ASC = 'name_asc',
  NAME_DESC = 'name_desc',
}

/** `limit` (1–50, default 10) and `page` come from the shared page contract (TTW-356). */
export class ProductsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    example: 'cat-1',
    description: 'Filter by category ID',
  })
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({
    example: 'hoodies',
    description: 'Filter by category slug (ignored if categoryId is set)',
  })
  @IsOptional()
  @IsString()
  categorySlug?: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Only products that have at least one available variant',
  })
  @IsOptionalQueryBoolean()
  available?: boolean;

  @ApiPropertyOptional({
    example: 'tee',
    description:
      'Full-text search in product name and description (PostgreSQL FTS; multi-word matches any word)',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    example: 'Class',
    maxLength: 100,
    description:
      'Products whose name contains this text, ignoring case ("Class" finds "Classic Tee"). Unlike search, a part of a word matches.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  nameContains?: string;

  @ApiPropertyOptional({
    enum: ProductSort,
    default: ProductSort.NEWEST,
    description: 'Sort order for the list',
  })
  @IsOptional()
  @IsEnum(ProductSort)
  sort?: ProductSort;

  @ApiPropertyOptional({
    example: 1000,
    description: 'Minimum product base price (NGN)',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  minPrice?: number;

  @ApiPropertyOptional({
    example: 15000,
    description: 'Maximum product base price (NGN)',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  maxPrice?: number;

  @ApiPropertyOptional({
    example: true,
    description: 'Only products that have a compare-at price (on sale)',
  })
  @IsOptionalQueryBoolean()
  onSale?: boolean;
}
