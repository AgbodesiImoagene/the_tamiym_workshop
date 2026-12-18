/**
 * TTW-350: the "My account" page. The schemas give the messages the admin sees; the client calls
 * use the routes that already exist (`PUT /users/profile`, `POST /auth/change-password`).
 * `apiClient` is mocked: these tests pin the method, path and body.
 */
import { apiClient } from '@/lib/api';
import {
  changeMyPassword,
  getMyProfile,
  passwordFormSchema,
  profileFormSchema,
  toProfilePayload,
  updateMyProfile,
} from '@/lib/account';

jest.mock('@/lib/api', () => ({
  apiClient: { get: jest.fn(), put: jest.fn(), post: jest.fn() },
}));

const api = apiClient as unknown as { get: jest.Mock; put: jest.Mock; post: jest.Mock };

beforeEach(() => jest.clearAllMocks());

function firstIssue(result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) {
  if (result.success) return null;
  const issue = result.error!.issues[0];
  return { field: issue.path[0], message: issue.message };
}

describe('profileFormSchema', () => {
  it('trims the names and accepts an international phone or none', () => {
    const parsed = profileFormSchema.parse({
      firstName: ' Ada ',
      lastName: ' Obi ',
      phone: ' +2348012345678 ',
    });
    expect(parsed).toEqual({ firstName: 'Ada', lastName: 'Obi', phone: '+2348012345678' });
    expect(
      profileFormSchema.safeParse({ firstName: 'Ada', lastName: 'Obi', phone: '' }).success
    ).toBe(true);
  });

  it('asks for both names', () => {
    expect(
      firstIssue(profileFormSchema.safeParse({ firstName: ' ', lastName: 'Obi', phone: '' }))
    ).toEqual({
      field: 'firstName',
      message: 'Enter a first name.',
    });
    expect(
      firstIssue(profileFormSchema.safeParse({ firstName: 'Ada', lastName: '', phone: '' }))
    ).toEqual({
      field: 'lastName',
      message: 'Enter a last name.',
    });
  });

  it('refuses a phone that is not in international format', () => {
    for (const phone of ['08012345678', '+12', 'abc', '+234 80 123']) {
      expect(
        firstIssue(profileFormSchema.safeParse({ firstName: 'Ada', lastName: 'Obi', phone }))
      ).toEqual({
        field: 'phone',
        message: 'Enter the phone with its country code, for example +2348012345678.',
      });
    }
  });
});

describe('toProfilePayload', () => {
  it('leaves an empty phone out: the API refuses an empty string', () => {
    expect(toProfilePayload({ firstName: 'Ada', lastName: 'Obi', phone: '' })).toEqual({
      firstName: 'Ada',
      lastName: 'Obi',
    });
    expect(
      toProfilePayload({ firstName: 'Ada', lastName: 'Obi', phone: '+2348012345678' })
    ).toEqual({
      firstName: 'Ada',
      lastName: 'Obi',
      phone: '+2348012345678',
    });
  });
});

describe('passwordFormSchema', () => {
  const valid = {
    currentPassword: 'Old-pass1!',
    newPassword: 'New-pass1!',
    confirmPassword: 'New-pass1!',
  };

  it('accepts a strong new password that is typed twice', () => {
    expect(passwordFormSchema.safeParse(valid).success).toBe(true);
  });

  it('asks for the current password', () => {
    expect(firstIssue(passwordFormSchema.safeParse({ ...valid, currentPassword: '' }))).toEqual({
      field: 'currentPassword',
      message: 'Enter your current password.',
    });
  });

  it.each(['Sh0rt!a', 'nouppercase1!', 'NOLOWERCASE1!', 'NoNumber!!', 'NoSymbol123'])(
    'refuses the weak new password %s',
    (newPassword) => {
      expect(
        firstIssue(
          passwordFormSchema.safeParse({ ...valid, newPassword, confirmPassword: newPassword })
        )
      ).toEqual({
        field: 'newPassword',
        message:
          'Use at least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol.',
      });
    }
  );

  it('refuses a confirmation that differs', () => {
    expect(
      firstIssue(passwordFormSchema.safeParse({ ...valid, confirmPassword: 'Other-pass1!' }))
    ).toEqual({
      field: 'confirmPassword',
      message: 'The two passwords must match.',
    });
  });

  it('refuses a new password equal to the current one', () => {
    expect(
      firstIssue(
        passwordFormSchema.safeParse({
          currentPassword: 'Same-pass1!',
          newPassword: 'Same-pass1!',
          confirmPassword: 'Same-pass1!',
        })
      )
    ).toEqual({
      field: 'newPassword',
      message: 'Choose a password different from the current one.',
    });
  });
});

describe('client calls', () => {
  it('reads the profile with GET /users/profile', async () => {
    api.get.mockResolvedValue({ id: 'u1' });
    await getMyProfile();
    expect(api.get).toHaveBeenCalledWith('/users/profile');
  });

  it('saves the profile with PUT /users/profile', async () => {
    api.put.mockResolvedValue({ id: 'u1' });
    await updateMyProfile({ firstName: 'Ada', lastName: 'Obi' });
    expect(api.put).toHaveBeenCalledWith('/users/profile', { firstName: 'Ada', lastName: 'Obi' });
  });

  it('changes the password with POST /auth/change-password and sends no confirmation field', async () => {
    api.post.mockResolvedValue({ message: 'ok' });
    await changeMyPassword({ currentPassword: 'Old-pass1!', newPassword: 'New-pass1!' });
    expect(api.post).toHaveBeenCalledWith('/auth/change-password', {
      currentPassword: 'Old-pass1!',
      newPassword: 'New-pass1!',
    });
  });
});
