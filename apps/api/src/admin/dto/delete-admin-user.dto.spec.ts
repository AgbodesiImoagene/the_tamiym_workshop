import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DeleteAdminUserQueryDto } from './delete-admin-user.dto';

async function invalidFields(input: Record<string, unknown>) {
  const errors = await validate(
    plainToInstance(DeleteAdminUserQueryDto, input),
  );
  return errors.map((e) => e.property);
}

describe('DeleteAdminUserQueryDto (TTW-320)', () => {
  it('does not require a reason: the approved design confirms with a plain dialog', async () => {
    expect(await invalidFields({})).toEqual([]);
  });

  it('rejects a given reason shorter than 10 or longer than 500 characters', async () => {
    expect(await invalidFields({ reason: 'too short' })).toContain('reason');
    expect(await invalidFields({ reason: 'x'.repeat(501) })).toContain(
      'reason',
    );
  });

  it('accepts a reason of 10 to 500 characters', async () => {
    expect(await invalidFields({ reason: 'Left the company.' })).toEqual([]);
    expect(await invalidFields({ reason: 'x'.repeat(500) })).toEqual([]);
  });

  it('rejects a repeated parameter (an array), which a query string allows', async () => {
    expect(
      await invalidFields({ reason: ['Left the company.', 'And again.'] }),
    ).toContain('reason');
  });
});
