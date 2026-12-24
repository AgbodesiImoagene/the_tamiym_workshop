import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DesignModerationActionDto } from './design-moderation-action.dto';

const errorsFor = (body: Record<string, unknown>) =>
  validate(plainToInstance(DesignModerationActionDto, body));

describe('DesignModerationActionDto (TTW-394)', () => {
  it.each([
    [
      'a rejection with a reason for the owner',
      { status: 'REJECTED', reasonForOwner: 'The logo is not yours to use.' },
    ],
    [
      'a reason at the 500 character limit',
      { status: 'REJECTED', reasonForOwner: 'a'.repeat(500) },
    ],
    ['an approval without a reason', { status: 'APPROVED' }],
    ['a flag without a reason', { status: 'FLAGGED', notes: 'check' }],
    [
      'internal notes next to the reason',
      { status: 'REJECTED', notes: 'internal', reasonForOwner: 'Blurry text' },
    ],
  ])('accepts %s', async (_label, body) => {
    expect(await errorsFor(body)).toHaveLength(0);
  });

  it.each([
    ['a rejection without a reason', { status: 'REJECTED' }],
    [
      'a rejection with a blank reason',
      { status: 'REJECTED', reasonForOwner: '   ' },
    ],
    [
      'a reason above 500 characters',
      { status: 'REJECTED', reasonForOwner: 'a'.repeat(501) },
    ],
    ['a reason that is not text', { status: 'REJECTED', reasonForOwner: 12 }],
  ])('rejects %s', async (_label, body) => {
    expect((await errorsFor(body)).length).toBeGreaterThan(0);
  });

  it('trims the reason', () => {
    const dto = plainToInstance(DesignModerationActionDto, {
      status: 'REJECTED',
      reasonForOwner: '  Please change the text.  ',
    });
    expect(dto.reasonForOwner).toBe('Please change the text.');
  });

  it('documents the reason as shown to the owner, separate from the internal notes', () => {
    const meta = Reflect.getMetadata(
      'swagger/apiModelProperties',
      DesignModerationActionDto.prototype,
      'reasonForOwner',
    ) as { description: string; maxLength: number };
    expect(meta.description).toMatch(/owner/i);
    expect(meta.maxLength).toBe(500);
  });
});
