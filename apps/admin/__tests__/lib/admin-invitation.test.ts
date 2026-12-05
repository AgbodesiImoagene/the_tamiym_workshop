import {
  ACCEPT_ERROR_MESSAGES,
  INVALID_ADMIN_INVITATION_CODE,
  acceptInvitationSchema,
  classifyAcceptError,
  readInvitationToken,
} from '@/lib/admin-invitation';

describe('readInvitationToken (TTW-315)', () => {
  it('reads the token from the URL fragment', () => {
    expect(readInvitationToken('#token=abc123')).toBe('abc123');
    expect(readInvitationToken('token=abc123')).toBe('abc123');
  });

  it('returns null when the fragment carries no usable token', () => {
    expect(readInvitationToken('')).toBeNull();
    expect(readInvitationToken('#')).toBeNull();
    expect(readInvitationToken('#token=')).toBeNull();
    expect(readInvitationToken('#token=%20%20')).toBeNull();
    expect(readInvitationToken('#other=1')).toBeNull();
  });
});

describe('acceptInvitationSchema (TTW-315)', () => {
  const ok = { password: 'Str0ng!Passw0rd', confirmPassword: 'Str0ng!Passw0rd' };

  it('accepts a strong password that is confirmed', () => {
    expect(acceptInvitationSchema.safeParse(ok).success).toBe(true);
  });

  it.each([
    ['too short', 'Sh0rt!a'],
    ['no uppercase', 'alllower1!x'],
    ['no lowercase', 'ALLUPPER1!X'],
    ['no number', 'NoNumbers!!x'],
    ['no symbol', 'NoSymbols123A'],
  ])('rejects a password with %s', (_label, password) => {
    expect(acceptInvitationSchema.safeParse({ password, confirmPassword: password }).success).toBe(
      false
    );
  });

  it('rejects a confirmation that differs', () => {
    const result = acceptInvitationSchema.safeParse({ ...ok, confirmPassword: 'Different1!pw' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual(['confirmPassword']);
  });
});

describe('classifyAcceptError (TTW-315)', () => {
  it('maps the stable API code to an invalid link, never the wording', () => {
    expect(
      classifyAcceptError({
        statusCode: 400,
        message: 'anything',
        body: { code: INVALID_ADMIN_INVITATION_CODE },
      })
    ).toBe('invalid-link');
  });

  it('treats any other 400 as a rejected password', () => {
    expect(classifyAcceptError({ statusCode: 400, message: 'password is not strong enough' })).toBe(
      'password-rejected'
    );
    expect(classifyAcceptError({ statusCode: 400, body: { code: 'OTHER' } })).toBe(
      'password-rejected'
    );
  });

  it('maps 429 and everything else', () => {
    expect(classifyAcceptError({ statusCode: 429 })).toBe('rate-limited');
    expect(classifyAcceptError({ statusCode: 500 })).toBe('unexpected');
    expect(classifyAcceptError(new Error('network'))).toBe('unexpected');
    expect(classifyAcceptError(null)).toBe('unexpected');
  });

  it('has a message for every non-link failure', () => {
    expect(Object.keys(ACCEPT_ERROR_MESSAGES).sort()).toEqual([
      'password-rejected',
      'rate-limited',
      'unexpected',
    ]);
  });
});
