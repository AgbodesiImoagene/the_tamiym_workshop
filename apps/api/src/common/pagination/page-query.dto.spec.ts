import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PageQueryDto } from './page-query.dto';

const check = (input: Record<string, string>) =>
  validateSync(plainToInstance(PageQueryDto, input));

describe('PageQueryDto', () => {
  it('accepts the defaults and the edges', () => {
    expect(check({})).toHaveLength(0);
    expect(check({ page: '1', limit: '50' })).toHaveLength(0);
    expect(check({ page: '1000000' })).toHaveLength(0);
  });

  it('refuses a page below 1 or above the cap, and a limit outside 1-50', () => {
    expect(check({ page: '0' })).not.toHaveLength(0);
    expect(check({ page: '1000001' })).not.toHaveLength(0);
    expect(check({ limit: '0' })).not.toHaveLength(0);
    expect(check({ limit: '51' })).not.toHaveLength(0);
  });
});
