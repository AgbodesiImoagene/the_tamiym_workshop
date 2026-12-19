/**
 * TTW-351: changing the sign-in email from "My account". `apiClient` is mocked: these tests pin
 * the method, path and body, and the messages the admin sees.
 */
import { apiClient } from '@/lib/api';
import {
  cancelEmailChange,
  classifyConfirmError,
  confirmEmailChange,
  emailChangeFormSchema,
  getPendingEmailChange,
  requestEmailChange,
} from '@/lib/account-email';

jest.mock('@/lib/api', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), delete: jest.fn() },
}));

const api = apiClient as unknown as { get: jest.Mock; post: jest.Mock; delete: jest.Mock };

beforeEach(() => jest.clearAllMocks());

const valid = {
  newEmail: ' New.Address@Example.com ',
  currentPassword: 'Old-pass1!',
  totp: '123456',
};

function firstIssue(input: unknown) {
  const result = emailChangeFormSchema.safeParse(input);
  if (result.success) return null;
  const issue = result.error.issues[0];
  return { field: issue.path[0], message: issue.message };
}

describe('emailChangeFormSchema', () => {
  it('trims the address and accepts a 6-digit code', () => {
    expect(emailChangeFormSchema.parse(valid)).toEqual({
      newEmail: 'New.Address@Example.com',
      currentPassword: 'Old-pass1!',
      totp: '123456',
    });
  });

  it('refuses a bad address, an empty password and a code that is not 6 digits', () => {
    expect(firstIssue({ ...valid, newEmail: 'nope' })).toEqual({
      field: 'newEmail',
      message: 'Enter a valid email address.',
    });
    expect(firstIssue({ ...valid, currentPassword: '' })).toEqual({
      field: 'currentPassword',
      message: 'Enter your current password.',
    });
    for (const totp of ['', '12345', '1234567', 'abcdef']) {
      expect(firstIssue({ ...valid, totp })).toEqual({
        field: 'totp',
        message: 'Enter the 6-digit code from your authenticator app.',
      });
    }
  });
});

describe('client calls', () => {
  it('asks for the change with POST /auth/admin/change-email', async () => {
    api.post.mockResolvedValue({ message: 'sent' });
    await requestEmailChange({ newEmail: 'n@example.com', currentPassword: 'p', totp: '123456' });
    expect(api.post).toHaveBeenCalledWith('/auth/admin/change-email', {
      newEmail: 'n@example.com',
      currentPassword: 'p',
      totp: '123456',
    });
  });

  it('reads the pending change and unwraps it', async () => {
    api.get.mockResolvedValue({ pending: { newEmail: 'n@example.com', expiresAt: 'x' } });
    await expect(getPendingEmailChange()).resolves.toEqual({
      newEmail: 'n@example.com',
      expiresAt: 'x',
    });
    expect(api.get).toHaveBeenCalledWith('/auth/admin/change-email');
    api.get.mockResolvedValue({ pending: null });
    await expect(getPendingEmailChange()).resolves.toBeNull();
  });

  it('cancels with DELETE /auth/admin/change-email', async () => {
    api.delete.mockResolvedValue({ cancelled: true });
    await cancelEmailChange();
    expect(api.delete).toHaveBeenCalledWith('/auth/admin/change-email');
  });

  it('confirms with POST /auth/admin/change-email/confirm and only the token', async () => {
    api.post.mockResolvedValue({ message: 'ok' });
    await confirmEmailChange('tok');
    expect(api.post).toHaveBeenCalledWith('/auth/admin/change-email/confirm', { token: 'tok' });
  });
});

describe('classifyConfirmError', () => {
  it('tells a dead link from a busy server and from anything else', () => {
    expect(classifyConfirmError({ statusCode: 400 })).toBe('invalid-link');
    expect(classifyConfirmError({ statusCode: 429 })).toBe('rate-limited');
    expect(classifyConfirmError({ statusCode: 500 })).toBe('unexpected');
    expect(classifyConfirmError(new Error('network'))).toBe('unexpected');
  });
});
