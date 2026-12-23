import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ResolveAppealDto } from './resolve-appeal.dto';

const errors = (input: Record<string, unknown>) =>
  validateSync(plainToInstance(ResolveAppealDto, input)).map((e) => e.property);

describe('ResolveAppealDto', () => {
  it('accepts a resolution with a reason', () => {
    expect(
      errors({ resolution: 'UPHELD', notes: 'Policy clearly applies.' }),
    ).toEqual([]);
  });

  it('refuses a resolution without a reason', () => {
    expect(errors({ resolution: 'UPHELD' })).toContain('notes');
    expect(errors({ resolution: 'OVERTURNED', notes: '' })).toContain('notes');
    expect(errors({ resolution: 'OVERTURNED', notes: '   ' })).toContain(
      'notes',
    );
  });
});
