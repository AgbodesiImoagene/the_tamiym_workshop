import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import { AUTH_RATE_LIMIT_BUCKET_KEY } from '../auth-rate-limit';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { AuthRateLimitService } from '../auth-rate-limit.service';

describe('AuthRateLimitGuard', () => {
  const rateLimit = { consume: jest.fn().mockResolvedValue(undefined) };
  const jwt = {
    verify: jest.fn().mockReturnValue({ sub: 'admin-1' }),
  };
  const reflector = {
    getAllAndOverride: jest.fn(),
  };

  let guard: AuthRateLimitGuard;

  beforeEach(() => {
    jest.clearAllMocks();
    guard = new AuthRateLimitGuard(
      reflector as unknown as Reflector,
      rateLimit as unknown as AuthRateLimitService,
      jwt as unknown as JwtService,
    );
  });

  function contextFor(
    body: Record<string, unknown>,
    path: string,
    cookies: Record<string, string> = {},
  ) {
    return {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          body,
          path,
          cookies,
          ip: '127.0.0.1',
        }),
      }),
    } as unknown as ExecutionContext;
  }

  it('no-ops when no bucket metadata is present', async () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    await expect(
      guard.canActivate(contextFor({}, '/v1/auth/login')),
    ).resolves.toBe(true);
    expect(rateLimit.consume).not.toHaveBeenCalled();
  });

  it('consumes identity+IP for email login', async () => {
    reflector.getAllAndOverride.mockReturnValue('customer_auth');
    await expect(
      guard.canActivate(
        contextFor({ email: 'Ada@Example.com' }, '/v1/auth/login'),
      ),
    ).resolves.toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
      AUTH_RATE_LIMIT_BUCKET_KEY,
      expect.any(Array),
    );
    expect(rateLimit.consume).toHaveBeenCalledWith({
      bucket: 'customer_auth',
      email: 'Ada@Example.com',
      identity: null,
      ip: '127.0.0.1',
      surface: 'CUSTOMER',
    });
  });

  it('derives MFA identity from verified mfa_token sub', async () => {
    reflector.getAllAndOverride.mockReturnValue('admin_mfa');
    jwt.verify.mockReturnValue({
      sub: 'admin-1',
      purpose: 'mfa_challenge',
      surface: 'ADMIN',
    });
    await expect(
      guard.canActivate(
        contextFor({ mfa_token: 'jwt.here' }, '/v1/auth/admin/mfa/challenge'),
      ),
    ).resolves.toBe(true);
    expect(jwt.verify).toHaveBeenCalledWith('jwt.here', {
      ignoreExpiration: true,
    });
    expect(rateLimit.consume).toHaveBeenCalledWith({
      bucket: 'admin_mfa',
      email: null,
      identity: 'user:admin-1',
      ip: '127.0.0.1',
      surface: 'ADMIN',
    });
  });

  it('fingerprints access JWTs that lack MFA purpose/surface', async () => {
    reflector.getAllAndOverride.mockReturnValue('admin_mfa');
    jwt.verify.mockReturnValue({
      sub: 'admin-1',
      surface: 'ADMIN',
      sid: 'sess-1',
    });
    const token = 'access.jwt.token';
    await guard.canActivate(
      contextFor({ mfa_token: token }, '/v1/auth/admin/mfa/challenge'),
    );
    expect(rateLimit.consume).toHaveBeenCalledWith({
      bucket: 'admin_mfa',
      email: null,
      identity: `mfa:${createHash('sha256').update(token).digest('hex').slice(0, 32)}`,
      ip: '127.0.0.1',
      surface: 'ADMIN',
    });
  });

  it('fingerprints forged MFA tokens instead of trusting decode()', async () => {
    reflector.getAllAndOverride.mockReturnValue('admin_mfa');
    jwt.verify.mockImplementation(() => {
      throw new Error('invalid signature');
    });
    const token = 'forged.jwt.token';
    await guard.canActivate(
      contextFor({ mfa_token: token }, '/v1/auth/admin/mfa/challenge'),
    );
    expect(rateLimit.consume).toHaveBeenCalledWith({
      bucket: 'admin_mfa',
      email: null,
      identity: `mfa:${createHash('sha256').update(token).digest('hex').slice(0, 32)}`,
      ip: '127.0.0.1',
      surface: 'ADMIN',
    });
  });

  it('keys the admin email change by the signed-in admin, whatever the body says (TTW-351)', async () => {
    reflector.getAllAndOverride.mockReturnValue('admin_email_change');
    const context = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          body: { token: 'other', email: 'x@example.com' },
          path: '/v1/auth/admin/change-email',
          cookies: {},
          ip: '127.0.0.1',
          user: { id: 'admin-7' },
        }),
      }),
    } as unknown as ExecutionContext;
    await guard.canActivate(context);
    expect(rateLimit.consume).toHaveBeenCalledWith(
      expect.objectContaining({
        bucket: 'admin_email_change',
        identity: 'user:admin-7',
        surface: 'ADMIN',
      }),
    );
  });

  it('keys password reset by hashed token not shared anon', async () => {
    reflector.getAllAndOverride.mockReturnValue('password_reset');
    const token = 'reset-token-value';
    await guard.canActivate(contextFor({ token }, '/v1/auth/reset-password'));
    expect(rateLimit.consume).toHaveBeenCalledWith({
      bucket: 'password_reset',
      email: null,
      identity: `reset:${createHash('sha256').update(token).digest('hex').slice(0, 32)}`,
      ip: '127.0.0.1',
      surface: 'CUSTOMER',
    });
  });

  it('keys sign-up confirmations by the hashed sign-up token, never by an email (TTW-254)', async () => {
    reflector.getAllAndOverride.mockReturnValue('signup_verify');
    const signupToken = 'a'.repeat(64);
    await guard.canActivate(
      contextFor(
        { signupToken, code: '123456', email: 'victim@example.com' },
        '/v1/auth/register/verify',
      ),
    );
    expect(rateLimit.consume).toHaveBeenCalledWith({
      bucket: 'signup_verify',
      // The email in the body is passed along but the identity key wins, so a third party
      // naming a victim's address cannot burn that address's window.
      email: 'victim@example.com',
      identity: `signup:${createHash('sha256').update(signupToken).digest('hex').slice(0, 32)}`,
      ip: '127.0.0.1',
      surface: 'CUSTOMER',
    });
  });

  it('keys the start of a sign-up by email when there is no sign-up token (TTW-254)', async () => {
    reflector.getAllAndOverride.mockReturnValue('signup_send');
    await guard.canActivate(
      contextFor({ email: 'new@example.com' }, '/v1/auth/register/start'),
    );
    expect(rateLimit.consume).toHaveBeenCalledWith({
      bucket: 'signup_send',
      email: 'new@example.com',
      identity: null,
      ip: '127.0.0.1',
      surface: 'CUSTOMER',
    });
  });

  describe('refresh and CSRF-token buckets (TTW-262)', () => {
    const fingerprint = (value: string) =>
      `session:${createHash('sha256').update(value).digest('hex').slice(0, 32)}`;

    it.each(['session_refresh', 'csrf_token'] as const)(
      'keys %s by the customer refresh cookie, never a shared anon key',
      async (bucket) => {
        reflector.getAllAndOverride.mockReturnValue(bucket);
        await guard.canActivate(
          contextFor({}, '/v1/auth/refresh', {
            ttw_customer_refresh: 'refresh-cookie',
            ttw_customer_access: 'access-cookie',
          }),
        );
        expect(rateLimit.consume).toHaveBeenCalledWith({
          bucket,
          email: null,
          identity: fingerprint('refresh-cookie'),
          ip: '127.0.0.1',
          surface: 'CUSTOMER',
        });
      },
    );

    it('falls back to the access cookie, then to the admin cookies', async () => {
      reflector.getAllAndOverride.mockReturnValue('csrf_token');
      await guard.canActivate(
        contextFor({}, '/v1/auth/csrf', { ttw_customer_access: 'access-only' }),
      );
      expect(rateLimit.consume).toHaveBeenLastCalledWith(
        expect.objectContaining({ identity: fingerprint('access-only') }),
      );
      await guard.canActivate(
        contextFor({}, '/v1/auth/csrf', { ttw_admin_refresh: 'admin-refresh' }),
      );
      expect(rateLimit.consume).toHaveBeenLastCalledWith(
        expect.objectContaining({ identity: fingerprint('admin-refresh') }),
      );
    });

    it('keys a cookie-less body refresh by its refresh_token', async () => {
      reflector.getAllAndOverride.mockReturnValue('session_refresh');
      await guard.canActivate(
        contextFor({ refresh_token: 'body-token' }, '/v1/auth/refresh'),
      );
      expect(rateLimit.consume).toHaveBeenLastCalledWith(
        expect.objectContaining({ identity: fingerprint('body-token') }),
      );
    });

    // A caller with no session credential at all is answered 401 by the handler at once, so it
    // is not counted: otherwise every signed-out visitor behind one address would share one
    // budget, and a burst of them would be refused with 429 instead of being sent to log in.
    it.each(['session_refresh', 'csrf_token'] as const)(
      'does not count a %s request that carries no session credential',
      async (bucket) => {
        reflector.getAllAndOverride.mockReturnValue(bucket);
        await expect(
          guard.canActivate(contextFor({}, '/v1/auth/csrf')),
        ).resolves.toBe(true);
        expect(rateLimit.consume).not.toHaveBeenCalled();
      },
    );

    it('ignores body token fields for these buckets', async () => {
      reflector.getAllAndOverride.mockReturnValue('session_refresh');
      await guard.canActivate(
        contextFor({ token: 'x', signupToken: 'y' }, '/v1/auth/refresh', {
          ttw_customer_refresh: 'refresh-cookie',
        }),
      );
      expect(rateLimit.consume).toHaveBeenLastCalledWith(
        expect.objectContaining({ identity: fingerprint('refresh-cookie') }),
      );
    });

    it('does not read cookies for the other buckets', async () => {
      reflector.getAllAndOverride.mockReturnValue('customer_auth');
      await guard.canActivate(
        contextFor({ email: 'a@b.c' }, '/v1/auth/login', {
          ttw_customer_refresh: 'refresh-cookie',
        }),
      );
      expect(rateLimit.consume).toHaveBeenLastCalledWith(
        expect.objectContaining({ identity: null }),
      );
    });
  });
});
