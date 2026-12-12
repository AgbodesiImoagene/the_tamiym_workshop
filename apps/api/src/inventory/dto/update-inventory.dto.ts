import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsInt, Min, ValidateIf } from 'class-validator';
import { Type } from 'class-transformer';
import { IsOptionalStrictBoolean } from '../../common/boolean-fields.decorator';

export class UpdateInventoryDto {
  @ApiProperty({ example: 100, required: false })
  @ValidateIf((o: UpdateInventoryDto) => o.stockOnHand !== undefined)
  @IsInt()
  @Min(0)
  @Type(() => Number)
  stockOnHand?: number;

  @ApiProperty({
    example: 100,
    required: false,
    description:
      'The stock on hand the page showed. Required with stockOnHand (0 when the variant had no stock row); a different current stock answers 409 and nothing is written.',
  })
  @ValidateIf((o: UpdateInventoryDto) => o.stockOnHand !== undefined)
  @IsInt()
  @Min(0)
  @Type(() => Number)
  expectedStockOnHand?: number;

  @ApiProperty({ example: 10, required: false })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Type(() => Number)
  lowStockThreshold?: number;

  @ApiProperty({ example: true, required: false })
  @IsOptionalStrictBoolean()
  trackInventory?: boolean;

  @ApiProperty({
    example: true,
    required: false,
    description: 'Variant isAvailable flag',
  })
  @IsOptionalStrictBoolean()
  isAvailable?: boolean;
}
