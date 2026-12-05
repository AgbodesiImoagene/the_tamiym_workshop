import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';
import { IsStrongAuthPassword } from '../decorators/is-strong-auth-password.decorator';

/** TTW-315: body of `POST /auth/admin/accept-invitation`. */
export class AcceptAdminInvitationDto {
  @ApiProperty({
    description:
      'Token from the invitation link. It travels in the URL fragment, which the browser never sends to a server; the admin page reads it and posts it here.',
  })
  @IsString()
  @IsNotEmpty()
  token!: string;

  @ApiProperty({
    example: 'Str0ng!Passw0rd',
    minLength: 8,
    description:
      'The password for the new admin account. Same strength rules as a password reset.',
  })
  @IsStrongAuthPassword()
  password!: string;
}
