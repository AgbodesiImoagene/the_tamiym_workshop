import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { CreateDiscountDto } from './create-discount.dto';

/**
 * PATCH semantics (TTW-333): an absent field is unchanged; `null` clears the
 * fields that may be empty (code, minOrderAmount, startAt, endAt,
 * maxRedemptions). The value and currency cannot be cleared: `PartialType`
 * would add `@IsOptional()` to them, which lets `null` through silently, so
 * they are redeclared with `@ValidateIf(value !== undefined)`.
 */
export class UpdateDiscountDto extends PartialType(
  OmitType(CreateDiscountDto, [
    'code',
    'valuePercent',
    'valueAmount',
    'currency',
    'minOrderAmount',
    'startAt',
    'endAt',
    'maxRedemptions',
  ]),
) {
  @ApiPropertyOptional({
    example: 'SAVE10',
    type: String,
    nullable: true,
    description: 'null removes the code',
  })
  @IsOptional()
  @IsString()
  code?: string | null;

  @ApiPropertyOptional({ description: 'For PERCENTAGE: 0–100', example: 10 })
  @ValidateIf((_, value) => value !== undefined)
  @IsNumber()
  @Min(0)
  @Max(100)
  @Type(() => Number)
  valuePercent?: number;

  @ApiPropertyOptional({
    description: 'For FIXED: amount; requires currency',
    example: 500,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  valueAmount?: number;

  @ApiPropertyOptional({
    description: 'Required when type is FIXED',
    example: 'NGN',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  currency?: string;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'null removes the minimum order amount',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  minOrderAmount?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'null removes the start date',
  })
  @IsOptional()
  @IsString()
  startAt?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'null removes the end date',
  })
  @IsOptional()
  @IsString()
  endAt?: string | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'null removes the limit (unlimited)',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Type(() => Number)
  maxRedemptions?: number | null;
}
