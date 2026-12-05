import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AcceptAdminInvitationDto } from './accept-admin-invitation.dto';
import { ResetPasswordDto } from './reset-password.dto';

async function invalidFields<T extends object>(
  cls: new () => T,
  input: Record<string, unknown>,
) {
  const errors = await validate(plainToInstance(cls, input));
  return errors.map((e) => e.property);
}

const token = 'a'.repeat(64);

describe('AcceptAdminInvitationDto (TTW-315)', () => {
  it('accepts a token and a strong password', async () => {
    expect(
      await invalidFields(AcceptAdminInvitationDto, {
        token,
        password: 'Str0ng!Passw0rd',
      }),
    ).toEqual([]);
  });

  it('requires a non-empty token', async () => {
    expect(
      await invalidFields(AcceptAdminInvitationDto, {
        password: 'Str0ng!Passw0rd',
      }),
    ).toContain('token');
    expect(
      await invalidFields(AcceptAdminInvitationDto, {
        token: '',
        password: 'Str0ng!Passw0rd',
      }),
    ).toContain('token');
  });

  it.each([
    'Sh0rt!a',
    'alllowercase1!',
    'ALLUPPERCASE1!',
    'NoNumbers!!!',
    'NoSymbols123A',
  ])(
    'rejects the weak password %s with the same rules as a password reset',
    async (password) => {
      const accept = await invalidFields(AcceptAdminInvitationDto, {
        token,
        password,
      });
      const reset = await invalidFields(ResetPasswordDto, {
        token,
        newPassword: password,
      });
      expect(accept).toEqual(['password']);
      expect(reset).toEqual(['newPassword']);
    },
  );
});
