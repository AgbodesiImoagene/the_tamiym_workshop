import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** TTW-317: body of `POST /admin/roles`. */
export class CreateAdminRoleDto {
  @ApiProperty({ example: 'Support', minLength: 2, maxLength: 60 })
  @Transform(trim)
  @IsString()
  @Length(2, 60)
  name!: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiProperty({
    type: [String],
    example: ['admins.invite'],
    description:
      'Permission codes (see GET /admin/roles/permissions). You can only grant permissions you hold.',
  })
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  permissions!: string[];
}

/** TTW-317: body of `PATCH /admin/roles/:id`. Every field is optional. */
export class UpdateAdminRoleDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 60 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 60)
  name?: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  permissions?: string[];
}

/** TTW-317: body of `PUT /admin/admins/:id/role`. */
export class AssignAdminRoleDto {
  @ApiProperty({ description: 'Id of the admin role to give' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  roleId!: string;
}

/** One role as listed by `GET /admin/roles` and `GET /admin/roles/options`. */
export class AdminRoleViewDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
  @ApiProperty() isSystem!: boolean;
  @ApiProperty({ type: [String] }) permissions!: string[];
  @ApiProperty({ description: 'Admins holding the role' }) adminCount!: number;
}
