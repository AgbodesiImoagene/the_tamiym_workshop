/**
 * TTW-264 / TTW-265: the API validation pipe answers `message: string[]`. The client must
 * pass that explanation on, not the generic "Bad Request".
 */
import { ApiClient } from '@/lib/api';

function answer(body: unknown, status = 400) {
  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status,
    statusText: 'Bad Request',
    json: async () => body,
    clone() {
      return this;
    },
  }) as unknown as typeof fetch;
}

const send = () => new ApiClient('http://api.test/v1').patch('/users/profile', {});

describe('ApiClient validation messages', () => {
  it('shows the reason the API gives', async () => {
    answer({ statusCode: 400, error: 'Bad Request', message: ['phone must be valid'] });

    await expect(send()).rejects.toMatchObject({ message: 'phone must be valid', statusCode: 400 });
  });

  it('keeps every reason when there are several', async () => {
    answer({ error: 'Bad Request', message: ['too short', 'needs a number'] });

    await expect(send()).rejects.toMatchObject({ message: 'too short. needs a number' });
  });

  it('falls back to the error name when the list is empty', async () => {
    answer({ error: 'Bad Request', message: [] });

    await expect(send()).rejects.toMatchObject({ message: 'Bad Request' });
  });
});
