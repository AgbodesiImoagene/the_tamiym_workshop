/** TTW-393: the owner's appeal client sends what the API expects and explains what it refuses. */
import { apiClient } from '@/lib/api';
import {
  APPEAL_STATEMENT_MAX_CHARS,
  appealErrorMessage,
  appealSchema,
  createAppeal,
  withdrawAppeal,
} from '@/lib/moderation-appeals';

jest.mock('@/lib/api', () => ({
  ...jest.requireActual('@/lib/api'),
  apiClient: { get: jest.fn(), post: jest.fn() },
}));
const post = apiClient.post as jest.Mock;

beforeEach(() => jest.clearAllMocks());

describe('appealSchema', () => {
  it('needs a message', () => {
    expect(appealSchema.safeParse({ statement: '' }).success).toBe(false);
    expect(appealSchema.safeParse({ statement: '   \n ' }).success).toBe(false);
  });

  it('trims the message and accepts exactly 2000 characters', () => {
    const ok = appealSchema.safeParse({ statement: `  ${'a'.repeat(2000)}  ` });
    expect(APPEAL_STATEMENT_MAX_CHARS).toBe(2000);
    expect(ok.success && ok.data.statement.length).toBe(2000);
  });

  it('refuses 2001 characters', () => {
    const bad = appealSchema.safeParse({ statement: 'a'.repeat(2001) });
    expect(bad.success).toBe(false);
  });
});

describe('API calls', () => {
  it('creates an appeal on a decision', async () => {
    post.mockResolvedValue({ id: 'ap1', status: 'PENDING' });
    await createAppeal('dec1', 'It is school-safe.');
    expect(post).toHaveBeenCalledWith('/moderation/appeals', {
      decisionId: 'dec1',
      statement: 'It is school-safe.',
    });
  });

  it('withdraws an appeal', async () => {
    post.mockResolvedValue({ id: 'ap1', status: 'WITHDRAWN' });
    await withdrawAppeal('ap1');
    expect(post).toHaveBeenCalledWith('/moderation/appeals/ap1/withdraw');
  });
});

describe('appealErrorMessage', () => {
  it.each([
    [{ statusCode: 409, message: 'x' }, /already/i],
    [{ statusCode: 429, message: 'Too Many Requests' }, /too many/i],
    [{ statusCode: 401, message: 'Unauthorized' }, /sign in/i],
    [{ statusCode: 403, message: 'Access denied' }, /not allowed|cannot/i],
    [{ statusCode: 404, message: 'Decision not found' }, /no longer/i],
  ])('explains %j', (error, pattern) => {
    expect(appealErrorMessage(error)).toMatch(pattern);
  });

  it('passes on the reason of a 400 from the API', () => {
    expect(appealErrorMessage({ statusCode: 400, message: 'Appeal window has expired' })).toBe(
      'Appeal window has expired'
    );
  });

  it('words a 409 on withdraw differently', () => {
    expect(appealErrorMessage({ statusCode: 409, message: 'x' }, 'withdraw')).toMatch(
      /already updated/i
    );
  });

  it('has a fallback for anything else', () => {
    expect(appealErrorMessage(new Error('boom'))).toMatch(/try again/i);
    expect(appealErrorMessage(null)).toMatch(/try again/i);
  });
});
