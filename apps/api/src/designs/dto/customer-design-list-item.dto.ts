import { ApiProperty } from '@nestjs/swagger';

/** One design of `GET /designs` (the customer's own). */
export class CustomerDesignListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() productId!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}

/** One entry of `GET /designs/options`: enough to fill a picker. */
export class CustomerDesignOptionDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() productId!: string;
  @ApiProperty() moderationStatus!: string;
}
