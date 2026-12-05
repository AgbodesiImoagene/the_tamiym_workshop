/**
 * TTW-315: rules of the public page where an invited admin chooses a password.
 * Kept out of the component so they can be unit-tested.
 */
import { z } from 'zod';

/**
 * The symbols the API's `@IsStrongPassword` (validator.js) counts. "Any non-alphanumeric
 * character" is wider: it would accept `€` or an emoji that the API then refuses.
 */
const API_SYMBOL = /[-#!$@£%^&*()_+|~=`{}[\]:";'<>?,./\\ ]/;

/** Same rules as the API `AcceptAdminInvitationDto` (shared with the password-reset rules). */
export const acceptInvitationSchema = z
  .object({
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Include at least one uppercase letter')
      .regex(/[a-z]/, 'Include at least one lowercase letter')
      .regex(/[0-9]/, 'Include at least one number')
      .regex(API_SYMBOL, 'Include at least one symbol'),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export type AcceptInvitationValues = z.infer<typeof acceptInvitationSchema>;

/** Stable code of the API for an unknown, expired, used, revoked or replaced invitation. */
export const INVALID_ADMIN_INVITATION_CODE = 'INVALID_ADMIN_INVITATION';

/**
 * The invitation token travels in the URL fragment (`#token=...`), which the browser never sends
 * to any server. Returns it, or null when the fragment carries none.
 */
export function readInvitationToken(hash: string): string | null {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const token = params.get('token')?.trim();
  return token ? token : null;
}

export type AcceptErrorKind = 'invalid-link' | 'password-rejected' | 'rate-limited' | 'unexpected';

/** How an API failure is shown. The raw message is never displayed or logged. */
export function classifyAcceptError(error: unknown): AcceptErrorKind {
  const statusCode =
    typeof error === 'object' && error !== null && 'statusCode' in error
      ? (error as { statusCode?: unknown }).statusCode
      : undefined;
  if (statusCode === 400) {
    // The API answers 400 both for a dead link and for a password it refuses. Only the stable
    // code marks the first; the wording is not relied on.
    const body =
      typeof error === 'object' && error !== null && 'body' in error
        ? (error as { body?: unknown }).body
        : undefined;
    const code =
      typeof body === 'object' && body !== null && 'code' in body
        ? (body as { code?: unknown }).code
        : undefined;
    return code === INVALID_ADMIN_INVITATION_CODE ? 'invalid-link' : 'password-rejected';
  }
  if (statusCode === 429) return 'rate-limited';
  return 'unexpected';
}

export const ACCEPT_ERROR_MESSAGES: Record<Exclude<AcceptErrorKind, 'invalid-link'>, string> = {
  'password-rejected':
    'This password was not accepted. Use at least 8 characters with upper and lower case letters, a number and a symbol.',
  'rate-limited': 'Too many attempts. Please wait a few minutes and try again.',
  unexpected: 'Something went wrong. Please try again.',
};
