import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthRateLimitGuard } from './guards/auth-rate-limit.guard';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SignupCodeService } from './signup-code.service';
import { AdminInvitationsService } from './admin-invitations.service';
import { AdminEmailChangeService } from './admin-email-change.service';
import { AUTH_RATE_LIMIT_BUCKET_KEY } from './auth-rate-limit';
import { IS_PUBLIC_KEY } from './decorators/public.decorator';
import { surfaceCookieNames } from './auth-cookies';
import { AuthSurface } from '../generated/prisma/enums';

const mockUser = {
  id: 'user-1',
  email: 'test@example.com',
  firstName: 'Test',
  lastName: 'User',
  phone: null,
  role: 'CUSTOMER' as const,
  status: 'ACTIVE' as const,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockAdminUser = { ...mockUser, role: 'ADMIN' as const };

const CUSTOMER_REFRESH_COOKIE = surfaceCookieNames(
  AuthSurface.CUSTOMER,
).refresh;
const CUSTOMER_CSRF_COOKIE = surfaceCookieNames(AuthSurface.CUSTOMER).csrf;
const ADMIN_REFRESH_COOKIE = surfaceCookieNames(AuthSurface.ADMIN).refresh;

const CUSTOMER_ORIGIN = 'http://localhost:3000';
const ADMIN_ORIGIN = 'http://localhost:3003';

/** Value the controller passed to `res.cookie(name, value, ...)`, if any. */
function cookieValue(
  res: jest.Mocked<Pick<Response, 'cookie'>>,
  name: string,
): string | undefined {
  const call = res.cookie.mock.calls.find(([key]) => key === name);
  return call?.[1] as string | undefined;
}

function buildRequest(opts: {
  origin?: string;
  cookies?: Record<string, string>;
  body?: Record<string, unknown>;
}): Request {
  return {
    headers: opts.origin ? { origin: opts.origin } : {},
    cookies: opts.cookies ?? {},
    body: opts.body ?? {},
  } as unknown as Request;
}

describe('AuthController', () => {
  let controller: AuthController;
  let authService: jest.Mocked<AuthService>;
  let signupCode: {
    start: jest.Mock;
    verify: jest.Mock;
    resend: jest.Mock;
  };
  let adminInvitations: { accept: jest.Mock };
  let adminEmailChange: {
    request: jest.Mock;
    pending: jest.Mock;
    cancel: jest.Mock;
    confirm: jest.Mock;
  };
  let mockRes: jest.Mocked<Pick<Response, 'cookie'>>;

  beforeEach(async () => {
    mockRes = {
      cookie: jest.fn(),
    };

    const mockAuthService = {
      register: jest.fn(),
      login: jest.fn(),
      refresh: jest.fn(),
      logout: jest.fn(),
      deviceLabelFromUserAgent: jest.fn().mockReturnValue(null),
      listSessions: jest.fn(),
      revokeSession: jest.fn(),
      revokeAllSessions: jest.fn(),
      adminMfaEnrollStart: jest.fn(),
      adminMfaEnrollConfirm: jest.fn(),
      adminMfaChallenge: jest.fn(),
      adminMfaRecover: jest.fn(),
    };

    const mockSignupCodeService = {
      start: jest.fn(),
      verify: jest.fn(),
      resend: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: SignupCodeService, useValue: mockSignupCodeService },
        {
          provide: AdminInvitationsService,
          useValue: { accept: jest.fn() },
        },
        {
          provide: AdminEmailChangeService,
          useValue: {
            request: jest.fn(),
            pending: jest.fn(),
            cancel: jest.fn(),
            confirm: jest.fn(),
          },
        },
      ],
    })
      .overrideGuard(AuthRateLimitGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AuthController>(AuthController);
    authService = module.get(AuthService);
    signupCode = module.get(SignupCodeService);
    adminInvitations = module.get(AdminInvitationsService);
    adminEmailChange = module.get(AdminEmailChangeService);
  });

  describe('accept admin invitation (TTW-315)', () => {
    it('hands the token and password to the service and sets no cookie', async () => {
      adminInvitations.accept.mockResolvedValue({ message: 'ok' });
      const result = await controller.acceptAdminInvitation({
        token: 'tok',
        password: 'Str0ng!Passw0rd',
      });
      expect(adminInvitations.accept).toHaveBeenCalledWith(
        'tok',
        'Str0ng!Passw0rd',
      );
      expect(result).toEqual({ message: 'ok' });
      expect(mockRes.cookie).not.toHaveBeenCalled();
    });

    it('is public and rate-limited in its own bucket', () => {
      const handler = AuthController.prototype.acceptAdminInvitation;
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
      expect(Reflect.getMetadata(AUTH_RATE_LIMIT_BUCKET_KEY, handler)).toBe(
        'admin_invitation_accept',
      );
    });
  });

  describe('admin email change (TTW-351)', () => {
    const admin = { id: 'u1' } as never;

    it('hands the signed-in admin and the body to the service', async () => {
      adminEmailChange.request.mockResolvedValue({ message: 'sent' });
      const dto = {
        newEmail: 'n@example.com',
        currentPassword: 'p',
        totp: '123456',
      };
      await expect(
        controller.requestAdminEmailChange(admin, dto),
      ).resolves.toEqual({ message: 'sent' });
      expect(adminEmailChange.request).toHaveBeenCalledWith(admin, dto);
    });

    it('wraps the pending change in { pending } and cancels through the service', async () => {
      adminEmailChange.pending.mockResolvedValue(null);
      await expect(controller.getAdminEmailChange(admin)).resolves.toEqual({
        pending: null,
      });
      adminEmailChange.cancel.mockResolvedValue({ cancelled: true });
      await expect(controller.cancelAdminEmailChange(admin)).resolves.toEqual({
        cancelled: true,
      });
    });

    it('confirms with the token only, on a public route in the invitation bucket', async () => {
      adminEmailChange.confirm.mockResolvedValue({ message: 'ok' });
      await controller.confirmAdminEmailChange({ token: 'tok' });
      expect(adminEmailChange.confirm).toHaveBeenCalledWith('tok');
      const handler = AuthController.prototype.confirmAdminEmailChange;
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
      expect(Reflect.getMetadata(AUTH_RATE_LIMIT_BUCKET_KEY, handler)).toBe(
        'admin_invitation_accept',
      );
    });

    it('asks for its own rate-limit bucket when requesting a change', () => {
      expect(
        Reflect.getMetadata(
          AUTH_RATE_LIMIT_BUCKET_KEY,
          AuthController.prototype.requestAdminEmailChange,
        ),
      ).toBe('admin_email_change');
    });
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('sign-up confirmed by an emailed code (TTW-254)', () => {
    it('start returns the service answer and sets no cookie', async () => {
      const answer = { message: 'sent', signupToken: 'a'.repeat(64) };
      signupCode.start.mockResolvedValue(answer);
      const dto = {
        email: 'test@example.com',
        password: 'Password1!',
        firstName: 'Test',
        lastName: 'User',
      };

      const result = await controller.registerStart(dto as any);

      expect(signupCode.start).toHaveBeenCalledWith(dto);
      expect(result).toEqual(answer);
      expect(mockRes.cookie).not.toHaveBeenCalled();
    });

    it('verify opens a CUSTOMER session: cookies set, csrf token in the body, no token in the body', async () => {
      signupCode.verify.mockResolvedValue({
        user: mockUser,
        access_token: 'access',
        refresh_token: 'refresh',
      });

      const result = await controller.registerVerify(
        { signupToken: 'a'.repeat(64), code: '123456' },
        undefined,
        mockRes as unknown as Response,
      );

      expect(signupCode.verify).toHaveBeenCalledWith('a'.repeat(64), '123456', {
        deviceLabel: null,
      });
      expect(result.user).toEqual(mockUser);
      expect(result).not.toHaveProperty('access_token');
      expect(result).not.toHaveProperty('refresh_token');
      expect(result.csrf_token).toBe(
        cookieValue(mockRes, CUSTOMER_CSRF_COOKIE),
      );
      expect(cookieValue(mockRes, CUSTOMER_REFRESH_COOKIE)).toBe('refresh');
    });

    it('verify sets no cookie when the code is refused', async () => {
      signupCode.verify.mockRejectedValue(new Error('refused'));

      await expect(
        controller.registerVerify(
          { signupToken: 'a'.repeat(64), code: '000000' },
          undefined,
          mockRes as unknown as Response,
        ),
      ).rejects.toThrow('refused');
      expect(mockRes.cookie).not.toHaveBeenCalled();
    });

    it('resend passes only the token to the service', async () => {
      signupCode.resend.mockResolvedValue({ message: 'sent' });

      const result = await controller.registerResend({
        signupToken: 'a'.repeat(64),
      });

      expect(signupCode.resend).toHaveBeenCalledWith('a'.repeat(64));
      expect(result).toEqual({ message: 'sent' });
    });
  });

  describe('register', () => {
    it('should register a new user and log in on the CUSTOMER surface', async () => {
      const registerDto = {
        email: 'test@example.com',
        password: 'Password1!',
        firstName: 'Test',
        lastName: 'User',
      };
      authService.register.mockResolvedValue(mockUser);
      authService.login.mockResolvedValue({
        user: mockUser,
        access_token: 'access',
        refresh_token: 'refresh',
      });

      const result = await controller.register(
        registerDto as any,
        undefined,
        mockRes as unknown as Response,
      );

      expect(authService.register).toHaveBeenCalledWith(registerDto);
      expect(authService.login).toHaveBeenCalledWith(
        {
          email: registerDto.email,
          password: registerDto.password,
        },
        AuthSurface.CUSTOMER,
        { deviceLabel: null },
      );
      expect(result.user).toEqual(mockUser);
      expect(result.user).not.toHaveProperty('password');
      // The CSRF token is returned in the body because a cross-origin SPA
      // cannot read the host-only CSRF cookie (TTW-020).
      expect(result.csrf_token).toBe(
        cookieValue(mockRes, CUSTOMER_CSRF_COOKIE),
      );
      expect(result.csrf_token).toMatch(/^[0-9a-f]{64}$/);
    });

    it('should throw ConflictException when email already exists', async () => {
      const registerDto = {
        email: 'test@example.com',
        password: 'password123',
      };
      authService.register.mockRejectedValue(
        new ConflictException('Email already exists'),
      );

      await expect(
        controller.register(
          registerDto as any,
          undefined,
          mockRes as unknown as Response,
        ),
      ).rejects.toThrow(ConflictException);
      expect(authService.login).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('logs in on the CUSTOMER surface and sets customer cookies', async () => {
      const loginDto = { email: 'test@example.com', password: 'password123' };
      authService.login.mockResolvedValue({
        user: mockUser,
        access_token: 'access',
        refresh_token: 'refresh',
      });

      const result = await controller.login(
        loginDto as any,
        undefined,
        mockRes as unknown as Response,
      );

      expect(authService.login).toHaveBeenCalledWith(
        loginDto,
        AuthSurface.CUSTOMER,
        { deviceLabel: null },
      );
      expect(result.user).toEqual(mockUser);
      expect(result.csrf_token).toBe(
        cookieValue(mockRes, CUSTOMER_CSRF_COOKIE),
      );
      expect(mockRes.cookie).toHaveBeenCalledWith(
        surfaceCookieNames(AuthSurface.CUSTOMER).access,
        'access',
        expect.anything(),
      );
      expect(mockRes.cookie).toHaveBeenCalledWith(
        surfaceCookieNames(AuthSurface.CUSTOMER).refresh,
        'refresh',
        expect.anything(),
      );
    });

    it('should throw UnauthorizedException for invalid credentials', async () => {
      const loginDto = { email: 'test@example.com', password: 'wrong' };
      authService.login.mockRejectedValue(
        new UnauthorizedException('Invalid credentials'),
      );

      await expect(
        controller.login(
          loginDto as any,
          undefined,
          mockRes as unknown as Response,
        ),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('adminLogin', () => {
    it('returns MFA challenge without setting cookies', async () => {
      const loginDto = { email: 'admin@example.com', password: 'password123' };
      authService.login.mockResolvedValue({
        mfa: { status: 'ENROLLMENT_REQUIRED' },
        mfa_token: 'mfa-jwt',
      });

      const result = await controller.adminLogin(loginDto as any, undefined);

      expect(authService.login).toHaveBeenCalledWith(
        loginDto,
        AuthSurface.ADMIN,
      );
      expect(result).toEqual({
        mfa: { status: 'ENROLLMENT_REQUIRED' },
        mfa_token: 'mfa-jwt',
      });
      expect(mockRes.cookie).not.toHaveBeenCalled();
    });

    it('propagates UnauthorizedException for a role denied on the ADMIN surface', async () => {
      const loginDto = {
        email: 'customer@example.com',
        password: 'password123',
      };
      authService.login.mockRejectedValue(
        new UnauthorizedException('Invalid credentials'),
      );

      await expect(
        controller.adminLogin(loginDto as any, undefined),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('getMe', () => {
    it('returns the current user with the existing session CSRF token', () => {
      const user = { ...mockUser, surface: AuthSurface.CUSTOMER } as any;
      const req = buildRequest({
        origin: CUSTOMER_ORIGIN,
        cookies: {
          [surfaceCookieNames(AuthSurface.CUSTOMER).access]: 'access',
          [CUSTOMER_CSRF_COOKIE]: 'existing-csrf',
        },
      });

      const result = controller.getMe(
        user,
        req,
        mockRes as unknown as Response,
      );

      expect(result).toEqual({ ...user, csrf_token: 'existing-csrf' });
      // Echoing the existing cookie keeps parallel tabs working.
      expect(mockRes.cookie).not.toHaveBeenCalled();
    });

    it('mints a CSRF token when the cookie session has none yet', () => {
      const user = { ...mockUser, surface: AuthSurface.CUSTOMER } as any;
      const req = buildRequest({
        origin: CUSTOMER_ORIGIN,
        cookies: {
          [surfaceCookieNames(AuthSurface.CUSTOMER).access]: 'access',
        },
      });

      const result = controller.getMe(
        user,
        req,
        mockRes as unknown as Response,
      ) as { csrf_token?: string };

      expect(result.csrf_token).toBe(
        cookieValue(mockRes, CUSTOMER_CSRF_COOKIE),
      );
      expect(result.csrf_token).toMatch(/^[0-9a-f]{64}$/);
    });

    it('omits csrf_token for a bearer-only caller (no cookie session)', () => {
      const user = { ...mockAdminUser, surface: AuthSurface.ADMIN } as any;

      const result = controller.getMe(
        user,
        buildRequest({}),
        mockRes as unknown as Response,
      );

      expect(result).not.toHaveProperty('csrf_token');
      expect(mockRes.cookie).not.toHaveBeenCalled();
    });
  });

  const GOOD_CSRF = 'ab12'.repeat(16);

  describe('refresh keeps the CSRF token (TTW-262)', () => {
    const refreshResult = {
      user: mockUser,
      access_token: 'new-access',
      refresh_token: 'new-refresh',
    };

    it('returns and sets again the CSRF value the browser already holds', async () => {
      authService.refresh.mockResolvedValue(refreshResult);
      const mockReq = buildRequest({
        origin: CUSTOMER_ORIGIN,
        cookies: {
          [CUSTOMER_REFRESH_COOKIE]: 'old-refresh',
          [CUSTOMER_CSRF_COOKIE]: GOOD_CSRF,
        },
      });

      const result = await controller.refresh(
        mockReq,
        mockRes as unknown as Response,
      );

      expect(result.csrf_token).toBe(GOOD_CSRF);
      expect(cookieValue(mockRes, CUSTOMER_CSRF_COOKIE)).toBe(GOOD_CSRF);
    });

    it('mints a new CSRF token when the request carries none', async () => {
      authService.refresh.mockResolvedValue(refreshResult);
      const mockReq = buildRequest({
        body: { refresh_token: 'body-refresh' },
      });

      const result = await controller.refresh(
        mockReq,
        mockRes as unknown as Response,
      );

      expect(result.csrf_token).toEqual(expect.any(String));
      expect(result.csrf_token).not.toBe('');
      expect(cookieValue(mockRes, CUSTOMER_CSRF_COOKIE)).toBe(
        result.csrf_token,
      );
    });

    it('replaces a malformed CSRF cookie instead of keeping it alive', async () => {
      authService.refresh.mockResolvedValue(refreshResult);
      const mockReq = buildRequest({
        origin: CUSTOMER_ORIGIN,
        cookies: {
          [CUSTOMER_REFRESH_COOKIE]: 'old-refresh',
          [CUSTOMER_CSRF_COOKIE]: 'planted',
        },
      });

      const result = await controller.refresh(
        mockReq,
        mockRes as unknown as Response,
      );

      expect(result.csrf_token).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  describe('getCsrfToken (TTW-262)', () => {
    it('returns the existing CSRF cookie value and sets nothing', () => {
      const mockReq = buildRequest({
        origin: CUSTOMER_ORIGIN,
        cookies: {
          [CUSTOMER_REFRESH_COOKIE]: 'refresh',
          [CUSTOMER_CSRF_COOKIE]: 'existing-csrf',
        },
      });

      expect(
        controller.getCsrfToken(mockReq, mockRes as unknown as Response),
      ).toEqual({ csrf_token: 'existing-csrf' });
      expect(mockRes.cookie).not.toHaveBeenCalled();
    });

    it('mints and sets a token for a session cookie that has none', () => {
      const mockReq = buildRequest({
        origin: CUSTOMER_ORIGIN,
        cookies: { [CUSTOMER_REFRESH_COOKIE]: 'refresh' },
      });

      const result = controller.getCsrfToken(
        mockReq,
        mockRes as unknown as Response,
      );

      expect(result.csrf_token).toEqual(expect.any(String));
      expect(cookieValue(mockRes, CUSTOMER_CSRF_COOKIE)).toBe(
        result.csrf_token,
      );
    });

    it('answers 401 with only a CSRF cookie, which is not a session', () => {
      expect(() =>
        controller.getCsrfToken(
          buildRequest({
            origin: CUSTOMER_ORIGIN,
            cookies: { [CUSTOMER_CSRF_COOKIE]: 'existing-csrf' },
          }),
          mockRes as unknown as Response,
        ),
      ).toThrow(UnauthorizedException);
    });

    it('answers 401 with no session cookie, or an unresolved surface', () => {
      expect(() =>
        controller.getCsrfToken(
          buildRequest({ origin: CUSTOMER_ORIGIN }),
          mockRes as unknown as Response,
        ),
      ).toThrow(UnauthorizedException);
      expect(() =>
        controller.getCsrfToken(
          buildRequest({ cookies: { [CUSTOMER_REFRESH_COOKIE]: 'refresh' } }),
          mockRes as unknown as Response,
        ),
      ).toThrow(UnauthorizedException);
      expect(() =>
        controller.getCsrfToken(
          buildRequest({}),
          mockRes as unknown as Response,
        ),
      ).toThrow(UnauthorizedException);
    });
  });

  describe('refresh', () => {
    it('reads the CUSTOMER refresh cookie when Origin resolves to CUSTOMER', async () => {
      authService.refresh.mockResolvedValue({
        user: mockUser,
        access_token: 'new-access',
        refresh_token: 'new-refresh',
      });
      const mockReq = buildRequest({
        origin: CUSTOMER_ORIGIN,
        cookies: { [CUSTOMER_REFRESH_COOKIE]: 'old-customer-refresh' },
      });

      const result = await controller.refresh(
        mockReq,
        mockRes as unknown as Response,
      );

      expect(authService.refresh).toHaveBeenCalledWith(
        'old-customer-refresh',
        AuthSurface.CUSTOMER,
      );
      expect(result.user).toEqual(mockUser);
      expect(result.csrf_token).toBe(
        cookieValue(mockRes, CUSTOMER_CSRF_COOKIE),
      );
      expect(mockRes.cookie).toHaveBeenCalledWith(
        surfaceCookieNames(AuthSurface.CUSTOMER).refresh,
        'new-refresh',
        expect.anything(),
      );
    });

    it('reads the ADMIN refresh cookie when Origin resolves to ADMIN', async () => {
      authService.refresh.mockResolvedValue({
        user: mockAdminUser,
        access_token: 'new-admin-access',
        refresh_token: 'new-admin-refresh',
      });
      const mockReq = buildRequest({
        origin: ADMIN_ORIGIN,
        cookies: { [ADMIN_REFRESH_COOKIE]: 'old-admin-refresh' },
      });

      await controller.refresh(mockReq, mockRes as unknown as Response);

      expect(authService.refresh).toHaveBeenCalledWith(
        'old-admin-refresh',
        AuthSurface.ADMIN,
      );
      expect(mockRes.cookie).toHaveBeenCalledWith(
        surfaceCookieNames(AuthSurface.ADMIN).refresh,
        'new-admin-refresh',
        expect.anything(),
      );
    });

    it('rejects a cookie-bearing refresh whose Origin cannot be resolved', async () => {
      const mockReq = buildRequest({
        cookies: { [CUSTOMER_REFRESH_COOKIE]: 'old-customer-refresh' },
      });

      await expect(
        controller.refresh(mockReq, mockRes as unknown as Response),
      ).rejects.toThrow(UnauthorizedException);
      expect(authService.refresh).not.toHaveBeenCalled();
    });

    it('rejects a refresh whose cookies belong to the other surface', async () => {
      const mockReq = buildRequest({
        origin: CUSTOMER_ORIGIN,
        cookies: { [ADMIN_REFRESH_COOKIE]: 'admin-refresh' },
      });

      await expect(
        controller.refresh(mockReq, mockRes as unknown as Response),
      ).rejects.toThrow(UnauthorizedException);
      expect(authService.refresh).not.toHaveBeenCalled();
    });

    it('treats a cookie-less body refresh_token as a CUSTOMER non-browser client', async () => {
      authService.refresh.mockResolvedValue({
        user: mockUser,
        access_token: 'new-access',
        refresh_token: 'new-refresh',
      });
      const mockReq = buildRequest({ body: { refresh_token: 'body-refresh' } });

      await controller.refresh(mockReq, mockRes as unknown as Response);

      expect(authService.refresh).toHaveBeenCalledWith(
        'body-refresh',
        AuthSurface.CUSTOMER,
      );
    });

    it('rejects a refresh with neither cookies nor a body token', async () => {
      await expect(
        controller.refresh(buildRequest({}), mockRes as unknown as Response),
      ).rejects.toThrow(UnauthorizedException);
      expect(authService.refresh).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('revokes the resolved surface only and clears surface + legacy cookies', async () => {
      authService.logout.mockResolvedValue(undefined);
      const mockReq = buildRequest({
        origin: CUSTOMER_ORIGIN,
        cookies: { [CUSTOMER_REFRESH_COOKIE]: 'refresh-token' },
      });

      const result = await controller.logout(
        mockReq,
        mockRes as unknown as Response,
      );

      expect(authService.logout).toHaveBeenCalledWith(
        'refresh-token',
        AuthSurface.CUSTOMER,
      );
      expect(result).toEqual({ message: 'Logged out successfully' });
      expect(mockRes.cookie).toHaveBeenCalledWith(
        surfaceCookieNames(AuthSurface.CUSTOMER).access,
        '',
        expect.anything(),
      );
      // The other surface's cookies are left untouched.
      expect(mockRes.cookie).not.toHaveBeenCalledWith(
        surfaceCookieNames(AuthSurface.ADMIN).access,
        '',
        expect.anything(),
      );
      // Legacy cookies are always cleared too.
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'access_token',
        '',
        expect.anything(),
      );
      expect(mockRes.cookie).toHaveBeenCalledWith(
        'refresh_token',
        '',
        expect.anything(),
      );
    });

    it('rejects a cookie-bearing logout whose Origin cannot be resolved', async () => {
      const mockReq = buildRequest({
        cookies: { [CUSTOMER_REFRESH_COOKIE]: 'refresh-token' },
      });

      await expect(
        controller.logout(mockReq, mockRes as unknown as Response),
      ).rejects.toThrow(UnauthorizedException);
      expect(authService.logout).not.toHaveBeenCalled();
    });

    it('rejects a logout whose cookies belong to the other surface', async () => {
      const mockReq = buildRequest({
        origin: ADMIN_ORIGIN,
        cookies: { [CUSTOMER_REFRESH_COOKIE]: 'refresh-token' },
      });

      await expect(
        controller.logout(mockReq, mockRes as unknown as Response),
      ).rejects.toThrow(UnauthorizedException);
      expect(authService.logout).not.toHaveBeenCalled();
    });

    it('stays idempotent when there is nothing to revoke', async () => {
      const result = await controller.logout(
        buildRequest({}),
        mockRes as unknown as Response,
      );

      expect(result).toEqual({ message: 'Logged out successfully' });
      expect(authService.logout).not.toHaveBeenCalled();
      // Only the legacy names are cleared; no surface is implied.
      expect(mockRes.cookie.mock.calls.map(([name]) => name)).toEqual([
        'access_token',
        'refresh_token',
      ]);
    });
  });

  describe('sessions', () => {
    const currentUser = {
      id: 'user-1',
      email: 'test@example.com',
      role: 'CUSTOMER' as const,
      status: 'ACTIVE' as const,
      firstName: 'Test',
      lastName: 'User',
      phone: null,
      surface: AuthSurface.CUSTOMER,
      sessionId: 'sess-current',
    };

    it('lists sessions for the authenticated user', async () => {
      authService.listSessions.mockResolvedValue([
        {
          id: 'sess-current',
          authSurface: AuthSurface.CUSTOMER,
          deviceLabel: null,
          createdAt: new Date(),
          lastSeenAt: new Date(),
          expiresAt: new Date(),
          current: true,
        },
      ]);

      const result = await controller.listSessions(currentUser as any);

      expect(authService.listSessions).toHaveBeenCalledWith(
        'user-1',
        'sess-current',
      );
      expect(result[0].current).toBe(true);
    });

    it('revokes one session', async () => {
      authService.revokeSession.mockResolvedValue(undefined);
      const result = await controller.revokeSession(
        currentUser as any,
        'sess-other',
      );
      expect(authService.revokeSession).toHaveBeenCalledWith(
        'user-1',
        'sess-other',
      );
      expect(result).toEqual({ message: 'Session revoked' });
    });

    it('revokes all sessions', async () => {
      authService.revokeAllSessions.mockResolvedValue(3);
      const result = await controller.revokeAllSessions(currentUser as any);
      expect(authService.revokeAllSessions).toHaveBeenCalledWith('user-1');
      expect(result).toEqual({
        message: 'All sessions revoked',
        revoked: 3,
      });
    });
  });

  describe('admin MFA', () => {
    const sessionResult = {
      access_token: 'admin-access',
      refresh_token: 'admin-refresh',
      user: mockAdminUser,
    };

    it('starts enrollment', async () => {
      authService.adminMfaEnrollStart.mockResolvedValue({
        otpauth_uri: 'otpauth://totp/x',
        secret: 'SECRET',
        recovery_codes: ['AAAA-BBBB'],
      });
      const result = await controller.adminMfaEnrollStart({
        mfa_token: 'tok',
      } as any);
      expect(authService.adminMfaEnrollStart).toHaveBeenCalledWith('tok');
      expect(result.secret).toBe('SECRET');
    });

    it('confirms enrollment and sets cookies', async () => {
      authService.adminMfaEnrollConfirm.mockResolvedValue(sessionResult);
      const result = await controller.adminMfaEnrollConfirm(
        { mfa_token: 'tok', totp: '123456' } as any,
        undefined,
        mockRes as unknown as Response,
      );
      expect(authService.adminMfaEnrollConfirm).toHaveBeenCalled();
      expect(result.user).toEqual(mockAdminUser);
      expect(result.csrf_token).toBeTruthy();
    });

    it('completes challenge and recover paths', async () => {
      authService.adminMfaChallenge.mockResolvedValue(sessionResult);
      authService.adminMfaRecover.mockResolvedValue(sessionResult);
      await controller.adminMfaChallenge(
        { mfa_token: 'tok', totp: '123456' } as any,
        undefined,
        mockRes as unknown as Response,
      );
      await controller.adminMfaRecover(
        { mfa_token: 'tok', recovery_code: 'AAAA-BBBB' } as any,
        undefined,
        mockRes as unknown as Response,
      );
      expect(authService.adminMfaChallenge).toHaveBeenCalled();
      expect(authService.adminMfaRecover).toHaveBeenCalled();
    });
  });
});
