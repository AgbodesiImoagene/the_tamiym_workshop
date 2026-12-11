import { z } from 'zod';

/** TTW-316: client-side checks for the "Invite an admin" form. The API remains the authority. */
export const INVITATION_REASON_MIN = 10;
export const INVITATION_REASON_MAX = 500;

export interface InvitationFormInput {
  email: string;
  firstName: string;
  lastName: string;
  reason: string;
  adminRoleId: string;
}

export type InvitationFormResult =
  | { ok: true; value: InvitationFormInput }
  | { ok: false; field: keyof InvitationFormInput; message: string };

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * TTW-318: the same rules as a Zod schema, for React Hook Form in the invite dialog. Every field
 * is trimmed first; the messages are the ones `validateInvitationForm` has always given.
 */
export const invitationFormSchema = z.object({
  email: z.string().trim().regex(EMAIL_SHAPE, { message: 'Enter a valid email address.' }),
  firstName: z.string().trim().min(1, { message: 'Enter a first name.' }),
  lastName: z.string().trim().min(1, { message: 'Enter a last name.' }),
  reason: z
    .string()
    .trim()
    .min(INVITATION_REASON_MIN, {
      message: `The reason must be ${INVITATION_REASON_MIN}–${INVITATION_REASON_MAX} characters.`,
    })
    .max(INVITATION_REASON_MAX, {
      message: `The reason must be ${INVITATION_REASON_MIN}–${INVITATION_REASON_MAX} characters.`,
    }),
  // TTW-317: every admin has a role, chosen by the inviter.
  adminRoleId: z.string().min(1, { message: 'Choose a role.' }),
});

export function validateInvitationForm(input: InvitationFormInput): InvitationFormResult {
  const parsed = invitationFormSchema.safeParse(input);
  if (parsed.success) return { ok: true, value: parsed.data };
  const issue = parsed.error.issues[0];
  return {
    ok: false,
    field: issue.path[0] as keyof InvitationFormInput,
    message: issue.message,
  };
}
