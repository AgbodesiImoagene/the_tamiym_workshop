import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrderStatus, PaymentStatus } from '../../generated/prisma/enums';

class AdminOrderListUserDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) firstName?:
    | string
    | null;
  @ApiPropertyOptional({ nullable: true, type: String }) lastName?:
    | string
    | null;
}

/** One row of `GET /admin/orders` (the detail route returns the full order). */
export class AdminOrderListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' })
  status!: OrderStatus;
  @ApiProperty({ enum: PaymentStatus, enumName: 'PaymentStatus' })
  paymentStatus!: PaymentStatus;
  @ApiProperty({ description: 'Decimal amount' }) totalAmount!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: AdminOrderListUserDto }) user!: AdminOrderListUserDto;
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description: 'Order lines with product and variant summaries',
  })
  items!: unknown[];
}
