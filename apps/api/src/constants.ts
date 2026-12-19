/**
 * Application-wide constants. Extract env-driven values via ConfigService where needed.
 */

import { CurrencyCode } from './generated/prisma/enums';

/** Default store currency (v1: Nigeria-only). Move to config/customer/session when multi-currency. */
export const DEFAULT_CURRENCY = CurrencyCode.NGN;

/** Variant generation limits to prevent combinatorial explosions. */
export const MAX_VARIANTS_PER_PRODUCT = 1000;
export const MAX_OPTIONS_PER_PRODUCT = 5;

/** Mail queue (BullMQ) name and job types */
export const MAIL_QUEUE_NAME = 'mail';
export const JOB_VERIFICATION_EMAIL = 'verification-email';
export const JOB_PASSWORD_RESET_EMAIL = 'password-reset-email';
export const JOB_NOTIFICATION_OUTBOX = 'notification-outbox';
/** TTW-179: notice sent after Google sign-in removed a pre-confirmation password. */
export const JOB_GOOGLE_LINKED_PASSWORD_REMOVED_EMAIL =
  'google-linked-password-removed-email';
/** TTW-179: same clean-up on a suspended account; tells the owner to contact support. */
export const JOB_GOOGLE_LINKED_ACCOUNT_SUSPENDED_EMAIL =
  'google-linked-account-suspended-email';

/** Email carrying the one-time code that confirms a new sign-up (TTW-254). */
export const JOB_SIGNUP_CODE_EMAIL = 'signup-code-email';

/** Email carrying the single-use link that lets a new admin set a password (TTW-315). */
export const JOB_ADMIN_INVITATION_EMAIL = 'admin-invitation-email';
/** Notice to the inviting admin once the invitation was accepted (TTW-315). Carries no link. */
export const JOB_ADMIN_INVITATION_ACCEPTED_EMAIL =
  'admin-invitation-accepted-email';

/** Email carrying the single-use link that confirms a new sign-in address of an admin (TTW-351). */
export const JOB_ADMIN_EMAIL_CHANGE_EMAIL = 'admin-email-change-email';
/** Notice to the OLD address when an admin asks to change it, and when it was changed (TTW-351). No link. */
export const JOB_ADMIN_EMAIL_CHANGE_NOTICE_EMAIL =
  'admin-email-change-notice-email';

/** Jobs whose data carries a working reset, verification or invitation link, or a sign-up code (TTW-184, TTW-254, TTW-315). */
export const AUTH_LINK_JOB_NAMES: ReadonlySet<string> = new Set([
  JOB_VERIFICATION_EMAIL,
  JOB_PASSWORD_RESET_EMAIL,
  JOB_SIGNUP_CODE_EMAIL,
  JOB_ADMIN_INVITATION_EMAIL,
  JOB_ADMIN_EMAIL_CHANGE_EMAIL,
]);
/**
 * TTW-184: options for the jobs above. `removeOnFail: true` deletes the job
 * (and its link) from Redis at its final failure. `{ age }` would not do: BullMQ
 * only trims by age when another job fails, and it trims the whole failed set.
 * Every other mail job keeps the queue defaults (`mail.module.ts`).
 */
export const AUTH_LINK_JOB_OPTIONS = { removeOnFail: true } as const;

/** Payout execution queue (BullMQ) */
export const PAYOUT_QUEUE_NAME = 'payout-execution';
export const JOB_EXECUTE_PAYOUT_RUN = 'execute-payout-run';

/** Token TTLs in milliseconds */
export const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const PASSWORD_RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
/** TTW-351: the link that confirms a new admin sign-in email works once, for one hour. */
export const ADMIN_EMAIL_CHANGE_TTL_MS = 60 * 60 * 1000;
/** TTW-351: a second request for the same admin is refused for this long. */
export const ADMIN_EMAIL_CHANGE_COOLDOWN_MS = 60 * 1000;

/**
 * Admin invitation (TTW-315). A 3-day link on a privileged account is exposed if the invitee's
 * mailbox is compromised: it is single-use, the inviter is told when it is accepted, and the
 * resulting account is visible and removable in the admins list. See docs/admin-invitation-policy.md.
 */
export const ADMIN_INVITATION_TTL_MS = 3 * 24 * 60 * 60 * 1000; // 3 days
/** Minimum time between two invitations to the same address (a resend replaces the first). */
export const ADMIN_INVITATION_RESEND_COOLDOWN_MS = 60_000;
/** Invitations that may be pending at once, across all admins. */
export const ADMIN_INVITATION_MAX_PENDING = 20;
/** Per-admin throttle on `POST /admin/admin-invitations` (Nest Throttler, keyed by admin id). */
export const ADMIN_INVITATION_THROTTLE_LIMIT = 10;
export const ADMIN_INVITATION_THROTTLE_TTL_MS = 60 * 60 * 1000; // 1 hour

/** Sign-up email code (TTW-254). */
export const SIGNUP_CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const SIGNUP_CODE_MAX_ATTEMPTS = 5;
export const SIGNUP_RESEND_COOLDOWN_SECONDS = 60;
export const SIGNUP_MAX_SENDS_PER_HOUR = 5;
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Auth cookies (TTW-020: surface-scoped).
 *
 * Legacy shared names are kept ONLY so we can clear them from browsers that
 * still hold pre-cutover cookies. Never set these names; new sessions must use
 * the surface-scoped names below. See docs/14-auth-and-session-architecture.md.
 */
export const ACCESS_TOKEN_COOKIE_NAME = 'access_token';
export const ACCESS_TOKEN_COOKIE_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes
export const REFRESH_TOKEN_COOKIE_NAME = 'refresh_token';
export const REFRESH_TOKEN_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/** Customer surface cookies (apps/app, apps/web). */
export const CUSTOMER_ACCESS_COOKIE_NAME = 'ttw_customer_access';
export const CUSTOMER_REFRESH_COOKIE_NAME = 'ttw_customer_refresh';
/** Readable (non-httpOnly) double-submit CSRF cookie for the customer surface. */
export const CUSTOMER_CSRF_COOKIE_NAME = 'ttw_customer_csrf';

/** Admin surface cookies (apps/admin). */
export const ADMIN_ACCESS_COOKIE_NAME = 'ttw_admin_access';
export const ADMIN_REFRESH_COOKIE_NAME = 'ttw_admin_refresh';
/** Readable (non-httpOnly) double-submit CSRF cookie for the admin surface. */
export const ADMIN_CSRF_COOKIE_NAME = 'ttw_admin_csrf';

/** Header a client must echo the surface CSRF cookie value in on mutating requests. */
export const CSRF_HEADER_NAME = 'x-csrf-token';

/** Google OAuth (CSRF state + post-login path); short-lived */
export const GOOGLE_OAUTH_STATE_COOKIE_NAME = 'google_oauth_state';
export const GOOGLE_OAUTH_NEXT_COOKIE_NAME = 'google_oauth_next';
export const GOOGLE_OAUTH_COOKIE_MAX_AGE_MS = 10 * 60 * 1000; // 10 minutes

/** Rate limiting (legacy Nest Throttler defaults for non-auth routes). */
export const THROTTLE_LIMIT = 3;
export const THROTTLE_TTL_MS = 60_000; // 1 minute

/**
 * Redis-backed auth abuse buckets (TTW-023). Deny if either the identity or
 * IP counter for the bucket exceeds its limit within the TTL window.
 */
export const AUTH_RATE_LIMIT_MESSAGE =
  'Too many requests. Try again later.' as const;

export const AUTH_RATE_LIMIT_BUCKETS = {
  customer_auth: {
    identityLimit: 5,
    ipLimit: 40,
    ttlMs: 60_000,
  },
  admin_login: {
    identityLimit: 5,
    ipLimit: 40,
    ttlMs: 60_000,
  },
  admin_mfa: {
    identityLimit: 5,
    ipLimit: 30,
    ttlMs: 5 * 60_000,
  },
  admin_recovery: {
    identityLimit: 3,
    ipLimit: 20,
    ttlMs: 15 * 60_000,
  },
  password_reset: {
    identityLimit: 5,
    ipLimit: 40,
    ttlMs: 60_000,
  },
  /** TTW-254: start and resend of a sign-up code. Identity = email (start) or token fingerprint (resend). */
  signup_send: {
    identityLimit: 3,
    ipLimit: 10,
    ttlMs: 15 * 60_000,
  },
  /** TTW-254: entering a sign-up code. Identity = token fingerprint, never the email. */
  signup_verify: {
    identityLimit: 10,
    ipLimit: 30,
    ttlMs: 10 * 60_000,
  },
  /**
   * TTW-262: `POST /auth/refresh`. Identity = fingerprint of the session cookie (never the
   * email: the body has none), so one customer cannot use up another's budget. Sized well
   * above normal use (a tab refreshes about every 15 minutes).
   */
  session_refresh: {
    identityLimit: 30,
    ipLimit: 120,
    ttlMs: 60_000,
  },
  /**
   * TTW-315: `POST /auth/admin/accept-invitation`. Identity = fingerprint of the token (as for a
   * password reset); the IP budget is what stops a caller who rotates tokens. A real invitee
   * needs one or two tries.
   */
  admin_invitation_accept: {
    identityLimit: 5,
    ipLimit: 20,
    ttlMs: 15 * 60_000,
  },
  /**
   * TTW-351: `POST /auth/admin/change-email`. Identity = the signed-in admin (the route also asks
   * for the password and a TOTP code, so this is what stops guessing them from a stolen session).
   */
  admin_email_change: {
    identityLimit: 5,
    ipLimit: 20,
    ttlMs: 15 * 60_000,
  },
  /** TTW-262: `GET /auth/csrf`, called by a tab that lost its CSRF token. Same identity rule. */
  csrf_token: {
    identityLimit: 60,
    ipLimit: 240,
    ttlMs: 60_000,
  },
} as const;

export type AuthRateLimitBucket = keyof typeof AUTH_RATE_LIMIT_BUCKETS;

/** Pending order expiry: release reserved inventory after this many minutes if unpaid. */
export const ORDER_PENDING_EXPIRY_MINUTES = 30;

/** Admin custom email broadcast: throttle per admin (Nest Throttler, default bucket). */
export const ADMIN_EMAIL_BROADCAST_THROTTLE_LIMIT = 5;
export const ADMIN_EMAIL_BROADCAST_THROTTLE_TTL_MS = 60 * 60 * 1000; // 1 hour
