import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateAdminUserRoleDto } from './update-admin-user-role.dto';

async function invalidFields(input: Record<string, unknown>) {
  const errors = await validate(plainToInstance(UpdateAdminUserRoleDto, input));
  return errors.map((e) => e.property);
}

describe('UpdateAdminUserRoleDto', () => {
  it('requires a reason of 10-500 characters to grant ADMIN', async () => {
    expect(await invalidFields({ role: 'ADMIN' })).toContain('reason');
    expect(await invalidFields({ role: 'ADMIN', reason: 'short' })).toContain(
      'reason',
    );
    expect(
      await invalidFields({ role: 'ADMIN', reason: 'x'.repeat(501) }),
    ).toContain('reason');
    expect(
      await invalidFields({ role: 'ADMIN', reason: 'Joins the support team.' }),
    ).toEqual([]);
  });

  it('still requires a reason to grant ORGANIZER', async () => {
    expect(await invalidFields({ role: 'ORGANIZER' })).toContain('reason');
    expect(
      await invalidFields({
        role: 'ORGANIZER',
        reason: 'Runs a local sports club.',
      }),
    ).toEqual([]);
  });

  it('does not ask for a reason to move an account to CUSTOMER', async () => {
    expect(await invalidFields({ role: 'CUSTOMER' })).toEqual([]);
  });
});
