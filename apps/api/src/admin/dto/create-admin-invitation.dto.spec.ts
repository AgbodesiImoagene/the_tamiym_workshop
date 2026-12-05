import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateAdminInvitationDto } from './create-admin-invitation.dto';

async function invalidFields(input: Record<string, unknown>) {
  const errors = await validate(
    plainToInstance(CreateAdminInvitationDto, input),
  );
  return errors.map((e) => e.property);
}

const valid = {
  email: 'new.admin@example.com',
  firstName: 'Nia',
  lastName: 'Okoro',
  reason: 'Joins the support rota',
};

describe('CreateAdminInvitationDto (TTW-315)', () => {
  it('accepts a complete invitation', async () => {
    expect(await invalidFields(valid)).toEqual([]);
  });

  it('requires a valid email', async () => {
    expect(await invalidFields({ ...valid, email: 'nope' })).toEqual(['email']);
    expect(await invalidFields({ ...valid, email: undefined })).toContain(
      'email',
    );
  });

  it('requires first and last names', async () => {
    expect(await invalidFields({ ...valid, firstName: '' })).toEqual([
      'firstName',
    ]);
    expect(await invalidFields({ ...valid, lastName: '  ' })).toEqual([
      'lastName',
    ]);
  });

  it('requires a reason of 10-500 characters (boundaries)', async () => {
    expect(await invalidFields({ ...valid, reason: 'x'.repeat(9) })).toEqual([
      'reason',
    ]);
    expect(await invalidFields({ ...valid, reason: 'x'.repeat(10) })).toEqual(
      [],
    );
    expect(await invalidFields({ ...valid, reason: 'x'.repeat(500) })).toEqual(
      [],
    );
    expect(await invalidFields({ ...valid, reason: 'x'.repeat(501) })).toEqual([
      'reason',
    ]);
    expect(await invalidFields({ ...valid, reason: undefined })).toContain(
      'reason',
    );
  });

  it('trims the reason before measuring it', async () => {
    expect(await invalidFields({ ...valid, reason: '   short   ' })).toEqual([
      'reason',
    ]);
  });
});
