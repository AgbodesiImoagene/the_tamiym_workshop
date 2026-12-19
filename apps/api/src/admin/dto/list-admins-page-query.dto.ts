import { ApiPropertyOptional } from '@nestjs/swagger';
import { PageQueryDto } from '../../common/pagination';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { UserStatus } from '../../generated/prisma/client';

/** DELETED accounts are never listed; there is no way to ask for them. */
const FILTERABLE_STATUSES = [UserStatus.ACTIVE, UserStatus.SUSPENDED] as const;

/** TTW-318: query of `GET /admin/users/admins`. */
export class ListAdminsPageQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Email or name substring' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: FILTERABLE_STATUSES })
  @IsOptional()
  @IsIn(FILTERABLE_STATUSES)
  status?: UserStatus;
}
