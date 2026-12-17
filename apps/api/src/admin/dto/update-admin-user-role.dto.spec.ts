import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateAdminUserRoleDto } from './update-admin-user-role.dto';

async function invalidFields(input: Record<string, unknown>) {
  const errors = await validate(plainToInstance(UpdateAdminUserRoleDto, input));
  return errors.map((e) => e.property);
}

describe('UpdateAdminUserRoleDto', () => {
  it('does not ask for a reason with ADMIN: the service refuses that role and points to invitations', async () => {
    expect(await invalidFields({ role: 'ADMIN' })).toEqual([]);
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

  // TTW-111: turning an organiser back into a customer is audited with a reason.
  it('asks for a reason to move an account to CUSTOMER', async () => {
    expect(await invalidFields({ role: 'CUSTOMER' })).toEqual(['reason']);
    expect(
      await invalidFields({
        role: 'CUSTOMER',
        reason: 'No longer runs any fundraiser',
      }),
    ).toEqual([]);
  });
});
