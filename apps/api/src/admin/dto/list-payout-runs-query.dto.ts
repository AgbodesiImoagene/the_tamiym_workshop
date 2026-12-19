import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination';
import { PayoutRunStatus } from '../../generated/prisma/enums';

/** TTW-355: query of `GET /admin/payout-runs`. */
export class ListPayoutRunsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: PayoutRunStatus, enumName: 'PayoutRunStatus' })
  @IsOptional()
  @IsIn(Object.values(PayoutRunStatus))
  status?: PayoutRunStatus;
}
