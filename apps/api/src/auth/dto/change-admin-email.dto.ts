import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

/** TTW-351: body of `POST /auth/admin/change-email`. */
export class ChangeAdminEmailDto {
  @ApiProperty({
    example: 'new.address@example.com',
    description:
      'The new sign-in address. It only takes effect once the link sent to it is used.',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsEmail()
  @MaxLength(254)
  newEmail!: string;

  @ApiProperty({ description: 'The current password of the signed-in admin.' })
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;

  @ApiProperty({
    example: '123456',
    description: 'A fresh 6-digit code from the admin authenticator app.',
  })
  @IsString()
  @IsNotEmpty()
  totp!: string;
}

/** TTW-351: body of `POST /auth/admin/change-email/confirm`. */
export class ConfirmAdminEmailChangeDto {
  @ApiProperty({
    description:
      'Token from the confirmation link. It travels in the URL fragment, which the browser never sends to a server; the admin page reads it and posts it here.',
  })
  @IsString()
  @IsNotEmpty()
  token!: string;
}
