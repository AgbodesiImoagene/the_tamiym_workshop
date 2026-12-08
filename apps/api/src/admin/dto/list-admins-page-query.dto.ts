import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { UserStatus } from '../../generated/prisma/client';

/** DELETED accounts are never listed; there is no way to ask for them. */
const FILTERABLE_STATUSES = [UserStatus.ACTIVE, UserStatus.SUSPENDED] as const;

/** TTW-318: query of `GET /admin/users/admins`. */
export class ListAdminsPageQueryDto {
  @ApiPropertyOptional({ description: 'Email or name substring' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: FILTERABLE_STATUSES })
  @IsOptional()
  @IsIn(FILTERABLE_STATUSES)
  status?: UserStatus;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
