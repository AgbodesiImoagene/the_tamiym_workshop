import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ModerationActionDto } from './moderation-action.dto';

const errorsFor = (body: Record<string, unknown>) =>
  validate(plainToInstance(ModerationActionDto, body));

describe('ModerationActionDto (TTW-391)', () => {
  it.each([
    ['no notes (keeps the stored notes)', { status: 'APPROVED' }],
    ['text notes', { status: 'REJECTED', notes: 'Protected logo' }],
    [
      'null notes (clears the stored notes)',
      { status: 'APPROVED', notes: null },
    ],
    [
      'notes at the 1000 character limit',
      { status: 'FLAGGED', notes: 'a'.repeat(1000) },
    ],
  ])('accepts %s', async (_label, body) => {
    expect(await errorsFor(body)).toHaveLength(0);
  });

  it.each([
    [
      'notes above 1000 characters',
      { status: 'APPROVED', notes: 'a'.repeat(1001) },
    ],
    ['notes that are not text', { status: 'APPROVED', notes: 12 }],
    ['PENDING as a decision', { status: 'PENDING' }],
  ])('rejects %s', async (_label, body) => {
    expect((await errorsFor(body)).length).toBeGreaterThan(0);
  });

  it('documents notes as an optional, nullable string in Swagger', () => {
    const meta = Reflect.getMetadata(
      'swagger/apiModelProperties',
      ModerationActionDto.prototype,
      'notes',
    ) as { type: unknown; nullable: boolean; required: boolean };
    expect(meta).toEqual(
      expect.objectContaining({
        type: String,
        nullable: true,
        required: false,
      }),
    );
  });
});
