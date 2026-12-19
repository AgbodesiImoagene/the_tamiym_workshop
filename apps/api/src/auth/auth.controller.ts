import {
  Controller,
  Post,
  Body,
  Res,
  Req,
  HttpCode,
  HttpStatus,
  UnauthorizedException,
  UseGuards,
  Get,
  Delete,
  Param,
  Headers,
  Header,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiParam,
} from '@nestjs/swagger';
import { AuthService, isMfaChallengeResponse } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import {
  RegisterStartDto,
  ResendSignupCodeDto,
  VerifySignupCodeDto,
} from './dto/signup-code.dto';
import { SignupCodeService } from './signup-code.service';
import { AdminInvitationsService } from './admin-invitations.service';
import { AdminEmailChangeService } from './admin-email-change.service';
import {
  ChangeAdminEmailDto,
  ConfirmAdminEmailChangeDto,
} from './dto/change-admin-email.dto';
import { RolesGuard } from './guards/roles/roles.guard';
import { Roles } from './decorators/roles.decorator';
import { AcceptAdminInvitationDto } from './dto/accept-admin-invitation.dto';
import { LoginDto } from './dto/login.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ResendVerificationDto } from './dto/resend-verification.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import {
  AdminMfaRecoverDto,
  AdminMfaTokenDto,
  AdminMfaTotpDto,
} from './dto/admin-mfa.dto';
import { Public } from './decorators/public.decorator';
import { AuthRateLimit } from './decorators/auth-rate-limit.decorator';
import { AuthRateLimitGuard } from './guards/auth-rate-limit.guard';
import { JwtAuthGuard } from './guards/jwt/jwt.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import type { RequestUser } from './strategies/jwt.strategy';
import { UserRole } from '../generated/prisma/client';
import { AuthSurface } from '../generated/prisma/enums';
import {
  setSurfaceAuthCookies,
  clearSurfaceAuthCookies,
  clearLegacyAuthCookies,
  ensureSurfaceCsrfCookie,
  surfaceCookieNames,
  surfacesWithSessionCookies,
} from './auth-cookies';
import { resolveSurfaceFromOrigin } from './auth-surface';

/**
 * Swagger schema for the `csrf_token` returned by every session-issuing
 * response. Frontends store it (sessionStorage) and echo it in
 * `X-CSRF-Token` on mutating requests — the CSRF cookie itself is host-only
 * on the API origin and therefore unreadable to a cross-origin SPA.
 */
const CSRF_TOKEN_SCHEMA = {
  type: 'string',
  description:
    'Double-submit CSRF token, also set as the surface CSRF cookie. Send it back in the X-CSRF-Token header on mutating requests.',
} as const;

/** `refresh_token` supplied in the request body by a non-browser client. */
function bodyRefreshToken(req: Request): string | undefined {
  if (!req?.body || typeof req.body !== 'object') return undefined;
  const token = (req.body as { refresh_token?: unknown }).refresh_token;
  return typeof token === 'string' && token.length > 0 ? token : undefined;
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly signupCode: SignupCodeService,
    private readonly adminInvitations: AdminInvitationsService,
    private readonly adminEmailChange: AdminEmailChangeService,
  ) {}

  /**
   * Register a new user account
   */
  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('customer_auth')
  @ApiOperation({ summary: 'Register a new user' })
  @ApiBody({ type: RegisterDto })
  @ApiResponse({
    status: 201,
    description: 'User successfully registered',
    schema: {
      type: 'object',
      properties: {
        user: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            email: { type: 'string' },
            firstName: { type: 'string', nullable: true },
            lastName: { type: 'string', nullable: true },
            phone: { type: 'string', nullable: true },
            role: { type: 'string', enum: Object.values(UserRole) },
            status: { type: 'string', example: 'ACTIVE' },
            createdAt: { type: 'string', format: 'date-time' },
            updatedAt: { type: 'string', format: 'date-time' },
          },
        },
        csrf_token: CSRF_TOKEN_SCHEMA,
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 409, description: 'Email already exists' })
  async register(
    @Body() registerDto: RegisterDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.register(registerDto);

    // Auto-login after registration (registration is always CUSTOMER surface).
    const loginResult = await this.authService.login(
      {
        email: registerDto.email,
        password: registerDto.password,
      },
      AuthSurface.CUSTOMER,
      { deviceLabel: this.authService.deviceLabelFromUserAgent(userAgent) },
    );

    const csrfToken = setSurfaceAuthCookies(
      res,
      AuthSurface.CUSTOMER,
      loginResult.access_token,
      loginResult.refresh_token,
    );

    return {
      user: loginResult.user,
      csrf_token: csrfToken,
    };
  }

  /**
   * Start a sign-up confirmed by an emailed code (TTW-254). Creates no user,
   * session or cookie: the account exists only after `register/verify`.
   */
  @Public()
  @Post('register/start')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('signup_send')
  @ApiOperation({
    summary: 'Start a sign-up and email a 6-digit confirmation code',
    description:
      'Always answers the same, whether or not the address already has an account. The returned `signupToken` binds the confirmation to this browser: keep it in sessionStorage and send it with the code.',
  })
  @ApiBody({ type: RegisterStartDto })
  @ApiResponse({
    status: 202,
    description: 'A code has been sent if the details can be used',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        signupToken: { type: 'string', example: 'a'.repeat(64) },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  @ApiResponse({ status: 503, description: 'Rate limiter unavailable' })
  async registerStart(@Body() dto: RegisterStartDto) {
    return this.signupCode.start(dto);
  }

  /**
   * Confirm the code. Only here are the account created and the session opened (TTW-254).
   */
  @Public()
  @Post('register/verify')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('signup_verify')
  @ApiOperation({
    summary: 'Confirm the emailed code, create the account and sign in',
  })
  @ApiBody({ type: VerifySignupCodeDto })
  @ApiResponse({
    status: 201,
    description: 'Account created and signed in (customer cookies set)',
    schema: {
      type: 'object',
      properties: {
        user: { type: 'object' },
        csrf_token: CSRF_TOKEN_SCHEMA,
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid or expired code (the same answer for wrong, expired, locked, unknown and reused)',
  })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  @ApiResponse({ status: 503, description: 'Rate limiter unavailable' })
  async registerVerify(
    @Body() dto: VerifySignupCodeDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.signupCode.verify(dto.signupToken, dto.code, {
      deviceLabel: this.authService.deviceLabelFromUserAgent(userAgent),
    });
    const csrfToken = setSurfaceAuthCookies(
      res,
      AuthSurface.CUSTOMER,
      result.access_token,
      result.refresh_token,
    );
    return { user: result.user, csrf_token: csrfToken };
  }

  /**
   * Send the code again (60 s cooldown, at most 5 sends an hour).
   */
  @Public()
  @Post('register/resend')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('signup_send')
  @ApiOperation({ summary: 'Resend the sign-up confirmation code' })
  @ApiBody({ type: ResendSignupCodeDto })
  @ApiResponse({
    status: 202,
    description:
      'A new code has been sent if the sign-up can take one. Unknown tokens, the 60 s cooldown and the hourly cap all get this same answer',
    schema: { type: 'object', properties: { message: { type: 'string' } } },
  })
  @ApiResponse({
    status: 429,
    description: 'Rate limit (per sign-up token and per IP)',
  })
  @ApiResponse({ status: 503, description: 'Rate limiter unavailable' })
  async registerResend(@Body() dto: ResendSignupCodeDto) {
    return this.signupCode.resend(dto.signupToken);
  }

  /**
   * Login with email and password (CUSTOMER surface — apps/app, apps/web).
   * ADMIN-role credentials are rejected here; use `POST /auth/admin/login`.
   */
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('customer_auth')
  @ApiOperation({ summary: 'Login with email and password (customer surface)' })
  @ApiBody({ type: LoginDto })
  @ApiResponse({
    status: 200,
    description: 'Successfully authenticated',
    schema: {
      type: 'object',
      properties: {
        user: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            email: { type: 'string' },
            firstName: { type: 'string', nullable: true },
            lastName: { type: 'string', nullable: true },
            phone: { type: 'string', nullable: true },
            role: { type: 'string', enum: Object.values(UserRole) },
            status: { type: 'string', example: 'ACTIVE' },
          },
        },
        csrf_token: CSRF_TOKEN_SCHEMA,
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Invalid credentials, or role not permitted on this surface',
  })
  async login(
    @Body() loginDto: LoginDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(
      loginDto,
      AuthSurface.CUSTOMER,
      { deviceLabel: this.authService.deviceLabelFromUserAgent(userAgent) },
    );

    const csrfToken = setSurfaceAuthCookies(
      res,
      AuthSurface.CUSTOMER,
      result.access_token,
      result.refresh_token,
    );

    return {
      user: result.user,
      csrf_token: csrfToken,
    };
  }

  /**
   * Login with email and password (ADMIN surface — apps/admin only).
   * CUSTOMER/ORGANIZER-role credentials are rejected here (TTW-020).
   *
   * Successful password verification does **not** issue a session. Response is
   * either `ENROLLMENT_REQUIRED` or `CHALLENGE_REQUIRED` with a short-lived
   * `mfa_token` (TTW-023). Complete MFA via `/auth/admin/mfa/*` to receive cookies.
   */
  @Public()
  @Post('admin/login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('admin_login')
  @ApiOperation({
    summary:
      'Admin password login — returns MFA enrollment/challenge token (no session)',
  })
  @ApiBody({ type: LoginDto })
  @ApiResponse({
    status: 200,
    description:
      'Password accepted; MFA enrollment or challenge required before session cookies',
    schema: {
      type: 'object',
      properties: {
        mfa: {
          type: 'object',
          properties: {
            status: {
              type: 'string',
              enum: ['ENROLLMENT_REQUIRED', 'CHALLENGE_REQUIRED'],
            },
          },
        },
        mfa_token: {
          type: 'string',
          description: 'Short-lived JWT (5m); not a session',
        },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description: 'Invalid credentials, or role not permitted on this surface',
  })
  async adminLogin(
    @Body() loginDto: LoginDto,
    @Headers('user-agent') userAgent: string | undefined,
  ) {
    void userAgent;
    const result = await this.authService.login(loginDto, AuthSurface.ADMIN);
    if (!isMfaChallengeResponse(result)) {
      // Defensive: ADMIN login must never mint a session without MFA.
      throw new UnauthorizedException('Unauthorized');
    }
    return result;
  }

  @Public()
  @Post('admin/mfa/enroll/start')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('admin_mfa')
  @ApiOperation({
    summary: 'Start admin MFA enrollment (otpauth URI + recovery codes once)',
  })
  @ApiBody({ type: AdminMfaTokenDto })
  @ApiResponse({
    status: 200,
    description: 'Pending TOTP secret + recovery codes (plaintext once)',
    schema: {
      type: 'object',
      properties: {
        otpauth_uri: { type: 'string' },
        secret: { type: 'string' },
        recovery_codes: {
          type: 'array',
          items: { type: 'string' },
        },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async adminMfaEnrollStart(@Body() dto: AdminMfaTokenDto) {
    return this.authService.adminMfaEnrollStart(dto.mfa_token);
  }

  @Public()
  @Post('admin/mfa/enroll/confirm')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('admin_mfa')
  @ApiOperation({
    summary: 'Confirm admin MFA enrollment with TOTP and issue session cookies',
  })
  @ApiBody({ type: AdminMfaTotpDto })
  @ApiResponse({
    status: 200,
    description: 'MFA enabled; admin session cookies set',
    schema: {
      type: 'object',
      properties: {
        user: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            email: { type: 'string' },
            firstName: { type: 'string', nullable: true },
            lastName: { type: 'string', nullable: true },
            phone: { type: 'string', nullable: true },
            role: { type: 'string', enum: [UserRole.ADMIN] },
            status: { type: 'string', example: 'ACTIVE' },
          },
        },
        csrf_token: CSRF_TOKEN_SCHEMA,
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async adminMfaEnrollConfirm(
    @Body() dto: AdminMfaTotpDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.adminMfaEnrollConfirm(
      dto.mfa_token,
      dto.totp,
      { deviceLabel: this.authService.deviceLabelFromUserAgent(userAgent) },
    );
    const csrfToken = setSurfaceAuthCookies(
      res,
      AuthSurface.ADMIN,
      result.access_token,
      result.refresh_token,
    );
    return { user: result.user, csrf_token: csrfToken };
  }

  @Public()
  @Post('admin/mfa/challenge')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('admin_mfa')
  @ApiOperation({
    summary: 'Complete admin MFA challenge with TOTP and issue session cookies',
  })
  @ApiBody({ type: AdminMfaTotpDto })
  @ApiResponse({
    status: 200,
    description: 'Admin session cookies set',
    schema: {
      type: 'object',
      properties: {
        user: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            email: { type: 'string' },
            firstName: { type: 'string', nullable: true },
            lastName: { type: 'string', nullable: true },
            phone: { type: 'string', nullable: true },
            role: { type: 'string', enum: [UserRole.ADMIN] },
            status: { type: 'string', example: 'ACTIVE' },
          },
        },
        csrf_token: CSRF_TOKEN_SCHEMA,
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async adminMfaChallenge(
    @Body() dto: AdminMfaTotpDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.adminMfaChallenge(
      dto.mfa_token,
      dto.totp,
      { deviceLabel: this.authService.deviceLabelFromUserAgent(userAgent) },
    );
    const csrfToken = setSurfaceAuthCookies(
      res,
      AuthSurface.ADMIN,
      result.access_token,
      result.refresh_token,
    );
    return { user: result.user, csrf_token: csrfToken };
  }

  @Public()
  @Post('admin/mfa/recover')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('admin_recovery')
  @ApiOperation({
    summary:
      'Complete admin MFA with a single-use recovery code and issue session cookies',
  })
  @ApiBody({ type: AdminMfaRecoverDto })
  @ApiResponse({
    status: 200,
    description: 'Recovery code consumed; admin session cookies set',
    schema: {
      type: 'object',
      properties: {
        user: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            email: { type: 'string' },
            firstName: { type: 'string', nullable: true },
            lastName: { type: 'string', nullable: true },
            phone: { type: 'string', nullable: true },
            role: { type: 'string', enum: [UserRole.ADMIN] },
            status: { type: 'string', example: 'ACTIVE' },
          },
        },
        csrf_token: CSRF_TOKEN_SCHEMA,
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async adminMfaRecover(
    @Body() dto: AdminMfaRecoverDto,
    @Headers('user-agent') userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.adminMfaRecover(
      dto.mfa_token,
      dto.recovery_code,
      { deviceLabel: this.authService.deviceLabelFromUserAgent(userAgent) },
    );
    const csrfToken = setSurfaceAuthCookies(
      res,
      AuthSurface.ADMIN,
      result.access_token,
      result.refresh_token,
    );
    return { user: result.user, csrf_token: csrfToken };
  }

  /**
   * Verify email using token from verification link
   */
  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify email with token' })
  @ApiBody({ type: VerifyEmailDto })
  @ApiResponse({
    status: 200,
    description: 'Email verified successfully',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string', example: 'Email verified successfully' },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Invalid or expired token' })
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto.token);
  }

  /**
   * Resend verification email (rate-limited)
   */
  @Public()
  @Post('resend-verification')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('customer_auth')
  @ApiOperation({ summary: 'Resend verification email' })
  @ApiBody({ type: ResendVerificationDto })
  @ApiResponse({
    status: 200,
    description: 'If account exists, verification email sent',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example:
            'If an account exists with this email, a verification link has been sent',
        },
      },
    },
  })
  async resendVerification(@Body() dto: ResendVerificationDto) {
    return this.authService.resendVerification(dto.email);
  }

  /**
   * Request password reset email (rate-limited)
   */
  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('customer_auth')
  @ApiOperation({ summary: 'Request password reset email' })
  @ApiBody({ type: ForgotPasswordDto })
  @ApiResponse({
    status: 200,
    description: 'If account exists, reset email sent',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example:
            'If an account exists with this email, a password reset link has been sent',
        },
      },
    },
  })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto.email);
  }

  /**
   * Reset password using token from email link
   */
  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('password_reset')
  @ApiOperation({ summary: 'Reset password with token' })
  @ApiBody({ type: ResetPasswordDto })
  @ApiResponse({
    status: 200,
    description: 'Password reset successfully',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'Password has been reset successfully',
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid or expired token (code INVALID_RESET_TOKEN), or a password that is not strong enough (validation message)',
    schema: {
      type: 'object',
      properties: {
        statusCode: { type: 'number', example: 400 },
        code: { type: 'string', example: 'INVALID_RESET_TOKEN' },
        message: { example: 'Invalid or expired reset token' },
      },
    },
  })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto.token, dto.newPassword);
  }

  /**
   * TTW-315: accept an admin invitation. Public and not Origin-checked, like the other public
   * admin routes; exempt from CSRF (see `CSRF_EXEMPT_PUBLIC_PATHS`) because the single-use token
   * in the body is the credential. Creates the ADMIN account and signs nobody in: the invitee
   * signs in next, and TOTP enrolment starts there.
   */
  @Public()
  @Post('admin/accept-invitation')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('admin_invitation_accept')
  @ApiOperation({
    summary: 'Accept an admin invitation and set a password',
    description:
      'Consumes the single-use token from the invitation link and creates the admin account (email already verified). No session is issued: sign in at /auth/admin/login next, which starts TOTP enrolment. Every unusable link (unknown, expired, used, revoked, replaced, or address taken) gets the same 400.',
  })
  @ApiBody({ type: AcceptAdminInvitationDto })
  @ApiResponse({
    status: 200,
    description: 'Account created',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example:
            'Your admin account is ready. Sign in to finish setting up two-factor authentication.',
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid or expired link (code INVALID_ADMIN_INVITATION), or a password that is not strong enough (validation message)',
    schema: {
      type: 'object',
      properties: {
        statusCode: { type: 'number', example: 400 },
        code: { type: 'string', example: 'INVALID_ADMIN_INVITATION' },
        message: { example: 'This invitation link is invalid or has expired' },
      },
    },
  })
  @ApiResponse({ status: 429, description: 'Too many attempts' })
  @ApiResponse({
    status: 503,
    description: 'Rate limiter unavailable (fails closed)',
  })
  acceptAdminInvitation(@Body() dto: AcceptAdminInvitationDto) {
    return this.adminInvitations.accept(dto.token, dto.password);
  }

  /**
   * TTW-351: an admin asks to change their own sign-in email. Needs the current password and a
   * fresh TOTP code. Nothing changes until the link sent to the new address is used.
   */
  @Post('admin/change-email')
  @UseGuards(RolesGuard, AuthRateLimitGuard)
  @Roles(UserRole.ADMIN)
  @AuthRateLimit('admin_email_change')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Ask to change the signed-in admin sign-in email',
    description:
      'Checks the current password and a fresh authenticator code, stores a pending change and emails a single-use link (1 hour) to the NEW address. The old address is warned. The answer is the same whether or not the new address already has an account.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('ttw_admin_access')
  @ApiBody({ type: ChangeAdminEmailDto })
  @ApiResponse({
    status: 200,
    description: 'Request accepted',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        expiresAt: { type: 'string', format: 'date-time' },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid address, wrong password or wrong code',
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Not an admin' })
  @ApiResponse({
    status: 429,
    description: 'Too many requests, or a request was made a moment ago',
  })
  requestAdminEmailChange(
    @CurrentUser() user: RequestUser,
    @Body() dto: ChangeAdminEmailDto,
  ) {
    return this.adminEmailChange.request(user, dto);
  }

  /** TTW-351: the change waiting for the admin's click, or `{ pending: null }`. */
  @Get('admin/change-email')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Read the pending sign-in email change' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('ttw_admin_access')
  @ApiResponse({
    status: 200,
    description: 'The pending change, never its token',
    schema: {
      type: 'object',
      properties: {
        pending: {
          type: 'object',
          nullable: true,
          properties: {
            newEmail: { type: 'string' },
            expiresAt: { type: 'string', format: 'date-time' },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Not an admin' })
  async getAdminEmailChange(@CurrentUser() user: RequestUser) {
    return { pending: await this.adminEmailChange.pending(user) };
  }

  /** TTW-351: cancel the pending change; its link stops working. */
  @Delete('admin/change-email')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel the pending sign-in email change' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('ttw_admin_access')
  @ApiResponse({
    status: 200,
    description: 'Cancelled (or nothing was pending)',
    schema: {
      type: 'object',
      properties: { cancelled: { type: 'boolean' } },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Not an admin' })
  cancelAdminEmailChange(@CurrentUser() user: RequestUser) {
    return this.adminEmailChange.cancel(user);
  }

  /**
   * TTW-351: confirm the new address with the single-use token from the emailed link. Public and
   * exempt from CSRF (see `CSRF_EXEMPT_PUBLIC_PATHS`): the token in the body is the credential.
   * Ends every session of the account.
   */
  @Public()
  @Post('admin/change-email/confirm')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('admin_invitation_accept')
  @ApiOperation({
    summary: 'Confirm a new admin sign-in email',
    description:
      'Consumes the single-use token and changes the sign-in email. Every session of the account is ended. Every unusable link (unknown, expired, used, cancelled, replaced, or address taken) gets the same 400.',
  })
  @ApiBody({ type: ConfirmAdminEmailChangeDto })
  @ApiResponse({
    status: 200,
    description: 'Email changed',
    schema: { type: 'object', properties: { message: { type: 'string' } } },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid or expired link (code INVALID_EMAIL_CHANGE_LINK)',
  })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  confirmAdminEmailChange(@Body() dto: ConfirmAdminEmailChangeDto) {
    return this.adminEmailChange.confirm(dto.token);
  }

  /**
   * Change password (authenticated user)
   */
  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change password' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({
    status: 200,
    description: 'Password changed successfully',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'Password has been changed successfully',
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Current password incorrect' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  changePassword(
    @CurrentUser() user: RequestUser,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(
      user.id,
      dto.currentPassword,
      dto.newPassword,
    );
  }

  /**
   * Refresh access token using refresh token (e.g. from cookie)
   */
  @Public()
  @Post('refresh')
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('session_refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Refresh access token',
    description:
      'Cookie sessions must send the surface CSRF header (X-CSRF-Token) and an allowlisted Origin; a body-only `refresh_token` call (no session cookies) is treated as a non-browser client and is CSRF-exempt. The refresh token is rotated; the CSRF token is NOT: the value of the existing CSRF cookie is kept (and returned in `csrf_token`), so other tabs holding it stay valid. A request with no CSRF cookie (body-only client) gets a new one. Rate limited per session cookie and per IP.',
  })
  @ApiResponse({
    status: 200,
    description: 'New access and refresh tokens issued',
    schema: {
      type: 'object',
      properties: {
        user: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            email: { type: 'string' },
            firstName: { type: 'string', nullable: true },
            lastName: { type: 'string', nullable: true },
            phone: { type: 'string', nullable: true },
            role: { type: 'string', enum: Object.values(UserRole) },
            status: { type: 'string', example: 'ACTIVE' },
          },
        },
        csrf_token: CSRF_TOKEN_SCHEMA,
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Invalid or expired refresh token' })
  @ApiResponse({
    status: 403,
    description: 'Missing/invalid CSRF token or disallowed Origin',
  })
  @ApiResponse({ status: 429, description: 'Too many refresh attempts' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const surface = this.resolveSessionSurface(req);
    if (!surface) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const refreshToken =
      (req?.cookies?.[surfaceCookieNames(surface).refresh] as
        | string
        | undefined) ?? bodyRefreshToken(req);
    const result = await this.authService.refresh(refreshToken ?? '', surface);

    const csrfToken = setSurfaceAuthCookies(
      res,
      surface,
      result.access_token,
      result.refresh_token,
      // TTW-262: keep the CSRF token the browser already holds.
      (req?.cookies?.[surfaceCookieNames(surface).csrf] as
        | string
        | undefined) || undefined,
    );

    return { user: result.user, csrf_token: csrfToken };
  }

  /**
   * TTW-262: hand the CSRF token back to a tab that lost it (new tab, restart:
   * `sessionStorage` is empty and the host-only API cookie is unreadable).
   */
  @Public()
  @Get('csrf')
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('csrf_token')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Get the session CSRF token',
    description:
      'Safe method, so it is not CSRF-checked. Needs a surface session cookie (access or refresh, even an expired access token) and an allowlisted Origin of the same surface, like refresh. Returns only the existing CSRF cookie value (minted and set only if the session has none). Never cacheable. Rate limited per session cookie and per IP.',
  })
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description: 'The session CSRF token',
    schema: {
      type: 'object',
      properties: { csrf_token: CSRF_TOKEN_SCHEMA },
      required: ['csrf_token'],
    },
  })
  @ApiResponse({
    status: 401,
    description:
      'No session cookie, or the Origin does not match the cookie surface',
  })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  getCsrfToken(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const surface = this.resolveSessionSurface(req);
    // A CSRF cookie alone is not a session: ask for an access or refresh cookie.
    const csrfToken =
      surface && surfacesWithSessionCookies(req).includes(surface)
        ? ensureSurfaceCsrfCookie(req, res, surface)
        : undefined;
    if (!csrfToken) {
      throw new UnauthorizedException('No session');
    }
    return { csrf_token: csrfToken };
  }

  /**
   * Logout: invalidate refresh token and clear auth cookies
   */
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Logout and clear auth cookies',
    description:
      'Revokes and clears only the resolved surface. Cookie sessions must send the surface CSRF header (X-CSRF-Token) and an allowlisted Origin.',
  })
  @ApiResponse({
    status: 200,
    description: 'Successfully logged out',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string', example: 'Logged out successfully' },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description:
      'Session surface could not be resolved for the presented cookies',
  })
  @ApiResponse({
    status: 403,
    description: 'Missing/invalid CSRF token or disallowed Origin',
  })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const surface = this.resolveSessionSurface(req);

    // Nothing to revoke (no session cookies, no body token): stay idempotent
    // and only clear the legacy shared cookie names.
    if (!surface) {
      clearLegacyAuthCookies(res);
      return { message: 'Logged out successfully' };
    }

    const refreshToken =
      (req?.cookies?.[surfaceCookieNames(surface).refresh] as
        | string
        | undefined) ?? bodyRefreshToken(req);
    await this.authService.logout(refreshToken, surface);
    clearSurfaceAuthCookies(res, surface);
    clearLegacyAuthCookies(res);
    return { message: 'Logged out successfully' };
  }

  /**
   * Surface a cookie-scoped `refresh`/`logout` acts on.
   *
   * Origin (fallback Referer) is the only trusted surface signal for a
   * browser request, so a request that presents surface session cookies is
   * rejected — never silently defaulted to CUSTOMER (TTW-020 review fix) —
   * when the Origin is unknown or points at the other surface. Only a
   * cookie-less caller supplying `refresh_token` in the body (a non-browser
   * client) defaults to CUSTOMER. Returns `undefined` when the request
   * presents no credentials at all.
   *
   * @throws UnauthorizedException when cookies are present but the surface
   * cannot be trusted.
   */
  private resolveSessionSurface(req: Request): AuthSurface | undefined {
    const originSurface = resolveSurfaceFromOrigin(req);
    const cookieSurfaces = surfacesWithSessionCookies(req);

    if (originSurface) {
      if (
        cookieSurfaces.length > 0 &&
        !cookieSurfaces.includes(originSurface)
      ) {
        throw new UnauthorizedException('Session surface mismatch');
      }
      return originSurface;
    }

    if (cookieSurfaces.length > 0) {
      throw new UnauthorizedException(
        'Session surface could not be resolved from the request Origin',
      );
    }

    return bodyRefreshToken(req) ? AuthSurface.CUSTOMER : undefined;
  }

  /**
   * Get current authenticated user
   */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Get current authenticated user',
    description:
      'Also returns the session CSRF token for cookie-authenticated callers, so a frontend that lost its in-memory copy (new tab, OAuth redirect) can recover it without rotating the session.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description: 'Current user information',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        email: { type: 'string' },
        firstName: { type: 'string', nullable: true },
        lastName: { type: 'string', nullable: true },
        phone: { type: 'string', nullable: true },
        role: { type: 'string', enum: Object.values(UserRole) },
        status: { type: 'string', example: 'ACTIVE' },
        emailVerified: {
          type: 'boolean',
          description:
            'True when the account email is verified (TTW-023). Used by web checkout gates.',
        },
        avatarVersion: {
          type: 'string',
          description:
            'Version of the profile picture (TTW-263). Absent when the user has none. The picture itself is read at GET /users/profile/avatar.',
        },
        surface: { type: 'string', enum: Object.values(AuthSurface) },
        sessionId: {
          type: 'string',
          description: 'Live AuthSession id bound to this access JWT',
        },
        csrf_token: {
          ...CSRF_TOKEN_SCHEMA,
          description: `${CSRF_TOKEN_SCHEMA.description} Absent for bearer-only callers, which hold no cookie session.`,
        },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  getMe(
    @CurrentUser() user: RequestUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const csrfToken = ensureSurfaceCsrfCookie(req, res, user.surface);
    return csrfToken ? { ...user, csrf_token: csrfToken } : { ...user };
  }

  /**
   * List live sessions for the authenticated user (no refresh credentials).
   */
  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'List active auth sessions',
    description:
      'Returns live (non-revoked, non-expired) sessions for the current user. Does not include refresh tokens or hashes.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description: 'Active sessions (metadata only)',
    schema: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          authSurface: { type: 'string', enum: Object.values(AuthSurface) },
          deviceLabel: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          lastSeenAt: { type: 'string', format: 'date-time' },
          expiresAt: { type: 'string', format: 'date-time' },
          current: {
            type: 'boolean',
            description:
              'True when this row is the session for the present access JWT',
          },
        },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  listSessions(@CurrentUser() user: RequestUser) {
    return this.authService.listSessions(user.id, user.sessionId);
  }

  /**
   * Revoke a single session owned by the authenticated user.
   */
  @Delete('sessions/:id')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke one auth session' })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiParam({ name: 'id', description: 'AuthSession id' })
  @ApiResponse({
    status: 200,
    description: 'Session revoked',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string', example: 'Session revoked' },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Session not found for this user' })
  async revokeSession(
    @CurrentUser() user: RequestUser,
    @Param('id') sessionId: string,
  ) {
    await this.authService.revokeSession(user.id, sessionId);
    return { message: 'Session revoked' };
  }

  /**
   * Revoke all sessions for the authenticated user (sign out everywhere).
   */
  @Delete('sessions')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Revoke all auth sessions',
    description:
      'Revokes every live session for the user, including the current one. Access JWTs for revoked sessions fail on the next request.',
  })
  @ApiBearerAuth('JWT-auth')
  @ApiCookieAuth('access_token')
  @ApiResponse({
    status: 200,
    description: 'All sessions revoked',
    schema: {
      type: 'object',
      properties: {
        message: { type: 'string', example: 'All sessions revoked' },
        revoked: { type: 'number' },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async revokeAllSessions(@CurrentUser() user: RequestUser) {
    const revoked = await this.authService.revokeAllSessions(user.id);
    return { message: 'All sessions revoked', revoked };
  }
}
