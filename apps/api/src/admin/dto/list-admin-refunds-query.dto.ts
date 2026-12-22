import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';
import { RefundStatus } from '../../generated/prisma/enums';

/** Every refund still in flight: not settled and not failed. */
export const ADMIN_REFUND_STATUS_OPEN = 'open';

/** TTW-367: query of `GET /admin/refunds`. */
export class ListAdminRefundsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'A refund status, or "open" for every refund still in flight (INITIATED, PROCESSING, NEEDS_ATTENTION)',
    enum: [...Object.values(RefundStatus), ADMIN_REFUND_STATUS_OPEN],
  })
  @IsOptional()
  @IsIn([...Object.values(RefundStatus), ADMIN_REFUND_STATUS_OPEN])
  status?: string;

  @ApiPropertyOptional({
    description:
      'Order id, provider reference, or customer email or name substring',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
