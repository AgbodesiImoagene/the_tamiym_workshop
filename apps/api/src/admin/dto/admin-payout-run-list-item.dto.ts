import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PayoutMode, PayoutRunStatus } from '../../generated/prisma/enums';

/** One row of `GET /admin/payout-runs`. */
export class AdminPayoutRunListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: PayoutRunStatus, enumName: 'PayoutRunStatus' })
  status!: PayoutRunStatus;
  @ApiProperty({ enum: PayoutMode, enumName: 'PayoutMode' })
  mode!: PayoutMode;
  @ApiProperty({ format: 'date-time' }) scheduledFor!: string;
  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  cutoffAt?: string | null;
  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  approvedAt?: string | null;
  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  executedAt?: string | null;
  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description:
      'Payouts of the run: id, campaignId, amount, status, providerRef',
  })
  payouts!: unknown[];
}
