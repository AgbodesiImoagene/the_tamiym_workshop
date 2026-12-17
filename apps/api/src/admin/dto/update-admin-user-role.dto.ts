import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { UserRole } from '../../generated/prisma/enums';

export class UpdateAdminUserRoleDto {
  @ApiProperty({ enum: UserRole })
  @IsEnum(UserRole)
  role!: UserRole;

  @ApiPropertyOptional({
    description:
      'Required when granting ORGANIZER (creates an equivalent APPROVED application from CUSTOMER) and when setting CUSTOMER. The ADMIN role is refused with 400: admins are added by invitation.',
    minLength: 10,
    maxLength: 500,
  })
  @ValidateIf(
    (o: UpdateAdminUserRoleDto) =>
      o.role === UserRole.ORGANIZER || o.role === UserRole.CUSTOMER,
  )
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason?: string;
}
