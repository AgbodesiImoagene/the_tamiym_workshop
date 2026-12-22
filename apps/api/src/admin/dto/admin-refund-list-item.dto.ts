import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RefundStatus } from '../../generated/prisma/enums';

export class AdminRefundListCustomerDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiPropertyOptional({ nullable: true, type: String }) firstName?:
    | string
    | null;
  @ApiPropertyOptional({ nullable: true, type: String }) lastName?:
    | string
    | null;
}

/** One row of `GET /admin/refunds`. The order detail route returns the full order. */
export class AdminRefundListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'Order the refund belongs to' })
  orderId!: string;
  @ApiProperty({ enum: RefundStatus, enumName: 'RefundStatus' })
  status!: RefundStatus;
  @ApiProperty({ description: 'Decimal amount' }) amount!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Text given when the refund was started: the reason code, then the note (`CODE: note`), or the note alone',
  })
  reason!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'The reason code of the refund: its own column (TTW-369), or, for older refunds without it, the start of `reason` when that is a known code',
  })
  reasonCode!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: '`reason` without its code',
  })
  note!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Paystack refund reference; null until Paystack has answered (never the internal placeholder)',
  })
  providerRef!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description: 'When the provider confirmation was applied; null until then',
  })
  settledAt!: string | null;

  @ApiProperty({
    description:
      'True when the refund needs attention, or is still in flight after the stuck delay (24 hours by default). Same rule as the stuck alert and the "stuck" status filter (TTW-370)',
  })
  stuck!: boolean;
  @ApiProperty({ type: AdminRefundListCustomerDto })
  customer!: AdminRefundListCustomerDto;
}
