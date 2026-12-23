/**
 * TTW-392: the admin moderation appeals client. Rules come from the API
 * (`ResolveAppealDto`, `ModerationDecisionService.resolveAppeal`): a reason is required, a new
 * outcome is sent only when overturning, and the API's refusals get a plain message.
 */
import { apiClient } from '@/lib/api';
import {
  APPEAL_STATUS_FILTERS,
  appealErrorMessage,
  buildResolveInput,
  getAdminAppeal,
  getAdminAppeals,
  isStaleAppealError,
  resolveAdminAppeal,
  subjectReviewHref,
} from '@/lib/moderation-appeals';

jest.mock('@/lib/api', () => ({
  apiClient: { get: jest.fn(), post: jest.fn() },
}));

const api = apiClient as unknown as { get: jest.Mock; post: jest.Mock };

beforeEach(() => jest.clearAllMocks());

describe('getAdminAppeals', () => {
  it('asks for one page of the chosen status', async () => {
    api.get.mockResolvedValue({ items: [] });
    await getAdminAppeals({ page: 2, status: 'PENDING' });
    const url = api.get.mock.calls[0][0] as string;
    expect(url.startsWith('/admin/moderation/appeals?')).toBe(true);
    expect(url).toContain('page=2');
    expect(url).toContain('status=PENDING');
    expect(url).toMatch(/limit=\d+/);
  });

  it('leaves the status out for "All"', async () => {
    api.get.mockResolvedValue({ items: [] });
    await getAdminAppeals({ page: 1 });
    expect(api.get.mock.calls[0][0]).not.toContain('status=');
  });
});

describe('getAdminAppeal', () => {
  it('reads one appeal by id', async () => {
    api.get.mockResolvedValue({ id: 'a 1' });
    await getAdminAppeal('a 1');
    expect(api.get).toHaveBeenCalledWith('/admin/moderation/appeals/a%201');
  });
});

describe('buildResolveInput', () => {
  it('refuses an empty or blank reason', () => {
    expect(buildResolveInput({ resolution: 'UPHELD', reason: '' })).toEqual({
      ok: false,
      error: 'Enter the reason for your decision.',
    });
    expect(buildResolveInput({ resolution: 'UPHELD', reason: '   ' }).ok).toBe(false);
  });

  it('refuses a reason longer than the API accepts', () => {
    const result = buildResolveInput({ resolution: 'UPHELD', reason: 'x'.repeat(4001) });
    expect(result.ok).toBe(false);
  });

  it('sends the trimmed reason as notes and no outcome when upholding', () => {
    expect(
      buildResolveInput({
        resolution: 'UPHELD',
        reason: '  Policy clearly applies.  ',
        newStatus: 'APPROVED',
      })
    ).toEqual({ ok: true, body: { resolution: 'UPHELD', notes: 'Policy clearly applies.' } });
  });

  it('sends the chosen outcome when overturning', () => {
    expect(
      buildResolveInput({ resolution: 'OVERTURNED', reason: 'Safe artwork.', newStatus: 'FLAGGED' })
    ).toEqual({
      ok: true,
      body: { resolution: 'OVERTURNED', notes: 'Safe artwork.', status: 'FLAGGED' },
    });
  });

  it('keeps the API default (approved) when overturning without choosing', () => {
    const result = buildResolveInput({ resolution: 'OVERTURNED', reason: 'Safe artwork.' });
    expect(result).toEqual({
      ok: true,
      body: { resolution: 'OVERTURNED', notes: 'Safe artwork.', status: 'APPROVED' },
    });
  });

  it('adds the owner message only when written, and refuses one over 500 characters', () => {
    expect(
      buildResolveInput({ resolution: 'UPHELD', reason: 'r', ownerMessage: '  We checked it. ' })
    ).toEqual({
      ok: true,
      body: { resolution: 'UPHELD', notes: 'r', customerExplanation: 'We checked it.' },
    });
    expect(
      buildResolveInput({ resolution: 'UPHELD', reason: 'r', ownerMessage: 'x'.repeat(501) }).ok
    ).toBe(false);
  });
});

describe('resolveAdminAppeal', () => {
  it('posts the body to the resolve route', async () => {
    api.post.mockResolvedValue({});
    await resolveAdminAppeal('a1', { resolution: 'UPHELD', notes: 'r' });
    expect(api.post).toHaveBeenCalledWith('/admin/moderation/appeals/a1/resolve', {
      resolution: 'UPHELD',
      notes: 'r',
    });
  });
});

describe('appealErrorMessage', () => {
  it('explains the reviewer independence rule', () => {
    expect(appealErrorMessage({ statusCode: 403, message: 'Reviewer independence: ...' })).toMatch(
      /another reviewer/i
    );
  });

  it('explains an appeal that is no longer pending or was just resolved', () => {
    expect(appealErrorMessage({ statusCode: 409, message: 'Appeal already resolved' })).toMatch(
      /already been resolved/i
    );
    expect(
      appealErrorMessage({ statusCode: 400, message: 'Only PENDING appeals can be resolved' })
    ).toMatch(/already been resolved/i);
  });

  it('falls back to the API message, then to a generic one', () => {
    expect(appealErrorMessage({ statusCode: 400, message: 'notes should not be empty' })).toBe(
      'notes should not be empty'
    );
    expect(appealErrorMessage(undefined)).toMatch(/could not/i);
  });
});

describe('subjectReviewHref', () => {
  it('links each kind of item to its own review screen', () => {
    expect(subjectReviewHref({ type: 'DESIGN', id: 'd1' })).toBe('/admin/moderation/designs/d1');
    expect(subjectReviewHref({ type: 'MEDIA', id: 'm1' })).toBe('/admin/moderation/media/m1');
    expect(subjectReviewHref({ type: 'CAMPAIGN', id: 'c1' })).toBe(
      '/admin/moderation/campaigns/c1'
    );
  });
});

describe('APPEAL_STATUS_FILTERS', () => {
  it('starts on what needs a person and offers every status the API can hold', () => {
    expect(APPEAL_STATUS_FILTERS.map((f) => f.value)).toEqual([
      'PENDING',
      'UPHELD',
      'OVERTURNED',
      'WITHDRAWN',
      undefined,
    ]);
  });
});

describe('isStaleAppealError', () => {
  it('is true when the appeal was resolved or withdrawn by someone else', () => {
    expect(isStaleAppealError({ statusCode: 409, message: 'Appeal already resolved' })).toBe(true);
    expect(
      isStaleAppealError({ statusCode: 400, message: 'Only PENDING appeals can be resolved' })
    ).toBe(true);
  });

  it('is false for the other refusals, which leave the form usable', () => {
    expect(isStaleAppealError({ statusCode: 403, message: 'Reviewer independence' })).toBe(false);
    expect(isStaleAppealError({ statusCode: 400, message: 'notes should not be empty' })).toBe(
      false
    );
    expect(isStaleAppealError(undefined)).toBe(false);
  });
});
