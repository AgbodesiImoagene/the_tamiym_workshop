import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '../../common/pagination';
import { RefundReasonCode, RefundStatus } from '../../generated/prisma/enums';

const LAGOS_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Every refund the stuck rule flags (TTW-370). */
export const ADMIN_REFUND_STATUS_STUCK = 'stuck';

/** Every refund still in flight: not settled and not failed. */
export const ADMIN_REFUND_STATUS_OPEN = 'open';

/** TTW-367: query of `GET /admin/refunds`. */
export class ListAdminRefundsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'A refund status, "open" for every refund still in flight (INITIATED, PROCESSING, NEEDS_ATTENTION), or "stuck" for the refunds flagged stuck (needing attention, or in flight for more than the stuck delay, 24 hours by default)',
    enum: [
      ...Object.values(RefundStatus),
      ADMIN_REFUND_STATUS_OPEN,
      ADMIN_REFUND_STATUS_STUCK,
    ],
  })
  @IsOptional()
  @IsIn([
    ...Object.values(RefundStatus),
    ADMIN_REFUND_STATUS_OPEN,
    ADMIN_REFUND_STATUS_STUCK,
  ])
  status?: string;

  @ApiPropertyOptional({
    description:
      'Order id, provider reference, or customer email or name substring. Two words also match a full name, first name then last name or the reverse ("Ada Obi")',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    example: '2026-03-10',
    description:
      'First day to include, as a Lagos calendar day (YYYY-MM-DD, Africa/Lagos), from 00:00 that day',
  })
  @IsOptional()
  @Matches(LAGOS_DAY, { message: 'from must be YYYY-MM-DD (Africa/Lagos day)' })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-03-12',
    description:
      'Last day to include, as a Lagos calendar day (YYYY-MM-DD, Africa/Lagos), until 23:59:59.999 that day. Must not be before "from". Years 2000 to 2100 only.',
  })
  @IsOptional()
  @Matches(LAGOS_DAY, { message: 'to must be YYYY-MM-DD (Africa/Lagos day)' })
  to?: string;

  @ApiPropertyOptional({
    description: 'Only the refunds started for this reason code (TTW-369)',
    enum: RefundReasonCode,
  })
  @IsOptional()
  @IsEnum(RefundReasonCode)
  reasonCode?: RefundReasonCode;
}
