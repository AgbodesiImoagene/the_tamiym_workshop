import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { UserRole } from '../../generated/prisma/enums';

/** TTW-312: query of `GET /admin/users`. */
export class ListAdminUsersQueryDto {
  @ApiPropertyOptional({ description: 'Email or name substring' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ description: 'Max rows (1–100)', default: 50 })
  @IsOptional()
  @IsString()
  take?: string;

  @ApiPropertyOptional({
    enum: UserRole,
    enumName: 'UserRole',
    description: 'Only return users with this role',
  })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({
    enum: UserRole,
    enumName: 'UserRole',
    description: 'Leave out users with this role (ignored when role is set)',
  })
  @IsOptional()
  @IsEnum(UserRole)
  excludeRole?: UserRole;
}
