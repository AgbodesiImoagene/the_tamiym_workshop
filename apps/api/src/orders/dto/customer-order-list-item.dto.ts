import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** One order card of `GET /orders` (and the latest order of `GET /orders/summary`). */
export class CustomerOrderListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty() paymentStatus!: string;
  @ApiProperty() currency!: string;
  @ApiProperty() totalAmount!: number;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiPropertyOptional({ format: 'date-time', nullable: true, type: String })
  expiresAt?: string | null;
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description: 'Items with name and variant snapshots, unit price and photo',
  })
  items!: Record<string, unknown>[];
}

/** `GET /orders/summary`: the Home page figures, over every order of the customer. */
export class CustomerOrderSummaryDto {
  @ApiProperty({
    description: 'Paid, in progress, shipped or delivered orders',
  })
  placedCount!: number;
  @ApiProperty() deliveredCount!: number;
  @ApiProperty() pendingCount!: number;
  @ApiPropertyOptional({ type: CustomerOrderListItemDto, nullable: true })
  latestPlaced!: CustomerOrderListItemDto | null;
}
