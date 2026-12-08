import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListAdminsPageQueryDto } from './list-admins-page-query.dto';

async function invalidFields(input: Record<string, unknown>) {
  const errors = await validate(plainToInstance(ListAdminsPageQueryDto, input));
  return errors.map((e) => e.property);
}

describe('ListAdminsPageQueryDto (TTW-318)', () => {
  it('accepts an empty query and a full valid one', async () => {
    expect(await invalidFields({})).toEqual([]);
    expect(
      await invalidFields({
        q: 'ada',
        status: 'SUSPENDED',
        page: '2',
        limit: '50',
      }),
    ).toEqual([]);
  });

  it('rejects DELETED and unknown statuses', async () => {
    expect(await invalidFields({ status: 'DELETED' })).toContain('status');
    expect(await invalidFields({ status: 'gone' })).toContain('status');
  });

  it('rejects bad page and limit', async () => {
    expect(await invalidFields({ page: '0' })).toContain('page');
    expect(await invalidFields({ page: 'x' })).toContain('page');
    expect(await invalidFields({ limit: '0' })).toContain('limit');
    expect(await invalidFields({ limit: '51' })).toContain('limit');
  });
});
