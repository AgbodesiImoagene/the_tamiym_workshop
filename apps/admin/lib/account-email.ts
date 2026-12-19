import { z } from 'zod';
import { apiClient } from './api';

/**
 * TTW-351: change the sign-in email of the signed-in admin. The API is the authority: it checks
 * the password and the authenticator code, and the new address only counts once its link is used.
 */

export const emailChangeFormSchema = z.object({
  newEmail: z
    .string()
    .trim()
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, { message: 'Enter a valid email address.' }),
  currentPassword: z.string().min(1, { message: 'Enter your current password.' }),
  totp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, { message: 'Enter the 6-digit code from your authenticator app.' }),
});

export type EmailChangeFormValues = z.infer<typeof emailChangeFormSchema>;

export interface PendingEmailChange {
  newEmail: string;
  expiresAt: string;
}

export function requestEmailChange(input: EmailChangeFormValues) {
  return apiClient.post<{ message: string; expiresAt: string | null }>(
    '/auth/admin/change-email',
    input
  );
}

export async function getPendingEmailChange(): Promise<PendingEmailChange | null> {
  const body = await apiClient.get<{ pending: PendingEmailChange | null }>(
    '/auth/admin/change-email'
  );
  return body.pending;
}

export function cancelEmailChange() {
  return apiClient.delete<{ cancelled: boolean }>('/auth/admin/change-email');
}

export function confirmEmailChange(token: string) {
  return apiClient.post<{ message: string }>('/auth/admin/change-email/confirm', { token });
}

export type ConfirmErrorKind = 'invalid-link' | 'rate-limited' | 'unexpected';

/** How a failed confirmation is shown. The raw message is never displayed or logged. */
export function classifyConfirmError(error: unknown): ConfirmErrorKind {
  const statusCode =
    typeof error === 'object' && error !== null && 'statusCode' in error
      ? (error as { statusCode?: unknown }).statusCode
      : undefined;
  if (statusCode === 400) return 'invalid-link';
  if (statusCode === 429) return 'rate-limited';
  return 'unexpected';
}
