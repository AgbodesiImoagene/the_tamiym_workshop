import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { UserRole } from '../../generated/prisma/enums';
import { UserStatus } from '../../generated/prisma/client';

/** Roles the Users page may filter on: ADMIN is managed on the Admin team page. */
const FILTERABLE_ROLES = [UserRole.CUSTOMER, UserRole.ORGANIZER] as const;
const FILTERABLE_STATUSES = [UserStatus.ACTIVE, UserStatus.SUSPENDED] as const;

/** TTW-313: query of `GET /admin/users/page`. */
export class ListAdminUsersPageQueryDto {
  @ApiPropertyOptional({ description: 'Email or name substring' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: FILTERABLE_ROLES, enumName: 'UserRole' })
  @IsOptional()
  @IsIn(FILTERABLE_ROLES)
  role?: UserRole;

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
