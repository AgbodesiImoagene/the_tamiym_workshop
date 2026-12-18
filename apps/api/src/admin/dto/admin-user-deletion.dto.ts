import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole, UserStatus } from '../../generated/prisma/enums';

export class DeleteUserDto {
  @ApiProperty({ minLength: 10, maxLength: 500 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}

export class DeleteUserResultDto {
  @ApiProperty()
  deleted!: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Until then the account can be restored; after it is erased',
  })
  purgeAfter!: Date;
}

export class RestoreUserResultDto {
  @ApiProperty()
  restored!: boolean;

  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus' })
  status!: UserStatus;
}

export class ListDeletedUsersQueryDto {
  @ApiPropertyOptional({ description: 'Email or name substring' })
  @IsOptional()
  @IsString()
  q?: string;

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

export class DeletedUserDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  firstName!: string;

  @ApiProperty()
  lastName!: string;

  @ApiProperty({ enum: UserRole, enumName: 'UserRole' })
  role!: UserRole;

  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus' })
  previousStatus!: UserStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  deletedAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  purgeAfter!: Date;

  @ApiProperty({ description: 'False once the purge date has passed' })
  restorable!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Why the last scheduled erasure did not finish: OPEN_BUSINESS, LEGAL_HOLD or ERASURE_FAILED',
  })
  blockedReason!: string | null;
}

export class DeletedUsersPageDto {
  @ApiProperty({ type: [DeletedUserDto] })
  items!: DeletedUserDto[];

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  totalPages!: number;
}
