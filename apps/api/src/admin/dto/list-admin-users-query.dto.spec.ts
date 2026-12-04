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

  it('accepts a valid excludeRole and rejects an unknown one', async () => {
    const ok = plainToInstance(ListAdminUsersQueryDto, {
      excludeRole: 'ADMIN',
    });
    expect(await validate(ok)).toHaveLength(0);
    const bad = plainToInstance(ListAdminUsersQueryDto, {
      excludeRole: 'ROOT',
    });
    expect((await validate(bad)).map((e) => e.property)).toContain(
      'excludeRole',
    );
  });
});
