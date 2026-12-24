import { z } from 'zod';
import { apiClient, type ApiError } from './api';

/** Same limit as the API (`APPEAL_STATEMENT_MAX_CHARS`). */
export const APPEAL_STATEMENT_MAX_CHARS = 2000;

export const appealSchema = z.object({
  statement: z
    .string()
    .trim()
    .min(1, 'Write a message to explain your appeal.')
    .max(
      APPEAL_STATEMENT_MAX_CHARS,
      `Your message must be at most ${APPEAL_STATEMENT_MAX_CHARS} characters.`
    ),
});
export type AppealValues = z.infer<typeof appealSchema>;

export interface OwnerAppeal {
  id: string;
  status: 'PENDING' | 'WITHDRAWN' | 'UPHELD' | 'OVERTURNED';
}

/** `POST /moderation/appeals`: appeal the given decision with a message. */
export function createAppeal(decisionId: string, statement: string): Promise<OwnerAppeal> {
  return apiClient.post<OwnerAppeal>('/moderation/appeals', { decisionId, statement });
}

/** `POST /moderation/appeals/:id/withdraw`: only while the appeal is pending. */
export function withdrawAppeal(appealId: string): Promise<OwnerAppeal> {
  return apiClient.post<OwnerAppeal>(
    `/moderation/appeals/${encodeURIComponent(appealId)}/withdraw`
  );
}

/** Plain English for what the API can refuse. A 400 carries its own reason, which we keep. */
export function appealErrorMessage(
  error: unknown,
  action: 'appeal' | 'withdraw' = 'appeal'
): string {
  const { statusCode, message } = (error ?? {}) as Partial<ApiError>;
  switch (statusCode) {
    case 400:
      return message || 'This appeal cannot be sent.';
    case 401:
      return 'Your session has ended. Sign in again, then try once more.';
    case 403:
      return 'You are not allowed to do this: only the owner of the design can appeal.';
    case 404:
      return 'This decision or appeal no longer exists. Refresh the page.';
    case 409:
      if (action === 'withdraw') return 'This appeal was already updated. Refresh the page.';
      return 'An appeal is already open for this decision.';
    case 429:
      return 'Too many attempts. Wait a minute, then try again.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
