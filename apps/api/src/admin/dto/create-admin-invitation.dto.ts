import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** TTW-315: body of `POST /admin/admin-invitations`. */
export class CreateAdminInvitationDto {
  @ApiProperty({
    example: 'new.admin@example.com',
    description:
      'Address of the person to invite. Must not belong to any existing account, whatever its status.',
  })
  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Nia' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName!: string;

  @ApiProperty({ example: 'Okoro' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName!: string;

  @ApiProperty({
    example: 'Joins the support rota',
    minLength: 10,
    maxLength: 500,
    description: 'Why this person needs admin access. Kept in the audit log.',
  })
  @Transform(trim)
  @IsString()
  @Length(10, 500)
  reason!: string;

  @ApiProperty({
    description:
      'Id of the admin role the invitee receives. You can only choose a role whose permissions you all hold.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  adminRoleId!: string;
}
