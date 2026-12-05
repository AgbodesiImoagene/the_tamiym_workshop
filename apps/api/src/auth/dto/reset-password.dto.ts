import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty } from 'class-validator';
import { IsStrongAuthPassword } from '../decorators/is-strong-auth-password.decorator';

export class ResetPasswordDto {
  @ApiProperty({ description: 'Token from password reset email link' })
  @IsString()
  @IsNotEmpty()
  token!: string;

  @ApiProperty({ example: 'NewPassword123!', minLength: 8 })
  @IsStrongAuthPassword()
  newPassword!: string;
}
