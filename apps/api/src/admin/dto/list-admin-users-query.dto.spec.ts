import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListAdminUsersQueryDto } from './list-admin-users-query.dto';

describe('ListAdminUsersQueryDto', () => {
  it('accepts an empty query', async () => {
    const dto = plainToInstance(ListAdminUsersQueryDto, {});
    expect(await validate(dto)).toHaveLength(0);
  });

  it('accepts a valid role', async () => {
    const dto = plainToInstance(ListAdminUsersQueryDto, { role: 'ADMIN' });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('rejects an unknown role', async () => {
    const dto = plainToInstance(ListAdminUsersQueryDto, { role: 'ROOT' });
    const errors = await validate(dto);
    expect(errors.map((e) => e.property)).toContain('role');
  });
});
