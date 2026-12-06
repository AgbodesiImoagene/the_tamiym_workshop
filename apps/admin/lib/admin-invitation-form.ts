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

export function validateInvitationForm(input: InvitationFormInput): InvitationFormResult {
  const value = {
    email: input.email.trim(),
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    reason: input.reason.trim(),
    adminRoleId: input.adminRoleId,
  };
  if (!EMAIL_SHAPE.test(value.email))
    return { ok: false, field: 'email', message: 'Enter a valid email address.' };
  if (!value.firstName) return { ok: false, field: 'firstName', message: 'Enter a first name.' };
  if (!value.lastName) return { ok: false, field: 'lastName', message: 'Enter a last name.' };
  if (value.reason.length < INVITATION_REASON_MIN || value.reason.length > INVITATION_REASON_MAX) {
    return {
      ok: false,
      field: 'reason',
      message: `The reason must be ${INVITATION_REASON_MIN}–${INVITATION_REASON_MAX} characters.`,
    };
  }
  if (!value.adminRoleId) return { ok: false, field: 'adminRoleId', message: 'Choose a role.' };
  return { ok: true, value };
}
