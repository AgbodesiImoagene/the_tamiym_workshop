import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListAdminInvitationsPageQueryDto } from './list-admin-invitations-page-query.dto';

async function invalidFields(input: Record<string, unknown>) {
  const errors = await validate(
    plainToInstance(ListAdminInvitationsPageQueryDto, input),
  );
  return errors.map((e) => e.property);
}

describe('ListAdminInvitationsPageQueryDto (TTW-318)', () => {
  it('accepts an empty query and a full valid one', async () => {
    expect(await invalidFields({})).toEqual([]);
    expect(
      await invalidFields({
        q: 'nia',
        status: 'EXPIRED',
        page: '2',
        limit: '50',
      }),
    ).toEqual([]);
    expect(await invalidFields({ status: 'PENDING' })).toEqual([]);
  });

  it('rejects unknown statuses', async () => {
    expect(await invalidFields({ status: 'ACTIVE' })).toContain('status');
    expect(await invalidFields({ status: 'pending' })).toContain('status');
  });

  it('rejects bad page and limit', async () => {
    expect(await invalidFields({ page: '0' })).toContain('page');
    expect(await invalidFields({ page: 'x' })).toContain('page');
    expect(await invalidFields({ limit: '0' })).toContain('limit');
    expect(await invalidFields({ limit: '51' })).toContain('limit');
  });
});
