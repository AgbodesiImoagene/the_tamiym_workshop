import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListDiscountsQueryDto } from './list-discounts-query.dto';

async function invalidFields(input: Record<string, unknown>) {
  const errors = await validate(plainToInstance(ListDiscountsQueryDto, input));
  return errors.map((e) => e.property);
}

describe('ListDiscountsQueryDto (TTW-346)', () => {
  it('accepts an empty query and valid string numbers', async () => {
    expect(await invalidFields({})).toEqual([]);
    expect(await invalidFields({ page: '2', limit: '50' })).toEqual([]);
  });

  it('rejects bad page and limit', async () => {
    expect(await invalidFields({ page: '0' })).toContain('page');
    expect(await invalidFields({ page: 'x' })).toContain('page');
    expect(await invalidFields({ limit: '0' })).toContain('limit');
    expect(await invalidFields({ limit: '51' })).toContain('limit');
  });
});
