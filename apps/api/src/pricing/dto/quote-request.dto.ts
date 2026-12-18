import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsArray,
  ArrayMinSize,
  ValidateNested,
  IsOptional,
  MaxLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ServiceLevelField } from '../../shipping/service-level-field';
import { QuoteItemDto } from './quote-item.dto';

/**
 * Request body for POST /v1/orders/quote (standard) or POST /v1/campaigns/:campaignId/orders/quote (campaign).
 * Shipping is computed from the given address.
 */
export class QuoteRequestDto {
  @ApiProperty({
    example: 'addr-1',
    description: 'Address ID for shipping zone lookup',
  })
  @IsString()
  @IsNotEmpty()
  shippingAddressId!: string;

  @ApiProperty({ type: [QuoteItemDto], minItems: 1 })
  @IsArray()
  @ArrayMinSize(1, { message: 'At least one quote item is required' })
  @ValidateNested({ each: true })
  @Type(() => QuoteItemDto)
  items!: QuoteItemDto[];

  @ServiceLevelField()
  serviceLevel?: string;

  @ApiProperty({
    required: false,
    example: 'SAVE10',
    maxLength: 64,
    description:
      'Discount code (TTW-096). A discount that has a code applies only when its code is sent. Case and surrounding spaces are ignored. Refused with `DISCOUNT_CODE_INVALID`, `DISCOUNT_MINIMUM_NOT_MET` or `DISCOUNT_EXHAUSTED` when it cannot apply.',
  })
  @IsOptional()
  @Type(() => Object)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  )
  @IsString()
  @MaxLength(64)
  discountCode?: string;
}
