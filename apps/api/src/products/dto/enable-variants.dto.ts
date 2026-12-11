import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsString,
} from 'class-validator';
import { IsOptionalStrictBoolean } from '../../common/boolean-fields.decorator';

/** TTW-332: enable several variants at once, usually the ones just created. */
export class EnableVariantsDto {
  @ApiProperty({
    description:
      'Variants to enable. Each must belong to the product, be unavailable, have no order or stock history and still have option rows.',
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  variantIds!: string[];

  @ApiProperty({
    required: false,
    description:
      'Set to true to also enable variants that have no own price (they would sell at the base price) or no tracked stock row (unlimited stock). Without it, the request is refused with 409 VARIANTS_NOT_READY and nothing is written.',
  })
  @IsOptionalStrictBoolean()
  acknowledgeUnpriced?: boolean;
}
