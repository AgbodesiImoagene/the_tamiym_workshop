import { applyDecorators } from '@nestjs/common';
import { IsString, IsStrongPassword } from 'class-validator';

/**
 * Password strength rules for a password a person chooses after an emailed link: password reset
 * (TTW-083) and admin invitation (TTW-315). One definition, so the two cannot drift apart.
 */
export function IsStrongAuthPassword(): PropertyDecorator {
  return applyDecorators(
    IsString(),
    IsStrongPassword({
      minLength: 8,
      minNumbers: 1,
      minSymbols: 1,
      minUppercase: 1,
      minLowercase: 1,
    }),
  );
}
